import {
  ApprovalLevel,
  CashTransfer,
  CorrectionRequest,
  JournalEntryLine,
  Project,
  ProjectBudgetLine,
  Transaction,
  TxStatus,
  UserProfile,
} from './types';

export const PM_THRESHOLD = 5_000_000;
export const GM_THRESHOLD = 10_000_000;
export const SPLIT_WINDOW_HOURS = 48;

export function formatRupiah(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) {
    return 'BELUM DITENTUKAN';
  }
  const sign = amount < 0 ? '-' : '';
  const abs = Math.round(Math.abs(amount));
  return `${sign}Rp${abs.toLocaleString('id-ID')}`;
}

export function formatDateTimeID(iso: string | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Section 5: Approval Matrix
 * - <= Rp5.000.000: finance_verification_only
 * - Rp5.000.001 .. Rp10.000.000: pm
 * - > Rp10.000.000: pm_then_gm
 */
export function determineApprovalLevel(totalAmount: number): ApprovalLevel {
  if (totalAmount > GM_THRESHOLD) {
    return 'pm_then_gm';
  }
  if (totalAmount > PM_THRESHOLD) {
    return 'pm';
  }
  return 'finance_verification_only';
}

export function getInitialTransactionStatus(totalAmount: number): TxStatus {
  const level = determineApprovalLevel(totalAmount);
  if (level === 'finance_verification_only') {
    return 'terkirim';
  }
  return 'menunggu_persetujuan_pm';
}

/**
 * Section 4: RBAC Guards
 */
export function isHQRole(user: UserProfile | null): boolean {
  if (!user || !user.active) return false;
  return (
    user.role === 'super_admin' ||
    user.role === 'finance_admin' ||
    user.role === 'general_manager'
  );
}

export function canAccessHQDashboard(user: UserProfile | null): boolean {
  if (!user || !user.active) return false;
  return (
    user.role === 'super_admin' ||
    user.role === 'finance_admin' ||
    user.role === 'general_manager' ||
    user.role === 'project_manager'
  );
}

export function canViewProject(user: UserProfile | null, projectId: string): boolean {
  if (!user || !user.active) return false;
  if (isHQRole(user)) return true;
  return user.assignedProjectIds.includes(projectId);
}

export function canManageProjects(user: UserProfile | null): boolean {
  return Boolean(user && user.active && user.role === 'super_admin');
}

export function canManageCashTransfers(user: UserProfile | null): boolean {
  return Boolean(
    user && user.active && (user.role === 'finance_admin' || user.role === 'super_admin')
  );
}

export function canEditSubmittedTransaction(user: UserProfile | null, tx: Transaction): boolean {
  // Section 4, 11 & 18: Submitted transactions cannot be edited by field officer or PM;
  // posted or rejected transactions cannot be edited or deleted by ANYONE including Super Admin.
  if (!user || !tx) return false;
  return false;
}

export interface ApprovalActionCheck {
  allowed: boolean;
  reason?: string;
  nextStatus?: TxStatus;
}

export function evaluateApprovalAction(
  user: UserProfile,
  tx: Transaction,
  action: 'pm_approve' | 'gm_approve' | 'finance_verify' | 'finance_post' | 'reject'
): ApprovalActionCheck {
  if (!user.active) {
    return { allowed: false, reason: 'Akun tidak aktif.' };
  }
  if (tx.status === 'dibukukan' || tx.status === 'ditolak') {
    return {
      allowed: false,
      reason: 'Transaksi sudah berstatus final (dibukukan/ditolak) dan tidak dapat diubah.',
    };
  }
  // Section 5 Rule 2 & Test 11: Creator can NEVER approve/verify/reject their own transaction
  if (user.uid === tx.createdByUid) {
    return {
      allowed: false,
      reason: 'Pembuat transaksi dilarang menyetujui atau memverifikasi transaksinya sendiri.',
    };
  }

  if (action === 'pm_approve') {
    if (user.role !== 'project_manager') {
      return { allowed: false, reason: 'Hanya Project Manager yang dapat menyetujui tahap PM.' };
    }
    if (!user.assignedProjectIds.includes(tx.projectId)) {
      return { allowed: false, reason: 'PM tidak memiliki wewenang pada proyek ini.' };
    }
    if (tx.status !== 'menunggu_persetujuan_pm') {
      return { allowed: false, reason: 'Transaksi tidak sedang menunggu persetujuan PM.' };
    }
    const nextStatus: TxStatus =
      tx.requiredApprovalLevel === 'pm_then_gm' ? 'menunggu_persetujuan_gm' : 'disetujui';
    return { allowed: true, nextStatus };
  }

  if (action === 'gm_approve') {
    if (user.role !== 'general_manager') {
      return { allowed: false, reason: 'Hanya General Manager/Pimpinan yang dapat menyetujui tahap GM.' };
    }
    if (tx.status !== 'menunggu_persetujuan_gm' || tx.requiredApprovalLevel !== 'pm_then_gm') {
      return {
        allowed: false,
        reason: 'Persetujuan GM hanya berlaku setelah PM menyetujui transaksi di atas Rp10.000.000.',
      };
    }
    return { allowed: true, nextStatus: 'disetujui' };
  }

  if (action === 'finance_verify') {
    if (user.role !== 'finance_admin') {
      return { allowed: false, reason: 'Hanya Admin Keuangan Pusat yang dapat memverifikasi bukti.' };
    }
    const canVerify =
      (tx.status === 'terkirim' && tx.requiredApprovalLevel === 'finance_verification_only') ||
      tx.status === 'disetujui';
    if (!canVerify) {
      return {
        allowed: false,
        reason: 'Transaksi belum menyelesaikan tahap persetujuan yang diwajibkan.',
      };
    }
    return { allowed: true, nextStatus: 'diverifikasi' };
  }

  if (action === 'finance_post') {
    if (user.role !== 'finance_admin') {
      return { allowed: false, reason: 'Hanya Admin Keuangan Pusat yang dapat membukukan transaksi.' };
    }
    if (tx.overBudget) {
      return {
        allowed: false,
        reason:
          'Transaksi melebihi anggaran proyek. Lakukan perubahan anggaran resmi terlebih dahulu sebelum dibukukan.',
      };
    }
    if (tx.proofStatus !== 'valid') {
      return {
        allowed: false,
        reason: 'Bukti faktur harus ditandai VALID sebelum dibukukan.',
      };
    }
    const readyToPost =
      tx.status === 'diverifikasi' ||
      tx.status === 'disetujui' ||
      (tx.status === 'terkirim' && tx.requiredApprovalLevel === 'finance_verification_only');
    if (!readyToPost) {
      return { allowed: false, reason: 'Transaksi belum memenuhi syarat persetujuan untuk dibukukan.' };
    }
    return { allowed: true, nextStatus: 'dibukukan' };
  }

  if (action === 'reject') {
    if (
      user.role === 'project_manager' &&
      user.assignedProjectIds.includes(tx.projectId) &&
      tx.status === 'menunggu_persetujuan_pm'
    ) {
      return { allowed: true, nextStatus: 'ditolak' };
    }
    if (user.role === 'general_manager' && tx.status === 'menunggu_persetujuan_gm') {
      return { allowed: true, nextStatus: 'ditolak' };
    }
    if (user.role === 'finance_admin') {
      return { allowed: true, nextStatus: 'ditolak' };
    }
    return { allowed: false, reason: 'Anda tidak memiliki kewenangan menolak transaksi pada tahap ini.' };
  }

  return { allowed: false, reason: 'Aksi tidak dikenal.' };
}

/**
 * Section 6, 7, 8 & 18: Mandatory Field Transaction Input Validation
 */
export interface TransactionSubmissionInput {
  projectId: string;
  txType: string;
  category: string;
  vendorName: string;
  vendorPhone: string;
  invoiceNumber: string;
  invoiceDate: string;
  description: string;
  qty: number;
  unit: string;
  unitPrice: number;
  paymentMethod: string;
  stampVerified: boolean;
  photoCount: number;
  receiptHash: string;
  gpsLat?: number;
  gpsLng?: number;
  gpsAccuracy?: number;
  gpsExceptionReason?: string;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  computedTotal: number;
}

export function validateTransactionInput(input: TransactionSubmissionInput): ValidationResult {
  const errors: string[] = [];

  if (!input.projectId) errors.push('Proyek wajib dipilih.');
  if (!input.category || input.category.trim().length < 2) {
    errors.push('Kategori pengeluaran wajib dipilih.');
  }
  if (!input.vendorName || input.vendorName.trim().length < 2) {
    errors.push('Nama toko atau pemasok wajib diisi.');
  }
  const normalizedPhone = (input.vendorPhone || '').replace(/[\s\-()]/g, '');
  if (normalizedPhone.length < 6 || !/^\+?[0-9]+$/.test(normalizedPhone)) {
    errors.push('Nomor telepon penjual wajib diisi dengan angka yang valid (minimal 6 digit).');
  }
  if (!input.invoiceNumber || input.invoiceNumber.trim().length < 1) {
    errors.push('Nomor faktur/kuitansi wajib diisi.');
  }
  if (!input.invoiceDate) {
    errors.push('Tanggal faktur wajib diisi.');
  }
  if (!input.description || input.description.trim().length < 3) {
    errors.push('Uraian pembelian wajib diisi (minimal 3 karakter).');
  }
  if (!Number.isFinite(input.qty) || input.qty <= 0) {
    errors.push('Jumlah barang harus lebih dari 0.');
  }
  if (!input.unit || input.unit.trim().length < 1) {
    errors.push('Satuan barang wajib diisi.');
  }
  if (!Number.isFinite(input.unitPrice) || input.unitPrice <= 0) {
    errors.push('Harga satuan harus lebih dari Rp0.');
  }
  if (!input.photoCount || input.photoCount < 1 || !input.receiptHash || input.receiptHash.length < 16) {
    errors.push('Foto faktur/kuitansi dari kamera aplikasi wajib diambil sebelum dikirim.');
  }
  if (!input.stampVerified) {
    errors.push('Konfirmasi stempel identitas/nama toko pada faktur wajib dicentang.');
  }

  const hasValidGps =
    typeof input.gpsLat === 'number' &&
    typeof input.gpsLng === 'number' &&
    Number.isFinite(input.gpsLat) &&
    Number.isFinite(input.gpsLng);
  const hasFormalException =
    typeof input.gpsExceptionReason === 'string' && input.gpsExceptionReason.trim().length >= 10;

  if (!hasValidGps && !hasFormalException) {
    errors.push(
      'Koordinat GPS otomatis wajib tersedia, atau isi alasan pengecualian GPS resmi minimal 10 karakter.'
    );
  }

  const computedTotal = Math.round((input.qty || 0) * (input.unitPrice || 0));

  return {
    valid: errors.length === 0,
    errors,
    computedTotal,
  };
}

/**
 * Section 5: Split-Transaction Anti-Fraud Detection
 * Detects multiple purchases to the same vendor (name or phone), same project & category
 * within 48 hours whose combined sum crosses Rp5.000.000 or Rp10.000.000.
 */
export interface SplitDetectionResult {
  flagged: boolean;
  flagCode?: string;
  reason?: string;
  combinedAmount: number;
  relatedTxNumbers: string[];
}

export function detectSplitTransactions(
  candidate: {
    projectId: string;
    vendorName: string;
    vendorPhone: string;
    category: string;
    totalAmount: number;
    capturedAt: string;
    clientSubmissionId?: string;
  },
  existingTransactions: Transaction[]
): SplitDetectionResult {
  const candidateTime = new Date(candidate.capturedAt).getTime();
  const windowMs = SPLIT_WINDOW_HOURS * 60 * 60 * 1000;
  const normVendor = candidate.vendorName.trim().toLowerCase();
  const normPhone = candidate.vendorPhone.replace(/\D/g, '');

  const related = existingTransactions.filter((tx) => {
    if (tx.status === 'ditolak') return false;
    if (candidate.clientSubmissionId && tx.clientSubmissionId === candidate.clientSubmissionId) {
      return false;
    }
    if (tx.projectId !== candidate.projectId) return false;
    if (tx.category !== candidate.category) return false;

    const txTime = new Date(tx.capturedAt || tx.createdAt).getTime();
    if (Math.abs(candidateTime - txTime) > windowMs) return false;

    const txVendor = tx.vendorName.trim().toLowerCase();
    const txPhone = tx.vendorPhone.replace(/\D/g, '');
    return txVendor === normVendor || (normPhone.length >= 6 && txPhone === normPhone);
  });

  if (related.length === 0) {
    return { flagged: false, combinedAmount: candidate.totalAmount, relatedTxNumbers: [] };
  }

  const combinedAmount =
    candidate.totalAmount + related.reduce((sum, tx) => sum + tx.totalAmount, 0);
  const relatedTxNumbers = related.map((t) => t.txNumber);

  // Flag if candidate itself is <= PM_THRESHOLD but combined > PM_THRESHOLD,
  // OR candidate <= GM_THRESHOLD and combined > GM_THRESHOLD
  if (candidate.totalAmount <= PM_THRESHOLD && combinedAmount > PM_THRESHOLD) {
    return {
      flagged: true,
      flagCode: 'INDIKASI_PEMECAHAN_TRANSAKSI_PM',
      reason: `Terdeteksi ${related.length + 1} transaksi ke toko/kategori sama dalam ${SPLIT_WINDOW_HOURS} jam senilai total ${formatRupiah(combinedAmount)} (melampaui batas PM Rp5.000.000).`,
      combinedAmount,
      relatedTxNumbers,
    };
  }

  if (candidate.totalAmount <= GM_THRESHOLD && combinedAmount > GM_THRESHOLD) {
    return {
      flagged: true,
      flagCode: 'INDIKASI_PEMECAHAN_TRANSAKSI_GM',
      reason: `Terdeteksi ${related.length + 1} transaksi ke toko/kategori sama dalam ${SPLIT_WINDOW_HOURS} jam senilai total ${formatRupiah(combinedAmount)} (melampaui batas GM Rp10.000.000).`,
      combinedAmount,
      relatedTxNumbers,
    };
  }

  return { flagged: false, combinedAmount, relatedTxNumbers };
}

/**
 * Section 15, 16 & 18 Test 14/19: Duplicate Submission Guard
 */
export function isDuplicateSubmission(
  clientSubmissionId: string,
  existingTransactions: Transaction[]
): boolean {
  if (!clientSubmissionId) return false;
  return existingTransactions.some((tx) => tx.clientSubmissionId === clientSubmissionId);
}

/**
 * Section 9 & 11: Centralized Cash Positions & Subledger Calculation
 * All balances are strictly derived from posted transactions and immutable transfers.
 * CRITICAL: Penyaluran dana (Kas Pusat -> Proyek) is an internal transfer, NEVER a project expense!
 * CRITICAL: Pending or Rejected transactions NEVER reduce final cash balances!
 */
export interface ProjectCashPosition {
  projectId: string;
  projectCode: string;
  projectName: string;
  totalDisbursed: number;
  totalReturned: number;
  postedExpenses: number;
  approvedCorrections: number;
  netProjectExpenses: number;
  pendingApprovalAmount: number;
  rejectedAmount: number;
  projectCashBalance: number;
  unaccountedFunds: number;
  usableFunds: number;
}

export interface CompanyCashSummary {
  kasPusatOpeningAndReceipts: number;
  totalDisbursedToProjects: number;
  totalReturnedFromProjects: number;
  kasPusatBalance: number;
  totalProjectCashBalance: number;
  totalCompanyCash: number;
  totalPostedExpenses: number;
  totalPendingApprovals: number;
  totalRejectedAmount: number;
  totalUnaccountedFunds: number;
  reconciliationDiff: number;
  projects: ProjectCashPosition[];
}

export function computeCashPositions(
  projects: Project[],
  transfers: CashTransfer[],
  transactions: Transaction[],
  corrections: CorrectionRequest[]
): CompanyCashSummary {
  let kasPusatOpeningAndReceipts = 0;
  let totalDisbursedToProjects = 0;
  let totalReturnedFromProjects = 0;

  for (const tf of transfers) {
    if (tf.transferType === 'saldo_awal_pusat' || tf.transferType === 'penerimaan_kas_pusat') {
      kasPusatOpeningAndReceipts += tf.amount;
    } else if (tf.transferType === 'penyaluran_ke_proyek') {
      totalDisbursedToProjects += tf.amount;
    } else if (tf.transferType === 'pengembalian_dari_proyek') {
      totalReturnedFromProjects += tf.amount;
    }
  }

  const kasPusatBalance =
    kasPusatOpeningAndReceipts - totalDisbursedToProjects + totalReturnedFromProjects;

  const projectPositions: ProjectCashPosition[] = projects.map((proj) => {
    const projTransfers = transfers.filter((tf) => tf.projectId === proj.id);
    const totalDisbursed = projTransfers
      .filter((tf) => tf.transferType === 'penyaluran_ke_proyek')
      .reduce((s, tf) => s + tf.amount, 0);
    const totalReturned = projTransfers
      .filter((tf) => tf.transferType === 'pengembalian_dari_proyek')
      .reduce((s, tf) => s + tf.amount, 0);

    const projTxs = transactions.filter((tx) => tx.projectId === proj.id);

    // Only posted ('dibukukan') expenses count as real project expense & reduce cash
    const postedExpenses = projTxs
      .filter((tx) => tx.status === 'dibukukan' && tx.txType !== 'pengembalian_dana')
      .reduce((s, tx) => s + tx.totalAmount, 0);

    // Approved correction journals adjust net project expense without altering original tx
    const approvedCorrections = corrections
      .filter((c) => c.projectId === proj.id && c.status === 'disetujui_dibukukan')
      .reduce((s, c) => s + c.adjustmentAmount, 0);

    const netProjectExpenses = postedExpenses + approvedCorrections;

    // Pending approval or awaiting posting: commitment only, does NOT reduce final cash balance
    const pendingApprovalAmount = projTxs
      .filter(
        (tx) =>
          tx.status === 'terkirim' ||
          tx.status === 'menunggu_persetujuan_pm' ||
          tx.status === 'menunggu_persetujuan_gm' ||
          tx.status === 'disetujui' ||
          tx.status === 'diverifikasi'
      )
      .reduce((s, tx) => s + tx.totalAmount, 0);

    const rejectedAmount = projTxs
      .filter((tx) => tx.status === 'ditolak')
      .reduce((s, tx) => s + tx.totalAmount, 0);

    const projectCashBalance = totalDisbursed - totalReturned - netProjectExpenses;
    const unaccountedFunds = Math.max(0, projectCashBalance);
    const usableFunds = projectCashBalance - pendingApprovalAmount;

    return {
      projectId: proj.id,
      projectCode: proj.code,
      projectName: proj.name,
      totalDisbursed,
      totalReturned,
      postedExpenses,
      approvedCorrections,
      netProjectExpenses,
      pendingApprovalAmount,
      rejectedAmount,
      projectCashBalance,
      unaccountedFunds,
      usableFunds,
    };
  });

  const totalProjectCashBalance = projectPositions.reduce((s, p) => s + p.projectCashBalance, 0);
  const totalPostedExpenses = projectPositions.reduce((s, p) => s + p.netProjectExpenses, 0);
  const totalPendingApprovals = projectPositions.reduce((s, p) => s + p.pendingApprovalAmount, 0);
  const totalRejectedAmount = projectPositions.reduce((s, p) => s + p.rejectedAmount, 0);
  const totalUnaccountedFunds = projectPositions.reduce((s, p) => s + p.unaccountedFunds, 0);
  const totalCompanyCash = kasPusatBalance + totalProjectCashBalance;

  // Accounting Identity Check:
  // Total Cash (Pusat + Proyek) must equal (Opening/Receipts - Net Posted Expenses)
  const expectedTotalCash = kasPusatOpeningAndReceipts - totalPostedExpenses;
  const reconciliationDiff = totalCompanyCash - expectedTotalCash;

  return {
    kasPusatOpeningAndReceipts,
    totalDisbursedToProjects,
    totalReturnedFromProjects,
    kasPusatBalance,
    totalProjectCashBalance,
    totalCompanyCash,
    totalPostedExpenses,
    totalPendingApprovals,
    totalRejectedAmount,
    totalUnaccountedFunds,
    reconciliationDiff,
    projects: projectPositions,
  };
}

/**
 * Section 10: Project Budget & Cost Control
 */
export interface BudgetCategoryMetrics {
  categoryName: string;
  initialBudget: number;
  revisedBudget: number;
  realized: number;
  committed: number;
  remaining: number;
  absorptionPct: number;
  overBudget: boolean;
}

export interface ProjectBudgetSummary {
  projectId: string;
  totalInitialBudget: number;
  totalRevisedBudget: number;
  totalRealized: number;
  totalCommitted: number;
  remainingBudget: number;
  absorptionPct: number;
  overBudget: boolean;
  categories: BudgetCategoryMetrics[];
}

export function computeBudgetSummary(
  project: Project,
  budgetLines: ProjectBudgetLine[],
  transactions: Transaction[],
  corrections: CorrectionRequest[]
): ProjectBudgetSummary {
  const projBudgets = budgetLines.filter((b) => b.projectId === project.id);
  const projTxs = transactions.filter((tx) => tx.projectId === project.id);

  const txCategories = Array.from(new Set(projTxs.map((t) => t.category)));
  const budgetCatNames = projBudgets.map((b) => b.categoryName);
  const allCategories = Array.from(new Set([...budgetCatNames, ...txCategories]));

  const categories: BudgetCategoryMetrics[] = allCategories.map((catName) => {
    const line = projBudgets.find((b) => b.categoryName === catName);
    const initialBudget = line ? line.initialBudget : 0;
    const revisedBudget = line ? line.revisedBudget : 0;

    const realized = projTxs
      .filter((t) => t.category === catName && t.status === 'dibukukan')
      .reduce((s, t) => s + t.totalAmount, 0);

    const committed = projTxs
      .filter((t) => t.category === catName && (t.status === 'disetujui' || t.status === 'diverifikasi'))
      .reduce((s, t) => s + t.totalAmount, 0);

    const remaining = revisedBudget - realized - committed;
    const absorptionPct = revisedBudget > 0 ? Math.round(((realized + committed) / revisedBudget) * 1000) / 10 : 0;

    return {
      categoryName: catName,
      initialBudget,
      revisedBudget,
      realized,
      committed,
      remaining,
      absorptionPct,
      overBudget: revisedBudget > 0 && realized + committed > revisedBudget,
    };
  });

  const approvedCorrections = corrections
    .filter((c) => c.projectId === project.id && c.status === 'disetujui_dibukukan')
    .reduce((s, c) => s + c.adjustmentAmount, 0);

  const totalInitialBudget =
    categories.length > 0
      ? categories.reduce((s, c) => s + c.initialBudget, 0)
      : project.budgetTotal;
  const totalRevisedBudget =
    categories.length > 0
      ? categories.reduce((s, c) => s + c.revisedBudget, 0)
      : project.budgetTotal;
  const totalRealized = categories.reduce((s, c) => s + c.realized, 0) + approvedCorrections;
  const totalCommitted = categories.reduce((s, c) => s + c.committed, 0);
  const remainingBudget = totalRevisedBudget - totalRealized - totalCommitted;
  const absorptionPct =
    totalRevisedBudget > 0
      ? Math.round(((totalRealized + totalCommitted) / totalRevisedBudget) * 1000) / 10
      : 0;

  return {
    projectId: project.id,
    totalInitialBudget,
    totalRevisedBudget,
    totalRealized,
    totalCommitted,
    remainingBudget,
    absorptionPct,
    overBudget: totalRevisedBudget > 0 && totalRealized + totalCommitted > totalRevisedBudget,
    categories,
  };
}

export function checkTransactionOverBudget(
  project: Project,
  budgetLines: ProjectBudgetLine[],
  existingTransactions: Transaction[],
  corrections: CorrectionRequest[],
  category: string,
  candidateAmount: number
): boolean {
  const summary = computeBudgetSummary(project, budgetLines, existingTransactions, corrections);
  const effectiveBudget = summary.totalRevisedBudget > 0 ? summary.totalRevisedBudget : project.budgetTotal;
  // If official budget is not set yet (0), do not falsely trigger overBudget unless budget > 0
  if (effectiveBudget <= 0) return false;
  if (summary.totalRealized + summary.totalCommitted + candidateAmount > effectiveBudget) {
    return true;
  }
  const catLine = summary.categories.find((c) => c.categoryName === category);
  if (catLine && catLine.revisedBudget > 0) {
    return catLine.realized + catLine.committed + candidateAmount > catLine.revisedBudget;
  }
  return false;
}

/**
 * Section 11: Balanced Double-Entry Journal Generator
 */
export function computeJournalEntries(
  transfers: CashTransfer[],
  transactions: Transaction[],
  corrections: CorrectionRequest[]
): JournalEntryLine[] {
  const lines: JournalEntryLine[] = [];

  for (const tf of transfers) {
    if (tf.transferType === 'saldo_awal_pusat' || tf.transferType === 'penerimaan_kas_pusat') {
      lines.push(
        {
          id: `${tf.id}-d`,
          date: tf.createdAt,
          refNumber: tf.refNumber,
          projectId: 'PUSAT',
          projectName: 'Kantor Pusat Banda Aceh',
          accountCode: '1101',
          accountName: 'Kas Pusat PT Alas Putra',
          description: tf.description,
          debit: tf.amount,
          credit: 0,
          entryType: 'transfer',
        },
        {
          id: `${tf.id}-c`,
          date: tf.createdAt,
          refNumber: tf.refNumber,
          projectId: 'PUSAT',
          projectName: 'Kantor Pusat Banda Aceh',
          accountCode: tf.transferType === 'saldo_awal_pusat' ? '3101' : '4101',
          accountName:
            tf.transferType === 'saldo_awal_pusat'
              ? 'Ekuitas / Saldo Awal Resmi'
              : 'Penerimaan Dana / Termin Kontrak',
          description: `${tf.description} (Dok: ${tf.documentRef})`,
          debit: 0,
          credit: tf.amount,
          entryType: 'transfer',
        }
      );
    } else if (tf.transferType === 'penyaluran_ke_proyek') {
      // Internal transfer ONLY — Debit 1102 Kas Proyek, Credit 1101 Kas Pusat (NOT expense!)
      lines.push(
        {
          id: `${tf.id}-d`,
          date: tf.createdAt,
          refNumber: tf.refNumber,
          projectId: tf.projectId || 'PROYEK',
          projectName: tf.projectName || 'Proyek',
          accountCode: '1102',
          accountName: `Kas Proyek — ${tf.projectName || tf.projectId}`,
          description: `Penyaluran dana dari Kas Pusat (${tf.documentRef})`,
          debit: tf.amount,
          credit: 0,
          entryType: 'transfer',
        },
        {
          id: `${tf.id}-c`,
          date: tf.createdAt,
          refNumber: tf.refNumber,
          projectId: 'PUSAT',
          projectName: 'Kantor Pusat Banda Aceh',
          accountCode: '1101',
          accountName: 'Kas Pusat PT Alas Putra',
          description: `Penyaluran ke ${tf.projectName || tf.projectId} (${tf.documentRef})`,
          debit: 0,
          credit: tf.amount,
          entryType: 'transfer',
        }
      );
    } else if (tf.transferType === 'pengembalian_dari_proyek') {
      lines.push(
        {
          id: `${tf.id}-d`,
          date: tf.createdAt,
          refNumber: tf.refNumber,
          projectId: 'PUSAT',
          projectName: 'Kantor Pusat Banda Aceh',
          accountCode: '1101',
          accountName: 'Kas Pusat PT Alas Putra',
          description: `Pengembalian sisa dana dari ${tf.projectName || tf.projectId}`,
          debit: tf.amount,
          credit: 0,
          entryType: 'transfer',
        },
        {
          id: `${tf.id}-c`,
          date: tf.createdAt,
          refNumber: tf.refNumber,
          projectId: tf.projectId || 'PROYEK',
          projectName: tf.projectName || 'Proyek',
          accountCode: '1102',
          accountName: `Kas Proyek — ${tf.projectName || tf.projectId}`,
          description: `Setor kembali sisa dana ke Kas Pusat (${tf.documentRef})`,
          debit: 0,
          credit: tf.amount,
          entryType: 'transfer',
        }
      );
    }
  }

  for (const tx of transactions) {
    if (tx.status !== 'dibukukan') continue;
    lines.push(
      {
        id: `${tx.id}-d`,
        date: tx.verifiedAt || tx.updatedAt,
        refNumber: tx.txNumber,
        projectId: tx.projectId,
        projectName: tx.projectName,
        accountCode: '5100',
        accountName: `Beban Proyek — ${tx.category}`,
        description: `${tx.description} (${tx.vendorName} / Faktur ${tx.invoiceNumber})`,
        debit: tx.totalAmount,
        credit: 0,
        entryType: 'pengeluaran',
      },
      {
        id: `${tx.id}-c`,
        date: tx.verifiedAt || tx.updatedAt,
        refNumber: tx.txNumber,
        projectId: tx.projectId,
        projectName: tx.projectName,
        accountCode: '1102',
        accountName: `Kas Proyek — ${tx.projectName}`,
        description: `Pembayaran ${tx.txNumber} kepada ${tx.vendorName}`,
        debit: 0,
        credit: tx.totalAmount,
        entryType: 'pengeluaran',
      }
    );
  }

  for (const corr of corrections) {
    if (corr.status !== 'disetujui_dibukukan') continue;
    const isReduction = corr.adjustmentAmount < 0;
    const absAmount = Math.abs(corr.adjustmentAmount);
    lines.push(
      {
        id: `${corr.id}-d`,
        date: corr.updatedAt,
        refNumber: `KOR-${corr.originalTxNumber}`,
        projectId: corr.projectId,
        projectName: corr.projectId,
        accountCode: isReduction ? '1102' : '5199',
        accountName: isReduction ? 'Kas Proyek (Koreksi Pembalik)' : 'Beban Penyesuaian Proyek',
        description: `Jurnal Koreksi ${corr.originalTxNumber}: ${corr.reason}`,
        debit: absAmount,
        credit: 0,
        entryType: 'koreksi',
      },
      {
        id: `${corr.id}-c`,
        date: corr.updatedAt,
        refNumber: `KOR-${corr.originalTxNumber}`,
        projectId: corr.projectId,
        projectName: corr.projectId,
        accountCode: isReduction ? '5199' : '1102',
        accountName: isReduction ? 'Beban Proyek (Koreksi Pembalik)' : 'Kas Proyek (Penyesuaian)',
        description: `Ref Dokumen: ${corr.supportingDocRef}`,
        debit: 0,
        credit: absAmount,
        entryType: 'koreksi',
      }
    );
  }

  return lines.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

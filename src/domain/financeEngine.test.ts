import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canAccessHQDashboard,
  canEditSubmittedTransaction,
  canViewProject,
  checkTransactionOverBudget,
  computeBudgetSummary,
  computeCashPositions,
  computeJournalEntries,
  detectSplitTransactions,
  determineApprovalLevel,
  evaluateApprovalAction,
  getInitialTransactionStatus,
  isDuplicateSubmission,
  validateTransactionInput,
} from './financeEngine';
import { CashTransfer, CorrectionRequest, Project, ProjectBudgetLine, Transaction, UserProfile } from './types';

const nowIso = '2026-12-10T09:00:00.000Z';

const fieldOfficerA: UserProfile = {
  uid: 'u-field-a',
  displayName: 'Rahmat Lapangan A',
  email: 'rahmat@alasputra.co.id',
  role: 'field_officer',
  assignedProjectIds: ['AP-BTG-01'],
  active: true,
  mfaEnabled: false,
  createdAt: nowIso,
  updatedAt: nowIso,
};

const pmA: UserProfile = {
  uid: 'u-pm-a',
  displayName: 'Ir. Teuku Munawar (PM)',
  email: 'pm.btg@alasputra.co.id',
  role: 'project_manager',
  assignedProjectIds: ['AP-BTG-01'],
  active: true,
  mfaEnabled: true,
  createdAt: nowIso,
  updatedAt: nowIso,
};

const gmUser: UserProfile = {
  uid: 'u-gm',
  displayName: 'H. Iskandar (GM)',
  email: 'gm@alasputra.co.id',
  role: 'general_manager',
  assignedProjectIds: [],
  active: true,
  mfaEnabled: true,
  createdAt: nowIso,
  updatedAt: nowIso,
};

const financeAdmin: UserProfile = {
  uid: 'u-fin',
  displayName: 'Cut Nadia (Admin Keuangan)',
  email: 'keuangan@alasputra.co.id',
  role: 'finance_admin',
  assignedProjectIds: [],
  active: true,
  mfaEnabled: true,
  createdAt: nowIso,
  updatedAt: nowIso,
};

const sampleProjects: Project[] = [
  {
    id: 'AP-BTG-01',
    code: 'AP-BTG-01',
    name: 'Pengendalian Banjir Batu Gajah, Pidie Jaya',
    location: 'Pidie Jaya',
    clientAgency: 'BWSS Sumatera I',
    contractNumber: 'BELUM DITENTUKAN',
    contractValue: null,
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    projectManagerUid: 'u-pm-a',
    projectManagerName: 'Ir. Teuku Munawar (PM)',
    budgetTotal: 100_000_000,
    accountCode: '1102-01',
    status: 'aktif',
    createdByUid: 'u-admin',
    createdAt: nowIso,
    updatedAt: nowIso,
  },
  {
    id: 'AP-PSG-02',
    code: 'AP-PSG-02',
    name: 'Pengendalian Banjir DAS Peusangan',
    location: 'Bireuen',
    clientAgency: 'BWSS Sumatera I',
    contractNumber: 'BELUM DITENTUKAN',
    contractValue: null,
    startDate: '2026-01-01',
    endDate: '2026-12-31',
    projectManagerUid: 'u-pm-b',
    projectManagerName: 'PM Peusangan',
    budgetTotal: 100_000_000,
    accountCode: '1102-02',
    status: 'aktif',
    createdByUid: 'u-admin',
    createdAt: nowIso,
    updatedAt: nowIso,
  },
];

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  const totalAmount = overrides.totalAmount ?? 4_000_000;
  return {
    id: overrides.id ?? 'tx-1',
    txNumber: overrides.txNumber ?? 'TX-20261210-0001',
    clientSubmissionId: overrides.clientSubmissionId ?? 'sub-1',
    projectId: overrides.projectId ?? 'AP-BTG-01',
    projectName: overrides.projectName ?? 'Pengendalian Banjir Batu Gajah, Pidie Jaya',
    createdByUid: overrides.createdByUid ?? 'u-field-a',
    createdByName: overrides.createdByName ?? 'Rahmat Lapangan A',
    txType: 'pengeluaran_proyek',
    category: overrides.category ?? 'Pembelian Material',
    vendorName: overrides.vendorName ?? 'UD Sejahtera Bangunan',
    vendorPhone: overrides.vendorPhone ?? '081265001122',
    invoiceNumber: 'INV-001',
    invoiceDate: '2026-12-10',
    description: 'Pembelian semen dan pasir',
    qty: 1,
    unit: 'paket',
    unitPrice: totalAmount,
    totalAmount,
    paymentMethod: 'tunai_kas_proyek',
    stampVerified: true,
    receiptHash: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
    photoCount: 1,
    gpsLat: 5.2134,
    gpsLng: 96.2456,
    gpsAccuracy: 12,
    requiredApprovalLevel: determineApprovalLevel(totalAmount),
    status: overrides.status ?? getInitialTransactionStatus(totalAmount),
    proofStatus: overrides.proofStatus ?? 'menunggu',
    overBudget: overrides.overBudget ?? false,
    deviceId: 'DEV-ANDROID-01',
    capturedAt: overrides.capturedAt ?? nowIso,
    createdAt: nowIso,
    updatedAt: nowIso,
    ...overrides,
  };
}

test('Test 1 & 2: RBAC isolates projects and blocks field officer from HQ dashboard', () => {
  assert.equal(canViewProject(fieldOfficerA, 'AP-BTG-01'), true);
  assert.equal(canViewProject(fieldOfficerA, 'AP-PSG-02'), false);
  assert.equal(canAccessHQDashboard(fieldOfficerA), false);
  assert.equal(canAccessHQDashboard(pmA), true);
  assert.equal(canViewProject(pmA, 'AP-PSG-02'), false);
  assert.equal(canViewProject(gmUser, 'AP-PSG-02'), true);
});

test('Test 3 & 15: Submitted or posted transactions cannot be edited directly', () => {
  const tx = makeTx({ status: 'dibukukan' });
  assert.equal(canEditSubmittedTransaction(fieldOfficerA, tx), false);
  assert.equal(canEditSubmittedTransaction(pmA, tx), false);
  assert.equal(evaluateApprovalAction(financeAdmin, tx, 'reject').allowed, false);
});

test('Test 5, 6, 7, 8: Mandatory photo, vendor phone, shop stamp, and GPS (or formal exception)', () => {
  const baseInput = {
    projectId: 'AP-BTG-01',
    txType: 'pengeluaran_proyek',
    category: 'Pembelian Material',
    vendorName: 'TB Maju Jaya',
    vendorPhone: '081265009988',
    invoiceNumber: 'FKT-101',
    invoiceDate: '2026-12-10',
    description: 'Batu pecah 2 truk',
    qty: 2,
    unit: 'truk',
    unitPrice: 1_500_000,
    paymentMethod: 'tunai_kas_proyek',
    stampVerified: true,
    photoCount: 1,
    receiptHash: '0123456789abcdef0123456789abcdef',
    gpsLat: 5.21,
    gpsLng: 96.24,
  };

  assert.equal(validateTransactionInput(baseInput).valid, true);
  assert.equal(validateTransactionInput(baseInput).computedTotal, 3_000_000);

  // Missing photo
  assert.equal(validateTransactionInput({ ...baseInput, photoCount: 0, receiptHash: '' }).valid, false);
  // Missing vendor phone
  assert.equal(validateTransactionInput({ ...baseInput, vendorPhone: '' }).valid, false);
  // Missing shop stamp confirmation
  assert.equal(validateTransactionInput({ ...baseInput, stampVerified: false }).valid, false);
  // Missing GPS without exception
  assert.equal(validateTransactionInput({ ...baseInput, gpsLat: undefined, gpsLng: undefined }).valid, false);
  // Missing GPS WITH formal written exception (>= 10 chars)
  assert.equal(
    validateTransactionInput({
      ...baseInput,
      gpsLat: undefined,
      gpsLng: undefined,
      gpsExceptionReason: 'Area lembah sungai tanpa sinyal GPS, foto faktur diambil di lokasi',
    }).valid,
    true
  );
});

test('Test 9 & 10: Exact nominal approval matrix thresholds', () => {
  assert.equal(determineApprovalLevel(5_000_000), 'finance_verification_only');
  assert.equal(getInitialTransactionStatus(5_000_000), 'terkirim');

  assert.equal(determineApprovalLevel(5_000_001), 'pm');
  assert.equal(getInitialTransactionStatus(5_000_001), 'menunggu_persetujuan_pm');

  assert.equal(determineApprovalLevel(10_000_000), 'pm');
  assert.equal(getInitialTransactionStatus(10_000_000), 'menunggu_persetujuan_pm');

  assert.equal(determineApprovalLevel(10_000_001), 'pm_then_gm');
  assert.equal(getInitialTransactionStatus(10_000_001), 'menunggu_persetujuan_pm');

  // Verify sequential PM -> GM workflow on Rp10.000.001
  const bigTx = makeTx({ totalAmount: 10_000_001 });
  // GM cannot bypass PM
  assert.equal(evaluateApprovalAction(gmUser, bigTx, 'gm_approve').allowed, false);
  // PM approves first -> moves to menunggu_persetujuan_gm
  const pmRes = evaluateApprovalAction(pmA, bigTx, 'pm_approve');
  assert.equal(pmRes.allowed, true);
  assert.equal(pmRes.nextStatus, 'menunggu_persetujuan_gm');
  // Now GM approves -> moves to disetujui
  const gmRes = evaluateApprovalAction(gmUser, { ...bigTx, status: 'menunggu_persetujuan_gm' }, 'gm_approve');
  assert.equal(gmRes.allowed, true);
  assert.equal(gmRes.nextStatus, 'disetujui');
});

test('Test 11: Creator cannot approve or verify own transaction', () => {
  const pmOwnTx = makeTx({ createdByUid: pmA.uid, totalAmount: 7_500_000 });
  assert.equal(evaluateApprovalAction(pmA, pmOwnTx, 'pm_approve').allowed, false);

  const finOwnTx = makeTx({ createdByUid: financeAdmin.uid, totalAmount: 2_000_000 });
  assert.equal(evaluateApprovalAction(financeAdmin, finOwnTx, 'finance_verify').allowed, false);
});

test('Section 5: Split-transaction anti-fraud detection flags split purchases crossing thresholds', () => {
  const earlierTx = makeTx({
    id: 'tx-prev',
    txNumber: 'TX-20261210-0010',
    totalAmount: 3_200_000,
    vendorName: 'UD Makmur Jaya',
    vendorPhone: '081270008000',
    category: 'Pembelian Material',
    capturedAt: '2026-12-10T08:00:00.000Z',
  });

  const splitCheck = detectSplitTransactions(
    {
      projectId: 'AP-BTG-01',
      vendorName: 'UD Makmur Jaya',
      vendorPhone: '081270008000',
      category: 'Pembelian Material',
      totalAmount: 2_500_000,
      capturedAt: '2026-12-10T10:30:00.000Z',
    },
    [earlierTx]
  );

  assert.equal(splitCheck.flagged, true);
  assert.equal(splitCheck.flagCode, 'INDIKASI_PEMECAHAN_TRANSAKSI_PM');
  assert.equal(splitCheck.combinedAmount, 5_700_000);
});

test('Test 12, 13, 16 & 17: Transfer is NOT expense, rejected/pending do NOT reduce cash, reconciliation diff === 0, corrections adjust net expense', () => {
  const transfers: CashTransfer[] = [
    {
      id: 'tf-open',
      refNumber: 'KP-2026-001',
      transferType: 'saldo_awal_pusat',
      amount: 500_000_000,
      sourceAccount: '3101 Saldo Awal Resmi',
      targetAccount: '1101 Kas Pusat',
      description: 'Saldo awal resmi kas pusat',
      documentRef: 'BA-SALDO-01',
      createdByUid: 'u-fin',
      createdByName: 'Cut Nadia',
      createdAt: nowIso,
    },
    {
      id: 'tf-disb',
      refNumber: 'TR-2026-001',
      transferType: 'penyaluran_ke_proyek',
      projectId: 'AP-BTG-01',
      projectName: 'Pengendalian Banjir Batu Gajah, Pidie Jaya',
      amount: 80_000_000,
      sourceAccount: '1101 Kas Pusat',
      targetAccount: '1102 Kas Proyek Batu Gajah',
      description: 'Penyaluran dana operasional tahap 1',
      documentRef: 'SPPD-01',
      createdByUid: 'u-fin',
      createdByName: 'Cut Nadia',
      createdAt: nowIso,
    },
  ];

  const txs: Transaction[] = [
    makeTx({ id: 'tx-posted', totalAmount: 12_000_000, status: 'dibukukan', proofStatus: 'valid' }),
    makeTx({ id: 'tx-pending', totalAmount: 7_500_000, status: 'menunggu_persetujuan_pm' }),
    makeTx({ id: 'tx-rejected', totalAmount: 15_000_000, status: 'ditolak' }),
  ];

  const corrections: CorrectionRequest[] = [
    {
      id: 'cor-1',
      originalTxId: 'tx-posted',
      originalTxNumber: 'TX-20261210-0001',
      projectId: 'AP-BTG-01',
      adjustmentAmount: -2_000_000,
      reason: 'Kelebihan catat harga satuan berdasarkan nota koreksi resmi toko',
      supportingDocRef: 'NK-2026-01',
      requestedByUid: 'u-fin',
      requestedByName: 'Cut Nadia',
      status: 'disetujui_dibukukan',
      approvedByUid: 'u-gm',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const cash = computeCashPositions(sampleProjects, transfers, txs, corrections);

  // Kas Pusat: 500jt - 80jt = 420jt
  assert.equal(cash.kasPusatBalance, 420_000_000);
  // Transfer 80jt is NOT expense! Net posted expense = 12jt - 2jt correction = 10jt
  assert.equal(cash.totalPostedExpenses, 10_000_000);
  // Project Batu Gajah cash balance: 80jt - 10jt = 70jt (pending 7.5jt & rejected 15jt did NOT reduce final cash)
  const btg = cash.projects.find((p) => p.projectId === 'AP-BTG-01')!;
  assert.equal(btg.projectCashBalance, 70_000_000);
  assert.equal(btg.pendingApprovalAmount, 7_500_000);
  assert.equal(btg.rejectedAmount, 15_000_000);
  assert.equal(btg.usableFunds, 62_500_000);
  // Accounting identity check
  assert.equal(cash.reconciliationDiff, 0);

  // Double-entry journal strictly balances (Total Debit === Total Credit)
  const journal = computeJournalEntries(transfers, txs, corrections);
  const totalDebit = journal.reduce((s, j) => s + j.debit, 0);
  const totalCredit = journal.reduce((s, j) => s + j.credit, 0);
  assert.equal(totalDebit, totalCredit);
});

test('Test 14 & 19: Duplicate submission idempotency check', () => {
  const existing = [makeTx({ clientSubmissionId: 'SUB-UNIQUE-999' })];
  assert.equal(isDuplicateSubmission('SUB-UNIQUE-999', existing), true);
  assert.equal(isDuplicateSubmission('SUB-UNIQUE-1000', existing), false);
});

test('Section 10: Budget overage detection blocks auto-posting', () => {
  const budgetLines: ProjectBudgetLine[] = [
    {
      id: 'b-1',
      projectId: 'AP-BTG-01',
      categoryCode: 'MAT',
      categoryName: 'Pembelian Material',
      initialBudget: 20_000_000,
      revisedBudget: 20_000_000,
      updatedByUid: 'u-fin',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];
  const existingTxs = [makeTx({ totalAmount: 18_000_000, status: 'dibukukan', proofStatus: 'valid' })];
  assert.equal(
    checkTransactionOverBudget(sampleProjects[0], budgetLines, existingTxs, [], 'Pembelian Material', 5_000_000),
    true
  );
  const summary = computeBudgetSummary(sampleProjects[0], budgetLines, existingTxs, []);
  assert.equal(summary.remainingBudget, 2_000_000);

  const overTx = makeTx({ totalAmount: 5_000_000, status: 'diverifikasi', proofStatus: 'valid', overBudget: true });
  assert.equal(evaluateApprovalAction(financeAdmin, overTx, 'finance_post').allowed, false);
});

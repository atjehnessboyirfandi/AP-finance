export type UserRole =
  | 'super_admin'
  | 'finance_admin'
  | 'general_manager'
  | 'project_manager'
  | 'field_officer';

export type ProjectStatus = 'aktif' | 'persiapan' | 'ditutup';

export type TxType = 'pengeluaran_proyek' | 'pengajuan_pembelian' | 'pengembalian_dana';

export type PaymentMethod = 'tunai_kas_proyek' | 'transfer_proyek';

export type ApprovalLevel = 'finance_verification_only' | 'pm' | 'pm_then_gm';

export type TxStatus =
  | 'konsep'
  | 'belum_terkirim'
  | 'terkirim'
  | 'menunggu_persetujuan_pm'
  | 'menunggu_persetujuan_gm'
  | 'disetujui'
  | 'ditolak'
  | 'diverifikasi'
  | 'dibukukan';

export type ProofStatus = 'menunggu' | 'valid' | 'tidak_valid' | 'perlu_klarifikasi';

export type TransferType =
  | 'saldo_awal_pusat'
  | 'penerimaan_kas_pusat'
  | 'penyaluran_ke_proyek'
  | 'pengembalian_dari_proyek'
  | 'pemindahan_antar_rekening';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phone?: string;
  employeeCode?: string;
  role: UserRole;
  assignedProjectIds: string[];
  active: boolean;
  mfaEnabled: boolean;
  deviceId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  code: string;
  name: string;
  location: string;
  clientAgency: string;
  contractNumber: string;
  contractValue: number | null;
  startDate: string;
  endDate: string;
  projectManagerUid: string;
  projectManagerName: string;
  budgetTotal: number;
  accountCode: string;
  status: ProjectStatus;
  defaultCoords?: { lat: number; lng: number };
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectBudgetLine {
  id: string;
  projectId: string;
  categoryCode: string;
  categoryName: string;
  initialBudget: number;
  revisedBudget: number;
  revisionReason?: string;
  updatedByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReceiptAttachment {
  id: string;
  txId: string;
  projectId: string;
  kind: 'faktur' | 'barang';
  pageNumber: number;
  sha256Hash: string;
  dataUrl: string;
  qualityScore: number;
  capturedAt: string;
}

export interface ApprovalRecord {
  approverUid: string;
  approverName: string;
  approverRole: UserRole;
  decision: 'disetujui' | 'ditolak' | 'diverifikasi' | 'dibukukan';
  notes: string;
  decidedAt: string;
}

export interface Transaction {
  id: string;
  txNumber: string;
  clientSubmissionId: string;
  projectId: string;
  projectName: string;
  createdByUid: string;
  createdByName: string;
  txType: TxType;
  category: string;
  vendorName: string;
  vendorPhone: string;
  invoiceNumber: string;
  invoiceDate: string;
  description: string;
  qty: number;
  unit: string;
  unitPrice: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  notes?: string;
  stampVerified: boolean;
  receiptHash: string;
  photoCount: number;
  attachments?: ReceiptAttachment[];
  gpsLat?: number;
  gpsLng?: number;
  gpsAccuracy?: number;
  gpsCapturedAt?: string;
  gpsExceptionReason?: string;
  requiredApprovalLevel: ApprovalLevel;
  status: TxStatus;
  proofStatus: ProofStatus;
  pmApprovedByUid?: string;
  pmApprovedByName?: string;
  pmApprovedAt?: string;
  gmApprovedByUid?: string;
  gmApprovedByName?: string;
  gmApprovedAt?: string;
  verifiedByUid?: string;
  verifiedByName?: string;
  verifiedAt?: string;
  decisionNotes?: string;
  approvalHistory?: ApprovalRecord[];
  suspiciousFlag?: string;
  overBudget: boolean;
  deviceId: string;
  capturedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface CashTransfer {
  id: string;
  refNumber: string;
  transferType: TransferType;
  projectId?: string;
  projectName?: string;
  amount: number;
  sourceAccount: string;
  targetAccount: string;
  description: string;
  documentRef: string;
  createdByUid: string;
  createdByName: string;
  createdAt: string;
}

export interface CorrectionRequest {
  id: string;
  originalTxId: string;
  originalTxNumber: string;
  projectId: string;
  adjustmentAmount: number;
  reason: string;
  supportingDocRef: string;
  requestedByUid: string;
  requestedByName: string;
  status: 'menunggu_persetujuan' | 'disetujui_dibukukan' | 'ditolak';
  approvedByUid?: string;
  approvedByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  entityType: string;
  entityId: string;
  beforeSummary?: string;
  afterSummary?: string;
  reason?: string;
  deviceId: string;
  createdAt: string;
}

export interface ExpenseCategory {
  id: string;
  code: string;
  name: string;
  accountCode: string;
  active: boolean;
  updatedByUid: string;
  updatedAt: string;
}

export interface AppNotification {
  id: string;
  targetUid: string;
  title: string;
  message: string;
  severity: 'info' | 'warning' | 'critical';
  entityType: string;
  entityId: string;
  read: boolean;
  createdAt: string;
}

export interface OfflineDraft {
  draftId: string;
  clientSubmissionId: string;
  projectId: string;
  projectName: string;
  txType: TxType;
  category: string;
  vendorName: string;
  vendorPhone: string;
  invoiceNumber: string;
  invoiceDate: string;
  description: string;
  qty: number;
  unit: string;
  unitPrice: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  notes: string;
  stampVerified: boolean;
  attachments: ReceiptAttachment[];
  gpsLat?: number;
  gpsLng?: number;
  gpsAccuracy?: number;
  gpsCapturedAt?: string;
  gpsExceptionReason?: string;
  capturedAt: string;
  deviceId: string;
  status: 'konsep' | 'belum_terkirim';
}

export interface JournalEntryLine {
  id: string;
  date: string;
  refNumber: string;
  projectId: string;
  projectName: string;
  accountCode: string;
  accountName: string;
  description: string;
  debit: number;
  credit: number;
  entryType: 'transfer' | 'pengeluaran' | 'koreksi';
}

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super Administrator',
  finance_admin: 'Admin Keuangan Pusat',
  general_manager: 'General Manager / Pimpinan',
  project_manager: 'Project Manager',
  field_officer: 'Petugas Keuangan Lapangan',
};

export const TX_STATUS_LABELS: Record<TxStatus, string> = {
  konsep: 'Konsep',
  belum_terkirim: 'Belum Terkirim',
  terkirim: 'Terkirim (Menunggu Verifikasi)',
  menunggu_persetujuan_pm: 'Menunggu Persetujuan PM',
  menunggu_persetujuan_gm: 'Menunggu Persetujuan GM',
  disetujui: 'Disetujui (Menunggu Verifikasi)',
  ditolak: 'Ditolak',
  diverifikasi: 'Diverifikasi',
  dibukukan: 'Dibukukan',
};

export const PROOF_STATUS_LABELS: Record<ProofStatus, string> = {
  menunggu: 'Menunggu Pemeriksaan',
  valid: 'Bukti Valid',
  tidak_valid: 'Bukti Tidak Valid',
  perlu_klarifikasi: 'Perlu Klarifikasi',
};

export const APPROVAL_LEVEL_LABELS: Record<ApprovalLevel, string> = {
  finance_verification_only: 'Verifikasi Keuangan (≤ Rp5.000.000)',
  pm: 'Persetujuan PM (Rp5.000.001 – Rp10.000.000)',
  pm_then_gm: 'Persetujuan Berjenjang PM → GM (> Rp10.000.000)',
};

export const TRANSFER_TYPE_LABELS: Record<TransferType, string> = {
  saldo_awal_pusat: 'Saldo Awal Resmi Kas Pusat',
  penerimaan_kas_pusat: 'Penerimaan Kas Pusat',
  penyaluran_ke_proyek: 'Penyaluran Dana ke Proyek',
  pengembalian_dari_proyek: 'Pengembalian Sisa Dana ke Kas Pusat',
  pemindahan_antar_rekening: 'Pemindahan Antar-Rekening',
};

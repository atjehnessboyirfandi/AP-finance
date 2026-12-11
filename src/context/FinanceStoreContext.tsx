import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  documentId,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AppDataState,
  createUatSandboxState,
  DEFAULT_CATEGORIES,
  OFFICIAL_PROJECT_TEMPLATES,
} from '../data/initialTemplates';
import {
  canManageCashTransfers,
  canManageProjects,
  checkTransactionOverBudget,
  computeCashPositions,
  detectSplitTransactions,
  determineApprovalLevel,
  evaluateApprovalAction,
  getInitialTransactionStatus,
  isDuplicateSubmission,
  isHQRole,
  validateTransactionInput,
} from '../domain/financeEngine';
import {
  AppNotification,
  AuditLog,
  CashTransfer,
  CorrectionRequest,
  ExpenseCategory,
  OfflineDraft,
  OperationType,
  Project,
  ProjectBudgetLine,
  ProofStatus,
  ReceiptAttachment,
  Transaction,
  TransferType,
  TxType,
  UserProfile,
  UserRole,
} from '../domain/types';
import {
  getOrCreateDeviceId,
  loadOfflineDrafts,
  saveOfflineDrafts,
} from '../services/cryptoAndMedia';
import {
  auth,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  serverTimestamp,
  signInWithGoogle,
  signOutAccount,
  testConnection,
  tsToIso,
} from '../services/firebase';

export type AppMode = 'unauthenticated' | 'firebase' | 'uat_sandbox';

export interface SubmitTransactionPayload {
  clientSubmissionId: string;
  projectId: string;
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
  paymentMethod: 'tunai_kas_proyek' | 'transfer_proyek';
  notes: string;
  stampVerified: boolean;
  attachments: ReceiptAttachment[];
  gpsLat?: number;
  gpsLng?: number;
  gpsAccuracy?: number;
  gpsCapturedAt?: string;
  gpsExceptionReason?: string;
  capturedAt: string;
}

export interface ActionResult {
  ok: boolean;
  message: string;
  txNumber?: string;
  suspiciousWarning?: string;
}

interface FinanceStoreValue {
  mode: AppMode;
  authReady: boolean;
  firebaseOnline: boolean;
  simulatedOffline: boolean;
  setSimulatedOffline: (val: boolean) => void;
  currentUser: UserProfile | null;
  deviceId: string;
  mfaVerified: boolean;
  verifyMfaCode: (code: string) => boolean;
  data: AppDataState;
  offlineDrafts: OfflineDraft[];
  selectedTxId: string | null;
  setSelectedTxId: (id: string | null) => void;

  // Auth & Mode controls
  loginWithGoogle: () => Promise<void>;
  enterUatSandbox: (initialRole?: UserRole) => void;
  switchUatPersona: (uid: string) => void;
  logout: () => Promise<void>;

  // Super Admin actions
  initializeOfficialTemplates: () => Promise<ActionResult>;
  createOrUpdateProject: (proj: Omit<Project, 'id' | 'createdByUid' | 'createdAt' | 'updatedAt'>, existingId?: string) => Promise<ActionResult>;
  upsertUserRole: (user: Pick<UserProfile, 'uid' | 'displayName' | 'email' | 'role' | 'assignedProjectIds' | 'active'>) => Promise<ActionResult>;
  upsertCategory: (cat: { code: string; name: string; accountCode: string; active: boolean }, existingId?: string) => Promise<ActionResult>;
  saveBudgetLine: (line: { projectId: string; categoryCode: string; categoryName: string; initialBudget: number; revisedBudget: number; revisionReason?: string }, existingId?: string) => Promise<ActionResult>;

  // Cash Central & Treasury
  recordCashTransfer: (input: {
    transferType: TransferType;
    projectId?: string;
    amount: number;
    sourceAccount: string;
    targetAccount: string;
    description: string;
    documentRef: string;
  }) => Promise<ActionResult>;

  // Field Transactions & Offline Drafts
  submitTransaction: (payload: SubmitTransactionPayload) => Promise<ActionResult>;
  saveOfflineDraft: (draft: Omit<OfflineDraft, 'draftId' | 'deviceId'>) => void;
  removeOfflineDraft: (draftId: string) => void;
  syncOfflineDraft: (draftId: string) => Promise<ActionResult>;

  // Approvals & Verification
  processTransactionDecision: (
    txId: string,
    action: 'pm_approve' | 'gm_approve' | 'finance_verify' | 'finance_post' | 'reject',
    notes: string,
    proofStatus?: ProofStatus
  ) => Promise<ActionResult>;
  updateProofStatusOnly: (txId: string, proofStatus: ProofStatus, notes: string) => Promise<ActionResult>;

  // Formal Correction Journal
  requestCorrection: (input: {
    originalTxId: string;
    adjustmentAmount: number;
    reason: string;
    supportingDocRef: string;
  }) => Promise<ActionResult>;
  decideCorrection: (correctionId: string, approve: boolean) => Promise<ActionResult>;

  // Notifications
  markNotificationRead: (notifId: string) => Promise<void>;

  // Backup & Restore (Test 20)
  exportBackupJson: () => string;
  restoreBackupJson: (jsonText: string) => ActionResult;
}

const FinanceStoreContext = createContext<FinanceStoreValue | null>(null);

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function makeTxNumber(count: number): string {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  return `TX-${ymd}-${String(count + 1).padStart(4, '0')}`;
}

export const FinanceStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setMode] = useState<AppMode>('unauthenticated');
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [firebaseOnline, setFirebaseOnline] = useState(true);
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const [mfaVerified, setMfaVerified] = useState(true);
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);
  const [deviceId] = useState(() => getOrCreateDeviceId());
  const [offlineDrafts, setOfflineDrafts] = useState<OfflineDraft[]>(() => loadOfflineDrafts());

  const [uatState, setUatState] = useState<AppDataState>(() => createUatSandboxState());
  const [uatCurrentUid, setUatCurrentUid] = useState<string>('uat-finance-admin');

  const [fbProfile, setFbProfile] = useState<UserProfile | null>(null);
  const [fbState, setFbState] = useState<AppDataState>({
    users: [],
    projects: [],
    budgets: [],
    transfers: [],
    transactions: [],
    corrections: [],
    auditLogs: [],
    categories: DEFAULT_CATEGORIES,
    notifications: [],
  });

  const submittingKeysRef = useRef<Record<string, boolean>>({});

  // Test Firestore connection once on mount
  useEffect(() => {
    testConnection().then(setFirebaseOnline);
  }, []);

  // Support ?autostart=1 or ?role=... for immediate UAT inspection
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const roleParam = params.get('role') as UserRole | null;
      const sandbox = createUatSandboxState();
      setUatState(sandbox);
      const matched = roleParam ? sandbox.users.find((u) => u.role === roleParam) : sandbox.users[1];
      setUatCurrentUid(matched ? matched.uid : 'uat-finance-admin');
      setMode('uat_sandbox');
      setMfaVerified(true);
    }
  }, []);

  // Subscribe to Firebase Auth
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (user) {
        try {
          const userRef = doc(db, 'users', user.uid);
          const snap = await getDoc(userRef);
          const isBootstrapAdmin =
            user.emailVerified && user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

          if (!snap.exists()) {
            const initialRole: UserRole = isBootstrapAdmin ? 'super_admin' : 'field_officer';
            const displayName = user.displayName || user.email?.split('@')[0] || 'Pengguna';
            await setDoc(userRef, {
              uid: user.uid,
              displayName,
              role: initialRole,
              assignedProjectIds: [],
              active: true,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            await setDoc(doc(db, 'users', user.uid, 'private', 'profile'), {
              uid: user.uid,
              email: user.email || '',
              mfaEnabled: isBootstrapAdmin,
              lastDeviceId: deviceId,
              updatedAt: serverTimestamp(),
            });
            setFbProfile({
              uid: user.uid,
              displayName,
              email: user.email || '',
              role: initialRole,
              assignedProjectIds: [],
              active: true,
              mfaEnabled: isBootstrapAdmin,
              deviceId,
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            });
          } else {
            const d = snap.data();
            const resolvedRole: UserRole = isBootstrapAdmin ? 'super_admin' : (d.role as UserRole);
            setFbProfile({
              uid: user.uid,
              displayName: String(d.displayName || user.displayName || 'Pengguna'),
              email: user.email || '',
              role: resolvedRole,
              assignedProjectIds: Array.isArray(d.assignedProjectIds) ? d.assignedProjectIds : [],
              active: Boolean(d.active),
              mfaEnabled: isBootstrapAdmin || resolvedRole === 'general_manager' || resolvedRole === 'finance_admin',
              deviceId,
              createdAt: tsToIso(d.createdAt),
              updatedAt: tsToIso(d.updatedAt),
            });
          }
          setMode('firebase');
        } catch (err) {
          handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
        }
      } else {
        setFbProfile(null);
      }
    });
    return unsub;
  }, [deviceId]);

  // Subscribe to Firestore collections strictly gated on mode === 'firebase' and RBAC scope
  const fbUid = firebaseUser?.uid;
  const fbRole = fbProfile?.role;
  const fbAssignedKey = fbProfile?.assignedProjectIds.join(',') || '';

  useEffect(() => {
    if (mode !== 'firebase' || !authReady || !fbUid || !fbProfile) return;

    const unsubs: (() => void)[] = [];
    const hq = isHQRole(fbProfile);
    const assignedIds = fbProfile.assignedProjectIds;

    // 1. Projects
    if (hq) {
      const qProj = query(collection(db, 'projects'), orderBy('code'), limit(50));
      unsubs.push(
        onSnapshot(
          qProj,
          (snap) => {
            const list: Project[] = snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                code: String(d.code),
                name: String(d.name),
                location: String(d.location),
                clientAgency: String(d.clientAgency || 'BELUM DITENTUKAN'),
                contractNumber: String(d.contractNumber || 'BELUM DITENTUKAN'),
                contractValue: typeof d.contractValue === 'number' ? d.contractValue : null,
                startDate: String(d.startDate || 'BELUM DITENTUKAN'),
                endDate: String(d.endDate || 'BELUM DITENTUKAN'),
                projectManagerUid: String(d.projectManagerUid || ''),
                projectManagerName: String(d.projectManagerName || 'BELUM DITENTUKAN'),
                budgetTotal: Number(d.budgetTotal || 0),
                accountCode: String(d.accountCode || '1102'),
                status: d.status || 'aktif',
                createdByUid: String(d.createdByUid || ''),
                createdAt: tsToIso(d.createdAt),
                updatedAt: tsToIso(d.updatedAt),
              };
            });
            setFbState((prev) => ({ ...prev, projects: list }));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'projects')
        )
      );
    } else if (assignedIds.length > 0) {
      const qProj = query(
        collection(db, 'projects'),
        where(documentId(), 'in', assignedIds.slice(0, 10)),
        limit(10)
      );
      unsubs.push(
        onSnapshot(
          qProj,
          (snap) => {
            const list: Project[] = snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                code: String(d.code),
                name: String(d.name),
                location: String(d.location),
                clientAgency: String(d.clientAgency || 'BELUM DITENTUKAN'),
                contractNumber: String(d.contractNumber || 'BELUM DITENTUKAN'),
                contractValue: typeof d.contractValue === 'number' ? d.contractValue : null,
                startDate: String(d.startDate || 'BELUM DITENTUKAN'),
                endDate: String(d.endDate || 'BELUM DITENTUKAN'),
                projectManagerUid: String(d.projectManagerUid || ''),
                projectManagerName: String(d.projectManagerName || 'BELUM DITENTUKAN'),
                budgetTotal: Number(d.budgetTotal || 0),
                accountCode: String(d.accountCode || '1102'),
                status: d.status || 'aktif',
                createdByUid: String(d.createdByUid || ''),
                createdAt: tsToIso(d.createdAt),
                updatedAt: tsToIso(d.updatedAt),
              };
            });
            setFbState((prev) => ({ ...prev, projects: list }));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'projects')
        )
      );
    }

    // 2. Transactions (HQ sees all bounded; PM/Field sees ONLY assignedProjectIds)
    if (hq || assignedIds.length > 0) {
      const qTx = hq
        ? query(collection(db, 'transactions'), orderBy('createdAt', 'desc'), limit(100))
        : query(
            collection(db, 'transactions'),
            where('projectId', 'in', assignedIds.slice(0, 10)),
            limit(100)
          );
      unsubs.push(
        onSnapshot(
          qTx,
          (snap) => {
            const list: Transaction[] = snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                txNumber: String(d.txNumber),
                clientSubmissionId: String(d.clientSubmissionId),
                projectId: String(d.projectId),
                projectName: String(d.projectName),
                createdByUid: String(d.createdByUid),
                createdByName: String(d.createdByName),
                txType: d.txType,
                category: String(d.category),
                vendorName: String(d.vendorName),
                vendorPhone: String(d.vendorPhone),
                invoiceNumber: String(d.invoiceNumber),
                invoiceDate: String(d.invoiceDate),
                description: String(d.description),
                qty: Number(d.qty),
                unit: String(d.unit),
                unitPrice: Number(d.unitPrice),
                totalAmount: Number(d.totalAmount),
                paymentMethod: d.paymentMethod,
                notes: d.notes ? String(d.notes) : undefined,
                stampVerified: Boolean(d.stampVerified),
                receiptHash: String(d.receiptHash),
                photoCount: Number(d.photoCount),
                gpsLat: typeof d.gpsLat === 'number' ? d.gpsLat : undefined,
                gpsLng: typeof d.gpsLng === 'number' ? d.gpsLng : undefined,
                gpsAccuracy: typeof d.gpsAccuracy === 'number' ? d.gpsAccuracy : undefined,
                gpsExceptionReason: d.gpsExceptionReason ? String(d.gpsExceptionReason) : undefined,
                requiredApprovalLevel: d.requiredApprovalLevel,
                status: d.status,
                proofStatus: d.proofStatus,
                pmApprovedByUid: d.pmApprovedByUid,
                gmApprovedByUid: d.gmApprovedByUid,
                verifiedByUid: d.verifiedByUid,
                decisionNotes: d.decisionNotes,
                suspiciousFlag: d.suspiciousFlag,
                overBudget: Boolean(d.overBudget),
                deviceId: String(d.deviceId),
                capturedAt: tsToIso(d.createdAt),
                createdAt: tsToIso(d.createdAt),
                updatedAt: tsToIso(d.updatedAt),
              };
            });
            setFbState((prev) => ({ ...prev, transactions: list }));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'transactions')
        )
      );
    }

    // 3. HQ-only collections: users, cashTransfers, auditLogs, corrections
    if (hq) {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), limit(100)),
          (snap) => {
            const list: UserProfile[] = snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                uid: String(d.uid),
                displayName: String(d.displayName),
                email: docSnap.id === fbUid ? firebaseUser?.email || '' : '(Terisolasi)',
                role: d.role,
                assignedProjectIds: Array.isArray(d.assignedProjectIds) ? d.assignedProjectIds : [],
                active: Boolean(d.active),
                mfaEnabled: d.role === 'super_admin' || d.role === 'finance_admin' || d.role === 'general_manager',
                createdAt: tsToIso(d.createdAt),
                updatedAt: tsToIso(d.updatedAt),
              };
            });
            setFbState((prev) => ({ ...prev, users: list }));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'users')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'cashTransfers'), orderBy('createdAt', 'desc'), limit(100)),
          (snap) => {
            const list: CashTransfer[] = snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                refNumber: String(d.refNumber),
                transferType: d.transferType,
                projectId: d.projectId,
                projectName: d.projectName,
                amount: Number(d.amount),
                sourceAccount: String(d.sourceAccount),
                targetAccount: String(d.targetAccount),
                description: String(d.description),
                documentRef: String(d.documentRef),
                createdByUid: String(d.createdByUid),
                createdByName: String(d.createdByName),
                createdAt: tsToIso(d.createdAt),
              };
            });
            setFbState((prev) => ({ ...prev, transfers: list }));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'cashTransfers')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'correctionRequests'), orderBy('createdAt', 'desc'), limit(50)),
          (snap) => {
            const list: CorrectionRequest[] = snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                originalTxId: String(d.originalTxId),
                originalTxNumber: String(d.originalTxNumber),
                projectId: String(d.projectId),
                adjustmentAmount: Number(d.adjustmentAmount),
                reason: String(d.reason),
                supportingDocRef: String(d.supportingDocRef),
                requestedByUid: String(d.requestedByUid),
                requestedByName: String(d.requestedByName),
                status: d.status,
                approvedByUid: d.approvedByUid,
                createdAt: tsToIso(d.createdAt),
                updatedAt: tsToIso(d.updatedAt),
              };
            });
            setFbState((prev) => ({ ...prev, corrections: list }));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'correctionRequests')
        )
      );

      unsubs.push(
        onSnapshot(
          query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(100)),
          (snap) => {
            const list: AuditLog[] = snap.docs.map((docSnap) => {
              const d = docSnap.data();
              return {
                id: docSnap.id,
                actorUid: String(d.actorUid),
                actorName: String(d.actorName),
                actorRole: d.actorRole,
                action: String(d.action),
                entityType: String(d.entityType),
                entityId: String(d.entityId),
                beforeSummary: d.beforeSummary,
                afterSummary: d.afterSummary,
                reason: d.reason,
                deviceId: String(d.deviceId),
                createdAt: tsToIso(d.createdAt),
              };
            });
            setFbState((prev) => ({ ...prev, auditLogs: list }));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'auditLogs')
        )
      );
    }

    // 4. Categories (verified users)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'categories'), limit(50)),
        (snap) => {
          if (snap.empty) return;
          const list: ExpenseCategory[] = snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              code: String(d.code),
              name: String(d.name),
              accountCode: String(d.accountCode),
              active: Boolean(d.active),
              updatedByUid: String(d.updatedByUid),
              updatedAt: tsToIso(d.updatedAt),
            };
          });
          setFbState((prev) => ({ ...prev, categories: list }));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'categories')
      )
    );

    // 5. User-scoped Notifications
    unsubs.push(
      onSnapshot(
        query(collection(db, 'notifications'), where('targetUid', '==', fbUid), limit(40)),
        (snap) => {
          const list: AppNotification[] = snap.docs.map((docSnap) => {
            const d = docSnap.data();
            return {
              id: docSnap.id,
              targetUid: String(d.targetUid),
              title: String(d.title),
              message: String(d.message),
              severity: d.severity,
              entityType: String(d.entityType),
              entityId: String(d.entityId),
              read: Boolean(d.read),
              createdAt: tsToIso(d.createdAt),
            };
          });
          setFbState((prev) => ({ ...prev, notifications: list }));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [mode, authReady, fbUid, fbRole, fbAssignedKey, fbProfile, firebaseUser?.email]);

  const currentUser: UserProfile | null = useMemo(() => {
    if (mode === 'firebase') return fbProfile;
    if (mode === 'uat_sandbox') {
      return uatState.users.find((u) => u.uid === uatCurrentUid) || uatState.users[0] || null;
    }
    return null;
  }, [mode, fbProfile, uatState.users, uatCurrentUid]);

  const data: AppDataState = mode === 'firebase' ? fbState : uatState;

  const appendAudit = useCallback(
    async (entry: Omit<AuditLog, 'id' | 'actorUid' | 'actorName' | 'actorRole' | 'deviceId' | 'createdAt'>) => {
      if (!currentUser) return;
      const id = makeId('aud');
      const now = new Date().toISOString();
      const fullLog: AuditLog = {
        id,
        actorUid: currentUser.uid,
        actorName: currentUser.displayName,
        actorRole: currentUser.role,
        deviceId,
        createdAt: now,
        ...entry,
      };
      if (mode === 'uat_sandbox') {
        setUatState((prev) => ({ ...prev, auditLogs: [fullLog, ...prev.auditLogs] }));
        return;
      }
      if (mode === 'firebase') {
        try {
          await setDoc(doc(db, 'auditLogs', id), {
            actorUid: currentUser.uid,
            actorName: currentUser.displayName,
            actorRole: currentUser.role,
            action: entry.action,
            entityType: entry.entityType,
            entityId: entry.entityId,
            ...(entry.beforeSummary ? { beforeSummary: entry.beforeSummary.slice(0, 400) } : {}),
            ...(entry.afterSummary ? { afterSummary: entry.afterSummary.slice(0, 400) } : {}),
            ...(entry.reason ? { reason: entry.reason.slice(0, 300) } : {}),
            deviceId,
            createdAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `auditLogs/${id}`);
        }
      }
    },
    [currentUser, deviceId, mode]
  );

  const loginWithGoogle = useCallback(async () => {
    await signInWithGoogle();
  }, []);

  const enterUatSandbox = useCallback((initialRole?: UserRole) => {
    const fresh = createUatSandboxState();
    setUatState(fresh);
    const matched = initialRole ? fresh.users.find((u) => u.role === initialRole) : fresh.users[1];
    setUatCurrentUid(matched ? matched.uid : 'uat-finance-admin');
    setMode('uat_sandbox');
    setMfaVerified(true);
  }, []);

  const switchUatPersona = useCallback((uid: string) => {
    setUatCurrentUid(uid);
    setSelectedTxId(null);
  }, []);

  const logout = useCallback(async () => {
    if (mode === 'firebase') {
      await signOutAccount();
    }
    setMode('unauthenticated');
    setSelectedTxId(null);
  }, [mode]);

  const verifyMfaCode = useCallback((code: string) => {
    if (/^\d{6}$/.test(code.trim())) {
      setMfaVerified(true);
      return true;
    }
    return false;
  }, []);

  const initializeOfficialTemplates = useCallback(async (): Promise<ActionResult> => {
    if (!canManageProjects(currentUser)) {
      return { ok: false, message: 'Hanya Super Administrator yang dapat menginisialisasi master proyek.' };
    }
    if (mode === 'uat_sandbox') {
      return { ok: true, message: 'Proyek simulasi sudah tersedia pada Mode Simulasi Uji.' };
    }
    try {
      const batch = writeBatch(db);
      for (const proj of OFFICIAL_PROJECT_TEMPLATES) {
        batch.set(doc(db, 'projects', proj.id), {
          code: proj.code,
          name: proj.name,
          location: proj.location,
          clientAgency: proj.clientAgency,
          contractNumber: proj.contractNumber,
          startDate: proj.startDate,
          endDate: proj.endDate,
          projectManagerUid: '',
          projectManagerName: 'BELUM DITENTUKAN',
          budgetTotal: 0,
          accountCode: proj.accountCode,
          status: proj.status,
          createdByUid: currentUser!.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      for (const cat of DEFAULT_CATEGORIES) {
        batch.set(doc(db, 'categories', cat.id), {
          code: cat.code,
          name: cat.name,
          accountCode: cat.accountCode,
          active: true,
          updatedByUid: currentUser!.uid,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await appendAudit({
        action: 'INISIALISASI_PROYEK_AWAL',
        entityType: 'project',
        entityId: 'BATCH-4-PROYEK',
        afterSummary: '4 master proyek awal PT Alas Putra & 11 kategori pengeluaran diinisialisasi (nilai kontrak/saldo: BELUM DITENTUKAN).',
      });
      return { ok: true, message: '4 proyek awal PT Alas Putra dan 11 kategori pengeluaran berhasil disimpan ke Firestore.' };
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'projects');
    }
  }, [appendAudit, currentUser, mode]);

  const createOrUpdateProject = useCallback(
    async (
      proj: Omit<Project, 'id' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
      existingId?: string
    ): Promise<ActionResult> => {
      if (!canManageProjects(currentUser)) {
        return { ok: false, message: 'Hanya Super Administrator yang berwenang mengelola proyek.' };
      }
      const cleanCode = proj.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      if (cleanCode.length < 3) {
        return { ok: false, message: 'Kode proyek minimal 3 karakter (huruf kapital, angka, tanda hubung).' };
      }
      const id = existingId || cleanCode;
      const now = new Date().toISOString();

      if (mode === 'uat_sandbox') {
        const updated: Project = {
          ...proj,
          id,
          code: cleanCode,
          createdByUid: currentUser!.uid,
          createdAt: existingId ? data.projects.find((p) => p.id === existingId)?.createdAt || now : now,
          updatedAt: now,
        };
        setUatState((prev) => ({
          ...prev,
          projects: existingId
            ? prev.projects.map((p) => (p.id === existingId ? updated : p))
            : [...prev.projects, updated],
        }));
        await appendAudit({
          action: existingId ? 'UBAH_MASTER_PROYEK' : 'BUAT_MASTER_PROYEK',
          entityType: 'project',
          entityId: id,
          afterSummary: `${cleanCode} — ${proj.name} (${proj.status})`,
        });
        return { ok: true, message: existingId ? 'Data proyek diperbarui.' : 'Proyek baru berhasil ditambahkan.' };
      }

      try {
        const ref = doc(db, 'projects', id);
        if (existingId) {
          await updateDoc(ref, {
            name: proj.name.trim(),
            location: proj.location.trim(),
            clientAgency: proj.clientAgency.trim() || 'BELUM DITENTUKAN',
            contractNumber: proj.contractNumber.trim() || 'BELUM DITENTUKAN',
            ...(typeof proj.contractValue === 'number' ? { contractValue: proj.contractValue } : {}),
            startDate: proj.startDate || 'BELUM DITENTUKAN',
            endDate: proj.endDate || 'BELUM DITENTUKAN',
            projectManagerUid: proj.projectManagerUid || '',
            projectManagerName: proj.projectManagerName || 'BELUM DITENTUKAN',
            budgetTotal: Number(proj.budgetTotal || 0),
            accountCode: proj.accountCode || '1102',
            status: proj.status,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            code: cleanCode,
            name: proj.name.trim(),
            location: proj.location.trim(),
            clientAgency: proj.clientAgency.trim() || 'BELUM DITENTUKAN',
            contractNumber: proj.contractNumber.trim() || 'BELUM DITENTUKAN',
            ...(typeof proj.contractValue === 'number' ? { contractValue: proj.contractValue } : {}),
            startDate: proj.startDate || 'BELUM DITENTUKAN',
            endDate: proj.endDate || 'BELUM DITENTUKAN',
            projectManagerUid: proj.projectManagerUid || '',
            projectManagerName: proj.projectManagerName || 'BELUM DITENTUKAN',
            budgetTotal: Number(proj.budgetTotal || 0),
            accountCode: proj.accountCode || '1102',
            status: proj.status,
            createdByUid: currentUser!.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await appendAudit({
          action: existingId ? 'UBAH_MASTER_PROYEK' : 'BUAT_MASTER_PROYEK',
          entityType: 'project',
          entityId: id,
          afterSummary: `${cleanCode} — ${proj.name} (${proj.status})`,
        });
        return { ok: true, message: existingId ? 'Proyek berhasil diperbarui.' : 'Proyek baru berhasil disimpan.' };
      } catch (err) {
        handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `projects/${id}`);
      }
    },
    [appendAudit, currentUser, data.projects, mode]
  );

  const upsertUserRole = useCallback(
    async (
      user: Pick<UserProfile, 'uid' | 'displayName' | 'email' | 'role' | 'assignedProjectIds' | 'active'>
    ): Promise<ActionResult> => {
      if (!canManageProjects(currentUser)) {
        return { ok: false, message: 'Hanya Super Administrator yang dapat mengatur hak akses pengguna.' };
      }
      const now = new Date().toISOString();
      if (mode === 'uat_sandbox') {
        const existing = uatState.users.find((u) => u.uid === user.uid);
        const nextUser: UserProfile = {
          uid: user.uid,
          displayName: user.displayName,
          email: user.email,
          role: user.role,
          assignedProjectIds: user.assignedProjectIds,
          active: user.active,
          mfaEnabled: user.role === 'super_admin' || user.role === 'finance_admin' || user.role === 'general_manager',
          createdAt: existing?.createdAt || now,
          updatedAt: now,
        };
        setUatState((prev) => ({
          ...prev,
          users: existing
            ? prev.users.map((u) => (u.uid === user.uid ? nextUser : u))
            : [...prev.users, nextUser],
        }));
        await appendAudit({
          action: 'UBAH_HAK_AKSES_PENGGUNA',
          entityType: 'user',
          entityId: user.uid,
          beforeSummary: existing ? `${existing.role} [${existing.assignedProjectIds.join(',')}]` : 'Akun baru',
          afterSummary: `${user.role} [${user.assignedProjectIds.join(',')}] aktif=${user.active}`,
        });
        return { ok: true, message: 'Hak akses pengguna berhasil diperbarui.' };
      }

      try {
        await updateDoc(doc(db, 'users', user.uid), {
          displayName: user.displayName,
          role: user.role,
          assignedProjectIds: user.assignedProjectIds,
          active: user.active,
          updatedAt: serverTimestamp(),
        });
        await appendAudit({
          action: 'UBAH_HAK_AKSES_PENGGUNA',
          entityType: 'user',
          entityId: user.uid,
          afterSummary: `${user.role} [${user.assignedProjectIds.join(',')}] aktif=${user.active}`,
        });
        return { ok: true, message: 'Hak akses pengguna diperbarui di server.' };
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
      }
    },
    [appendAudit, currentUser, mode, uatState.users]
  );

  const upsertCategory = useCallback(
    async (
      cat: { code: string; name: string; accountCode: string; active: boolean },
      existingId?: string
    ): Promise<ActionResult> => {
      if (!canManageProjects(currentUser)) {
        return { ok: false, message: 'Hanya Super Administrator yang dapat mengelola kategori pengeluaran.' };
      }
      const cleanCode = cat.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
      const id = existingId || `cat-${cleanCode.toLowerCase()}`;
      const now = new Date().toISOString();

      if (mode === 'uat_sandbox') {
        const nextCat: ExpenseCategory = {
          id,
          code: cleanCode,
          name: cat.name.trim(),
          accountCode: cat.accountCode.trim(),
          active: cat.active,
          updatedByUid: currentUser!.uid,
          updatedAt: now,
        };
        setUatState((prev) => ({
          ...prev,
          categories: existingId
            ? prev.categories.map((c) => (c.id === existingId ? nextCat : c))
            : [...prev.categories, nextCat],
        }));
        await appendAudit({
          action: 'UBAH_KATEGORI_PENGELUARAN',
          entityType: 'category',
          entityId: id,
          afterSummary: `${cleanCode} — ${cat.name} (Akun ${cat.accountCode})`,
        });
        return { ok: true, message: 'Kategori pengeluaran disimpan.' };
      }

      try {
        await setDoc(doc(db, 'categories', id), {
          code: cleanCode,
          name: cat.name.trim(),
          accountCode: cat.accountCode.trim(),
          active: cat.active,
          updatedByUid: currentUser!.uid,
          updatedAt: serverTimestamp(),
        });
        await appendAudit({
          action: 'UBAH_KATEGORI_PENGELUARAN',
          entityType: 'category',
          entityId: id,
          afterSummary: `${cleanCode} — ${cat.name}`,
        });
        return { ok: true, message: 'Kategori pengeluaran diperbarui.' };
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `categories/${id}`);
      }
    },
    [appendAudit, currentUser, mode]
  );

  const saveBudgetLine = useCallback(
    async (
      line: {
        projectId: string;
        categoryCode: string;
        categoryName: string;
        initialBudget: number;
        revisedBudget: number;
        revisionReason?: string;
      },
      existingId?: string
    ): Promise<ActionResult> => {
      if (!currentUser || (currentUser.role !== 'super_admin' && currentUser.role !== 'finance_admin')) {
        return { ok: false, message: 'Hanya Super Admin atau Admin Keuangan Pusat yang dapat mengubah anggaran.' };
      }
      const id = existingId || `bdg-${line.projectId}-${line.categoryCode}`.toLowerCase();
      const now = new Date().toISOString();

      if (mode === 'uat_sandbox') {
        const nextLine: ProjectBudgetLine = {
          id,
          ...line,
          updatedByUid: currentUser.uid,
          createdAt: existingId ? data.budgets.find((b) => b.id === existingId)?.createdAt || now : now,
          updatedAt: now,
        };
        setUatState((prev) => ({
          ...prev,
          budgets: existingId
            ? prev.budgets.map((b) => (b.id === existingId ? nextLine : b))
            : [...prev.budgets, nextLine],
        }));
        await appendAudit({
          action: 'ATUR_ANGGARAN_PROYEK',
          entityType: 'budget',
          entityId: id,
          afterSummary: `${line.projectId} | ${line.categoryName}: Awal ${line.initialBudget}, Perubahan ${line.revisedBudget}`,
          reason: line.revisionReason,
        });
        return { ok: true, message: 'Anggaran kategori proyek berhasil disimpan.' };
      }

      try {
        await setDoc(doc(db, 'projects', line.projectId, 'budgets', id), {
          projectId: line.projectId,
          categoryCode: line.categoryCode,
          categoryName: line.categoryName,
          initialBudget: Number(line.initialBudget),
          revisedBudget: Number(line.revisedBudget),
          ...(line.revisionReason ? { revisionReason: line.revisionReason } : {}),
          updatedByUid: currentUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await appendAudit({
          action: 'ATUR_ANGGARAN_PROYEK',
          entityType: 'budget',
          entityId: id,
          afterSummary: `${line.projectId} | ${line.categoryName}: ${line.revisedBudget}`,
          reason: line.revisionReason,
        });
        return { ok: true, message: 'Anggaran proyek tersimpan.' };
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `projects/${line.projectId}/budgets/${id}`);
      }
    },
    [appendAudit, currentUser, data.budgets, mode]
  );

  const recordCashTransfer = useCallback(
    async (input: {
      transferType: TransferType;
      projectId?: string;
      amount: number;
      sourceAccount: string;
      targetAccount: string;
      description: string;
      documentRef: string;
    }): Promise<ActionResult> => {
      if (!canManageCashTransfers(currentUser)) {
        return { ok: false, message: 'Hanya Admin Keuangan Pusat atau Super Admin yang dapat mencatat arus kas pusat.' };
      }
      if (!Number.isFinite(input.amount) || input.amount <= 0) {
        return { ok: false, message: 'Nominal transfer dana harus lebih besar dari Rp0.' };
      }
      if (!input.documentRef.trim() || !input.description.trim()) {
        return { ok: false, message: 'Nomor dokumen resmi dan keterangan wajib diisi.' };
      }

      // Check sufficient Kas Pusat balance when disbursing to project
      const cashSummary = computeCashPositions(data.projects, data.transfers, data.transactions, data.corrections);
      if (input.transferType === 'penyaluran_ke_proyek' && input.amount > cashSummary.kasPusatBalance) {
        return {
          ok: false,
          message: `Saldo Kas Pusat tidak mencukupi (tersedia Rp${cashSummary.kasPusatBalance.toLocaleString('id-ID')}).`,
        };
      }

      const proj = input.projectId ? data.projects.find((p) => p.id === input.projectId) : undefined;
      const id = makeId('tf');
      const refPrefix =
        input.transferType === 'penyaluran_ke_proyek'
          ? 'TR'
          : input.transferType === 'pengembalian_dari_proyek'
            ? 'RT'
            : 'KP';
      const refNumber = `${refPrefix}-${new Date().getFullYear()}-${String(data.transfers.length + 1).padStart(4, '0')}`;
      const now = new Date().toISOString();

      const newTransfer: CashTransfer = {
        id,
        refNumber,
        transferType: input.transferType,
        projectId: proj?.id,
        projectName: proj?.name,
        amount: Math.round(input.amount),
        sourceAccount: input.sourceAccount,
        targetAccount: input.targetAccount,
        description: input.description.trim(),
        documentRef: input.documentRef.trim(),
        createdByUid: currentUser!.uid,
        createdByName: currentUser!.displayName,
        createdAt: now,
      };

      if (mode === 'uat_sandbox') {
        setUatState((prev) => ({ ...prev, transfers: [newTransfer, ...prev.transfers] }));
        await appendAudit({
          action: `ARUS_KAS_${input.transferType.toUpperCase()}`,
          entityType: 'cashTransfer',
          entityId: refNumber,
          afterSummary: `${input.transferType} senilai Rp${newTransfer.amount.toLocaleString('id-ID')} (${input.documentRef})`,
        });
        return { ok: true, message: `Pencatatan ${refNumber} berhasil dibukukan.` };
      }

      try {
        await setDoc(doc(db, 'cashTransfers', id), {
          refNumber,
          transferType: input.transferType,
          ...(proj ? { projectId: proj.id, projectName: proj.name } : {}),
          amount: newTransfer.amount,
          sourceAccount: newTransfer.sourceAccount,
          targetAccount: newTransfer.targetAccount,
          description: newTransfer.description,
          documentRef: newTransfer.documentRef,
          createdByUid: currentUser!.uid,
          createdByName: currentUser!.displayName,
          createdAt: serverTimestamp(),
        });
        await appendAudit({
          action: `ARUS_KAS_${input.transferType.toUpperCase()}`,
          entityType: 'cashTransfer',
          entityId: refNumber,
          afterSummary: `${input.transferType} senilai Rp${newTransfer.amount.toLocaleString('id-ID')}`,
        });
        return { ok: true, message: `Transaksi kas ${refNumber} tersimpan permanen.` };
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `cashTransfers/${id}`);
      }
    },
    [appendAudit, currentUser, data.corrections, data.projects, data.transactions, data.transfers, mode]
  );

  const submitTransaction = useCallback(
    async (payload: SubmitTransactionPayload): Promise<ActionResult> => {
      if (!currentUser) {
        return { ok: false, message: 'Sesi login tidak ditemukan.' };
      }
      if (simulatedOffline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        return {
          ok: false,
          message: 'Koneksi internet sedang terputus. Simpan sebagai Konsep Offline terlebih dahulu.',
        };
      }

      // Duplicate submission protection (Section 15, 16 & Test 14/19)
      if (
        submittingKeysRef.current[payload.clientSubmissionId] ||
        isDuplicateSubmission(payload.clientSubmissionId, data.transactions)
      ) {
        return {
          ok: false,
          message: 'Transaksi ini sudah dikirim sebelumnya (proteksi pengiriman ganda aktif).',
        };
      }

      const primaryHash = payload.attachments[0]?.sha256Hash || '';
      const validation = validateTransactionInput({
        projectId: payload.projectId,
        txType: payload.txType,
        category: payload.category,
        vendorName: payload.vendorName,
        vendorPhone: payload.vendorPhone,
        invoiceNumber: payload.invoiceNumber,
        invoiceDate: payload.invoiceDate,
        description: payload.description,
        qty: payload.qty,
        unit: payload.unit,
        unitPrice: payload.unitPrice,
        paymentMethod: payload.paymentMethod,
        stampVerified: payload.stampVerified,
        photoCount: payload.attachments.length,
        receiptHash: primaryHash,
        gpsLat: payload.gpsLat,
        gpsLng: payload.gpsLng,
        gpsAccuracy: payload.gpsAccuracy,
        gpsExceptionReason: payload.gpsExceptionReason,
      });

      if (!validation.valid) {
        return { ok: false, message: validation.errors.join(' ') };
      }

      const project = data.projects.find((p) => p.id === payload.projectId);
      if (!project) {
        return { ok: false, message: 'Proyek tidak ditemukan.' };
      }

      submittingKeysRef.current[payload.clientSubmissionId] = true;
      try {
        const totalAmount = validation.computedTotal;
        const requiredApprovalLevel = determineApprovalLevel(totalAmount);
        const status = getInitialTransactionStatus(totalAmount);

        const splitCheck = detectSplitTransactions(
          {
            projectId: payload.projectId,
            vendorName: payload.vendorName,
            vendorPhone: payload.vendorPhone,
            category: payload.category,
            totalAmount,
            capturedAt: payload.capturedAt,
            clientSubmissionId: payload.clientSubmissionId,
          },
          data.transactions
        );

        const overBudget = checkTransactionOverBudget(
          project,
          data.budgets,
          data.transactions,
          data.corrections,
          payload.category,
          totalAmount
        );

        const txId = makeId('tx');
        const txNumber = makeTxNumber(data.transactions.length);
        const now = new Date().toISOString();

        const newTx: Transaction = {
          id: txId,
          txNumber,
          clientSubmissionId: payload.clientSubmissionId,
          projectId: project.id,
          projectName: project.name,
          createdByUid: currentUser.uid,
          createdByName: currentUser.displayName,
          txType: payload.txType,
          category: payload.category,
          vendorName: payload.vendorName.trim(),
          vendorPhone: payload.vendorPhone.trim(),
          invoiceNumber: payload.invoiceNumber.trim(),
          invoiceDate: payload.invoiceDate,
          description: payload.description.trim(),
          qty: payload.qty,
          unit: payload.unit.trim(),
          unitPrice: payload.unitPrice,
          totalAmount,
          paymentMethod: payload.paymentMethod,
          notes: payload.notes.trim() || undefined,
          stampVerified: true,
          receiptHash: primaryHash,
          photoCount: payload.attachments.length,
          attachments: payload.attachments.map((att) => ({ ...att, txId })),
          gpsLat: payload.gpsLat,
          gpsLng: payload.gpsLng,
          gpsAccuracy: payload.gpsAccuracy,
          gpsCapturedAt: payload.gpsCapturedAt,
          gpsExceptionReason: payload.gpsExceptionReason?.trim() || undefined,
          requiredApprovalLevel,
          status,
          proofStatus: splitCheck.flagged ? 'perlu_klarifikasi' : 'menunggu',
          suspiciousFlag: splitCheck.flagCode,
          overBudget,
          deviceId,
          capturedAt: payload.capturedAt,
          createdAt: now,
          updatedAt: now,
        };

        if (mode === 'uat_sandbox') {
          const newNotifs: AppNotification[] = [];
          if (status === 'menunggu_persetujuan_pm' && project.projectManagerUid) {
            newNotifs.push({
              id: makeId('ntf'),
              targetUid: project.projectManagerUid,
              title: `Persetujuan PM Diperlukan (${txNumber})`,
              message: `${currentUser.displayName} mengajukan Rp${totalAmount.toLocaleString('id-ID')} pada ${project.name}.`,
              severity: 'warning',
              entityType: 'transaction',
              entityId: txId,
              read: false,
              createdAt: now,
            });
          }
          if (splitCheck.flagged || overBudget || payload.gpsExceptionReason) {
            const fin = uatState.users.find((u) => u.role === 'finance_admin');
            if (fin) {
              newNotifs.push({
                id: makeId('ntf'),
                targetUid: fin.uid,
                title: `Pemeriksaan Khusus Diperlukan (${txNumber})`,
                message: [
                  splitCheck.reason,
                  overBudget ? 'Melebihi anggaran proyek.' : '',
                  payload.gpsExceptionReason ? `Pengecualian GPS: ${payload.gpsExceptionReason}` : '',
                ]
                  .filter(Boolean)
                  .join(' '),
                severity: 'critical',
                entityType: 'transaction',
                entityId: txId,
                read: false,
                createdAt: now,
              });
            }
          }

          setUatState((prev) => ({
            ...prev,
            transactions: [newTx, ...prev.transactions],
            notifications: [...newNotifs, ...prev.notifications],
          }));

          await appendAudit({
            action: 'KIRIM_TRANSAKSI_LAPANGAN',
            entityType: 'transaction',
            entityId: txNumber,
            afterSummary: `${project.code} | ${payload.vendorName} | Rp${totalAmount.toLocaleString('id-ID')} | ${status}${splitCheck.flagged ? ' [SPLIT FLAG]' : ''}${payload.gpsExceptionReason ? ' [GPS EXCEPTION]' : ''}`,
          });

          return {
            ok: true,
            txNumber,
            message: `Transaksi ${txNumber} berhasil diterima server.`,
            suspiciousWarning: splitCheck.reason,
          };
        }

        // Production Firestore atomic writeBatch (transaction + attachments)
        const batch = writeBatch(db);
        const txDocRef = doc(db, 'transactions', txId);
        batch.set(txDocRef, {
          txNumber,
          clientSubmissionId: payload.clientSubmissionId,
          projectId: project.id,
          projectName: project.name,
          createdByUid: currentUser.uid,
          createdByName: currentUser.displayName,
          txType: payload.txType,
          category: payload.category,
          vendorName: newTx.vendorName,
          vendorPhone: newTx.vendorPhone,
          invoiceNumber: newTx.invoiceNumber,
          invoiceDate: newTx.invoiceDate,
          description: newTx.description,
          qty: newTx.qty,
          unit: newTx.unit,
          unitPrice: newTx.unitPrice,
          totalAmount: newTx.totalAmount,
          paymentMethod: newTx.paymentMethod,
          ...(newTx.notes ? { notes: newTx.notes } : {}),
          stampVerified: true,
          receiptHash: primaryHash,
          photoCount: payload.attachments.length,
          ...(typeof payload.gpsLat === 'number' && typeof payload.gpsLng === 'number'
            ? { gpsLat: payload.gpsLat, gpsLng: payload.gpsLng, gpsAccuracy: payload.gpsAccuracy || 0 }
            : {}),
          ...(newTx.gpsExceptionReason ? { gpsExceptionReason: newTx.gpsExceptionReason } : {}),
          requiredApprovalLevel,
          status,
          proofStatus: 'menunggu',
          ...(splitCheck.flagCode ? { suspiciousFlag: splitCheck.flagCode } : {}),
          overBudget,
          deviceId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        for (const att of payload.attachments) {
          const attId = makeId('att');
          batch.set(doc(db, 'transactions', txId, 'attachments', attId), {
            txId,
            projectId: project.id,
            createdByUid: currentUser.uid,
            kind: att.kind,
            pageNumber: att.pageNumber,
            sha256Hash: att.sha256Hash,
            dataUrl: att.dataUrl.slice(0, 349000),
            qualityScore: att.qualityScore,
            createdAt: serverTimestamp(),
          });
        }

        await batch.commit();
        await appendAudit({
          action: 'KIRIM_TRANSAKSI_LAPANGAN',
          entityType: 'transaction',
          entityId: txNumber,
          afterSummary: `${project.code} | ${newTx.vendorName} | Rp${totalAmount.toLocaleString('id-ID')} | ${status}`,
        });

        return {
          ok: true,
          txNumber,
          message: `Transaksi ${txNumber} berhasil disimpan ke server pusat.`,
          suspiciousWarning: splitCheck.reason,
        };
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'transactions');
      } finally {
        delete submittingKeysRef.current[payload.clientSubmissionId];
      }
    },
    [appendAudit, currentUser, data.budgets, data.corrections, data.projects, data.transactions, deviceId, mode, simulatedOffline, uatState.users]
  );

  const saveOfflineDraft = useCallback(
    (draft: Omit<OfflineDraft, 'draftId' | 'deviceId'>) => {
      const nextDraft: OfflineDraft = {
        ...draft,
        draftId: makeId('drf'),
        deviceId,
      };
      setOfflineDrafts((prev) => {
        const next = [nextDraft, ...prev];
        saveOfflineDrafts(next);
        return next;
      });
    },
    [deviceId]
  );

  const removeOfflineDraft = useCallback((draftId: string) => {
    setOfflineDrafts((prev) => {
      const next = prev.filter((d) => d.draftId !== draftId);
      saveOfflineDrafts(next);
      return next;
    });
  }, []);

  const syncOfflineDraft = useCallback(
    async (draftId: string): Promise<ActionResult> => {
      const draft = offlineDrafts.find((d) => d.draftId === draftId);
      if (!draft) return { ok: false, message: 'Konsep offline tidak ditemukan.' };
      const res = await submitTransaction({
        clientSubmissionId: draft.clientSubmissionId,
        projectId: draft.projectId,
        txType: draft.txType,
        category: draft.category,
        vendorName: draft.vendorName,
        vendorPhone: draft.vendorPhone,
        invoiceNumber: draft.invoiceNumber,
        invoiceDate: draft.invoiceDate,
        description: draft.description,
        qty: draft.qty,
        unit: draft.unit,
        unitPrice: draft.unitPrice,
        paymentMethod: draft.paymentMethod,
        notes: draft.notes,
        stampVerified: draft.stampVerified,
        attachments: draft.attachments,
        gpsLat: draft.gpsLat,
        gpsLng: draft.gpsLng,
        gpsAccuracy: draft.gpsAccuracy,
        gpsCapturedAt: draft.gpsCapturedAt,
        gpsExceptionReason: draft.gpsExceptionReason,
        capturedAt: draft.capturedAt,
      });
      if (res.ok) {
        removeOfflineDraft(draftId);
      }
      return res;
    },
    [offlineDrafts, removeOfflineDraft, submitTransaction]
  );

  const processTransactionDecision = useCallback(
    async (
      txId: string,
      action: 'pm_approve' | 'gm_approve' | 'finance_verify' | 'finance_post' | 'reject',
      notes: string,
      proofStatus?: ProofStatus
    ): Promise<ActionResult> => {
      if (!currentUser) return { ok: false, message: 'Sesi pengguna tidak aktif.' };
      const tx = data.transactions.find((t) => t.id === txId);
      if (!tx) return { ok: false, message: 'Transaksi tidak ditemukan.' };

      const txForCheck: Transaction =
        proofStatus && action === 'finance_post' ? { ...tx, proofStatus } : tx;

      const check = evaluateApprovalAction(currentUser, txForCheck, action);
      if (!check.allowed || !check.nextStatus) {
        return { ok: false, message: check.reason || 'Tindakan ditolak oleh aturan pengendalian.' };
      }

      const now = new Date().toISOString();
      const nextStatus = check.nextStatus;
      const resolvedProof = proofStatus || tx.proofStatus;

      if (mode === 'uat_sandbox') {
        const decisionKind =
          action === 'reject'
            ? 'ditolak'
            : action === 'finance_verify'
              ? 'diverifikasi'
              : action === 'finance_post'
                ? 'dibukukan'
                : 'disetujui';

        const updatedTx: Transaction = {
          ...tx,
          status: nextStatus,
          proofStatus: action === 'finance_verify' || action === 'finance_post' ? resolvedProof : tx.proofStatus,
          pmApprovedByUid: action === 'pm_approve' ? currentUser.uid : tx.pmApprovedByUid,
          pmApprovedByName: action === 'pm_approve' ? currentUser.displayName : tx.pmApprovedByName,
          pmApprovedAt: action === 'pm_approve' ? now : tx.pmApprovedAt,
          gmApprovedByUid: action === 'gm_approve' ? currentUser.uid : tx.gmApprovedByUid,
          gmApprovedByName: action === 'gm_approve' ? currentUser.displayName : tx.gmApprovedByName,
          gmApprovedAt: action === 'gm_approve' ? now : tx.gmApprovedAt,
          verifiedByUid: action === 'finance_verify' || action === 'finance_post' ? currentUser.uid : tx.verifiedByUid,
          verifiedByName: action === 'finance_verify' || action === 'finance_post' ? currentUser.displayName : tx.verifiedByName,
          verifiedAt: action === 'finance_verify' || action === 'finance_post' ? now : tx.verifiedAt,
          decisionNotes: notes.trim() || tx.decisionNotes,
          approvalHistory: [
            ...(tx.approvalHistory || []),
            {
              approverUid: currentUser.uid,
              approverName: currentUser.displayName,
              approverRole: currentUser.role,
              decision: decisionKind,
              notes: notes.trim() || '-',
              decidedAt: now,
            },
          ],
          updatedAt: now,
        };

        const notifs: AppNotification[] = [];
        if (nextStatus === 'menunggu_persetujuan_gm') {
          const gm = uatState.users.find((u) => u.role === 'general_manager');
          if (gm) {
            notifs.push({
              id: makeId('ntf'),
              targetUid: gm.uid,
              title: `Persetujuan GM Diperlukan (${tx.txNumber})`,
              message: `Disetujui PM, menunggu keputusan GM untuk nominal Rp${tx.totalAmount.toLocaleString('id-ID')}.`,
              severity: 'critical',
              entityType: 'transaction',
              entityId: tx.id,
              read: false,
              createdAt: now,
            });
          }
        }
        notifs.push({
          id: makeId('ntf'),
          targetUid: tx.createdByUid,
          title: `Pembaruan Status ${tx.txNumber}`,
          message: `Status transaksi kini: ${nextStatus.replace(/_/g, ' ')} oleh ${currentUser.displayName}.`,
          severity: nextStatus === 'ditolak' ? 'critical' : 'info',
          entityType: 'transaction',
          entityId: tx.id,
          read: false,
          createdAt: now,
        });

        setUatState((prev) => ({
          ...prev,
          transactions: prev.transactions.map((t) => (t.id === txId ? updatedTx : t)),
          notifications: [...notifs, ...prev.notifications],
        }));

        await appendAudit({
          action: action.toUpperCase(),
          entityType: 'transaction',
          entityId: tx.txNumber,
          beforeSummary: `status=${tx.status}, bukti=${tx.proofStatus}`,
          afterSummary: `status=${nextStatus}, bukti=${updatedTx.proofStatus}`,
          reason: notes.trim() || undefined,
        });

        return { ok: true, message: `Status ${tx.txNumber} berhasil diperbarui menjadi ${nextStatus.replace(/_/g, ' ')}.` };
      }

      try {
        const updatePayload: Record<string, unknown> = {
          status: nextStatus,
          decisionNotes: notes.trim() || tx.decisionNotes || '',
          updatedAt: serverTimestamp(),
        };
        if (action === 'pm_approve') updatePayload.pmApprovedByUid = currentUser.uid;
        if (action === 'gm_approve') updatePayload.gmApprovedByUid = currentUser.uid;
        if (action === 'finance_verify' || action === 'finance_post') {
          updatePayload.verifiedByUid = currentUser.uid;
          updatePayload.proofStatus = resolvedProof;
        }
        await updateDoc(doc(db, 'transactions', txId), updatePayload);
        await appendAudit({
          action: action.toUpperCase(),
          entityType: 'transaction',
          entityId: tx.txNumber,
          beforeSummary: tx.status,
          afterSummary: nextStatus,
          reason: notes.trim() || undefined,
        });
        return { ok: true, message: `Keputusan pada ${tx.txNumber} tersimpan.` };
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `transactions/${txId}`);
      }
    },
    [appendAudit, currentUser, data.transactions, mode, uatState.users]
  );

  const updateProofStatusOnly = useCallback(
    async (txId: string, proofStatus: ProofStatus, notes: string): Promise<ActionResult> => {
      if (!currentUser || currentUser.role !== 'finance_admin') {
        return { ok: false, message: 'Hanya Admin Keuangan Pusat yang dapat menandai keabsahan bukti foto.' };
      }
      const tx = data.transactions.find((t) => t.id === txId);
      if (!tx) return { ok: false, message: 'Transaksi tidak ditemukan.' };
      if (tx.status === 'dibukukan' || tx.status === 'ditolak') {
        return { ok: false, message: 'Transaksi final tidak dapat diubah.' };
      }
      const now = new Date().toISOString();
      if (mode === 'uat_sandbox') {
        setUatState((prev) => ({
          ...prev,
          transactions: prev.transactions.map((t) =>
            t.id === txId
              ? { ...t, proofStatus, verifiedByUid: currentUser.uid, verifiedByName: currentUser.displayName, decisionNotes: notes || t.decisionNotes, updatedAt: now }
              : t
          ),
        }));
        await appendAudit({
          action: 'VERIFIKASI_BUKTI_FOTO',
          entityType: 'transaction',
          entityId: tx.txNumber,
          beforeSummary: `proofStatus=${tx.proofStatus}`,
          afterSummary: `proofStatus=${proofStatus}`,
          reason: notes || undefined,
        });
        return { ok: true, message: `Status bukti ${tx.txNumber} ditandai sebagai ${proofStatus}.` };
      }

      try {
        await updateDoc(doc(db, 'transactions', txId), {
          proofStatus,
          verifiedByUid: currentUser.uid,
          decisionNotes: notes || tx.decisionNotes || '',
          updatedAt: serverTimestamp(),
        });
        await appendAudit({
          action: 'VERIFIKASI_BUKTI_FOTO',
          entityType: 'transaction',
          entityId: tx.txNumber,
          beforeSummary: tx.proofStatus,
          afterSummary: proofStatus,
          reason: notes || undefined,
        });
        return { ok: true, message: 'Status bukti transaksi diperbarui.' };
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `transactions/${txId}`);
      }
    },
    [appendAudit, currentUser, data.transactions, mode]
  );

  const requestCorrection = useCallback(
    async (input: {
      originalTxId: string;
      adjustmentAmount: number;
      reason: string;
      supportingDocRef: string;
    }): Promise<ActionResult> => {
      if (!currentUser || (currentUser.role !== 'finance_admin' && currentUser.role !== 'project_manager')) {
        return { ok: false, message: 'Hanya Admin Keuangan atau PM yang dapat mengajukan jurnal koreksi.' };
      }
      const orig = data.transactions.find((t) => t.id === input.originalTxId);
      if (!orig || orig.status !== 'dibukukan') {
        return { ok: false, message: 'Koreksi resmi hanya berlaku untuk transaksi yang telah dibukukan.' };
      }
      if (!input.adjustmentAmount || input.reason.trim().length < 5 || !input.supportingDocRef.trim()) {
        return { ok: false, message: 'Nominal penyesuaian, alasan minimal 5 karakter, dan nomor dokumen pendukung wajib diisi.' };
      }
      const id = makeId('cor');
      const now = new Date().toISOString();
      const corr: CorrectionRequest = {
        id,
        originalTxId: orig.id,
        originalTxNumber: orig.txNumber,
        projectId: orig.projectId,
        adjustmentAmount: Math.round(input.adjustmentAmount),
        reason: input.reason.trim(),
        supportingDocRef: input.supportingDocRef.trim(),
        requestedByUid: currentUser.uid,
        requestedByName: currentUser.displayName,
        status: 'menunggu_persetujuan',
        createdAt: now,
        updatedAt: now,
      };

      if (mode === 'uat_sandbox') {
        setUatState((prev) => ({ ...prev, corrections: [corr, ...prev.corrections] }));
        await appendAudit({
          action: 'AJUKAN_JURNAL_KOREKSI',
          entityType: 'correctionRequest',
          entityId: orig.txNumber,
          afterSummary: `Penyesuaian Rp${corr.adjustmentAmount.toLocaleString('id-ID')} (Dok: ${corr.supportingDocRef})`,
          reason: corr.reason,
        });
        return { ok: true, message: `Permintaan koreksi untuk ${orig.txNumber} diajukan untuk persetujuan Pimpinan.` };
      }

      try {
        await setDoc(doc(db, 'correctionRequests', id), {
          originalTxId: orig.id,
          originalTxNumber: orig.txNumber,
          projectId: orig.projectId,
          adjustmentAmount: corr.adjustmentAmount,
          reason: corr.reason,
          supportingDocRef: corr.supportingDocRef,
          requestedByUid: currentUser.uid,
          requestedByName: currentUser.displayName,
          status: 'menunggu_persetujuan',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await appendAudit({
          action: 'AJUKAN_JURNAL_KOREKSI',
          entityType: 'correctionRequest',
          entityId: orig.txNumber,
          afterSummary: `Penyesuaian Rp${corr.adjustmentAmount.toLocaleString('id-ID')}`,
          reason: corr.reason,
        });
        return { ok: true, message: 'Permintaan jurnal koreksi berhasil diajukan.' };
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `correctionRequests/${id}`);
      }
    },
    [appendAudit, currentUser, data.transactions, mode]
  );

  const decideCorrection = useCallback(
    async (correctionId: string, approve: boolean): Promise<ActionResult> => {
      if (!currentUser || (currentUser.role !== 'general_manager' && currentUser.role !== 'super_admin')) {
        return { ok: false, message: 'Hanya General Manager atau Super Admin yang dapat menyetujui jurnal koreksi.' };
      }
      const corr = data.corrections.find((c) => c.id === correctionId);
      if (!corr) return { ok: false, message: 'Data koreksi tidak ditemukan.' };
      if (corr.requestedByUid === currentUser.uid) {
        return { ok: false, message: 'Pengaju koreksi tidak dapat menyetujui permintaannya sendiri.' };
      }
      const nextStatus = approve ? 'disetujui_dibukukan' : 'ditolak';
      const now = new Date().toISOString();

      if (mode === 'uat_sandbox') {
        setUatState((prev) => ({
          ...prev,
          corrections: prev.corrections.map((c) =>
            c.id === correctionId
              ? { ...c, status: nextStatus, approvedByUid: currentUser.uid, approvedByName: currentUser.displayName, updatedAt: now }
              : c
          ),
        }));
        await appendAudit({
          action: approve ? 'SETUJUI_JURNAL_KOREKSI' : 'TOLAK_JURNAL_KOREKSI',
          entityType: 'correctionRequest',
          entityId: corr.originalTxNumber,
          beforeSummary: corr.status,
          afterSummary: `${nextStatus} (Rp${corr.adjustmentAmount.toLocaleString('id-ID')})`,
        });
        return { ok: true, message: `Jurnal koreksi ${corr.originalTxNumber} telah ${approve ? 'dibukukan' : 'ditolak'}.` };
      }

      try {
        await updateDoc(doc(db, 'correctionRequests', correctionId), {
          status: nextStatus,
          approvedByUid: currentUser.uid,
          updatedAt: serverTimestamp(),
        });
        await appendAudit({
          action: approve ? 'SETUJUI_JURNAL_KOREKSI' : 'TOLAK_JURNAL_KOREKSI',
          entityType: 'correctionRequest',
          entityId: corr.originalTxNumber,
          beforeSummary: corr.status,
          afterSummary: nextStatus,
        });
        return { ok: true, message: 'Keputusan koreksi tersimpan.' };
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `correctionRequests/${correctionId}`);
      }
    },
    [appendAudit, currentUser, data.corrections, mode]
  );

  const markNotificationRead = useCallback(
    async (notifId: string) => {
      if (mode === 'uat_sandbox') {
        setUatState((prev) => ({
          ...prev,
          notifications: prev.notifications.map((n) => (n.id === notifId ? { ...n, read: true } : n)),
        }));
        return;
      }
      if (mode === 'firebase') {
        try {
          await updateDoc(doc(db, 'notifications', notifId), { read: true });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `notifications/${notifId}`);
        }
      }
    },
    [mode]
  );

  const exportBackupJson = useCallback(() => {
    const payload = {
      system: 'AP Project Finance Control — PT Alas Putra Banda Aceh',
      mode,
      exportedAt: new Date().toISOString(),
      exportedBy: currentUser?.displayName || 'Unknown',
      data,
    };
    return JSON.stringify(payload, null, 2);
  }, [currentUser?.displayName, data, mode]);

  const restoreBackupJson = useCallback(
    (jsonText: string): ActionResult => {
      if (!canManageProjects(currentUser)) {
        return { ok: false, message: 'Hanya Super Administrator yang dapat memulihkan backup data.' };
      }
      if (mode !== 'uat_sandbox') {
        return {
          ok: false,
          message: 'Pemulihan langsung hanya diizinkan pada Mode Simulasi Uji. Untuk produksi Firestore, ikuti SOP pemulihan Google Cloud Firestore Export/Import.',
        };
      }
      try {
        const parsed = JSON.parse(jsonText);
        if (!parsed?.data?.projects || !Array.isArray(parsed.data.transactions)) {
          return { ok: false, message: 'Format file backup tidak valid.' };
        }
        setUatState(parsed.data as AppDataState);
        appendAudit({
          action: 'PEMULIHAN_BACKUP_DATA',
          entityType: 'system',
          entityId: 'BACKUP-RESTORE',
          afterSummary: `Pemulihan snapshot (${parsed.data.projects.length} proyek, ${parsed.data.transactions.length} transaksi).`,
        });
        return {
          ok: true,
          message: `Pemulihan berhasil: ${parsed.data.projects.length} proyek dan ${parsed.data.transactions.length} transaksi dipulihkan.`,
        };
      } catch {
        return { ok: false, message: 'Gagal membaca JSON backup. Pastikan file tidak rusak.' };
      }
    },
    [appendAudit, currentUser, mode]
  );

  const value: FinanceStoreValue = {
    mode,
    authReady,
    firebaseOnline,
    simulatedOffline,
    setSimulatedOffline,
    currentUser,
    deviceId,
    mfaVerified,
    verifyMfaCode,
    data,
    offlineDrafts,
    selectedTxId,
    setSelectedTxId,
    loginWithGoogle,
    enterUatSandbox,
    switchUatPersona,
    logout,
    initializeOfficialTemplates,
    createOrUpdateProject,
    upsertUserRole,
    upsertCategory,
    saveBudgetLine,
    recordCashTransfer,
    submitTransaction,
    saveOfflineDraft,
    removeOfflineDraft,
    syncOfflineDraft,
    processTransactionDecision,
    updateProofStatusOnly,
    requestCorrection,
    decideCorrection,
    markNotificationRead,
    exportBackupJson,
    restoreBackupJson,
  };

  return <FinanceStoreContext.Provider value={value}>{children}</FinanceStoreContext.Provider>;
};

export function useFinanceStore(): FinanceStoreValue {
  const ctx = useContext(FinanceStoreContext);
  if (!ctx) throw new Error('useFinanceStore must be used within FinanceStoreProvider');
  return ctx;
}

import React, { useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  Building2,
  FileBarChart2,
  FileCheck2,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Scale,
  Settings,
  ShieldCheck,
  Wallet,
  X,
} from 'lucide-react';
import { useFinanceStore } from '../../context/FinanceStoreContext';
import { canViewProject, formatDateTimeID, formatRupiah } from '../../domain/financeEngine';
import { ROLE_LABELS, TX_STATUS_LABELS } from '../../domain/types';
import { AdminGovernancePanel } from './AdminGovernancePanel';
import { CashAndBudgetPanel } from './CashAndBudgetPanel';
import { HQOverviewAndLedger } from './HQOverviewAndLedger';
import { ReportsAndAuditPanel } from './ReportsAndAuditPanel';
import { TransactionDetailModal } from './TransactionDetailModal';
import { TransactionMapPanel } from './TransactionMapPanel';

type HQTab =
  | 'overview'
  | 'approvals'
  | 'kas'
  | 'anggaran'
  | 'jurnal'
  | 'peta'
  | 'laporan'
  | 'audit'
  | 'proyek'
  | 'admin'
  | 'dokumentasi';

export const HQDashboardShell: React.FC = () => {
  const {
    mode,
    currentUser,
    data,
    selectedTxId,
    setSelectedTxId,
    switchUatPersona,
    markNotificationRead,
    logout,
  } = useFinanceStore();

  const [activeTab, setActiveTab] = useState<HQTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const visibleProjects = useMemo(
    () => data.projects.filter((p) => canViewProject(currentUser, p.id)),
    [currentUser, data.projects]
  );

  const visibleProjectIds = useMemo(
    () => new Set(visibleProjects.map((p) => p.id)),
    [visibleProjects]
  );

  const visibleTransactions = useMemo(
    () => data.transactions.filter((t) => visibleProjectIds.has(t.projectId)),
    [data.transactions, visibleProjectIds]
  );

  const visibleBudgets = useMemo(
    () => data.budgets.filter((b) => visibleProjectIds.has(b.projectId)),
    [data.budgets, visibleProjectIds]
  );

  const visibleTransfers = useMemo(
    () =>
      currentUser?.role === 'project_manager'
        ? data.transfers.filter((tf) => tf.projectId && visibleProjectIds.has(tf.projectId))
        : data.transfers,
    [currentUser?.role, data.transfers, visibleProjectIds]
  );

  const visibleCorrections = useMemo(
    () => data.corrections.filter((c) => visibleProjectIds.has(c.projectId)),
    [data.corrections, visibleProjectIds]
  );

  const pendingActionQueue = useMemo(() => {
    if (!currentUser) return [];
    return visibleTransactions.filter((tx) => {
      if (tx.createdByUid === currentUser.uid) return false;
      if (currentUser.role === 'project_manager') return tx.status === 'menunggu_persetujuan_pm';
      if (currentUser.role === 'general_manager') return tx.status === 'menunggu_persetujuan_gm';
      if (currentUser.role === 'finance_admin') {
        return (
          (tx.status === 'terkirim' && tx.requiredApprovalLevel === 'finance_verification_only') ||
          tx.status === 'disetujui' ||
          tx.status === 'diverifikasi' ||
          tx.proofStatus === 'perlu_klarifikasi'
        );
      }
      return tx.status === 'menunggu_persetujuan_pm' || tx.status === 'menunggu_persetujuan_gm';
    });
  }, [currentUser, visibleTransactions]);

  const myNotifications = useMemo(() => {
    if (!currentUser) return [];
    return data.notifications.filter((n) => n.targetUid === currentUser.uid);
  }, [currentUser, data.notifications]);

  const unreadCount = myNotifications.filter((n) => !n.read).length;

  const selectedTx = useMemo(
    () => visibleTransactions.find((t) => t.id === selectedTxId) || null,
    [selectedTxId, visibleTransactions]
  );

  const navItems = useMemo(() => {
    const role = currentUser?.role;
    const items: { id: HQTab; label: string; icon: React.ReactNode; count?: number }[] = [
      { id: 'overview', label: 'Dashboard Utama', icon: <LayoutDashboard className="w-4 h-4" /> },
      {
        id: 'approvals',
        label: 'Antrean Persetujuan',
        icon: <FileCheck2 className="w-4 h-4" />,
        count: pendingActionQueue.length > 0 ? pendingActionQueue.length : undefined,
      },
      { id: 'kas', label: 'Kas Pusat & Proyek', icon: <Wallet className="w-4 h-4" /> },
      { id: 'anggaran', label: 'Anggaran & Realisasi', icon: <Scale className="w-4 h-4" /> },
      { id: 'jurnal', label: 'Jurnal & Koreksi', icon: <BookOpen className="w-4 h-4" /> },
      { id: 'peta', label: 'Peta GPS Transaksi', icon: <MapPin className="w-4 h-4" /> },
      { id: 'laporan', label: 'Laporan PDF & Excel', icon: <FileBarChart2 className="w-4 h-4" /> },
    ];

    if (role !== 'project_manager') {
      items.push({ id: 'audit', label: 'Audit Trail', icon: <ShieldCheck className="w-4 h-4" /> });
      items.push({ id: 'proyek', label: 'Master Proyek', icon: <FolderKanban className="w-4 h-4" /> });
    }
    if (role === 'super_admin') {
      items.push({ id: 'admin', label: 'Hak Akses & Backup', icon: <Settings className="w-4 h-4" /> });
    }
    items.push({ id: 'dokumentasi', label: 'Panduan & Uji 20 Poin', icon: <Building2 className="w-4 h-4" /> });
    return items;
  }, [currentUser?.role, pendingActionQueue.length]);

  const activeTitle = navItems.find((n) => n.id === activeTab)?.label || 'Dashboard';

  if (!currentUser) return null;

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar (256px, pinned cleanly to viewport height so footer never clips) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-slate-950 text-slate-100 border-r border-slate-800">
        <div className="px-5 py-4 border-b border-slate-800">
          <p className="text-base font-bold tracking-tight text-white whitespace-nowrap">
            AP Project Finance
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">PT Alas Putra · Banda Aceh</p>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto" aria-label="Navigasi Kantor Pusat">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[40px] flex items-center justify-between gap-2 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-950 font-semibold'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
                {item.count !== undefined && (
                  <span className={`font-mono text-[11px] font-bold ${active ? 'text-slate-900' : 'text-amber-400'}`}>
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          <div className="text-xs">
            <p className="font-semibold text-white truncate">{currentUser.displayName}</p>
            <p className="text-slate-400 truncate">{ROLE_LABELS[currentUser.role]}</p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="w-full min-h-[40px] rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-900 text-xs font-medium flex items-center justify-center gap-2"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/60" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative w-72 max-w-[85vw] bg-slate-950 text-white flex flex-col h-full z-10 p-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <span className="text-sm font-bold">AP Project Finance</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup menu"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 py-3 space-y-1 overflow-y-auto">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full min-h-[44px] flex items-center justify-between px-3 rounded-lg text-sm font-medium ${
                    activeTab === item.id ? 'bg-white text-slate-950 font-semibold' : 'text-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {item.count !== undefined && <span className="font-mono text-xs">{item.count}</span>}
                </button>
              ))}
            </nav>
            <button
              type="button"
              onClick={logout}
              className="min-h-[44px] rounded-lg border border-slate-700 text-xs font-semibold flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" /> Keluar
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Top Bar */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 lg:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-700"
            >
              <Menu className="w-5 h-5" />
            </button>
            <p className="text-sm font-semibold text-slate-900 truncate">
              <span className="text-slate-400 font-normal hidden sm:inline">Kantor Pusat / </span>
              {activeTitle}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {mode === 'uat_sandbox' && (
              <div className="flex items-center gap-2">
                <label htmlFor="uat-role-switch" className="hidden md:inline text-xs font-medium text-amber-900">
                  Peran Uji:
                </label>
                <select
                  id="uat-role-switch"
                  aria-label="Ganti Peran Simulasi Uji"
                  value={currentUser.uid}
                  onChange={(e) => switchUatPersona(e.target.value)}
                  className="h-9 rounded-lg border border-amber-300 bg-amber-50 px-2.5 text-xs font-semibold text-amber-950"
                >
                  {data.users.map((u) => (
                    <option key={u.uid} value={u.uid}>
                      {ROLE_LABELS[u.role]}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => setNotifOpen((v) => !v)}
              aria-label="Buka notifikasi"
              className="relative min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 h-4 min-w-[16px] px-1 rounded-full bg-red-600 text-white text-[10px] font-mono font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Clear UAT Simulation Banner (only when in UAT Sandbox) */}
        {mode === 'uat_sandbox' && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 lg:px-6 py-2 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>MODE SIMULASI UJI (UAT)</strong> — Data berikut adalah data simulasi pengujian internal, bukan transaksi atau saldo aktual PT Alas Putra.
            </span>
            <span className="font-mono text-[11px]">Akses aktif: {ROLE_LABELS[currentUser.role]}</span>
          </div>
        )}

        {/* Notifications Drawer */}
        {notifOpen && (
          <div className="bg-white border-b border-slate-200 px-4 lg:px-6 py-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold text-slate-900">
                Notifikasi & Peringatan ({myNotifications.length})
              </h2>
              <button
                type="button"
                onClick={() => setNotifOpen(false)}
                className="text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                Tutup
              </button>
            </div>
            {myNotifications.length === 0 ? (
              <p className="text-xs text-slate-500">Tidak ada notifikasi baru.</p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {myNotifications.slice(0, 6).map((n) => (
                  <div key={n.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className={`font-semibold ${n.severity === 'critical' ? 'text-red-800' : 'text-slate-900'}`}>
                        {n.title}
                      </p>
                      <p className="text-slate-600">{n.message}</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">{formatDateTimeID(n.createdAt)}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        markNotificationRead(n.id);
                        if (n.entityType === 'transaction') {
                          setSelectedTxId(n.entityId);
                          setNotifOpen(false);
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-md border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 shrink-0"
                    >
                      Buka Data
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Active Panel Content */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1360px] w-full mx-auto">
          {activeTab === 'overview' && (
            <HQOverviewAndLedger
              currentUser={currentUser}
              projects={visibleProjects}
              budgets={visibleBudgets}
              transfers={visibleTransfers}
              transactions={visibleTransactions}
              corrections={visibleCorrections}
              onInspectTx={setSelectedTxId}
            />
          )}

          {activeTab === 'approvals' && (
            <div className="space-y-4">
              <div>
                <h1 className="text-xl font-bold text-slate-900">
                  Antrean Persetujuan & Verifikasi ({pendingActionQueue.length})
                </h1>
                <p className="text-xs text-slate-500">
                  Matriks kewenangan: ≤ Rp5.000.000 (Verifikasi Keuangan) · Rp5.000.001 – Rp10.000.000 (PM) · &gt; Rp10.000.000 (PM lalu GM).
                </p>
              </div>
              {pendingActionQueue.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                  Tidak ada transaksi yang menunggu tindakan untuk peran <strong>{ROLE_LABELS[currentUser.role]}</strong> saat ini.
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
                  {pendingActionQueue.map((tx) => (
                    <div key={tx.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-1">
                        <p className="text-xs font-mono text-slate-500">
                          {tx.txNumber} · {tx.projectId} · Diajukan oleh {tx.createdByName}
                        </p>
                        <p className="text-sm font-bold text-slate-900">
                          {tx.vendorName} — {tx.description}
                        </p>
                        <p className="text-xs text-amber-800 font-medium">
                          {TX_STATUS_LABELS[tx.status]}
                          {tx.suspiciousFlag ? ` · PERINGATAN: ${tx.suspiciousFlag}` : ''}
                          {tx.overBudget ? ' · MELEBIHI ANGGARAN' : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        <p className="text-base font-bold font-mono tabular-nums text-slate-900">
                          {formatRupiah(tx.totalAmount)}
                        </p>
                        <button
                          type="button"
                          onClick={() => setSelectedTxId(tx.id)}
                          className="min-h-[42px] px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold whitespace-nowrap"
                        >
                          Periksa & Putuskan
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {(activeTab === 'kas' || activeTab === 'anggaran' || activeTab === 'jurnal') && (
            <CashAndBudgetPanel visibleProjects={visibleProjects} activeSubTab={activeTab} />
          )}

          {activeTab === 'peta' && (
            <TransactionMapPanel transactions={visibleTransactions} onInspectTx={setSelectedTxId} />
          )}

          {(activeTab === 'laporan' || activeTab === 'audit') && (
            <ReportsAndAuditPanel visibleProjects={visibleProjects} activeSubTab={activeTab} />
          )}

          {(activeTab === 'proyek' || activeTab === 'admin' || activeTab === 'dokumentasi') && (
            <AdminGovernancePanel activeSubTab={activeTab} />
          )}
        </main>
      </div>

      {/* Transaction Detail & Approval Modal */}
      <TransactionDetailModal tx={selectedTx} onClose={() => setSelectedTxId(null)} />
    </div>
  );
};

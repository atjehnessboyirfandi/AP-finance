import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  Home,
  LogOut,
  PlusCircle,
  Send,
  Trash2,
  User,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useFinanceStore } from '../../context/FinanceStoreContext';
import {
  computeCashPositions,
  formatDateTimeID,
  formatRupiah,
} from '../../domain/financeEngine';
import {
  APPROVAL_LEVEL_LABELS,
  PROOF_STATUS_LABELS,
  ROLE_LABELS,
  TX_STATUS_LABELS,
} from '../../domain/types';
import { FieldTransactionForm } from './FieldTransactionForm';

type FieldTab = 'beranda' | 'input' | 'transaksi' | 'pembukuan' | 'persetujuan' | 'profil';

export const FieldMobileShell: React.FC = () => {
  const {
    mode,
    currentUser,
    deviceId,
    data,
    offlineDrafts,
    simulatedOffline,
    setSimulatedOffline,
    syncOfflineDraft,
    removeOfflineDraft,
    switchUatPersona,
    logout,
  } = useFinanceStore();

  const [tab, setTab] = useState<FieldTab>('beranda');
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const assignedProjects = useMemo(() => {
    if (!currentUser) return [];
    return data.projects.filter((p) => currentUser.assignedProjectIds.includes(p.id));
  }, [currentUser, data.projects]);

  const projectTransactions = useMemo(() => {
    if (!currentUser) return [];
    return data.transactions.filter((t) => currentUser.assignedProjectIds.includes(t.projectId));
  }, [currentUser, data.transactions]);

  const myTransactions = useMemo(() => {
    if (!currentUser) return [];
    return projectTransactions.filter((t) => t.createdByUid === currentUser.uid);
  }, [currentUser, projectTransactions]);

  const cashSummary = useMemo(
    () => computeCashPositions(assignedProjects, data.transfers, projectTransactions, data.corrections),
    [assignedProjects, data.transfers, projectTransactions, data.corrections]
  );

  const primaryProjectCash = cashSummary.projects[0];

  const handleSyncDraft = async (draftId: string) => {
    setSyncNotice(null);
    const res = await syncOfflineDraft(draftId);
    setSyncNotice(res.message);
  };

  const navItems: { id: FieldTab; label: string; shortLabel: string; icon: React.ReactNode }[] = [
    { id: 'beranda', label: 'Beranda', shortLabel: 'Beranda', icon: <Home className="w-5 h-5" /> },
    { id: 'input', label: 'Input Transaksi', shortLabel: 'Input', icon: <PlusCircle className="w-5 h-5" /> },
    { id: 'transaksi', label: 'Transaksi Saya', shortLabel: 'Transaksi', icon: <ClipboardList className="w-5 h-5" /> },
    { id: 'pembukuan', label: 'Pembukuan Proyek', shortLabel: 'Kas', icon: <BookOpen className="w-5 h-5" /> },
    { id: 'persetujuan', label: 'Status Persetujuan', shortLabel: 'Status', icon: <Clock className="w-5 h-5" /> },
    { id: 'profil', label: 'Profil', shortLabel: 'Profil', icon: <User className="w-5 h-5" /> },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop sidebar for Field Officer when opened on larger screen */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200 p-4">
        <div className="pb-4 border-b border-slate-200">
          <p className="text-base font-bold text-slate-900 tracking-tight">AP Project Finance</p>
          <p className="text-xs text-slate-500 mt-0.5">Aplikasi Petugas Lapangan</p>
        </div>

        <nav className="mt-4 space-y-1 flex-1" aria-label="Menu Petugas Lapangan">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`w-full min-h-[44px] flex items-center gap-3 px-3 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                tab === item.id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-700 hover:bg-slate-100'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="pt-4 border-t border-slate-200 space-y-2">
          <div className="text-xs text-slate-600">
            <p className="font-semibold text-slate-900 truncate">{currentUser?.displayName}</p>
            <p>{currentUser ? ROLE_LABELS[currentUser.role] : ''}</p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="w-4 h-4" />
            <span>Keluar</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Mobile Top Bar (48px — stays well within 15% sticky budget with bottom nav) */}
        <header className="sticky top-0 z-30 h-12 bg-white border-b border-slate-200 px-3 sm:px-4 flex items-center justify-between gap-2">
          <span className="text-sm font-bold text-slate-900 whitespace-nowrap shrink-0">
            <span className="sm:hidden">AP Finance</span>
            <span className="hidden sm:inline">AP Project Finance · Lapangan</span>
          </span>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {mode === 'uat_sandbox' && (
              <select
                aria-label="Ganti Peran Simulasi Uji"
                value={currentUser?.uid || ''}
                onChange={(e) => switchUatPersona(e.target.value)}
                className="h-8 rounded-md border border-amber-300 bg-amber-50 px-2 text-xs font-semibold text-amber-950 max-w-[148px] sm:max-w-[180px]"
              >
                {data.users.map((u) => (
                  <option key={u.uid} value={u.uid}>
                    {ROLE_LABELS[u.role]}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setSimulatedOffline(!simulatedOffline)}
              aria-label={simulatedOffline ? 'Aktifkan Koneksi' : 'Simulasikan Offline'}
              className={`h-8 px-2.5 rounded-md border text-xs font-semibold flex items-center gap-1 whitespace-nowrap ${
                simulatedOffline
                  ? 'bg-red-50 border-red-200 text-red-800'
                  : 'bg-slate-50 border-slate-200 text-slate-700'
              }`}
            >
              {simulatedOffline ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
              <span>{simulatedOffline ? 'Offline' : 'Online'}</span>
            </button>
          </div>
        </header>

        {mode === 'uat_sandbox' && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-1.5 text-xs text-amber-950 font-medium">
            Mode Simulasi Uji (UAT) — Data uji internal, bukan catatan aktual PT Alas Putra. Akses Dashboard Pusat diblokir untuk peran Petugas Lapangan.
          </div>
        )}

        <main className="flex-1 w-full max-w-4xl mx-auto p-4 pb-24 lg:pb-8">
          {/* 1. BERANDA */}
          {tab === 'beranda' && (
            <div className="space-y-5">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div>
                  <p className="text-xs text-slate-500">Unit Proyek Aktif Anda</p>
                  <h1 className="text-xl font-bold text-slate-900 mt-0.5">
                    {assignedProjects[0]?.name || 'Belum Ada Penugasan Proyek'}
                  </h1>
                  <p className="text-xs text-slate-500 mt-1">
                    {assignedProjects[0]?.code || '-'} · {assignedProjects[0]?.location || '-'} · Akses Baca Saja untuk Pembukuan
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
                  <div>
                    <p className="text-xs text-slate-500">Saldo Kas Proyek</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {formatRupiah(primaryProjectCash?.projectCashBalance ?? 0)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Menunggu Persetujuan</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-amber-700">
                      {formatRupiah(primaryProjectCash?.pendingApprovalAmount ?? 0)}
                    </p>
                  </div>
                  <div className="col-span-2 sm:col-span-1">
                    <p className="text-xs text-slate-500">Sisa Dapat Digunakan</p>
                    <p className="text-lg font-bold font-mono tabular-nums text-emerald-700">
                      {formatRupiah(primaryProjectCash?.usableFunds ?? 0)}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setTab('input')}
                  className="w-full min-h-[52px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-base flex items-center justify-center gap-2 transition-colors"
                >
                  <PlusCircle className="w-5 h-5" />
                  <span>Input Transaksi Baru</span>
                </button>
              </div>

              {/* Offline Draft Queue */}
              {offlineDrafts.length > 0 && (
                <div className="bg-white border border-amber-300 rounded-xl p-4 space-y-3">
                  <div>
                    <h2 className="text-sm font-bold text-amber-950">
                      Antrean Konsep Offline ({offlineDrafts.length})
                    </h2>
                    <p className="text-xs text-amber-800">
                      Konsep offline belum resmi dan belum memengaruhi saldo proyek sampai dikirim saat koneksi tersedia.
                    </p>
                  </div>
                  {syncNotice && (
                    <p className="text-xs font-medium text-slate-800 bg-slate-100 p-2.5 rounded-lg">
                      {syncNotice}
                    </p>
                  )}
                  <div className="divide-y divide-slate-100">
                    {offlineDrafts.map((d) => (
                      <div key={d.draftId} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">
                            {d.vendorName || 'Tanpa Nama Toko'} · {formatRupiah(d.totalAmount)}
                          </p>
                          <p className="text-xs text-slate-500">
                            {d.status === 'belum_terkirim' ? 'Belum Terkirim' : 'Konsep'} · Disimpan {formatDateTimeID(d.capturedAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleSyncDraft(d.draftId)}
                            className="min-h-[44px] px-3.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-emerald-800"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Kirim Sekarang</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => removeOfflineDraft(d.draftId)}
                            aria-label="Hapus konsep offline"
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Recent transactions */}
              <div className="bg-white border border-slate-200 rounded-xl p-4">
                <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                  <h2 className="text-sm font-bold text-slate-900">Transaksi Terakhir Anda</h2>
                  <button
                    type="button"
                    onClick={() => setTab('transaksi')}
                    className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline"
                  >
                    Lihat Semua
                  </button>
                </div>
                {myTransactions.length === 0 ? (
                  <p className="text-sm text-slate-500 py-6 text-center">
                    Belum ada transaksi dikirim.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {myTransactions.slice(0, 4).map((tx) => (
                      <div key={tx.id} className="py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 truncate">{tx.vendorName}</p>
                          <p className="text-xs text-slate-500 truncate">
                            {tx.txNumber} · {tx.category} · {TX_STATUS_LABELS[tx.status]}
                          </p>
                        </div>
                        <p className="text-sm font-bold font-mono tabular-nums text-slate-900 shrink-0">
                          {formatRupiah(tx.totalAmount)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 2. INPUT TRANSAKSI */}
          {tab === 'input' && (
            <div className="space-y-4">
              <div>
                <h1 className="text-xl font-bold text-slate-900">Input Transaksi Lapangan</h1>
                <p className="text-xs text-slate-500">
                  Isi seluruh data faktur, ambil foto langsung lewat kamera, dan pastikan lokasi GPS terkunci.
                </p>
              </div>
              <FieldTransactionForm onSubmittedSuccess={() => setTab('transaksi')} />
            </div>
          )}

          {/* 3. TRANSAKSI SAYA */}
          {tab === 'transaksi' && (
            <div className="space-y-4">
              <div>
                <h1 className="text-xl font-bold text-slate-900">Transaksi Saya</h1>
                <p className="text-xs text-slate-500">
                  Seluruh transaksi yang sudah dikirim terkunci permanen (tidak dapat diedit atau dihapus).
                </p>
              </div>
              {myTransactions.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
                  Belum ada transaksi yang Anda kirimkan.
                </div>
              ) : (
                <div className="space-y-3">
                  {myTransactions.map((tx) => (
                    <div key={tx.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-mono text-slate-500">
                            {tx.txNumber} · {tx.invoiceDate}
                          </p>
                          <h2 className="text-base font-semibold text-slate-900">{tx.vendorName}</h2>
                          <p className="text-xs text-slate-600">{tx.description}</p>
                        </div>
                        <p className="text-base font-bold font-mono tabular-nums text-slate-900 shrink-0">
                          {formatRupiah(tx.totalAmount)}
                        </p>
                      </div>
                      <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                        <span className="font-semibold text-slate-900">{TX_STATUS_LABELS[tx.status]}</span>
                        <span aria-hidden="true">·</span>
                        <span>{PROOF_STATUS_LABELS[tx.proofStatus]}</span>
                        <span aria-hidden="true">·</span>
                        <span>{tx.photoCount} Foto Kamera</span>
                        {tx.gpsLat !== undefined && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">GPS {tx.gpsLat.toFixed(4)}, {tx.gpsLng?.toFixed(4)}</span>
                          </>
                        )}
                      </div>
                      {tx.decisionNotes && (
                        <p className="text-xs text-slate-700 bg-slate-50 rounded-lg p-2.5 border border-slate-200">
                          Catatan Pemeriksa: {tx.decisionNotes}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 4. PEMBUKUAN PROYEK (BACA SAJA) */}
          {tab === 'pembukuan' && (
            <div className="space-y-4">
              <div>
                <h1 className="text-xl font-bold text-slate-900">Pembukuan Proyek (Mode Baca Saja)</h1>
                <p className="text-xs text-slate-500">
                  Hanya menampilkan proyek yang ditugaskan kepada Anda. Saldo dihitung otomatis dari transaksi sah.
                </p>
              </div>
              {cashSummary.projects.map((p) => (
                <div key={p.projectId} className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                  <div>
                    <p className="text-xs font-mono text-slate-500">{p.projectCode}</p>
                    <h2 className="text-base font-bold text-slate-900">{p.projectName}</h2>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm pt-2 border-t border-slate-100">
                    <div>
                      <p className="text-xs text-slate-500">Dana Disalurkan Pusat</p>
                      <p className="font-mono tabular-nums font-semibold text-slate-900">{formatRupiah(p.totalDisbursed)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Pengeluaran Dibukukan</p>
                      <p className="font-mono tabular-nums font-semibold text-slate-900">{formatRupiah(p.netProjectExpenses)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Pengembalian ke Pusat</p>
                      <p className="font-mono tabular-nums font-semibold text-slate-900">{formatRupiah(p.totalReturned)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Saldo Kas Proyek</p>
                      <p className="font-mono tabular-nums font-bold text-slate-900">{formatRupiah(p.projectCashBalance)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Menunggu Persetujuan</p>
                      <p className="font-mono tabular-nums font-semibold text-amber-700">{formatRupiah(p.pendingApprovalAmount)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Sisa Dapat Digunakan</p>
                      <p className="font-mono tabular-nums font-bold text-emerald-700">{formatRupiah(p.usableFunds)}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* 5. STATUS PERSETUJUAN */}
          {tab === 'persetujuan' && (
            <div className="space-y-4">
              <div>
                <h1 className="text-xl font-bold text-slate-900">Status Persetujuan Berjenjang</h1>
                <p className="text-xs text-slate-500">
                  ≤ Rp5jt: Verifikasi Keuangan · Rp5jt–Rp10jt: PM · &gt; Rp10jt: PM lalu GM.
                </p>
              </div>
              <div className="space-y-3">
                {myTransactions.map((tx) => (
                  <div key={tx.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-slate-900">
                        {tx.txNumber} — {tx.vendorName}
                      </p>
                      <p className="text-sm font-mono tabular-nums font-bold text-slate-900">
                        {formatRupiah(tx.totalAmount)}
                      </p>
                    </div>
                    <p className="text-xs text-slate-500">{APPROVAL_LEVEL_LABELS[tx.requiredApprovalLevel]}</p>
                    <div className="flex flex-wrap items-center gap-2 text-xs pt-1">
                      <span className="flex items-center gap-1 text-emerald-700 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Terkirim
                      </span>
                      <span aria-hidden="true">→</span>
                      <span className={tx.pmApprovedByUid || tx.requiredApprovalLevel === 'finance_verification_only' ? 'text-emerald-700 font-medium' : 'text-amber-700 font-semibold'}>
                        {tx.requiredApprovalLevel === 'finance_verification_only' ? 'Tanpa PM' : tx.pmApprovedByUid ? 'Disetujui PM' : 'Menunggu PM'}
                      </span>
                      {tx.requiredApprovalLevel === 'pm_then_gm' && (
                        <>
                          <span aria-hidden="true">→</span>
                          <span className={tx.gmApprovedByUid ? 'text-emerald-700 font-medium' : 'text-amber-700 font-semibold'}>
                            {tx.gmApprovedByUid ? 'Disetujui GM' : 'Menunggu GM'}
                          </span>
                        </>
                      )}
                      <span aria-hidden="true">→</span>
                      <span className={tx.status === 'dibukukan' ? 'text-emerald-700 font-bold' : tx.status === 'ditolak' ? 'text-red-700 font-bold' : 'text-slate-600'}>
                        {TX_STATUS_LABELS[tx.status]}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 6. PROFIL */}
          {tab === 'profil' && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h1 className="text-xl font-bold text-slate-900">Profil Petugas Lapangan</h1>
              <dl className="divide-y divide-slate-100 text-sm">
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-slate-500">Nama Lengkap</dt>
                  <dd className="font-semibold text-slate-900 text-right">{currentUser?.displayName}</dd>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-slate-500">Peran Sistem</dt>
                  <dd className="font-semibold text-slate-900 text-right">{currentUser ? ROLE_LABELS[currentUser.role] : '-'}</dd>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-slate-500">ID Perangkat Terdaftar</dt>
                  <dd className="font-mono text-slate-900 text-right">{deviceId}</dd>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-slate-500">Proyek Ditugaskan</dt>
                  <dd className="font-semibold text-slate-900 text-right">
                    {assignedProjects.map((p) => p.code).join(', ') || 'BELUM DITENTUKAN'}
                  </dd>
                </div>
                <div className="py-2.5 flex justify-between gap-2">
                  <dt className="text-slate-500">Hak Akses Dashboard Pusat</dt>
                  <dd className="font-semibold text-red-700 text-right">Diblokir (Khusus Kantor Pusat)</dd>
                </div>
              </dl>
              <button
                type="button"
                onClick={logout}
                className="w-full min-h-[48px] rounded-xl border border-red-200 bg-red-50 text-red-800 font-semibold text-sm flex items-center justify-center gap-2 hover:bg-red-100"
              >
                <LogOut className="w-4 h-4" />
                <span>Keluar dari Aplikasi</span>
              </button>
            </div>
          )}
        </main>
      </div>

      {/* Fixed Mobile Bottom Navigation Bar (64px height; 48 + 64 = 112px / 844px = 13.2% < 15% cap) */}
      <nav
        aria-label="Navigasi Mobile Petugas Lapangan"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
      >
        <div className="grid grid-cols-6 h-16">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex flex-col items-center justify-center min-h-[48px] gap-0.5 transition-colors ${
                  active ? 'text-slate-950 font-semibold' : 'text-slate-500'
                }`}
              >
                {item.icon}
                <span className="text-[10px] leading-tight whitespace-nowrap">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};

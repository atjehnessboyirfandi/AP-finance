import React, { useMemo, useState } from 'react';
import { AlertTriangle, Search } from 'lucide-react';
import {
  computeBudgetSummary,
  computeCashPositions,
  formatRupiah,
} from '../../domain/financeEngine';
import {
  CashTransfer,
  CorrectionRequest,
  Project,
  ProjectBudgetLine,
  PROOF_STATUS_LABELS,
  Transaction,
  TX_STATUS_LABELS,
  TxStatus,
  UserProfile,
} from '../../domain/types';

interface HQOverviewAndLedgerProps {
  currentUser: UserProfile;
  projects: Project[];
  budgets: ProjectBudgetLine[];
  transfers: CashTransfer[];
  transactions: Transaction[];
  corrections: CorrectionRequest[];
  onInspectTx: (txId: string) => void;
}

export const HQOverviewAndLedger: React.FC<HQOverviewAndLedgerProps> = ({
  currentUser,
  projects,
  budgets,
  transfers,
  transactions,
  corrections,
  onInspectTx,
}) => {
  const [filterProject, setFilterProject] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [filterCategory, setFilterCategory] = useState('ALL');
  const [filterSearch, setFilterSearch] = useState('');
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [filterMinVal, setFilterMinVal] = useState('');

  const cashSummary = useMemo(
    () => computeCashPositions(projects, transfers, transactions, corrections),
    [projects, transfers, transactions, corrections]
  );

  // All 12 executive indicators from Section 12
  const kpis = useMemo(() => {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const monthPrefix = todayPrefix.slice(0, 7);

    const postedTxs = transactions.filter((t) => t.status === 'dibukukan');
    const todayExpense = postedTxs
      .filter((t) => t.invoiceDate === todayPrefix || t.createdAt.startsWith(todayPrefix))
      .reduce((s, t) => s + t.totalAmount, 0);
    const monthExpense = postedTxs
      .filter((t) => t.invoiceDate.startsWith(monthPrefix) || t.createdAt.startsWith(monthPrefix))
      .reduce((s, t) => s + t.totalAmount, 0);

    const needsVerifyCount = transactions.filter(
      (t) => t.status === 'terkirim' || t.status === 'disetujui' || t.proofStatus === 'perlu_klarifikasi'
    ).length;
    const rejectedCount = transactions.filter((t) => t.status === 'ditolak').length;
    const suspiciousCount = transactions.filter((t) => Boolean(t.suspiciousFlag) || t.overBudget).length;

    let highestAbsorptionProject = { name: 'BELUM DITENTUKAN', pct: 0 };
    for (const proj of projects) {
      const b = computeBudgetSummary(proj, budgets, transactions, corrections);
      if (b.absorptionPct > highestAbsorptionProject.pct) {
        highestAbsorptionProject = { name: proj.code, pct: b.absorptionPct };
      }
    }

    const sortedByLowestCash = [...cashSummary.projects].sort(
      (a, b) => a.projectCashBalance - b.projectCashBalance
    );
    const lowestCashProject = sortedByLowestCash[0];

    return {
      todayExpense,
      monthExpense,
      needsVerifyCount,
      rejectedCount,
      suspiciousCount,
      highestAbsorptionProject,
      lowestCashProject,
    };
  }, [budgets, cashSummary.projects, corrections, projects, transactions]);

  const categories = useMemo(
    () => Array.from(new Set(transactions.map((t) => t.category))),
    [transactions]
  );

  const filteredTransactions = useMemo(() => {
    const q = filterSearch.trim().toLowerCase();
    const minV = Number(filterMinVal) || 0;
    return transactions.filter((tx) => {
      if (filterProject !== 'ALL' && tx.projectId !== filterProject) return false;
      if (filterStatus !== 'ALL' && tx.status !== filterStatus) return false;
      if (filterCategory !== 'ALL' && tx.category !== filterCategory) return false;
      if (filterDateFrom && tx.invoiceDate < filterDateFrom) return false;
      if (filterDateTo && tx.invoiceDate > filterDateTo) return false;
      if (minV > 0 && tx.totalAmount < minV) return false;
      if (q) {
        const hay = `${tx.txNumber} ${tx.vendorName} ${tx.createdByName} ${tx.description} ${tx.invoiceNumber}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, filterProject, filterStatus, filterCategory, filterDateFrom, filterDateTo, filterMinVal, filterSearch]);

  const isPM = currentUser.role === 'project_manager';

  const displayedReconciliationDiff = isPM
    ? cashSummary.totalProjectCashBalance -
      (cashSummary.totalDisbursedToProjects -
        cashSummary.totalReturnedFromProjects -
        cashSummary.totalPostedExpenses)
    : cashSummary.reconciliationDiff;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            {isPM ? 'Dashboard Pengendalian Proyek' : 'Dashboard Konsolidasi Keuangan PT Alas Putra'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {isPM
              ? 'Menampilkan posisi kas, anggaran, dan transaksi khusus proyek yang menjadi tanggung jawab Anda.'
              : 'Seluruh saldo dihitung otomatis dari catatan kas pusat, penyaluran, dan transaksi dibukukan secara real-time.'}
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-600">
          Selisih Rekonsiliasi:{' '}
          <span className={displayedReconciliationDiff === 0 ? 'font-bold text-emerald-700' : 'font-bold text-red-700'}>
            {formatRupiah(displayedReconciliationDiff)}
          </span>
        </div>
      </div>

      {/* 12 Primary Indicators — Flat Hairline Grid (No Nested Cards, No Pill Clutter) */}
      <section aria-label="12 Indikator Keuangan Utama" className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200">
          {isPM ? (
            <div className="p-4">
              <p className="text-xs text-slate-500">1. Dana Diterima Proyek</p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatRupiah(cashSummary.totalDisbursedToProjects)}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Penyaluran dari Kas Pusat (bukan biaya)
              </p>
            </div>
          ) : (
            <div className="p-4">
              <p className="text-xs text-slate-500">1. Saldo Kas Pusat</p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                {formatRupiah(cashSummary.kasPusatBalance)}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Penerimaan: {formatRupiah(cashSummary.kasPusatOpeningAndReceipts)}
              </p>
            </div>
          )}
          <div className="p-4">
            <p className="text-xs text-slate-500">2. Total Dana di Proyek</p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatRupiah(cashSummary.totalProjectCashBalance)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Tersebar di {projects.length} proyek terdaftar
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs text-slate-500">3. Pengeluaran Hari Ini</p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatRupiah(kpis.todayExpense)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">Status dibukukan hari ini</p>
          </div>
          <div className="p-4">
            <p className="text-xs text-slate-500">4. Pengeluaran Bulan Ini</p>
            <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatRupiah(kpis.monthExpense)}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">Total dibukukan: {formatRupiah(cashSummary.totalPostedExpenses)}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200">
          <div className="p-4">
            <p className="text-xs text-slate-500">5. Total Dana Disalurkan</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatRupiah(cashSummary.totalDisbursedToProjects)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">Internal transfer (bukan biaya)</p>
          </div>
          <div className="p-4">
            <p className="text-xs text-slate-500">6. Menunggu Persetujuan</p>
            <p className="text-lg font-bold font-mono tabular-nums text-amber-700 mt-1">
              {formatRupiah(cashSummary.totalPendingApprovals)}
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">Belum mengurangi kas final</p>
          </div>
          <div className="p-4">
            <p className="text-xs text-slate-500">7. Transaksi Ditolak</p>
            <p className="text-lg font-bold font-mono tabular-nums text-red-700 mt-1">
              {kpis.rejectedCount} Transaksi
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Nilai: {formatRupiah(cashSummary.totalRejectedAmount)}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs text-slate-500">8. Memerlukan Verifikasi</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
              {kpis.needsVerifyCount} Transaksi
            </p>
            <p className="text-[11px] text-slate-500 mt-0.5">Menunggu pemeriksaan bukti</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-4">
            <p className="text-xs text-slate-500">9. Penyerapan Anggaran Tertinggi</p>
            <p className="text-base font-bold text-slate-900 mt-1">
              {kpis.highestAbsorptionProject.name} ({kpis.highestAbsorptionProject.pct}%)
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs text-slate-500">10. Sisa Dana Proyek Terendah</p>
            <p className="text-base font-bold text-slate-900 mt-1 font-mono tabular-nums">
              {kpis.lowestCashProject
                ? `${kpis.lowestCashProject.projectCode} · ${formatRupiah(kpis.lowestCashProject.projectCashBalance)}`
                : 'BELUM DITENTUKAN'}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs text-slate-500">11. Belum Dipertanggungjawabkan</p>
            <p className="text-base font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatRupiah(cashSummary.totalUnaccountedFunds)}
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs text-slate-500">12. Indikasi Transaksi Mencurigakan</p>
            <p className={`text-base font-bold font-mono tabular-nums mt-1 ${kpis.suspiciousCount > 0 ? 'text-red-700' : 'text-emerald-700'}`}>
              {kpis.suspiciousCount} Indikasi
            </p>
          </div>
        </div>
      </section>

      {/* Filterable Live Transactions Table */}
      <section aria-label="Daftar Transaksi Terpusat" className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900">
              Daftar Transaksi Proyek ({filteredTransactions.length})
            </h2>
            <p className="text-xs text-slate-500">Klik baris atau tombol Periksa untuk melihat foto faktur, GPS & persetujuan</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Cari toko, nomor transaksi, petugas"
                value={filterSearch}
                onChange={(e) => setFilterSearch(e.target.value)}
                placeholder="Cari toko, no. transaksi, petugas..."
                className="h-10 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-xs text-slate-900"
              />
            </div>

            <select
              aria-label="Filter Proyek"
              value={filterProject}
              onChange={(e) => setFilterProject(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 px-2.5 text-xs bg-white text-slate-900"
            >
              <option value="ALL">Semua Proyek</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter Status Persetujuan"
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 px-2.5 text-xs bg-white text-slate-900"
            >
              <option value="ALL">Semua Status</option>
              {(
                [
                  'terkirim',
                  'menunggu_persetujuan_pm',
                  'menunggu_persetujuan_gm',
                  'disetujui',
                  'diverifikasi',
                  'dibukukan',
                  'ditolak',
                ] as TxStatus[]
              ).map((st) => (
                <option key={st} value={st}>
                  {TX_STATUS_LABELS[st]}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter Kategori"
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 px-2.5 text-xs bg-white text-slate-900"
            >
              <option value="ALL">Semua Kategori</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <input
              type="number"
              aria-label="Nilai Minimal"
              value={filterMinVal}
              onChange={(e) => setFilterMinVal(e.target.value)}
              placeholder="Min. Rp (cth: 5000001)"
              className="h-10 rounded-lg border border-slate-300 px-2.5 text-xs font-mono text-slate-900"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500">Rentang Tanggal Faktur:</span>
            <input
              type="date"
              aria-label="Dari tanggal"
              value={filterDateFrom}
              onChange={(e) => setFilterDateFrom(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 px-2 text-xs font-mono"
            />
            <span className="text-slate-400">s/d</span>
            <input
              type="date"
              aria-label="Sampai tanggal"
              value={filterDateTo}
              onChange={(e) => setFilterDateTo(e.target.value)}
              className="h-9 rounded-lg border border-slate-300 px-2 text-xs font-mono"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-semibold">No. Transaksi & Tgl</th>
                <th className="py-2.5 px-4 font-semibold">Proyek</th>
                <th className="py-2.5 px-4 font-semibold">Toko / Pemasok & Uraian</th>
                <th className="py-2.5 px-4 font-semibold">Kategori</th>
                <th className="py-2.5 px-4 font-semibold text-right">Nilai (Rp)</th>
                <th className="py-2.5 px-4 font-semibold">Status & Bukti</th>
                <th className="py-2.5 px-4 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTransactions.map((tx) => {
                const statusTone =
                  tx.status === 'dibukukan'
                    ? 'text-emerald-700'
                    : tx.status === 'ditolak'
                      ? 'text-red-700'
                      : 'text-amber-800';
                return (
                  <tr
                    key={tx.id}
                    onClick={() => onInspectTx(tx.id)}
                    className="hover:bg-slate-50 transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-mono font-semibold text-slate-900">{tx.txNumber}</p>
                      <p className="text-slate-500 font-mono">{tx.invoiceDate}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{tx.projectId}</p>
                      <p className="text-slate-500 truncate max-w-[180px]">{tx.createdByName}</p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <span>{tx.vendorName}</span>
                        {(tx.suspiciousFlag || tx.overBudget) && (
                          <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" aria-label="Peringatan pengendalian" />
                        )}
                      </p>
                      <p className="text-slate-500 truncate max-w-[240px]">{tx.description}</p>
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{tx.category}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                      {formatRupiah(tx.totalAmount)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className={`font-semibold ${statusTone}`}>{TX_STATUS_LABELS[tx.status]}</p>
                      <p className="text-slate-500">
                        {PROOF_STATUS_LABELS[tx.proofStatus]}
                        {tx.suspiciousFlag ? ' · Indikasi Pemecahan' : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInspectTx(tx.id);
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900 hover:bg-slate-100 cursor-pointer"
                      >
                        Periksa
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filteredTransactions.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    Tidak ada transaksi yang sesuai filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

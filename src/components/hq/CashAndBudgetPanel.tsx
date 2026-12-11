import React, { useMemo, useState } from 'react';
import { ArrowRightLeft, CheckCircle2, XCircle } from 'lucide-react';
import { useFinanceStore } from '../../context/FinanceStoreContext';
import {
  canManageCashTransfers,
  computeBudgetSummary,
  computeCashPositions,
  computeJournalEntries,
  formatDateTimeID,
  formatRupiah,
} from '../../domain/financeEngine';
import {
  Project,
  TRANSFER_TYPE_LABELS,
  TransferType,
} from '../../domain/types';

interface CashAndBudgetPanelProps {
  visibleProjects: Project[];
  activeSubTab: 'kas' | 'anggaran' | 'jurnal';
}

export const CashAndBudgetPanel: React.FC<CashAndBudgetPanelProps> = ({
  visibleProjects,
  activeSubTab,
}) => {
  const { currentUser, data, recordCashTransfer, saveBudgetLine, decideCorrection } =
    useFinanceStore();

  const [transferType, setTransferType] = useState<TransferType>('penyaluran_ke_proyek');
  const [transferProjectId, setTransferProjectId] = useState(visibleProjects[0]?.id || '');
  const [transferAmount, setTransferAmount] = useState('');
  const [transferDocRef, setTransferDocRef] = useState('');
  const [transferDesc, setTransferDesc] = useState('');
  const [transferMsg, setTransferMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [budgetProjectId, setBudgetProjectId] = useState(visibleProjects[0]?.id || '');
  const [budgetCategoryName, setBudgetCategoryName] = useState(
    data.categories[0]?.name || 'Pembelian Material'
  );
  const [initialBudgetVal, setInitialBudgetVal] = useState('');
  const [revisedBudgetVal, setRevisedBudgetVal] = useState('');
  const [revisionReason, setRevisionReason] = useState('');
  const [budgetMsg, setBudgetMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const visibleProjectIds = useMemo(() => new Set(visibleProjects.map((p) => p.id)), [visibleProjects]);

  const scopedTxs = useMemo(
    () => data.transactions.filter((t) => visibleProjectIds.has(t.projectId)),
    [data.transactions, visibleProjectIds]
  );

  const scopedTransfers = useMemo(
    () =>
      currentUser?.role === 'project_manager'
        ? data.transfers.filter((tf) => tf.projectId && visibleProjectIds.has(tf.projectId))
        : data.transfers,
    [currentUser?.role, data.transfers, visibleProjectIds]
  );

  const scopedCorrections = useMemo(
    () => data.corrections.filter((c) => visibleProjectIds.has(c.projectId)),
    [data.corrections, visibleProjectIds]
  );

  const cashSummary = useMemo(
    () => computeCashPositions(visibleProjects, scopedTransfers, scopedTxs, scopedCorrections),
    [visibleProjects, scopedTransfers, scopedTxs, scopedCorrections]
  );

  const journalEntries = useMemo(
    () => computeJournalEntries(scopedTransfers, scopedTxs, scopedCorrections),
    [scopedTransfers, scopedTxs, scopedCorrections]
  );

  const totalDebit = journalEntries.reduce((s, j) => s + j.debit, 0);
  const totalCredit = journalEntries.reduce((s, j) => s + j.credit, 0);

  const handleRecordTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setTransferMsg(null);
    const needsProject =
      transferType === 'penyaluran_ke_proyek' || transferType === 'pengembalian_dari_proyek';
    const proj = visibleProjects.find((p) => p.id === transferProjectId);
    const sourceAccount =
      transferType === 'saldo_awal_pusat'
        ? '3101 Saldo Awal Resmi'
        : transferType === 'penerimaan_kas_pusat'
          ? '4101 Penerimaan Kas / Termin'
          : transferType === 'pengembalian_dari_proyek'
            ? `1102 Kas Proyek (${proj?.code || ''})`
            : '1101 Kas Pusat Banda Aceh';
    const targetAccount =
      transferType === 'penyaluran_ke_proyek'
        ? `1102 Kas Proyek (${proj?.code || ''})`
        : '1101 Kas Pusat Banda Aceh';

    const res = await recordCashTransfer({
      transferType,
      projectId: needsProject ? transferProjectId : undefined,
      amount: Number(transferAmount),
      sourceAccount,
      targetAccount,
      description: transferDesc,
      documentRef: transferDocRef,
    });
    setTransferMsg({ ok: res.ok, text: res.message });
    if (res.ok) {
      setTransferAmount('');
      setTransferDocRef('');
      setTransferDesc('');
    }
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    setBudgetMsg(null);
    const cat = data.categories.find((c) => c.name === budgetCategoryName);
    const initNum = Number(initialBudgetVal) || 0;
    const revNum = revisedBudgetVal ? Number(revisedBudgetVal) : initNum;
    const res = await saveBudgetLine({
      projectId: budgetProjectId,
      categoryCode: cat?.code || 'GEN',
      categoryName: budgetCategoryName,
      initialBudget: initNum,
      revisedBudget: revNum,
      revisionReason: revisionReason || undefined,
    });
    setBudgetMsg({ ok: res.ok, text: res.message });
    if (res.ok) {
      setInitialBudgetVal('');
      setRevisedBudgetVal('');
      setRevisionReason('');
    }
  };

  const selectedBudgetProject =
    visibleProjects.find((p) => p.id === budgetProjectId) || visibleProjects[0];
  const selectedBudgetSummary = selectedBudgetProject
    ? computeBudgetSummary(selectedBudgetProject, data.budgets, scopedTxs, scopedCorrections)
    : null;

  return (
    <div className="space-y-6">
      {activeSubTab === 'kas' && (
        <>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Kas Pusat & Penyaluran Dana Proyek</h1>
              <p className="text-xs text-slate-500">
                Penyaluran dana Kas Pusat ke Proyek dicatat sebagai internal transfer (Debit Kas Proyek / Kredit Kas Pusat), bukan biaya proyek.
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums">
              Rekonsiliasi:{' '}
              <span className={cashSummary.reconciliationDiff === 0 ? 'font-bold text-emerald-700' : 'font-bold text-red-700'}>
                Selisih {formatRupiah(cashSummary.reconciliationDiff)}
              </span>
            </div>
          </div>

          {/* Kas Pusat Form (Admin Keuangan / Super Admin only) */}
          {canManageCashTransfers(currentUser) && (
            <form
              onSubmit={handleRecordTransfer}
              className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
            >
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="w-4 h-4 text-slate-700" />
                <h2 className="text-sm font-bold text-slate-900">Catat Arus Kas Pusat & Penyaluran Dana</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="tf-type" className="block text-xs font-medium text-slate-700 mb-1">
                    Jenis Arus Dana
                  </label>
                  <select
                    id="tf-type"
                    value={transferType}
                    onChange={(e) => setTransferType(e.target.value as TransferType)}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs bg-white text-slate-900"
                  >
                    {(Object.keys(TRANSFER_TYPE_LABELS) as TransferType[]).map((k) => (
                      <option key={k} value={k}>
                        {TRANSFER_TYPE_LABELS[k]}
                      </option>
                    ))}
                  </select>
                </div>

                {(transferType === 'penyaluran_ke_proyek' || transferType === 'pengembalian_dari_proyek') && (
                  <div>
                    <label htmlFor="tf-proj" className="block text-xs font-medium text-slate-700 mb-1">
                      Proyek Tujuan / Asal
                    </label>
                    <select
                      id="tf-proj"
                      value={transferProjectId}
                      onChange={(e) => setTransferProjectId(e.target.value)}
                      className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs bg-white text-slate-900"
                    >
                      {visibleProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.code} — {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label htmlFor="tf-amt" className="block text-xs font-medium text-slate-700 mb-1">
                    Nominal (Rp) *
                  </label>
                  <input
                    id="tf-amt"
                    type="number"
                    min="1"
                    required
                    value={transferAmount}
                    onChange={(e) => setTransferAmount(e.target.value)}
                    placeholder="25000000"
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs font-mono tabular-nums"
                  />
                </div>

                <div>
                  <label htmlFor="tf-doc" className="block text-xs font-medium text-slate-700 mb-1">
                    Nomor Dokumen / SPPD / BA Resmi *
                  </label>
                  <input
                    id="tf-doc"
                    type="text"
                    required
                    value={transferDocRef}
                    onChange={(e) => setTransferDocRef(e.target.value)}
                    placeholder="SPPD-2026-014"
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs font-mono"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="tf-desc" className="block text-xs font-medium text-slate-700 mb-1">
                    Keterangan Resmi *
                  </label>
                  <input
                    id="tf-desc"
                    type="text"
                    required
                    value={transferDesc}
                    onChange={(e) => setTransferDesc(e.target.value)}
                    placeholder="Penyaluran dana operasional lapangan tahap 2 sesuai persetujuan GM"
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs"
                  />
                </div>
              </div>

              {transferMsg && (
                <p
                  className={`text-xs font-medium p-2.5 rounded-lg border ${
                    transferMsg.ok
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  {transferMsg.text}
                </p>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="min-h-[42px] px-5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                >
                  Bukukan Arus Kas (Immutable)
                </button>
              </div>
            </form>
          )}

          {/* Project Cash Subledger Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-900">Buku Kas Per Proyek (Subledger Terpusat)</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Proyek</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Dana Disalurkan</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Pengeluaran Dibukukan</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Pengembalian</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Saldo Kas Proyek</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Menunggu Persetujuan</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Sisa Dapat Digunakan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {cashSummary.projects.map((p) => (
                    <tr key={p.projectId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-mono font-semibold text-slate-900">{p.projectCode}</p>
                        <p className="text-slate-600">{p.projectName}</p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                        {formatRupiah(p.totalDisbursed)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                        {formatRupiah(p.netProjectExpenses)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                        {formatRupiah(p.totalReturned)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatRupiah(p.projectCashBalance)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-700">
                        {formatRupiah(p.pendingApprovalAmount)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-700">
                        {formatRupiah(p.usableFunds)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Transfer History */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-900">Riwayat Arus Kas Pusat & Penyaluran ({scopedTransfers.length})</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">No. Ref & Tanggal</th>
                    <th className="py-2.5 px-4 font-semibold">Jenis Transaksi Kas</th>
                    <th className="py-2.5 px-4 font-semibold">Dokumen & Keterangan</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Nominal (Rp)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {scopedTransfers.map((tf) => (
                    <tr key={tf.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <p className="font-mono font-semibold text-slate-900">{tf.refNumber}</p>
                        <p className="text-slate-500">{formatDateTimeID(tf.createdAt)}</p>
                      </td>
                      <td className="py-2.5 px-4">
                        <p className="font-semibold text-slate-900">{TRANSFER_TYPE_LABELS[tf.transferType]}</p>
                        <p className="text-slate-500">{tf.sourceAccount} → {tf.targetAccount}</p>
                      </td>
                      <td className="py-2.5 px-4">
                        <p className="font-mono text-slate-800">{tf.documentRef}</p>
                        <p className="text-slate-600">{tf.description}</p>
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                        {formatRupiah(tf.amount)}
                      </td>
                    </tr>
                  ))}
                  {scopedTransfers.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-slate-500">
                        Belum ada pencatatan kas pusat. Saldo awal resmi ditandai BELUM DITENTUKAN hingga dimasukkan dengan dokumen resmi.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {activeSubTab === 'anggaran' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Anggaran & Pengendalian Biaya Proyek</h1>
              <p className="text-xs text-slate-500">
                Perbandingan anggaran awal, perubahan, realisasi dibukukan, komitmen disetujui, sisa anggaran, dan persentase serapan.
              </p>
            </div>
            <select
              aria-label="Pilih Proyek untuk Anggaran"
              value={budgetProjectId}
              onChange={(e) => setBudgetProjectId(e.target.value)}
              className="h-10 rounded-lg border border-slate-300 px-3 text-xs font-semibold bg-white text-slate-900"
            >
              {visibleProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
          </div>

          {selectedBudgetSummary && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="grid grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200">
                <div className="p-4">
                  <p className="text-xs text-slate-500">Anggaran Awal</p>
                  <p className="text-base font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {selectedBudgetSummary.totalInitialBudget > 0
                      ? formatRupiah(selectedBudgetSummary.totalInitialBudget)
                      : 'BELUM DITENTUKAN'}
                  </p>
                </div>
                <div className="p-4">
                  <p className="text-xs text-slate-500">Anggaran Perubahan</p>
                  <p className="text-base font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {selectedBudgetSummary.totalRevisedBudget > 0
                      ? formatRupiah(selectedBudgetSummary.totalRevisedBudget)
                      : 'BELUM DITENTUKAN'}
                  </p>
                </div>
                <div className="p-4">
                  <p className="text-xs text-slate-500">Realisasi Dibukukan</p>
                  <p className="text-base font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {formatRupiah(selectedBudgetSummary.totalRealized)}
                  </p>
                </div>
                <div className="p-4">
                  <p className="text-xs text-slate-500">Komitmen Disetujui</p>
                  <p className="text-base font-bold font-mono tabular-nums text-amber-700 mt-1">
                    {formatRupiah(selectedBudgetSummary.totalCommitted)}
                  </p>
                </div>
                <div className="p-4">
                  <p className="text-xs text-slate-500">Sisa & Serapan</p>
                  <p className={`text-base font-bold font-mono tabular-nums mt-1 ${selectedBudgetSummary.overBudget ? 'text-red-700' : 'text-emerald-700'}`}>
                    {formatRupiah(selectedBudgetSummary.remainingBudget)} ({selectedBudgetSummary.absorptionPct}%)
                  </p>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Kategori Pekerjaan</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Anggaran Awal</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Perubahan</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Realisasi</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Komitmen</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Sisa Anggaran</th>
                      <th className="py-2.5 px-4 font-semibold text-right">Serapan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedBudgetSummary.categories.map((cat) => (
                      <tr key={cat.categoryName} className="hover:bg-slate-50/70">
                        <td className="py-2.5 px-4 font-semibold text-slate-900">{cat.categoryName}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatRupiah(cat.initialBudget)}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatRupiah(cat.revisedBudget)}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums">{formatRupiah(cat.realized)}</td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-amber-700">{formatRupiah(cat.committed)}</td>
                        <td className={`py-2.5 px-4 text-right font-mono tabular-nums font-bold ${cat.overBudget ? 'text-red-700' : 'text-slate-900'}`}>
                          {formatRupiah(cat.remaining)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold">
                          {cat.absorptionPct}% {cat.overBudget ? '(MELAMPAUI)' : ''}
                        </td>
                      </tr>
                    ))}
                    {selectedBudgetSummary.categories.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-slate-500">
                          Anggaran kategori proyek ini berstatus BELUM DITENTUKAN.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Budget Editor for Super Admin / Finance Admin */}
          {currentUser && (currentUser.role === 'super_admin' || currentUser.role === 'finance_admin') && (
            <form onSubmit={handleSaveBudget} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-bold text-slate-900">Tetapkan / Revisi Anggaran Kategori (Tidak Mengubah Transaksi Masa Lalu)</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label htmlFor="bdg-cat" className="block text-xs font-medium text-slate-700 mb-1">
                    Kategori
                  </label>
                  <select
                    id="bdg-cat"
                    value={budgetCategoryName}
                    onChange={(e) => setBudgetCategoryName(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs bg-white"
                  >
                    {data.categories.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="bdg-init" className="block text-xs font-medium text-slate-700 mb-1">
                    Anggaran Awal (Rp)
                  </label>
                  <input
                    id="bdg-init"
                    type="number"
                    min="0"
                    required
                    value={initialBudgetVal}
                    onChange={(e) => setInitialBudgetVal(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="bdg-rev" className="block text-xs font-medium text-slate-700 mb-1">
                    Anggaran Perubahan (Rp)
                  </label>
                  <input
                    id="bdg-rev"
                    type="number"
                    min="0"
                    value={revisedBudgetVal}
                    onChange={(e) => setRevisedBudgetVal(e.target.value)}
                    placeholder="Kosongkan jika sama"
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="bdg-reason" className="block text-xs font-medium text-slate-700 mb-1">
                    Dasar Perubahan / Addendum
                  </label>
                  <input
                    id="bdg-reason"
                    type="text"
                    value={revisionReason}
                    onChange={(e) => setRevisionReason(e.target.value)}
                    placeholder="No. Memo Direksi"
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs"
                  />
                </div>
              </div>
              {budgetMsg && (
                <p className={`text-xs font-medium ${budgetMsg.ok ? 'text-emerald-800' : 'text-red-700'}`}>
                  {budgetMsg.text}
                </p>
              )}
              <button
                type="submit"
                className="min-h-[40px] px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
              >
                Simpan Anggaran Kategori
              </button>
            </form>
          )}
        </>
      )}

      {activeSubTab === 'jurnal' && (
        <>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Jurnal Transaksi & Permintaan Koreksi</h1>
              <p className="text-xs text-slate-500">
                Pembukuan berpasangan (double-entry) yang diturunkan otomatis dari transaksi dibukukan, transfer kas, dan koreksi disetujui.
              </p>
            </div>
            <div className="text-xs font-mono tabular-nums text-slate-700">
              Total Debit: <strong>{formatRupiah(totalDebit)}</strong> · Total Kredit: <strong>{formatRupiah(totalCredit)}</strong>
            </div>
          </div>

          {/* Pending & Historical Correction Requests */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-900">
                Permintaan Jurnal Koreksi / Pembalik ({scopedCorrections.length})
              </h2>
            </div>
            {scopedCorrections.length === 0 ? (
              <p className="p-6 text-xs text-slate-500 text-center">
                Belum ada permintaan jurnal koreksi. Untuk mengoreksi transaksi dibukukan, buka detail transaksi dan ajukan koreksi resmi.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {scopedCorrections.map((c) => (
                  <div key={c.id} className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <p className="font-bold text-slate-900">
                        Koreksi {c.originalTxNumber} ({c.projectId}) · Penyesuaian{' '}
                        <span className="font-mono">{formatRupiah(c.adjustmentAmount)}</span>
                      </p>
                      <p className="text-slate-600">
                        Alasan: {c.reason} · Dokumen: <span className="font-mono">{c.supportingDocRef}</span>
                      </p>
                      <p className="text-slate-500">
                        Diajukan oleh {c.requestedByName} · Status: <strong>{c.status}</strong>
                      </p>
                    </div>
                    {c.status === 'menunggu_persetujuan' &&
                      currentUser &&
                      (currentUser.role === 'general_manager' || currentUser.role === 'super_admin') &&
                      c.requestedByUid !== currentUser.uid && (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => decideCorrection(c.id, true)}
                            className="min-h-[38px] px-3 rounded-lg bg-emerald-700 text-white font-semibold flex items-center gap-1 hover:bg-emerald-800"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Setujui & Bukukan
                          </button>
                          <button
                            type="button"
                            onClick={() => decideCorrection(c.id, false)}
                            className="min-h-[38px] px-3 rounded-lg border border-red-300 text-red-700 font-semibold flex items-center gap-1 hover:bg-red-50"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Tolak
                          </button>
                        </div>
                      )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Double-Entry Journal Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-900">Jurnal Umum & Buku Besar ({journalEntries.length} Baris)</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Tanggal & Ref</th>
                    <th className="py-2.5 px-4 font-semibold">Akun (COA)</th>
                    <th className="py-2.5 px-4 font-semibold">Uraian Jurnal</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Debit (Rp)</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Kredit (Rp)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {journalEntries.map((line) => (
                    <tr key={line.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <p className="font-mono font-semibold text-slate-900">{line.refNumber}</p>
                        <p className="text-slate-500">{formatDateTimeID(line.date)}</p>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className="font-mono font-semibold text-slate-900">{line.accountCode}</span>{' '}
                        <span className="text-slate-700">{line.accountName}</span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">{line.description}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {line.debit > 0 ? formatRupiah(line.debit) : '-'}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {line.credit > 0 ? formatRupiah(line.credit) : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

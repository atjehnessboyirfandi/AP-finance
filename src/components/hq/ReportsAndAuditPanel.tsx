import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Search } from 'lucide-react';
import { useFinanceStore } from '../../context/FinanceStoreContext';
import { formatDateTimeID } from '../../domain/financeEngine';
import { Project, ROLE_LABELS } from '../../domain/types';
import {
  exportReportToExcel,
  exportReportToPDF,
  REPORT_CATALOG,
  ReportKind,
} from '../../services/reportExport';

interface ReportsAndAuditPanelProps {
  visibleProjects: Project[];
  activeSubTab: 'laporan' | 'audit';
}

export const ReportsAndAuditPanel: React.FC<ReportsAndAuditPanelProps> = ({
  visibleProjects,
  activeSubTab,
}) => {
  const { mode, currentUser, data } = useFinanceStore();

  const [periodMode, setPeriodMode] = useState<'harian' | 'mingguan' | 'bulanan' | 'khusus'>('bulanan');
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [projectScope, setProjectScope] = useState<string>('ALL');
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [auditSearch, setAuditSearch] = useState('');

  const scopedProjects = useMemo(
    () =>
      projectScope === 'ALL'
        ? visibleProjects
        : visibleProjects.filter((p) => p.id === projectScope),
    [projectScope, visibleProjects]
  );

  const scopedProjectIds = useMemo(() => new Set(scopedProjects.map((p) => p.id)), [scopedProjects]);

  const filteredData = useMemo(() => {
    const today = new Date();
    let startStr = dateFrom;
    let endStr = dateTo;
    if (periodMode === 'harian') {
      startStr = today.toISOString().slice(0, 10);
      endStr = startStr;
    } else if (periodMode === 'mingguan') {
      const w = new Date(today);
      w.setDate(today.getDate() - 7);
      startStr = w.toISOString().slice(0, 10);
      endStr = today.toISOString().slice(0, 10);
    } else if (periodMode === 'bulanan') {
      const m = new Date(today.getFullYear(), today.getMonth(), 1);
      startStr = m.toISOString().slice(0, 10);
      endStr = today.toISOString().slice(0, 10);
    }

    const txs = data.transactions.filter((t) => {
      if (!scopedProjectIds.has(t.projectId)) return false;
      if (t.invoiceDate < startStr || t.invoiceDate > endStr) return false;
      return true;
    });

    const tfs = data.transfers.filter((tf) => {
      if (projectScope !== 'ALL' && tf.projectId && tf.projectId !== projectScope) return false;
      const d = tf.createdAt.slice(0, 10);
      return d >= startStr && d <= endStr;
    });

    const corrs = data.corrections.filter((c) => scopedProjectIds.has(c.projectId));

    return {
      periodLabel: `${startStr} s/d ${endStr} (${periodMode.toUpperCase()})`,
      projectScopeLabel:
        projectScope === 'ALL'
          ? 'Keseluruhan Perusahaan / Proyek Ditugaskan'
          : scopedProjects[0]?.name || projectScope,
      txs,
      tfs,
      corrs,
    };
  }, [data.corrections, data.transactions, data.transfers, dateFrom, dateTo, periodMode, projectScope, scopedProjectIds, scopedProjects]);

  const handleExport = (kind: ReportKind, format: 'pdf' | 'excel') => {
    if (!currentUser) return;
    const ctx = {
      kind,
      periodLabel: filteredData.periodLabel,
      projectScopeLabel: filteredData.projectScopeLabel,
      generatedBy: currentUser,
      isSimulationMode: mode === 'uat_sandbox',
      projects: scopedProjects,
      budgets: data.budgets,
      transfers: filteredData.tfs,
      transactions: filteredData.txs,
      corrections: filteredData.corrs,
      auditLogs: data.auditLogs,
    };
    const file = format === 'pdf' ? exportReportToPDF(ctx) : exportReportToExcel(ctx);
    setExportNotice(`File ${file} berhasil dihasilkan langsung dari data terpusat tanpa mengubah data sumber.`);
  };

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return data.auditLogs;
    return data.auditLogs.filter((l) =>
      `${l.actorName} ${l.action} ${l.entityId} ${l.afterSummary || ''} ${l.reason || ''} ${l.deviceId}`
        .toLowerCase()
        .includes(q)
    );
  }, [auditSearch, data.auditLogs]);

  return (
    <div className="space-y-6">
      {activeSubTab === 'laporan' && (
        <>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Laporan Manajemen Resmi (PDF & Excel)</h1>
            <p className="text-xs text-slate-500">
              Setiap laporan memuat identitas PT Alas Putra Banda Aceh, periode, waktu cetak, pembuat laporan, dan ID unik laporan.
            </p>
          </div>

          {/* Filter Bar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="rep-period" className="block text-xs font-medium text-slate-700 mb-1">
                Periode Laporan
              </label>
              <select
                id="rep-period"
                value={periodMode}
                onChange={(e) => setPeriodMode(e.target.value as 'harian' | 'mingguan' | 'bulanan' | 'khusus')}
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs bg-white text-slate-900"
              >
                <option value="harian">Harian (Hari Ini)</option>
                <option value="mingguan">Mingguan (7 Hari Terakhir)</option>
                <option value="bulanan">Bulanan (Bulan Berjalan)</option>
                <option value="khusus">Rentang Tanggal Khusus</option>
              </select>
            </div>

            <div>
              <label htmlFor="rep-scope" className="block text-xs font-medium text-slate-700 mb-1">
                Cakupan Proyek
              </label>
              <select
                id="rep-scope"
                value={projectScope}
                onChange={(e) => setProjectScope(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs bg-white text-slate-900"
              >
                <option value="ALL">Seluruh Proyek Tersedia</option>
                {visibleProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="rep-from" className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Mulai
              </label>
              <input
                id="rep-from"
                type="date"
                disabled={periodMode !== 'khusus'}
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs font-mono disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="rep-to" className="block text-xs font-medium text-slate-700 mb-1">
                Tanggal Akhir
              </label>
              <input
                id="rep-to"
                type="date"
                disabled={periodMode !== 'khusus'}
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs font-mono disabled:bg-slate-100"
              />
            </div>
          </div>

          {exportNotice && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-900 flex items-center gap-2">
              <Download className="w-4 h-4 shrink-0 text-emerald-700" />
              <span>{exportNotice}</span>
            </div>
          )}

          {/* 9 Official Reports Catalog */}
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
            {REPORT_CATALOG.map((rep) => (
              <div key={rep.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    <span className="font-mono text-slate-500 mr-2">{rep.code}</span>
                    {rep.title}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">{rep.subtitle}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleExport(rep.id, 'pdf')}
                    className="min-h-[40px] px-3.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Unduh PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport(rep.id, 'excel')}
                    className="min-h-[40px] px-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Unduh Excel</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {activeSubTab === 'audit' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Audit Trail Permanen (Append-Only)</h1>
              <p className="text-xs text-slate-500">
                Seluruh aktivitas login, transaksi, persetujuan, perubahan anggaran, dan pengaturan sistem tercatat permanen dan tidak dapat dihapus.
              </p>
            </div>
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Cari log audit"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Cari pengguna, aksi, nomor transaksi..."
                className="h-10 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-xs bg-white"
              />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Waktu</th>
                    <th className="py-2.5 px-4 font-semibold">Pengguna & Peran</th>
                    <th className="py-2.5 px-4 font-semibold">Tindakan & Objek</th>
                    <th className="py-2.5 px-4 font-semibold">Sebelum / Sesudah & Alasan</th>
                    <th className="py-2.5 px-4 font-semibold">Perangkat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredAuditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                        {formatDateTimeID(log.createdAt)}
                      </td>
                      <td className="py-2.5 px-4">
                        <p className="font-semibold text-slate-900">{log.actorName}</p>
                        <p className="text-slate-500">{ROLE_LABELS[log.actorRole] || log.actorRole}</p>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <p className="font-mono font-semibold text-slate-900">{log.action}</p>
                        <p className="text-slate-500">
                          {log.entityType} · {log.entityId}
                        </p>
                      </td>
                      <td className="py-2.5 px-4 text-slate-700">
                        {log.beforeSummary && <p className="text-slate-500">Sebelum: {log.beforeSummary}</p>}
                        {log.afterSummary && <p>Sesudah: {log.afterSummary}</p>}
                        {log.reason && <p className="text-amber-900">Alasan: {log.reason}</p>}
                      </td>
                      <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">{log.deviceId}</td>
                    </tr>
                  ))}
                  {filteredAuditLogs.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        Tidak ada catatan audit yang cocok.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

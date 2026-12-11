import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import {
  computeBudgetSummary,
  computeCashPositions,
  formatDateTimeID,
  formatRupiah,
} from '../domain/financeEngine';
import {
  AuditLog,
  CashTransfer,
  CorrectionRequest,
  Project,
  ProjectBudgetLine,
  PROOF_STATUS_LABELS,
  Transaction,
  TRANSFER_TYPE_LABELS,
  TX_STATUS_LABELS,
  UserProfile,
} from '../domain/types';

export type ReportKind =
  | 'kas_pusat'
  | 'kas_proyek'
  | 'transaksi'
  | 'anggaran_realisasi'
  | 'pengeluaran_kategori'
  | 'pengeluaran_pemasok'
  | 'dana_belum_dipertanggungjawabkan'
  | 'transaksi_ditolak'
  | 'audit_aktivitas';

export const REPORT_CATALOG: { id: ReportKind; code: string; title: string; subtitle: string }[] = [
  { id: 'kas_pusat', code: 'LAP-A', title: 'Laporan Kas Pusat', subtitle: 'Saldo awal, penerimaan, penyaluran, pengembalian, saldo akhir.' },
  { id: 'kas_proyek', code: 'LAP-B', title: 'Laporan Kas Proyek', subtitle: 'Dana diterima, pengeluaran dibukukan, pengembalian, saldo akhir per proyek.' },
  { id: 'transaksi', code: 'LAP-C', title: 'Laporan Transaksi Terpusat', subtitle: 'Daftar transaksi, pemasok, nomor telepon, faktur, status & pemberi persetujuan.' },
  { id: 'anggaran_realisasi', code: 'LAP-D', title: 'Laporan Anggaran & Realisasi', subtitle: 'Anggaran awal, perubahan, realisasi, komitmen, sisa & serapan.' },
  { id: 'pengeluaran_kategori', code: 'LAP-E', title: 'Laporan Pengeluaran per Kategori', subtitle: 'Rekapitulasi biaya dibukukan berdasarkan kategori pekerjaan.' },
  { id: 'pengeluaran_pemasok', code: 'LAP-F', title: 'Laporan Pengeluaran per Pemasok', subtitle: 'Total pembelanjaan per toko/pemasok beserta jumlah faktur.' },
  { id: 'dana_belum_dipertanggungjawabkan', code: 'LAP-G', title: 'Laporan Dana Belum Dipertanggungjawabkan', subtitle: 'Sisa kas proyek yang masih berada di unit proyek.' },
  { id: 'transaksi_ditolak', code: 'LAP-H', title: 'Laporan Transaksi Ditolak & Koreksi', subtitle: 'Daftar transaksi ditolak beserta alasan dan permintaan koreksi.' },
  { id: 'audit_aktivitas', code: 'LAP-I', title: 'Laporan Audit Aktivitas Pengguna', subtitle: 'Jejak audit lengkap tindakan pengguna, perangkat, dan perubahan.' },
];

export interface ReportContext {
  kind: ReportKind;
  periodLabel: string;
  projectScopeLabel: string;
  generatedBy: UserProfile;
  isSimulationMode: boolean;
  projects: Project[];
  budgets: ProjectBudgetLine[];
  transfers: CashTransfer[];
  transactions: Transaction[];
  corrections: CorrectionRequest[];
  auditLogs: AuditLog[];
}

interface TabularReportData {
  reportId: string;
  title: string;
  columns: string[];
  rows: (string | number)[][];
}

function buildReportTable(ctx: ReportContext): TabularReportData {
  const meta = REPORT_CATALOG.find((r) => r.id === ctx.kind)!;
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(0, 14);
  const reportId = `${meta.code}-${stamp}`;
  const cash = computeCashPositions(ctx.projects, ctx.transfers, ctx.transactions, ctx.corrections);

  switch (ctx.kind) {
    case 'kas_pusat': {
      const rows = ctx.transfers.map((tf) => [
        tf.refNumber,
        formatDateTimeID(tf.createdAt),
        TRANSFER_TYPE_LABELS[tf.transferType],
        tf.projectName || 'Kantor Pusat',
        tf.documentRef,
        tf.description,
        formatRupiah(tf.amount),
      ]);
      rows.push([
        'RINGKASAN',
        '-',
        'Saldo Akhir Kas Pusat',
        `Masuk: ${formatRupiah(cash.kasPusatOpeningAndReceipts)}`,
        `Disalurkan: ${formatRupiah(cash.totalDisbursedToProjects)}`,
        `Kembali: ${formatRupiah(cash.totalReturnedFromProjects)}`,
        formatRupiah(cash.kasPusatBalance),
      ]);
      return {
        reportId,
        title: meta.title,
        columns: ['No. Ref', 'Tanggal', 'Jenis Arus Kas', 'Unit/Proyek', 'No. Dokumen', 'Keterangan', 'Nilai (Rp)'],
        rows,
      };
    }

    case 'kas_proyek': {
      const rows = cash.projects.map((p) => [
        p.projectCode,
        p.projectName,
        formatRupiah(p.totalDisbursed),
        formatRupiah(p.netProjectExpenses),
        formatRupiah(p.totalReturned),
        formatRupiah(p.pendingApprovalAmount),
        formatRupiah(p.projectCashBalance),
      ]);
      return {
        reportId,
        title: meta.title,
        columns: ['Kode', 'Nama Proyek', 'Dana Diterima', 'Pengeluaran Dibukukan', 'Pengembalian', 'Menunggu Persetujuan', 'Saldo Akhir Kas'],
        rows,
      };
    }

    case 'transaksi': {
      const rows = ctx.transactions.map((t) => [
        t.txNumber,
        t.invoiceDate,
        t.projectName,
        t.createdByName,
        t.vendorName,
        t.vendorPhone,
        t.invoiceNumber,
        t.category,
        t.description,
        formatRupiah(t.totalAmount),
        TX_STATUS_LABELS[t.status],
        [t.pmApprovedByName, t.gmApprovedByName, t.verifiedByName].filter(Boolean).join(' / ') || '-',
        PROOF_STATUS_LABELS[t.proofStatus],
      ]);
      return {
        reportId,
        title: meta.title,
        columns: [
          'No. Transaksi',
          'Tgl Faktur',
          'Proyek',
          'Petugas',
          'Toko/Pemasok',
          'Telp Penjual',
          'No. Faktur',
          'Kategori',
          'Uraian',
          'Nilai',
          'Status',
          'Pemberi Persetujuan',
          'Verifikasi Bukti',
        ],
        rows,
      };
    }

    case 'anggaran_realisasi': {
      const rows: (string | number)[][] = [];
      for (const proj of ctx.projects) {
        const summary = computeBudgetSummary(proj, ctx.budgets, ctx.transactions, ctx.corrections);
        rows.push([
          proj.code,
          proj.name,
          formatRupiah(summary.totalInitialBudget),
          formatRupiah(summary.totalRevisedBudget),
          formatRupiah(summary.totalRealized),
          formatRupiah(summary.totalCommitted),
          formatRupiah(summary.remainingBudget),
          `${summary.absorptionPct}%`,
        ]);
      }
      return {
        reportId,
        title: meta.title,
        columns: ['Kode', 'Proyek', 'Anggaran Awal', 'Anggaran Perubahan', 'Realisasi', 'Komitmen', 'Sisa Anggaran', 'Serapan'],
        rows,
      };
    }

    case 'pengeluaran_kategori': {
      const map: Record<string, { count: number; total: number }> = {};
      for (const tx of ctx.transactions) {
        if (tx.status !== 'dibukukan') continue;
        if (!map[tx.category]) map[tx.category] = { count: 0, total: 0 };
        map[tx.category].count += 1;
        map[tx.category].total += tx.totalAmount;
      }
      const rows = Object.entries(map).map(([cat, stat]) => [cat, stat.count, formatRupiah(stat.total)]);
      return {
        reportId,
        title: meta.title,
        columns: ['Kategori Pengeluaran', 'Jumlah Transaksi Dibukukan', 'Total Nilai (Rp)'],
        rows,
      };
    }

    case 'pengeluaran_pemasok': {
      const map: Record<string, { phone: string; count: number; total: number }> = {};
      for (const tx of ctx.transactions) {
        if (tx.status === 'ditolak') continue;
        const key = tx.vendorName;
        if (!map[key]) map[key] = { phone: tx.vendorPhone, count: 0, total: 0 };
        map[key].count += 1;
        map[key].total += tx.totalAmount;
      }
      const rows = Object.entries(map).map(([vendor, stat]) => [
        vendor,
        stat.phone,
        stat.count,
        formatRupiah(stat.total),
      ]);
      return {
        reportId,
        title: meta.title,
        columns: ['Nama Toko / Pemasok', 'No. Telepon', 'Jumlah Transaksi', 'Total Transaksi (Rp)'],
        rows,
      };
    }

    case 'dana_belum_dipertanggungjawabkan': {
      const rows = cash.projects.map((p) => [
        p.projectCode,
        p.projectName,
        formatRupiah(p.totalDisbursed),
        formatRupiah(p.netProjectExpenses + p.totalReturned),
        formatRupiah(p.unaccountedFunds),
        formatRupiah(p.usableFunds),
      ]);
      return {
        reportId,
        title: meta.title,
        columns: ['Kode', 'Proyek', 'Dana Disalurkan', 'Sudah Dipertanggungjawabkan', 'Belum Dipertanggungjawabkan', 'Sisa Dana Dapat Digunakan'],
        rows,
      };
    }

    case 'transaksi_ditolak': {
      const rows = ctx.transactions
        .filter((t) => t.status === 'ditolak')
        .map((t) => [
          t.txNumber,
          t.invoiceDate,
          t.projectName,
          t.createdByName,
          t.vendorName,
          formatRupiah(t.totalAmount),
          t.decisionNotes || 'Tidak ada catatan',
        ]);
      return {
        reportId,
        title: meta.title,
        columns: ['No. Transaksi', 'Tanggal', 'Proyek', 'Petugas', 'Toko', 'Nilai', 'Alasan Penolakan'],
        rows,
      };
    }

    case 'audit_aktivitas': {
      const rows = ctx.auditLogs.map((log) => [
        formatDateTimeID(log.createdAt),
        log.actorName,
        log.actorRole,
        log.action,
        `${log.entityType} (${log.entityId})`,
        log.afterSummary || log.reason || '-',
        log.deviceId,
      ]);
      return {
        reportId,
        title: meta.title,
        columns: ['Waktu', 'Pengguna', 'Peran', 'Tindakan', 'Objek', 'Ringkasan / Alasan', 'Perangkat'],
        rows,
      };
    }
  }
}

export function exportReportToPDF(ctx: ReportContext): string {
  const table = buildReportTable(ctx);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const generatedAt = formatDateTimeID(new Date().toISOString());

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('PT ALAS PUTRA — BANDA ACEH', 14, 15);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text('AP Project Finance Control | Sistem Keuangan Terpusat', 14, 21);

  if (ctx.isSimulationMode) {
    doc.setTextColor(180, 83, 9);
    doc.setFont('helvetica', 'bold');
    doc.text('DOKUMEN SIMULASI UJI (UAT) — BUKAN DATA AKTUAL PERUSAHAAN', 14, 27);
    doc.setTextColor(15, 23, 42);
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(table.title.toUpperCase(), 14, ctx.isSimulationMode ? 35 : 30);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const metaY = ctx.isSimulationMode ? 41 : 36;
  doc.text(`ID Laporan: ${table.reportId}   |   Periode: ${ctx.periodLabel}   |   Cakupan: ${ctx.projectScopeLabel}`, 14, metaY);
  doc.text(`Dibuat Oleh: ${ctx.generatedBy.displayName} (${ctx.generatedBy.role})   |   Waktu Cetak: ${generatedAt}`, 14, metaY + 5);

  autoTable(doc, {
    startY: metaY + 9,
    head: [table.columns],
    body: table.rows.length > 0 ? table.rows : [['Tidak ada data pada periode & filter yang dipilih.']],
    styles: { fontSize: 7.5, cellPadding: 2 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
  });

  const filename = `${table.reportId}_${ctx.kind}.pdf`;
  doc.save(filename);
  return filename;
}

export function exportReportToExcel(ctx: ReportContext): string {
  const table = buildReportTable(ctx);
  const generatedAt = formatDateTimeID(new Date().toISOString());

  const headerRows: (string | number)[][] = [
    ['PT ALAS PUTRA — BANDA ACEH'],
    ['AP Project Finance Control — Sistem Keuangan Proyek Terpusat'],
    ...(ctx.isSimulationMode ? [['PERHATIAN: DATA SIMULASI UJI (UAT) — BUKAN DATA AKTUAL PERUSAHAAN']] : []),
    ['Judul Laporan', table.title],
    ['ID Laporan', table.reportId],
    ['Periode', ctx.periodLabel],
    ['Cakupan Proyek', ctx.projectScopeLabel],
    ['Pembuat Laporan', `${ctx.generatedBy.displayName} (${ctx.generatedBy.role})`],
    ['Tanggal Pembuatan', generatedAt],
    [],
    table.columns,
    ...table.rows,
  ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(headerRows);
  XLSX.utils.book_append_sheet(wb, ws, 'Laporan');

  const filename = `${table.reportId}_${ctx.kind}.xlsx`;
  XLSX.writeFile(wb, filename);
  return filename;
}

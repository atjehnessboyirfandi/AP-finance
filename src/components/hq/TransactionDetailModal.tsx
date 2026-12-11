import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileWarning,
  MapPin,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { useFinanceStore } from '../../context/FinanceStoreContext';
import {
  evaluateApprovalAction,
  formatDateTimeID,
  formatRupiah,
} from '../../domain/financeEngine';
import {
  APPROVAL_LEVEL_LABELS,
  PROOF_STATUS_LABELS,
  ProofStatus,
  ROLE_LABELS,
  Transaction,
  TX_STATUS_LABELS,
} from '../../domain/types';

interface TransactionDetailModalProps {
  tx: Transaction | null;
  onClose: () => void;
}

export const TransactionDetailModal: React.FC<TransactionDetailModalProps> = ({ tx, onClose }) => {
  const {
    currentUser,
    processTransactionDecision,
    updateProofStatusOnly,
    requestCorrection,
  } = useFinanceStore();

  const [notes, setNotes] = useState('');
  const [proofChoice, setProofChoice] = useState<ProofStatus>(tx?.proofStatus || 'valid');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Correction form state (for posted immutable transactions)
  const [showCorrection, setShowCorrection] = useState(false);
  const [corrAmount, setCorrAmount] = useState('');
  const [corrReason, setCorrReason] = useState('');
  const [corrDocRef, setCorrDocRef] = useState('');

  if (!tx || !currentUser) return null;

  const pmCheck = evaluateApprovalAction(currentUser, tx, 'pm_approve');
  const gmCheck = evaluateApprovalAction(currentUser, tx, 'gm_approve');
  const finVerifyCheck = evaluateApprovalAction(currentUser, tx, 'finance_verify');
  const finPostCheck = evaluateApprovalAction(
    currentUser,
    { ...tx, proofStatus: proofChoice },
    'finance_post'
  );
  const rejectCheck = evaluateApprovalAction(currentUser, tx, 'reject');

  const isCreator = currentUser.uid === tx.createdByUid;

  const runAction = async (
    action: 'pm_approve' | 'gm_approve' | 'finance_verify' | 'finance_post' | 'reject'
  ) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await processTransactionDecision(tx.id, action, notes, proofChoice);
      setFeedback({ ok: res.ok, msg: res.message });
      if (res.ok) setNotes('');
    } finally {
      setBusy(false);
    }
  };

  const runProofUpdate = async (status: ProofStatus) => {
    setBusy(true);
    setFeedback(null);
    try {
      setProofChoice(status);
      const res = await updateProofStatusOnly(tx.id, status, notes);
      setFeedback({ ok: res.ok, msg: res.message });
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await requestCorrection({
        originalTxId: tx.id,
        adjustmentAmount: Number(corrAmount),
        reason: corrReason,
        supportingDocRef: corrDocRef,
      });
      setFeedback({ ok: res.ok, msg: res.message });
      if (res.ok) {
        setShowCorrection(false);
        setCorrAmount('');
        setCorrReason('');
        setCorrDocRef('');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`Detail Transaksi ${tx.txNumber}`}
    >
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-slate-500">
              {tx.txNumber} · {tx.projectId} · Perangkat {tx.deviceId}
            </p>
            <h2 className="text-lg font-bold text-slate-900">{tx.vendorName}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup detail transaksi"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-sm">
          {/* Risk Alerts */}
          {(tx.suspiciousFlag || tx.overBudget || tx.gpsExceptionReason) && (
            <div className="space-y-2">
              {tx.suspiciousFlag && (
                <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-900 flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Indikasi Pemecahan Transaksi ({tx.suspiciousFlag})</p>
                    <p className="text-xs mt-0.5">
                      Wajib diperiksa Admin Keuangan Pusat. Tidak boleh melewati matriks persetujuan tanpa pemeriksaan.
                    </p>
                  </div>
                </div>
              )}
              {tx.overBudget && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-2.5">
                  <FileWarning className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Melebihi Anggaran Proyek</p>
                    <p className="text-xs mt-0.5">
                      Transaksi diblokir dari pembukuan otomatis sampai perubahan anggaran disahkan kantor pusat.
                    </p>
                  </div>
                </div>
              )}
              {tx.gpsExceptionReason && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 flex items-start gap-2.5">
                  <MapPin className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold">Pengecualian GPS Resmi</p>
                    <p className="text-xs mt-0.5">{tx.gpsExceptionReason}</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Core Summary Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
            <div className="space-y-1.5">
              <p className="text-xs text-slate-500">Nominal Total</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                {formatRupiah(tx.totalAmount)}
              </p>
              <p className="text-xs text-slate-600 font-mono tabular-nums">
                {tx.qty} {tx.unit} × {formatRupiah(tx.unitPrice)}
              </p>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs text-slate-500">Status & Kewenangan</p>
              <p className="text-sm font-bold text-slate-900">{TX_STATUS_LABELS[tx.status]}</p>
              <p className="text-xs text-slate-600">{APPROVAL_LEVEL_LABELS[tx.requiredApprovalLevel]}</p>
              <p className="text-xs text-slate-600">
                Bukti: <span className="font-semibold text-slate-900">{PROOF_STATUS_LABELS[tx.proofStatus]}</span>
              </p>
            </div>
          </div>

          {/* 18-Field Metadata Table */}
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-xs border-t border-slate-100 pt-4">
            <div>
              <dt className="text-slate-500">Proyek</dt>
              <dd className="font-semibold text-slate-900">{tx.projectName}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Petugas Penginput</dt>
              <dd className="font-semibold text-slate-900">{tx.createdByName}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Kategori Pengeluaran</dt>
              <dd className="font-semibold text-slate-900">{tx.category}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Nomor Telepon Penjual</dt>
              <dd className="font-mono font-semibold text-slate-900">{tx.vendorPhone}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Nomor & Tanggal Faktur</dt>
              <dd className="font-mono font-semibold text-slate-900">
                {tx.invoiceNumber} · {tx.invoiceDate}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Metode Pembayaran</dt>
              <dd className="font-semibold text-slate-900">
                {tx.paymentMethod === 'tunai_kas_proyek' ? 'Tunai Kas Proyek' : 'Transfer Rekening Proyek'}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-slate-500">Uraian Pembelian</dt>
              <dd className="font-medium text-slate-900">{tx.description}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Hash SHA-256 Bukti Foto</dt>
              <dd className="font-mono text-[11px] text-slate-700 break-all">{tx.receiptHash}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Koordinat GPS & Waktu Server</dt>
              <dd className="font-mono text-[11px] text-slate-700">
                {tx.gpsLat !== undefined && tx.gpsLng !== undefined
                  ? `${tx.gpsLat}, ${tx.gpsLng} (±${tx.gpsAccuracy ?? 0}m)`
                  : 'Pengecualian GPS'}
                <br />
                Diterima: {formatDateTimeID(tx.createdAt)}
              </dd>
            </div>
          </dl>

          {/* Attached Photos Preview */}
          {tx.attachments && tx.attachments.length > 0 && (
            <div className="space-y-2 border-t border-slate-100 pt-4">
              <h3 className="text-xs font-bold text-slate-900">
                Arsip Foto Kamera ({tx.attachments.length} Lampiran — Tidak Dapat Diubah)
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {tx.attachments.map((att) => (
                  <div key={att.id} className="border border-slate-200 rounded-lg overflow-hidden">
                    <img
                      src={att.dataUrl}
                      alt={`Lampiran ${att.kind} halaman ${att.pageNumber}`}
                      className="w-full h-32 object-cover bg-slate-100"
                    />
                    <div className="p-2 text-[11px] text-slate-600 bg-slate-50">
                      <p className="font-semibold text-slate-900">
                        {att.kind === 'faktur' ? `Faktur Hal.${att.pageNumber}` : 'Foto Barang'} · Skor {att.qualityScore}/100
                      </p>
                      <p className="font-mono text-[10px] truncate">{att.sha256Hash.slice(0, 16)}...</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Approval History */}
          {tx.approvalHistory && tx.approvalHistory.length > 0 && (
            <div className="border-t border-slate-100 pt-4 space-y-2">
              <h3 className="text-xs font-bold text-slate-900">Riwayat Persetujuan & Verifikasi</h3>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {tx.approvalHistory.map((h, idx) => (
                  <div key={idx} className="p-3 text-xs flex flex-wrap justify-between gap-2">
                    <div>
                      <span className="font-semibold text-slate-900">{h.approverName}</span>{' '}
                      <span className="text-slate-500">({ROLE_LABELS[h.approverRole]})</span>
                      <p className="text-slate-600 mt-0.5">{h.notes}</p>
                    </div>
                    <div className="text-right font-mono text-slate-500">
                      <p className="font-sans font-bold text-slate-900 uppercase">{h.decision}</p>
                      <p>{formatDateTimeID(h.decidedAt)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Feedback banner */}
          {feedback && (
            <div
              role="alert"
              className={`p-3 rounded-lg border text-xs font-medium ${
                feedback.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {feedback.msg}
            </div>
          )}

          {/* Action Controls (strictly gated by role & Segregation of Duties) */}
          {tx.status !== 'dibukukan' && tx.status !== 'ditolak' && (
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Tindakan Otorisasi & Verifikasi</h3>

              {isCreator && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3 font-medium">
                  Pemisahan Tugas Aktif: Anda adalah pembuat transaksi ini, sehingga dilarang menyetujui atau memverifikasi transaksi Anda sendiri.
                </p>
              )}

              {!isCreator && (
                <>
                  {currentUser.role === 'finance_admin' && (
                    <div className="space-y-2">
                      <p className="text-xs font-medium text-slate-700">
                        Penilaian Keabsahan Bukti Faktur (Admin Keuangan Pusat):
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {(['valid', 'perlu_klarifikasi', 'tidak_valid'] as ProofStatus[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={busy}
                            onClick={() => runProofUpdate(st)}
                            className={`min-h-[40px] px-3 rounded-lg border text-xs font-semibold transition-colors ${
                              proofChoice === st
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {PROOF_STATUS_LABELS[st]}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <label htmlFor="decision-notes" className="block text-xs font-medium text-slate-700 mb-1">
                      Catatan / Alasan Keputusan
                    </label>
                    <textarea
                      id="decision-notes"
                      rows={2}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Tuliskan catatan pemeriksaan bukti, persetujuan, atau alasan penolakan..."
                      className="w-full rounded-lg border border-slate-300 p-2.5 text-sm text-slate-900"
                    />
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {pmCheck.allowed && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => runAction('pm_approve')}
                        className="min-h-[44px] px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>
                          {tx.requiredApprovalLevel === 'pm_then_gm'
                            ? 'Setujui PM & Teruskan ke GM'
                            : 'Setujui (Project Manager)'}
                        </span>
                      </button>
                    )}

                    {gmCheck.allowed && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => runAction('gm_approve')}
                        className="min-h-[44px] px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>Setujui Final (General Manager)</span>
                      </button>
                    )}

                    {finVerifyCheck.allowed && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => runAction('finance_verify')}
                        className="min-h-[44px] px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                      >
                        Verifikasi Keuangan
                      </button>
                    )}

                    {currentUser.role === 'finance_admin' && (
                      <button
                        type="button"
                        disabled={busy || !finPostCheck.allowed}
                        title={finPostCheck.reason}
                        onClick={() => runAction('finance_post')}
                        className="min-h-[44px] px-4 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 text-white text-xs font-semibold flex items-center gap-1.5"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>Bukukan ke Buku Kas (Immutable)</span>
                      </button>
                    )}

                    {rejectCheck.allowed && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => runAction('reject')}
                        className="min-h-[44px] px-4 rounded-lg border border-red-300 bg-red-50 hover:bg-red-100 text-red-800 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>Tolak Transaksi</span>
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Immutable Posted Transaction -> Formal Correction Request Workflow (Section 11) */}
          {tx.status === 'dibukukan' && (
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs text-slate-600">
                  Transaksi ini telah <strong>DIBUKUKAN (Immutable)</strong> dan tidak dapat diedit atau dihapus.
                </p>
                {(currentUser.role === 'finance_admin' || currentUser.role === 'project_manager') && (
                  <button
                    type="button"
                    onClick={() => setShowCorrection((v) => !v)}
                    className="min-h-[40px] px-3 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                  >
                    {showCorrection ? 'Batal Koreksi' : 'Ajukan Jurnal Koreksi Resmi'}
                  </button>
                )}
              </div>

              {showCorrection && (
                <form onSubmit={handleSubmitCorrection} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                  <p className="text-xs font-bold text-slate-900">
                    Permintaan Jurnal Koreksi / Pembalik (Memerlukan Persetujuan GM / Super Admin)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="corr-amt" className="block text-xs font-medium text-slate-700 mb-1">
                        Nominal Penyesuaian (Negatif untuk pengurangan biaya, cth: -500000)
                      </label>
                      <input
                        id="corr-amt"
                        type="number"
                        required
                        value={corrAmount}
                        onChange={(e) => setCorrAmount(e.target.value)}
                        className="min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm font-mono bg-white"
                      />
                    </div>
                    <div>
                      <label htmlFor="corr-ref" className="block text-xs font-medium text-slate-700 mb-1">
                        Nomor Dokumen Pendukung (Nota Koreksi / BA)
                      </label>
                      <input
                        id="corr-ref"
                        type="text"
                        required
                        value={corrDocRef}
                        onChange={(e) => setCorrDocRef(e.target.value)}
                        placeholder="NK-2026-001"
                        className="min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm font-mono bg-white"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="corr-reason" className="block text-xs font-medium text-slate-700 mb-1">
                      Alasan Koreksi (Tercatat dalam Audit Trail)
                    </label>
                    <textarea
                      id="corr-reason"
                      rows={2}
                      required
                      value={corrReason}
                      onChange={(e) => setCorrReason(e.target.value)}
                      placeholder="Jelaskan kesalahan pencatatan dan dasar dokumen pendukung..."
                      className="w-full rounded-lg border border-slate-300 p-2.5 text-sm bg-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[42px] px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                  >
                    Kirim Permintaan Jurnal Koreksi
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

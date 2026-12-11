import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  MapPin,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { useFinanceStore } from '../../context/FinanceStoreContext';
import {
  determineApprovalLevel,
  formatRupiah,
  validateTransactionInput,
} from '../../domain/financeEngine';
import {
  APPROVAL_LEVEL_LABELS,
  PaymentMethod,
  ReceiptAttachment,
  TxType,
} from '../../domain/types';
import { CameraCaptureModal } from './CameraCaptureModal';

interface FieldTransactionFormProps {
  onSubmittedSuccess: () => void;
}

export const FieldTransactionForm: React.FC<FieldTransactionFormProps> = ({
  onSubmittedSuccess,
}) => {
  const {
    mode,
    currentUser,
    data,
    simulatedOffline,
    submitTransaction,
    saveOfflineDraft,
  } = useFinanceStore();

  const assignedProjects = useMemo(() => {
    if (!currentUser) return [];
    if (currentUser.role === 'field_officer' || currentUser.role === 'project_manager') {
      return data.projects.filter((p) => currentUser.assignedProjectIds.includes(p.id));
    }
    return data.projects;
  }, [currentUser, data.projects]);

  const activeCategories = useMemo(
    () => data.categories.filter((c) => c.active),
    [data.categories]
  );

  const [projectId, setProjectId] = useState(assignedProjects[0]?.id || '');
  const [txType, setTxType] = useState<TxType>('pengeluaran_proyek');
  const [category, setCategory] = useState(activeCategories[0]?.name || 'Pembelian Material');
  const [vendorName, setVendorName] = useState('');
  const [vendorPhone, setVendorPhone] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [qty, setQty] = useState<string>('1');
  const [unit, setUnit] = useState('unit');
  const [unitPrice, setUnitPrice] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('tunai_kas_proyek');
  const [notes, setNotes] = useState('');
  const [stampVerified, setStampVerified] = useState(false);

  // Camera attachments (multi-page faktur + optional barang photo)
  const [attachments, setAttachments] = useState<ReceiptAttachment[]>([]);
  const [cameraModal, setCameraModal] = useState<{ open: boolean; kind: 'faktur' | 'barang' }>({
    open: false,
    kind: 'faktur',
  });

  // Automatic GPS state (NEVER manually editable)
  const [gpsState, setGpsState] = useState<{
    status: 'idle' | 'loading' | 'ok' | 'poor' | 'error';
    lat?: number;
    lng?: number;
    accuracy?: number;
    capturedAt?: string;
    message?: string;
  }>({ status: 'idle' });
  const [useGpsException, setUseGpsException] = useState(false);
  const [gpsExceptionReason, setGpsExceptionReason] = useState('');

  // Stable idempotency submission ID for this form session
  const [clientSubmissionId, setClientSubmissionId] = useState(
    () => `SUB-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
  );

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success' | 'warning'; text: string } | null>(null);

  useEffect(() => {
    if (!projectId && assignedProjects[0]?.id) {
      setProjectId(assignedProjects[0].id);
    }
  }, [assignedProjects, projectId]);

  const acquireGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsState({
        status: 'error',
        message: 'GPS tidak didukung pada perangkat ini. Gunakan pengecualian resmi jika berada di area tanpa sinyal.',
      });
      return;
    }
    setGpsState({ status: 'loading', message: 'Mengambil koordinat GPS otomatis...' });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const acc = Math.round(pos.coords.accuracy);
        const poor = acc > 100;
        setGpsState({
          status: poor ? 'poor' : 'ok',
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
          accuracy: acc,
          capturedAt: new Date().toISOString(),
          message: poor
            ? `Akurasi GPS rendah (±${acc}m). Disarankan mengambil ulang di area terbuka.`
            : `Lokasi GPS terkunci otomatis (akurasi ±${acc}m).`,
        });
      },
      () => {
        setGpsState({
          status: 'error',
          message:
            'GPS tidak tersedia atau izin ditolak. Tekan "Ambil Ulang GPS" atau ajukan Pengecualian GPS tertulis.',
        });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  };

  useEffect(() => {
    acquireGps();
  }, []);

  const qtyNum = Number(qty) || 0;
  const priceNum = Number(unitPrice) || 0;
  const totalAmount = Math.round(qtyNum * priceNum);
  const approvalLevel = totalAmount > 0 ? determineApprovalLevel(totalAmount) : null;
  const selectedProject = assignedProjects.find((p) => p.id === projectId);
  const fakturCount = attachments.filter((a) => a.kind === 'faktur').length;

  const isOfflineNow = simulatedOffline || (typeof navigator !== 'undefined' && !navigator.onLine);

  const resetForm = () => {
    setVendorName('');
    setVendorPhone('');
    setInvoiceNumber('');
    setDescription('');
    setQty('1');
    setUnit('unit');
    setUnitPrice('');
    setNotes('');
    setStampVerified(false);
    setAttachments([]);
    setUseGpsException(false);
    setGpsExceptionReason('');
    setClientSubmissionId(`SUB-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`);
  };

  const handleSaveOffline = () => {
    if (!selectedProject) {
      setFeedback({ type: 'error', text: 'Proyek belum ditetapkan pada akun Anda.' });
      return;
    }
    saveOfflineDraft({
      clientSubmissionId,
      projectId: selectedProject.id,
      projectName: selectedProject.name,
      txType,
      category,
      vendorName,
      vendorPhone,
      invoiceNumber,
      invoiceDate,
      description,
      qty: qtyNum,
      unit,
      unitPrice: priceNum,
      totalAmount,
      paymentMethod,
      notes,
      stampVerified,
      attachments,
      gpsLat: gpsState.lat,
      gpsLng: gpsState.lng,
      gpsAccuracy: gpsState.accuracy,
      gpsCapturedAt: gpsState.capturedAt,
      gpsExceptionReason: useGpsException ? gpsExceptionReason : undefined,
      capturedAt: new Date().toISOString(),
      status: isOfflineNow ? 'belum_terkirim' : 'konsep',
    });
    setFeedback({
      type: 'warning',
      text: 'Tersimpan sebagai Konsep Offline terenkripsi. Konsep ini BELUM resmi dan BELUM mengubah saldo kas sampai berhasil dikirim ke server.',
    });
    resetForm();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (isOfflineNow) {
      handleSaveOffline();
      return;
    }

    const primaryHash = attachments[0]?.sha256Hash || '';
    const check = validateTransactionInput({
      projectId,
      txType,
      category,
      vendorName,
      vendorPhone,
      invoiceNumber,
      invoiceDate,
      description,
      qty: qtyNum,
      unit,
      unitPrice: priceNum,
      paymentMethod,
      stampVerified,
      photoCount: fakturCount,
      receiptHash: primaryHash,
      gpsLat: gpsState.lat,
      gpsLng: gpsState.lng,
      gpsAccuracy: gpsState.accuracy,
      gpsExceptionReason: useGpsException ? gpsExceptionReason : undefined,
    });

    if (!check.valid) {
      setFeedback({ type: 'error', text: check.errors.join(' ') });
      return;
    }

    setSubmitting(true);
    try {
      const res = await submitTransaction({
        clientSubmissionId,
        projectId,
        txType,
        category,
        vendorName,
        vendorPhone,
        invoiceNumber,
        invoiceDate,
        description,
        qty: qtyNum,
        unit,
        unitPrice: priceNum,
        paymentMethod,
        notes,
        stampVerified,
        attachments,
        gpsLat: gpsState.lat,
        gpsLng: gpsState.lng,
        gpsAccuracy: gpsState.accuracy,
        gpsCapturedAt: gpsState.capturedAt,
        gpsExceptionReason: useGpsException ? gpsExceptionReason : undefined,
        capturedAt: new Date().toISOString(),
      });

      if (!res.ok) {
        setFeedback({ type: 'error', text: res.message });
      } else {
        setFeedback({
          type: res.suspiciousWarning ? 'warning' : 'success',
          text: res.suspiciousWarning ? `${res.message} Peringatan: ${res.suspiciousWarning}` : res.message,
        });
        resetForm();
        setTimeout(onSubmittedSuccess, 900);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (assignedProjects.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 text-center space-y-2">
        <AlertTriangle className="w-8 h-8 text-amber-600 mx-auto" />
        <h2 className="text-base font-semibold text-slate-900">Belum Ada Penugasan Proyek</h2>
        <p className="text-sm text-slate-600">
          Akun Anda belum dihubungkan ke unit proyek. Hubungi Super Administrator Kantor Pusat Banda Aceh untuk menetapkan penugasan proyek.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5 pb-8" noValidate>
      {/* Identity Header (Auto fields 1, 2, 3) */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <p className="text-xs text-slate-500">Proyek Ditugaskan (Otomatis)</p>
            {assignedProjects.length === 1 ? (
              <p className="text-sm font-semibold text-slate-900">{selectedProject?.name}</p>
            ) : (
              <select
                aria-label="Pilih Proyek"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                className="mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm font-semibold text-slate-900 bg-white"
              >
                {assignedProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="text-xs text-slate-500 font-mono tabular-nums">
            Petugas: <span className="font-sans font-medium text-slate-800">{currentUser?.displayName}</span>
            {' · '}
            {new Date().toLocaleDateString('id-ID')}
          </div>
        </div>

        {/* Fields 4 & 5 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="tx-type" className="block text-sm font-medium text-slate-800 mb-1">
              Jenis Transaksi
            </label>
            <select
              id="tx-type"
              value={txType}
              onChange={(e) => setTxType(e.target.value as TxType)}
              className="min-h-[46px] w-full rounded-lg border border-slate-300 px-3 text-sm bg-white text-slate-900"
            >
              <option value="pengeluaran_proyek">Pengeluaran Belanja Proyek</option>
              <option value="pengajuan_pembelian">Pengajuan Pembelian (Pra-Persetujuan)</option>
              <option value="pengembalian_dana">Pengembalian Sisa Dana ke Pusat</option>
            </select>
          </div>
          <div>
            <label htmlFor="tx-cat" className="block text-sm font-medium text-slate-800 mb-1">
              Kategori Pengeluaran
            </label>
            <select
              id="tx-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="min-h-[46px] w-full rounded-lg border border-slate-300 px-3 text-sm bg-white text-slate-900"
            >
              {activeCategories.map((c) => (
                <option key={c.id} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Vendor & Invoice Details (Fields 6, 7, 8, 9) */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">Informasi Toko & Faktur</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="vendor-name" className="block text-sm font-medium text-slate-800 mb-1">
              Nama Toko / Pemasok *
            </label>
            <input
              id="vendor-name"
              type="text"
              required
              value={vendorName}
              onChange={(e) => setVendorName(e.target.value)}
              placeholder="Contoh: UD Karya Bangunan"
              className="min-h-[46px] w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="vendor-phone" className="block text-sm font-medium text-slate-800 mb-1">
              Nomor Telepon Penjual *
            </label>
            <input
              id="vendor-phone"
              type="tel"
              required
              value={vendorPhone}
              onChange={(e) => setVendorPhone(e.target.value)}
              placeholder="Contoh: 081265001122"
              className="min-h-[46px] w-full rounded-lg border border-slate-300 px-3 text-sm font-mono text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="invoice-no" className="block text-sm font-medium text-slate-800 mb-1">
              Nomor Faktur / Kuitansi *
            </label>
            <input
              id="invoice-no"
              type="text"
              required
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              placeholder="Contoh: FKT-00125"
              className="min-h-[46px] w-full rounded-lg border border-slate-300 px-3 text-sm font-mono text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="invoice-date" className="block text-sm font-medium text-slate-800 mb-1">
              Tanggal Faktur *
            </label>
            <input
              id="invoice-date"
              type="date"
              required
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              className="min-h-[46px] w-full rounded-lg border border-slate-300 px-3 text-sm font-mono text-slate-900"
            />
          </div>
        </div>
      </div>

      {/* Purchase Items & Auto-Calculated Total (Fields 10–16) */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-semibold text-slate-900">Rincian Pembelian & Nominal</h3>
        <div>
          <label htmlFor="tx-desc" className="block text-sm font-medium text-slate-800 mb-1">
            Uraian Pembelian *
          </label>
          <input
            id="tx-desc"
            type="text"
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Contoh: Pembelian semen 50 zak untuk bronjong segmen utara"
            className="min-h-[46px] w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
          />
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label htmlFor="tx-qty" className="block text-sm font-medium text-slate-800 mb-1">
              Jumlah *
            </label>
            <input
              id="tx-qty"
              type="number"
              min="0.01"
              step="any"
              required
              value={qty}
              onChange={(e) => setQty(e.target.value)}
              className="min-h-[46px] w-full rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="tx-unit" className="block text-sm font-medium text-slate-800 mb-1">
              Satuan *
            </label>
            <input
              id="tx-unit"
              type="text"
              required
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="zak / liter / truk"
              className="min-h-[46px] w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="tx-price" className="block text-sm font-medium text-slate-800 mb-1">
              Harga Satuan (Rp) *
            </label>
            <input
              id="tx-price"
              type="number"
              min="1"
              step="1"
              required
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              placeholder="75000"
              className="min-h-[46px] w-full rounded-lg border border-slate-300 px-3 text-sm font-mono tabular-nums text-slate-900"
            />
          </div>
        </div>

        {/* Auto-calculated total + live approval threshold preview */}
        <div className="rounded-xl bg-slate-900 text-white p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <p className="text-xs text-slate-300">Total Transaksi (Dihitung Otomatis)</p>
            <p className="text-2xl font-bold font-mono tabular-nums tracking-tight" data-testid="computed-total">
              {formatRupiah(totalAmount)}
            </p>
          </div>
          {approvalLevel && (
            <div className="text-xs text-slate-200 sm:text-right">
              <p className="font-semibold text-amber-300">Jalur Persetujuan Wajib:</p>
              <p>{APPROVAL_LEVEL_LABELS[approvalLevel]}</p>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="tx-method" className="block text-sm font-medium text-slate-800 mb-1">
              Metode Pembayaran
            </label>
            <select
              id="tx-method"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
              className="min-h-[46px] w-full rounded-lg border border-slate-300 px-3 text-sm bg-white text-slate-900"
            >
              <option value="tunai_kas_proyek">Tunai Kas Proyek</option>
              <option value="transfer_proyek">Transfer Rekening Proyek</option>
            </select>
          </div>
          <div>
            <label htmlFor="tx-notes" className="block text-sm font-medium text-slate-800 mb-1">
              Keterangan Tambahan
            </label>
            <input
              id="tx-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Opsional: nomor polisi truk / lokasi kirim"
              className="min-h-[46px] w-full rounded-lg border border-slate-300 px-3 text-sm text-slate-900"
            />
          </div>
        </div>
      </div>

      {/* Field 17: Camera-Only Proof & Shop Stamp Confirmation */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Bukti Foto Kamera Langsung *</h3>
            <p className="text-xs text-slate-500">
              Galeri & unggah file dinonaktifkan. Ambil foto langsung dari kamera aplikasi.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-700 font-semibold">
            {fakturCount} Faktur
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setCameraModal({ open: true, kind: 'faktur' })}
            className="min-h-[48px] px-4 py-2.5 rounded-xl bg-slate-900 text-white font-semibold text-sm flex items-center justify-center gap-2 hover:bg-slate-800 transition-colors"
          >
            <Camera className="w-5 h-5" />
            <span>{fakturCount > 0 ? 'Tambah Halaman Faktur' : 'Buka Kamera Faktur *'}</span>
          </button>
          <button
            type="button"
            onClick={() => setCameraModal({ open: true, kind: 'barang' })}
            className="min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 text-slate-800 font-semibold text-sm flex items-center justify-center gap-2 hover:bg-slate-50 transition-colors"
          >
            <Camera className="w-4 h-4" />
            <span>Foto Barang / Material (Opsional)</span>
          </button>
        </div>

        {attachments.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
            {attachments.map((att) => (
              <div key={att.id} className="border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
                <img
                  src={att.dataUrl}
                  alt={`Bukti ${att.kind} halaman ${att.pageNumber}`}
                  className="w-full h-24 object-cover"
                />
                <div className="p-2 text-[11px] text-slate-700 space-y-0.5">
                  <p className="font-semibold">
                    {att.kind === 'faktur' ? `Faktur Hal.${att.pageNumber}` : 'Foto Barang'}
                  </p>
                  <p className="font-mono text-[10px] text-slate-500 truncate">
                    SHA256: {att.sha256Hash.slice(0, 12)}...
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        <label className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200 cursor-pointer min-h-[48px]">
          <input
            type="checkbox"
            checked={stampVerified}
            onChange={(e) => setStampVerified(e.target.checked)}
            className="mt-1 h-5 w-5 rounded border-slate-400 text-slate-900"
          />
          <span className="text-sm text-slate-800">
            Saya memastikan foto faktur memperlihatkan <strong>Nama Toko, Nomor Telepon Penjual, Nominal, dan Stempel Toko</strong> dengan jelas.
          </span>
        </label>
      </div>

      {/* Field 18: Automatic Read-Only GPS Location + Formal Exception */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Lokasi GPS Otomatis *</h3>
            <p className="text-xs text-slate-500">Koordinat diambil langsung dari perangkat, tidak dapat diketik manual.</p>
          </div>
          <button
            type="button"
            onClick={acquireGps}
            className="min-h-[44px] px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 flex items-center gap-1.5 hover:bg-slate-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Ambil Ulang GPS</span>
          </button>
        </div>

        <div
          className={`p-3 rounded-lg border text-sm ${
            gpsState.status === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : gpsState.status === 'poor'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-slate-50 border-slate-200 text-slate-700'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            <MapPin className="w-4 h-4 shrink-0" />
            <span>{gpsState.message || 'Menunggu sinyal GPS...'}</span>
          </div>
          {gpsState.lat !== undefined && gpsState.lng !== undefined && (
            <p className="mt-1 text-xs font-mono tabular-nums">
              Lat: {gpsState.lat} · Lng: {gpsState.lng} · Akurasi: ±{gpsState.accuracy}m
            </p>
          )}
        </div>

        {mode === 'uat_sandbox' && gpsState.status !== 'ok' && (
          <button
            type="button"
            onClick={() =>
              setGpsState({
                status: 'ok',
                lat: selectedProject?.defaultCoords?.lat || 5.2145,
                lng: selectedProject?.defaultCoords?.lng || 96.2452,
                accuracy: 12,
                capturedAt: new Date().toISOString(),
                message: 'Lokasi GPS Simulasi Uji (UAT) terkunci pada area proyek.',
              })
            }
            className="min-h-[44px] px-3 py-2 rounded-lg bg-amber-100 text-amber-950 border border-amber-300 text-xs font-semibold hover:bg-amber-200"
          >
            Gunakan Kunci GPS Proyek (Mode Simulasi UAT)
          </button>
        )}

        <div className="pt-1">
          <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer min-h-[40px]">
            <input
              type="checkbox"
              checked={useGpsException}
              onChange={(e) => setUseGpsException(e.target.checked)}
              className="h-4 w-4 rounded border-slate-400"
            />
            <span>Sinyal GPS tidak tersedia — ajukan Pengecualian GPS Resmi (tercatat dalam Audit Trail)</span>
          </label>
          {useGpsException && (
            <textarea
              aria-label="Alasan Pengecualian GPS Resmi"
              value={gpsExceptionReason}
              onChange={(e) => setGpsExceptionReason(e.target.value)}
              rows={2}
              placeholder="Tuliskan alasan tertulis (minimal 10 karakter), misal: Lokasi lereng sungai tanpa sinyal satelit..."
              className="mt-2 w-full rounded-lg border border-amber-300 bg-amber-50/40 p-3 text-sm text-slate-900"
            />
          )}
        </div>
      </div>

      {/* Feedback Message */}
      {feedback && (
        <div
          role="alert"
          className={`p-4 rounded-xl border text-sm font-medium flex items-start gap-2.5 ${
            feedback.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-900'
              : feedback.type === 'warning'
                ? 'bg-amber-50 border-amber-200 text-amber-950'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-700" />
          ) : (
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-col sm:flex-row gap-3">
        <button
          type="button"
          onClick={handleSaveOffline}
          className="min-h-[48px] px-5 py-3 rounded-xl border border-slate-300 bg-white text-slate-800 font-semibold text-sm flex items-center justify-center gap-2 hover:bg-slate-50"
        >
          <Save className="w-4 h-4" />
          <span>Simpan Konsep Offline</span>
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="min-h-[52px] flex-1 px-5 py-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-semibold text-base flex items-center justify-center gap-2 shadow-sm transition-colors"
        >
          {isOfflineNow ? (
            <>
              <Save className="w-5 h-5" />
              <span>Offline — Simpan ke Antrean Konsep</span>
            </>
          ) : (
            <>
              <Send className="w-5 h-5" />
              <span>{submitting ? 'Mengirim ke Server Pusat...' : 'Kirim Transaksi Resmi'}</span>
            </>
          )}
        </button>
      </div>

      <div className="flex items-center gap-2 text-xs text-slate-500">
        <ShieldCheck className="w-4 h-4 text-slate-400 shrink-0" />
        <span>
          Setelah dikirim ke server, transaksi tidak dapat diubah atau dihapus oleh petugas lapangan.
        </span>
      </div>

      <CameraCaptureModal
        open={cameraModal.open}
        kind={cameraModal.kind}
        pageNumber={fakturCount + 1}
        projectId={projectId || 'PROYEK'}
        vendorName={vendorName}
        amountText={formatRupiah(totalAmount)}
        isSimulationMode={mode === 'uat_sandbox'}
        onClose={() => setCameraModal((prev) => ({ ...prev, open: false }))}
        onCaptured={(att) => setAttachments((prev) => [...prev, att])}
      />
    </form>
  );
};

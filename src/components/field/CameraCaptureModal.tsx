import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { ReceiptAttachment } from '../../domain/types';
import {
  assessImageQuality,
  computeSha256Hex,
  PhotoQualityAssessment,
  renderUatTestReceiptCanvas,
} from '../../services/cryptoAndMedia';

interface CameraCaptureModalProps {
  open: boolean;
  kind: 'faktur' | 'barang';
  pageNumber: number;
  projectId: string;
  vendorName: string;
  amountText: string;
  isSimulationMode: boolean;
  onClose: () => void;
  onCaptured: (attachment: ReceiptAttachment) => void;
}

/**
 * Section 7: Live Camera-Only Capture Modal.
 * STRICTLY NO <input type="file">, NO gallery picker, NO file upload.
 */
export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  open,
  kind,
  pageNumber,
  projectId,
  vendorName,
  amountText,
  isSimulationMode,
  onClose,
  onCaptured,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [quality, setQuality] = useState<PhotoQualityAssessment | null>(null);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setCameraError(null);
    setCameraReady(false);
    setPreviewDataUrl(null);
    setQuality(null);

    async function startCamera() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Kamera perangkat tidak tersedia pada browser ini.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCameraReady(true);
        }
      } catch {
        if (active) {
          setCameraError(
            'Izin kamera ditolak atau perangkat tidak memiliki kamera belakang. Unggah dari galeri tetap diblokir demi keabsahan bukti.'
          );
        }
      }
    }

    startCamera();

    return () => {
      active = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [open]);

  if (!open) return null;

  const captureFromVideo = () => {
    const video = videoRef.current;
    if (!video || !cameraReady) return;
    const canvas = document.createElement('canvas');
    const maxW = 960;
    const scale = video.videoWidth > maxW ? maxW / video.videoWidth : 1;
    canvas.width = Math.max(320, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(240, Math.round(video.videoHeight * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const check = assessImageQuality(canvas);
    setQuality(check);
    setPreviewDataUrl(canvas.toDataURL('image/jpeg', 0.72));
  };

  // Only available inside UAT Sandbox when hardware webcam is absent (e.g. desktop test environment)
  const captureUatSimulationPattern = () => {
    if (!isSimulationMode) return;
    const canvas = renderUatTestReceiptCanvas(
      kind === 'faktur' ? `FAKTUR HAL.${pageNumber}` : 'FOTO BARANG',
      vendorName,
      amountText
    );
    const check = assessImageQuality(canvas);
    setQuality(check);
    setPreviewDataUrl(canvas.toDataURL('image/jpeg', 0.78));
  };

  const handleConfirmPhoto = async () => {
    if (!previewDataUrl || !quality || !quality.acceptable) return;
    setProcessing(true);
    try {
      const capturedAt = new Date().toISOString();
      const sha256Hash = await computeSha256Hex(`${previewDataUrl}|${projectId}|${capturedAt}`);
      onCaptured({
        id: `att-${Date.now().toString(36)}`,
        txId: 'pending',
        projectId,
        kind,
        pageNumber,
        sha256Hash,
        dataUrl: previewDataUrl,
        qualityScore: quality.score,
        capturedAt,
      });
      onClose();
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Kamera Bukti Transaksi"
    >
      <div className="bg-white rounded-2xl w-full max-w-lg overflow-hidden border border-slate-200 shadow-2xl">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {kind === 'faktur' ? `Foto Faktur / Kuitansi (Halaman ${pageNumber})` : 'Foto Barang Diterima di Proyek'}
            </h2>
            <p className="text-xs text-slate-500">Kamera langsung aplikasi — pilih galeri dinonaktifkan</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup kamera"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {!previewDataUrl ? (
            <div className="relative rounded-xl overflow-hidden bg-slate-900 aspect-[4/3] flex items-center justify-center">
              {cameraError ? (
                <div className="p-5 text-center space-y-3">
                  <ShieldAlert className="w-8 h-8 text-amber-400 mx-auto" />
                  <p className="text-sm text-slate-200">{cameraError}</p>
                  {isSimulationMode && (
                    <button
                      type="button"
                      onClick={captureUatSimulationPattern}
                      className="min-h-[44px] px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors"
                    >
                      Ambil Foto Simulasi Uji Kamera (Mode UAT)
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
                  <div className="absolute inset-4 border-2 border-dashed border-white/50 rounded-lg pointer-events-none" />
                </>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100 aspect-[4/3]">
                <img
                  src={previewDataUrl}
                  alt="Pratinjau foto bukti faktur"
                  className="w-full h-full object-contain"
                />
              </div>
              {quality && (
                <div
                  className={`p-3 rounded-lg border text-sm ${
                    quality.acceptable
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-red-50 border-red-200 text-red-900'
                  }`}
                >
                  <div className="font-semibold flex items-center gap-2">
                    {quality.acceptable ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                    ) : (
                      <ShieldAlert className="w-4 h-4 text-red-700 shrink-0" />
                    )}
                    <span>{quality.feedback}</span>
                  </div>
                  <p className="text-xs mt-1 font-mono tabular-nums opacity-80">
                    Skor Kejelasan: {quality.score}/100 · Kecerahan: {quality.brightness} · Ketajaman: {quality.sharpness}
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
            Pastikan foto faktur memperlihatkan: <strong>Nama Toko</strong>, <strong>Nomor Telepon Penjual</strong>,{' '}
            <strong>Tanggal</strong>, <strong>Uraian</strong>, <strong>Nominal</strong>, dan <strong>Stempel Toko</strong>.
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            {!previewDataUrl ? (
              <>
                {isSimulationMode && !cameraError && (
                  <button
                    type="button"
                    onClick={captureUatSimulationPattern}
                    className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50"
                  >
                    Uji Kamera UAT
                  </button>
                )}
                <button
                  type="button"
                  disabled={!cameraReady}
                  onClick={captureFromVideo}
                  className="min-h-[48px] flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white font-semibold text-sm disabled:opacity-40 hover:bg-slate-800 transition-colors"
                >
                  <Camera className="w-5 h-5" />
                  <span>Jepret Foto Sekarang</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewDataUrl(null);
                    setQuality(null);
                  }}
                  className="min-h-[48px] px-4 py-2.5 rounded-xl border border-slate-300 text-slate-800 font-semibold text-sm flex items-center gap-2 hover:bg-slate-50"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Ambil Ulang</span>
                </button>
                <button
                  type="button"
                  disabled={!quality?.acceptable || processing}
                  onClick={handleConfirmPhoto}
                  className="min-h-[48px] flex-1 px-4 py-2.5 rounded-xl bg-emerald-700 text-white font-semibold text-sm disabled:opacity-40 hover:bg-emerald-800 transition-colors"
                >
                  {processing ? 'Menghitung Hash SHA-256...' : 'Gunakan Foto Ini'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

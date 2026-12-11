import React, { useMemo, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
} from '@vis.gl/react-google-maps';
import { AlertTriangle, MapPin } from 'lucide-react';
import { formatDateTimeID, formatRupiah } from '../../domain/financeEngine';
import { Transaction, TX_STATUS_LABELS } from '../../domain/types';

interface TransactionMarkerProps {
  tx: Transaction;
  onInspect: (txId: string) => void;
}

const TransactionMarkerItem: React.FC<TransactionMarkerProps> = ({ tx, onInspect }) => {
  const [open, setOpen] = useState(false);
  const [markerRef, marker] = useAdvancedMarkerRef();

  if (typeof tx.gpsLat !== 'number' || typeof tx.gpsLng !== 'number') return null;

  const isAlert = Boolean(tx.suspiciousFlag || tx.overBudget || tx.status === 'ditolak');
  const isPosted = tx.status === 'dibukukan';

  const pinBg = isAlert ? '#DC2626' : isPosted ? '#16A34A' : '#D97706';
  const pinBorder = isAlert ? '#991B1B' : isPosted ? '#14532D' : '#92400E';

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: tx.gpsLat, lng: tx.gpsLng }}
        title={`${tx.txNumber} — ${tx.vendorName}`}
        onClick={() => setOpen(true)}
      >
        <Pin background={pinBg} borderColor={pinBorder} glyphColor="#FFFFFF" />
      </AdvancedMarker>
      {open && marker && (
        <InfoWindow anchor={marker} maxWidth={280} onCloseClick={() => setOpen(false)}>
          <div className="p-1 space-y-1 text-slate-900">
            <p className="text-[11px] font-mono text-slate-500">{tx.txNumber}</p>
            <p className="text-sm font-bold">{tx.vendorName}</p>
            <p className="text-xs text-slate-700">{tx.projectName}</p>
            <p className="text-sm font-bold font-mono tabular-nums">{formatRupiah(tx.totalAmount)}</p>
            <p className="text-xs text-slate-600">
              {TX_STATUS_LABELS[tx.status]} · Akurasi GPS ±{tx.gpsAccuracy ?? 0}m
            </p>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onInspect(tx.id);
              }}
              className="mt-1 w-full py-1.5 px-2.5 rounded bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
            >
              Periksa Bukti & Detail
            </button>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

interface TransactionMapPanelProps {
  transactions: Transaction[];
  onInspectTx: (txId: string) => void;
}

export const TransactionMapPanel: React.FC<TransactionMapPanelProps> = ({
  transactions,
  onInspectTx,
}) => {
  const apiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string) || '';

  const gpsTransactions = useMemo(
    () => transactions.filter((t) => typeof t.gpsLat === 'number' && typeof t.gpsLng === 'number'),
    [transactions]
  );

  const exceptionTransactions = useMemo(
    () =>
      transactions.filter(
        (t) => Boolean(t.gpsExceptionReason) || (typeof t.gpsAccuracy === 'number' && t.gpsAccuracy > 100)
      ),
    [transactions]
  );

  const defaultCenter = useMemo(() => {
    if (gpsTransactions.length > 0) {
      return { lat: gpsTransactions[0].gpsLat!, lng: gpsTransactions[0].gpsLng! };
    }
    // Aceh / Banda Aceh regional center
    return { lat: 5.2145, lng: 96.2452 };
  }, [gpsTransactions]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Peta Lokasi GPS Transaksi Proyek</h1>
          <p className="text-xs text-slate-500">
            Titik koordinat diambil otomatis dari perangkat petugas lapangan saat pengambilan foto faktur.
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs text-slate-600">
          <span>Hijau: Dibukukan</span>
          <span aria-hidden="true">·</span>
          <span>Kuning: Menunggu Persetujuan</span>
          <span aria-hidden="true">·</span>
          <span>Merah: Perhatian / Ditolak</span>
        </div>
      </div>

      {/* Explicit sized container (CF2) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {apiKey ? (
          <div className="h-[460px] w-full">
            <APIProvider apiKey={apiKey} libraries={['marker']} language="id" region="ID">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                defaultCenter={defaultCenter}
                defaultZoom={8}
                gestureHandling="greedy"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                className="w-full h-full"
              >
                {gpsTransactions.map((tx) => (
                  <TransactionMarkerItem key={tx.id} tx={tx} onInspect={onInspectTx} />
                ))}
              </GoogleMap>
            </APIProvider>
          </div>
        ) : (
          <div className="h-[320px] flex flex-col items-center justify-center p-6 text-center bg-slate-50 space-y-2">
            <MapPin className="w-8 h-8 text-slate-400" />
            <p className="text-sm font-semibold text-slate-800">
              Peta Google Maps memerlukan kunci API VITE_GOOGLE_MAPS_API_KEY
            </p>
            <p className="text-xs text-slate-500 max-w-md">
              Koordinat GPS seluruh transaksi tetap tersimpan dan dapat diaudit melalui tabel lokasi di bawah ini.
            </p>
          </div>
        )}
      </div>

      {/* Coordinates & GPS Exception Audit Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">
            Daftar Jejak Koordinat & Pengecualian GPS ({transactions.length} Transaksi)
          </h2>
          {exceptionTransactions.length > 0 && (
            <span className="text-xs font-semibold text-amber-800 flex items-center gap-1">
              <AlertTriangle className="w-4 h-4" />
              {exceptionTransactions.length} Pengecualian / Akurasi Rendah
            </span>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="py-2.5 px-4 font-semibold">No. Transaksi</th>
                <th className="py-2.5 px-4 font-semibold">Proyek & Toko</th>
                <th className="py-2.5 px-4 font-semibold">Koordinat GPS</th>
                <th className="py-2.5 px-4 font-semibold">Akurasi / Pengecualian</th>
                <th className="py-2.5 px-4 font-semibold">Perangkat & Waktu</th>
                <th className="py-2.5 px-4 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {transactions.map((tx) => (
                <tr key={tx.id} className="hover:bg-slate-50/70">
                  <td className="py-2.5 px-4 font-mono font-semibold text-slate-900 whitespace-nowrap">
                    {tx.txNumber}
                  </td>
                  <td className="py-2.5 px-4">
                    <p className="font-semibold text-slate-900">{tx.vendorName}</p>
                    <p className="text-slate-500">{tx.projectName}</p>
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-slate-700 whitespace-nowrap">
                    {typeof tx.gpsLat === 'number' && typeof tx.gpsLng === 'number'
                      ? `${tx.gpsLat.toFixed(5)}, ${tx.gpsLng.toFixed(5)}`
                      : 'Tidak Tersedia'}
                  </td>
                  <td className="py-2.5 px-4">
                    {tx.gpsExceptionReason ? (
                      <span className="text-amber-800 font-medium">Pengecualian: {tx.gpsExceptionReason}</span>
                    ) : (
                      <span className="font-mono tabular-nums text-slate-700">±{tx.gpsAccuracy ?? 0} m</span>
                    )}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                    <span className="font-mono">{tx.deviceId}</span> · {formatDateTimeID(tx.createdAt)}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onInspectTx(tx.id)}
                      className="px-2.5 py-1.5 rounded-md border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap"
                    >
                      Periksa
                    </button>
                  </td>
                </tr>
              ))}
              {transactions.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    Belum ada transaksi dengan data GPS.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

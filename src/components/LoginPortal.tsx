import React, { useState } from 'react';
import {
  Building2,
  CheckCircle2,
  FlaskConical,
  HardHat,
  Lock,
  ShieldCheck,
  Smartphone,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { useFinanceStore } from '../context/FinanceStoreContext';
import { UserRole } from '../domain/types';

interface UatRoleCard {
  role: UserRole;
  title: string;
  subtitle: string;
  scope: string;
  icon: React.ReactNode;
}

const UAT_ROLE_CARDS: UatRoleCard[] = [
  {
    role: 'finance_admin',
    title: 'Admin Keuangan Pusat',
    subtitle: 'Dashboard Kantor Pusat — Verifikasi, Kas Pusat & Pembukuan',
    scope: 'Semua proyek, penyaluran dana, verifikasi bukti, laporan PDF/Excel',
    icon: <Wallet className="w-4 h-4 text-emerald-700" />,
  },
  {
    role: 'general_manager',
    title: 'General Manager / Pimpinan',
    subtitle: 'Otorisasi Pengeluaran > Rp10.000.000 & Pantauan Eksekutif',
    scope: 'Persetujuan GM, KPI 12 indikator, audit trail & peta GPS',
    icon: <UserCheck className="w-4 h-4 text-slate-800" />,
  },
  {
    role: 'project_manager',
    title: 'Project Manager (Batu Gajah Pidie Jaya)',
    subtitle: 'Persetujuan > Rp5.000.000 & Kontrol Proyek Tertunjuk',
    scope: 'Terisolasi hanya pada proyek AP-BTG-01 (tidak bisa melihat proyek lain)',
    icon: <HardHat className="w-4 h-4 text-amber-700" />,
  },
  {
    role: 'field_officer',
    title: 'Petugas Keuangan Lapangan (Android UI)',
    subtitle: 'Antarmuka Mobile Lapangan — Kamera Langsung & GPS Otomatis',
    scope: '6 menu sederhana lapangan, draf offline, dilarang akses dashboard pusat',
    icon: <Smartphone className="w-4 h-4 text-sky-700" />,
  },
  {
    role: 'super_admin',
    title: 'Super Administrator',
    subtitle: 'Tata Kelola Master Proyek, RBAC 5 Level & Backup JSON',
    scope: 'Konfigurasi proyek & pengguna (tetap dilarang hapus transaksi dibukukan)',
    icon: <ShieldCheck className="w-4 h-4 text-slate-900" />,
  },
];

export const LoginPortal: React.FC = () => {
  const { loginWithGoogle, enterUatSandbox } = useFinanceStore();
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await loginWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal masuk dengan akun Google.';
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('Jendela login ditutup sebelum proses selesai. Silakan coba lagi.');
      } else {
        setAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex flex-col">
      {/* Compact corporate top bar */}
      <header className="bg-white border-b border-slate-200 px-5 sm:px-8 h-14 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded bg-slate-900 text-white flex items-center justify-center font-bold text-xs tracking-wider">
            AP
          </div>
          <div className="leading-tight">
            <div className="text-sm font-bold text-slate-900 tracking-tight">
              AP Project Finance Control
            </div>
            <div className="text-[11px] text-slate-500">
              PT Alas Putra — Kantor Pusat Banda Aceh
            </div>
          </div>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500 font-medium">
          <Lock className="w-3.5 h-3.5 text-emerald-700" />
          <span>Sistem Pengendalian Keuangan Proyek Terpusat</span>
        </div>
      </header>

      {/* Main split content */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-5 sm:px-8 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left column: Production Google Auth + Corporate Control Summary */}
        <section className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6 sm:p-7">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700">
              <Building2 className="w-4 h-4" />
              <span>Akses Operasional Resmi</span>
            </div>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
              Masuk ke Database Pusat
            </h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Seluruh transaksi lapangan, persetujuan berjenjang, kas pusat, dan pembukuan proyek PT Alas Putra tercatat pada satu database terpusat secara real-time.
            </p>

            {authError && (
              <div className="mt-4 p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-800">
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={signingIn}
              data-testid="btn-google-login"
              className="mt-6 w-full h-11 px-4 rounded-md bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.24-.92 2.3-1.96 3.01v2.5h3.17c1.86-1.71 2.93-4.23 2.93-7.21 0-.44-.04-.87-.23-1.28Z"
                />
                <path
                  fill="currentColor"
                  d="M12.17 21c2.65 0 4.88-.88 6.51-2.39l-3.17-2.5c-.88.59-2 .94-3.34.94-2.57 0-4.74-1.73-5.52-4.06H3.38v2.58A9.83 9.83 0 0 0 12.17 21Z"
                />
                <path
                  fill="currentColor"
                  d="M6.65 12.99a5.9 5.9 0 0 1 0-3.98V6.43H3.38a9.84 9.84 0 0 0 0 8.83l3.27-2.27Z"
                />
                <path
                  fill="currentColor"
                  d="M12.17 5.95c1.44 0 2.74.5 3.76 1.47l2.82-2.82C17.04 3.01 14.82 2 12.17 2a9.83 9.83 0 0 0-8.79 5.43l3.27 2.58c.78-2.33 2.95-4.06 5.52-4.06Z"
                />
              </svg>
              <span>
                {signingIn
                  ? 'Memverifikasi Akun...'
                  : 'Masuk dengan Akun Google Perusahaan'}
              </span>
            </button>

            <p className="mt-3 text-xs text-slate-500 leading-relaxed">
              Hak akses (Super Admin, Admin Keuangan, General Manager, Project Manager, atau Petugas Lapangan) ditetapkan secara terpusat oleh Super Administrator.
            </p>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
              Prinsip Pengendalian Internal
            </h2>
            <ul className="mt-3 space-y-2.5 text-xs text-slate-600">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-slate-800">Wajib Bukti Kamera Langsung &amp; GPS:</strong> Tanpa unggah galeri, dilindungi hash SHA-256.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-slate-800">Matriks Otorisasi Ketat:</strong> &le;Rp5 jt verifikasi keuangan, &gt;Rp5 jt PM, &gt;Rp10 jt PM lalu GM.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <span>
                  <strong className="text-slate-800">Pemisahan Kas &amp; Audit Permanen:</strong> Transaksi dibukukan tidak dapat diubah atau dihapus; koreksi hanya via jurnal resmi.
                </span>
              </li>
            </ul>
          </div>
        </section>

        {/* Right column: Isolated UAT Sandbox for immediate evaluation */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-700">
                <FlaskConical className="w-4 h-4" />
                <span>Mode Simulasi Uji Internal (UAT)</span>
              </div>
              <h2 className="mt-1.5 text-lg font-bold text-slate-900">
                Uji Seluruh Peran &amp; Skenario Pengendalian
              </h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Lingkungan simulasi terisolasi di memori browser — <strong>bukan data aktual perusahaan</strong> dan tidak pernah menulis ke database produksi. Gunakan untuk menguji alur lapangan, matriks persetujuan, split-transaction, peta GPS, dan ekspor PDF/Excel.
              </p>
            </div>
          </div>

          <div className="mt-4 divide-y divide-slate-100 border border-slate-200 rounded-md overflow-hidden">
            {UAT_ROLE_CARDS.map((card) => (
              <div
                key={card.role}
                className="p-4 bg-white hover:bg-slate-50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-md bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                    {card.icon}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-900">
                      {card.title}
                    </div>
                    <div className="text-xs text-slate-700 mt-0.5">
                      {card.subtitle}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">
                      {card.scope}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => enterUatSandbox(card.role)}
                  data-testid={`btn-uat-${card.role}`}
                  className="shrink-0 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white hover:bg-slate-900 hover:text-white border border-slate-300 rounded-md transition-colors cursor-pointer"
                >
                  Buka Simulasi
                </button>
              </div>
            ))}
          </div>

          <p className="mt-4 text-[11px] text-slate-500">
            Catatan Integritas Data (Bagian 20): Data operasional aktual perusahaan (saldo awal kas pusat, nomor kontrak resmi, dan anggaran kontrak) tidak pernah dikarang oleh sistem. Pada mode produksi Firebase, nilai resmi yang belum diinput ditandai <span className="font-mono font-semibold text-slate-700">BELUM DITENTUKAN</span>.
          </p>
        </section>
      </main>
    </div>
  );
};

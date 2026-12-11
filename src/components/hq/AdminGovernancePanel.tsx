import React, { useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  FolderPlus,
  RotateCcw,
  Shield,
  Users,
} from 'lucide-react';
import { useFinanceStore } from '../../context/FinanceStoreContext';
import { OFFICIAL_DATA_REQUIREMENTS, UAT_CHECKLIST_20 } from '../../data/initialTemplates';
import { formatRupiah } from '../../domain/financeEngine';
import { ProjectStatus, ROLE_LABELS, UserRole } from '../../domain/types';

interface AdminGovernancePanelProps {
  activeSubTab: 'proyek' | 'admin' | 'dokumentasi';
}

export const AdminGovernancePanel: React.FC<AdminGovernancePanelProps> = ({ activeSubTab }) => {
  const {
    mode,
    currentUser,
    data,
    initializeOfficialTemplates,
    createOrUpdateProject,
    upsertUserRole,
    upsertCategory,
    exportBackupJson,
    restoreBackupJson,
  } = useFinanceStore();

  // Project Form State
  const [pCode, setPCode] = useState('');
  const [pName, setPName] = useState('');
  const [pLocation, setPLocation] = useState('');
  const [pAgency, setPAgency] = useState('BWSS Sumatera I');
  const [pContractNo, setPContractNo] = useState('BELUM DITENTUKAN');
  const [pBudget, setPBudget] = useState('0');
  const [pStatus, setPStatus] = useState<ProjectStatus>('aktif');
  const [pMsg, setPMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Category Form State
  const [cCode, setCCode] = useState('');
  const [cName, setCName] = useState('');
  const [cAcc, setCAcc] = useState('5112');
  const [cMsg, setCMsg] = useState<string | null>(null);

  // Backup / Restore State
  const [backupText, setBackupText] = useState('');
  const [backupMsg, setBackupMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const isSuperAdmin = currentUser?.role === 'super_admin';

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    setPMsg(null);
    const res = await createOrUpdateProject({
      code: pCode,
      name: pName,
      location: pLocation,
      clientAgency: pAgency,
      contractNumber: pContractNo,
      contractValue: null,
      startDate: 'BELUM DITENTUKAN',
      endDate: 'BELUM DITENTUKAN',
      projectManagerUid: '',
      projectManagerName: 'BELUM DITENTUKAN',
      budgetTotal: Number(pBudget) || 0,
      accountCode: `1102-${pCode.slice(-2) || '99'}`,
      status: pStatus,
    });
    setPMsg({ ok: res.ok, text: res.message });
    if (res.ok) {
      setPCode('');
      setPName('');
      setPLocation('');
      setPContractNo('BELUM DITENTUKAN');
      setPBudget('0');
    }
  };

  const handleDownloadBackup = () => {
    const json = exportBackupJson();
    setBackupText(json);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup_ap_pfc_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupMsg({ ok: true, text: 'Snapshot backup JSON berhasil diunduh dan dimuat untuk verifikasi pemulihan.' });
  };

  const handleRestoreBackup = () => {
    const res = restoreBackupJson(backupText);
    setBackupMsg({ ok: res.ok, text: res.message });
  };

  return (
    <div className="space-y-6">
      {/* MASTER PROYEK */}
      {activeSubTab === 'proyek' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold text-slate-900">Master Proyek PT Alas Putra</h1>
              <p className="text-xs text-slate-500">
                Setiap proyek memiliki pembukuan terpisah yang terhubung ke Kas Pusat Banda Aceh. Hanya Super Administrator yang dapat membuat atau mengubah proyek.
              </p>
            </div>
            {isSuperAdmin && mode === 'firebase' && data.projects.length === 0 && (
              <button
                type="button"
                onClick={async () => {
                  const res = await initializeOfficialTemplates();
                  setPMsg({ ok: res.ok, text: res.message });
                }}
                className="min-h-[42px] px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
              >
                Inisialisasi 4 Proyek Awal (Status BELUM DITENTUKAN)
              </button>
            )}
          </div>

          {pMsg && (
            <div
              className={`p-3 rounded-xl border text-xs font-medium ${
                pMsg.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {pMsg.text}
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Kode & Nama Proyek</th>
                    <th className="py-2.5 px-4 font-semibold">Lokasi & Instansi</th>
                    <th className="py-2.5 px-4 font-semibold">No. Kontrak & PM</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Anggaran</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.projects.map((proj) => (
                    <tr key={proj.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <p className="font-mono font-bold text-slate-900">{proj.code}</p>
                        <p className="font-medium text-slate-800">{proj.name}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-slate-900">{proj.location}</p>
                        <p className="text-slate-500">{proj.clientAgency}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-mono text-slate-800">{proj.contractNumber}</p>
                        <p className="text-slate-500">PM: {proj.projectManagerName}</p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {proj.budgetTotal > 0 ? formatRupiah(proj.budgetTotal) : 'BELUM DITENTUKAN'}
                      </td>
                      <td className="py-3 px-4 font-semibold uppercase text-slate-800">{proj.status}</td>
                    </tr>
                  ))}
                  {data.projects.length === 0 && (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        Belum ada master proyek di Firestore. Gunakan tombol Inisialisasi 4 Proyek Awal atau formulir di bawah ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {isSuperAdmin && (
            <form onSubmit={handleCreateProject} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <FolderPlus className="w-4 h-4 text-slate-700" />
                <h2 className="text-sm font-bold text-slate-900">Tambah Proyek Baru (Khusus Super Administrator)</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="np-code" className="block text-xs font-medium text-slate-700 mb-1">
                    Kode Proyek *
                  </label>
                  <input
                    id="np-code"
                    type="text"
                    required
                    value={pCode}
                    onChange={(e) => setPCode(e.target.value)}
                    placeholder="AP-BWSS-05"
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs font-mono uppercase"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="np-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Nama Proyek *
                  </label>
                  <input
                    id="np-name"
                    type="text"
                    required
                    value={pName}
                    onChange={(e) => setPName(e.target.value)}
                    placeholder="Contoh: Normalisasi Sungai Krueng Aceh Paket II"
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="np-loc" className="block text-xs font-medium text-slate-700 mb-1">
                    Lokasi Pekerjaan *
                  </label>
                  <input
                    id="np-loc"
                    type="text"
                    required
                    value={pLocation}
                    onChange={(e) => setPLocation(e.target.value)}
                    placeholder="Aceh Besar"
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="np-agency" className="block text-xs font-medium text-slate-700 mb-1">
                    Instansi / Pemberi Kerja
                  </label>
                  <input
                    id="np-agency"
                    type="text"
                    value={pAgency}
                    onChange={(e) => setPAgency(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="np-contract" className="block text-xs font-medium text-slate-700 mb-1">
                    Nomor Kontrak Resmi
                  </label>
                  <input
                    id="np-contract"
                    type="text"
                    value={pContractNo}
                    onChange={(e) => setPContractNo(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="np-budget" className="block text-xs font-medium text-slate-700 mb-1">
                    Total Anggaran Proyek (Rp, 0 jika BELUM DITENTUKAN)
                  </label>
                  <input
                    id="np-budget"
                    type="number"
                    min="0"
                    value={pBudget}
                    onChange={(e) => setPBudget(e.target.value)}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="np-status" className="block text-xs font-medium text-slate-700 mb-1">
                    Status Proyek
                  </label>
                  <select
                    id="np-status"
                    value={pStatus}
                    onChange={(e) => setPStatus(e.target.value as ProjectStatus)}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-xs bg-white"
                  >
                    <option value="aktif">Aktif</option>
                    <option value="persiapan">Persiapan</option>
                    <option value="ditutup">Ditutup</option>
                  </select>
                </div>
              </div>
              <button
                type="submit"
                className="min-h-[40px] px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
              >
                Simpan Master Proyek
              </button>
            </form>
          )}
        </>
      )}

      {/* ADMIN: RBAC, CATEGORIES & BACKUP */}
      {activeSubTab === 'admin' && (
        <>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Pengaturan Sistem, Hak Akses RBAC & Backup</h1>
            <p className="text-xs text-slate-500">
              Setiap perubahan peran, proyek, kategori, atau pemulihan data dicatat otomatis pada Audit Trail.
            </p>
          </div>

          {/* RBAC User Management */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
              <Users className="w-4 h-4 text-slate-700" />
              <h2 className="text-sm font-bold text-slate-900">Daftar Pengguna & Matriks Hak Akses (5 Level RBAC)</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Nama & Email</th>
                    <th className="py-2.5 px-4 font-semibold">Peran RBAC</th>
                    <th className="py-2.5 px-4 font-semibold">Proyek Ditugaskan</th>
                    <th className="py-2.5 px-4 font-semibold">Status & MFA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.users.map((u) => (
                    <tr key={u.uid}>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900">{u.displayName}</p>
                        <p className="text-slate-500 font-mono text-[11px]">{u.email}</p>
                      </td>
                      <td className="py-3 px-4">
                        {isSuperAdmin ? (
                          <select
                            aria-label={`Ubah peran ${u.displayName}`}
                            value={u.role}
                            onChange={(e) =>
                              upsertUserRole({
                                uid: u.uid,
                                displayName: u.displayName,
                                email: u.email,
                                role: e.target.value as UserRole,
                                assignedProjectIds: u.assignedProjectIds,
                                active: u.active,
                              })
                            }
                            className="h-9 rounded-lg border border-slate-300 px-2 text-xs bg-white"
                          >
                            {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                              <option key={r} value={r}>
                                {ROLE_LABELS[r]}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="font-semibold text-slate-800">{ROLE_LABELS[u.role]}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-700">
                        {u.role === 'super_admin' || u.role === 'finance_admin' || u.role === 'general_manager'
                          ? 'Seluruh Proyek (Kantor Pusat)'
                          : u.assignedProjectIds.join(', ') || 'BELUM DITUGASKAN'}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={u.active ? 'text-emerald-700 font-semibold' : 'text-red-700 font-semibold'}>
                          {u.active ? 'Aktif' : 'Nonaktif'}
                        </span>
                        <span aria-hidden="true"> · </span>
                        <span className="text-slate-600">{u.mfaEnabled ? 'MFA Aktif' : 'Standar'}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Categories Management */}
          {isSuperAdmin && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-slate-700" />
                <h2 className="text-sm font-bold text-slate-900">Kategori Pengeluaran & Kode Rekening (COA)</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                {data.categories.map((c) => (
                  <div key={c.id} className="p-2.5 rounded-lg border border-slate-200 flex items-center justify-between">
                    <div>
                      <p className="font-semibold text-slate-900">{c.name}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {c.code} · Akun {c.accountCode}
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold text-emerald-700">
                      {c.active ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </div>
                ))}
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await upsertCategory({ code: cCode, name: cName, accountCode: cAcc, active: true });
                  setCMsg(res.message);
                  if (res.ok) {
                    setCCode('');
                    setCName('');
                  }
                }}
                className="flex flex-wrap items-end gap-2 pt-2 border-t border-slate-100"
              >
                <div>
                  <label htmlFor="cat-code" className="block text-xs text-slate-600 mb-1">Kode</label>
                  <input
                    id="cat-code"
                    required
                    value={cCode}
                    onChange={(e) => setCCode(e.target.value)}
                    placeholder="K3"
                    className="h-9 w-24 rounded-lg border border-slate-300 px-2.5 text-xs font-mono uppercase"
                  />
                </div>
                <div className="flex-1 min-w-[180px]">
                  <label htmlFor="cat-name" className="block text-xs text-slate-600 mb-1">Nama Kategori Baru</label>
                  <input
                    id="cat-name"
                    required
                    value={cName}
                    onChange={(e) => setCName(e.target.value)}
                    placeholder="Keselamatan Kerja (K3)"
                    className="h-9 w-full rounded-lg border border-slate-300 px-2.5 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="cat-acc" className="block text-xs text-slate-600 mb-1">Kode Akun</label>
                  <input
                    id="cat-acc"
                    required
                    value={cAcc}
                    onChange={(e) => setCAcc(e.target.value)}
                    className="h-9 w-24 rounded-lg border border-slate-300 px-2.5 text-xs font-mono"
                  />
                </div>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                >
                  Tambah Kategori
                </button>
              </form>
              {cMsg && <p className="text-xs text-emerald-800 font-medium">{cMsg}</p>}
            </div>
          )}

          {/* Backup & Restore Tool (Test 20) */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Database className="w-4 h-4 text-slate-700" />
                <h2 className="text-sm font-bold text-slate-900">Backup & Pengujian Pemulihan Database</h2>
              </div>
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="min-h-[38px] px-3.5 rounded-lg bg-slate-900 text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh Snapshot Backup (JSON)</span>
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Untuk produksi Firestore, aktifkan jadwal Point-in-Time Recovery (PITR) & ekspor harian terjadwal ke Google Cloud Storage bucket terkunci. Di bawah ini tersedia uji verifikasi pemulihan snapshot JSON.
            </p>
            {backupMsg && (
              <p className={`text-xs font-medium ${backupMsg.ok ? 'text-emerald-800' : 'text-red-700'}`}>
                {backupMsg.text}
              </p>
            )}
            <textarea
              aria-label="Payload Backup JSON untuk Pemulihan"
              rows={4}
              value={backupText}
              onChange={(e) => setBackupText(e.target.value)}
              placeholder='Klik "Unduh Snapshot Backup" atau tempel file JSON backup untuk menguji pemulihan...'
              className="w-full rounded-lg border border-slate-300 p-3 text-[11px] font-mono text-slate-800"
            />
            {isSuperAdmin && (
              <button
                type="button"
                disabled={!backupText.trim()}
                onClick={handleRestoreBackup}
                className="min-h-[38px] px-3.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-40 flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Uji Pemulihan Snapshot Backup</span>
              </button>
            )}
          </div>
        </>
      )}

      {/* DOKUMENTASI, KEBUTUHAN DATA RESMI & DAFTAR UJI 20 POIN */}
      {activeSubTab === 'dokumentasi' && (
        <>
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              Dokumentasi Sistem, Kebutuhan Data Resmi & Matriks Pengujian
            </h1>
            <p className="text-xs text-slate-500">
              Sesuai standar penyerahan PT Alas Putra Banda Aceh: tidak ada data aktual yang direkayasa; kebutuhan data resmi yang belum tersedia ditandai BELUM DITENTUKAN.
            </p>
          </div>

          {/* Daftar Kebutuhan Data Resmi (Section 20) */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-900">1. Daftar Kebutuhan Data Resmi (Status: BELUM DITENTUKAN)</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Kebutuhan Data Perusahaan</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                    <th className="py-2.5 px-4 font-semibold">Sumber Dokumen Resmi</th>
                    <th className="py-2.5 px-4 font-semibold">Penanggung Jawab</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {OFFICIAL_DATA_REQUIREMENTS.map((req, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5 px-4 font-semibold text-slate-900">{req.item}</td>
                      <td className="py-2.5 px-4 font-mono font-bold text-amber-800">{req.status}</td>
                      <td className="py-2.5 px-4 text-slate-600">{req.source}</td>
                      <td className="py-2.5 px-4 text-slate-700">{req.owner}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Guides Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 text-xs text-slate-700">
              <h2 className="text-sm font-bold text-slate-900">2. Panduan Petugas Lapangan</h2>
              <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                <li>Masuk menggunakan akun pribadi yang telah didaftarkan kantor pusat.</li>
                <li>Buka menu <strong>Input Transaksi</strong> dan lengkapi data toko, nomor telepon penjual, nomor faktur, serta rincian barang.</li>
                <li>Tekan <strong>Buka Kamera Faktur</strong> untuk memotret faktur langsung (pastikan stempel toko & tulisan terbaca jelas).</li>
                <li>Pastikan koordinat GPS terkunci otomatis; bila di lokasi tanpa sinyal, isi Pengecualian GPS tertulis.</li>
                <li>Jika internet terputus, tekan <strong>Simpan Konsep Offline</strong> lalu kirim ulang dari Beranda saat sinyal kembali.</li>
              </ol>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 text-xs text-slate-700">
              <h2 className="text-sm font-bold text-slate-900">3. Panduan Administrator & Keuangan Pusat</h2>
              <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                <li>Inisialisasi 4 proyek awal dan masukkan nomor kontrak, RAP anggaran, serta SK penugasan akun pegawai.</li>
                <li>Catat <strong>Saldo Awal Resmi Kas Pusat</strong> berdasarkan Berita Acara Rekonsiliasi sebelum penyaluran dana.</li>
                <li>Salurkan dana ke proyek melalui menu <strong>Kas Pusat</strong> (internal transfer, bukan biaya).</li>
                <li>Periksa setiap foto faktur, hash SHA-256, stempel, lokasi peta GPS, dan indikasi pemecahan transaksi sebelum membukukan.</li>
                <li>Bila terjadi kesalahan setelah dibukukan, ajukan <strong>Jurnal Koreksi Resmi</strong> (dilarang menghapus transaksi).</li>
              </ol>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2 text-xs text-slate-700">
              <h2 className="text-sm font-bold text-slate-900">4. Arsitektur Teknis & Rencana Backup</h2>
              <ul className="list-disc list-inside space-y-1.5 leading-relaxed">
                <li><strong>Database Tunggal:</strong> Cloud Firestore terpusat dengan sinkronisasi real-time dan aturan keamanan RBAC server-side (<code>firestore.rules</code>).</li>
                <li><strong>Integritas Bukti:</strong> Kamera internal + uji ketajaman/kecerahan + hash SHA-256 + arsip lampiran tidak dapat diubah.</li>
                <li><strong>Backup & Pemulihan:</strong> Ekspor otomatis harian Cloud Firestore + PITR 7 hari + uji pemulihan berkala tiap bulan oleh Super Administrator.</li>
                <li><strong>Tahap Go-Live:</strong> Uji percontohan di 1 proyek (Batu Gajah) → rekonsiliasi saldo awal → pelatihan petugas → aktivasi seluruh proyek BWSS.</li>
              </ul>
            </div>
          </div>

          {/* 20-Item Mandatory Test Matrix */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-900">5. Matriks Verifikasi 20 Pengujian Wajib (Bagian 18)</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="py-2 px-4 font-semibold w-12">No</th>
                    <th className="py-2 px-4 font-semibold">Area Kontrol</th>
                    <th className="py-2 px-4 font-semibold">Skenario Pengujian Wajib</th>
                    <th className="py-2 px-4 font-semibold">Mekanisme Verifikasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {UAT_CHECKLIST_20.map((item) => (
                    <tr key={item.id}>
                      <td className="py-2 px-4 font-mono text-slate-500">{item.id}</td>
                      <td className="py-2 px-4 font-semibold text-slate-900 whitespace-nowrap">{item.category}</td>
                      <td className="py-2 px-4 text-slate-700">{item.requirement}</td>
                      <td className="py-2 px-4 text-emerald-700 font-semibold whitespace-nowrap flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>{item.verifiedBy}</span>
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

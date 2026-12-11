import { OfflineDraft } from '../domain/types';

const DEVICE_ID_KEY = 'ap_pfc_device_id_v1';
const OFFLINE_VAULT_KEY = 'ap_pfc_offline_vault_v1';

export function getOrCreateDeviceId(): string {
  if (typeof window === 'undefined') return 'DEV-SERVER';
  let id = window.localStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    const rand = Math.random().toString(36).slice(2, 10).toUpperCase();
    const isAndroid = /android/i.test(navigator.userAgent || '');
    id = `${isAndroid ? 'ANDROID' : 'WEB'}-${rand}`;
    window.localStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

export async function computeSha256Hex(input: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Deterministic fallback hash if subtle crypto unavailable in non-secure context
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  return (
    Math.abs(h1).toString(16).padStart(8, '0') +
    Math.abs(h2).toString(16).padStart(8, '0') +
    Math.abs(h1 ^ h2).toString(16).padStart(8, '0') +
    Math.abs(h1 + h2).toString(16).padStart(8, '0')
  );
}

export interface PhotoQualityAssessment {
  acceptable: boolean;
  score: number;
  brightness: number;
  sharpness: number;
  feedback: string;
}

/**
 * Inspects captured canvas frame for brightness and edge sharpness (Laplacian variance)
 * to reject blurry, dark, or unreadable receipts (Section 7).
 */
export function assessImageQuality(canvas: HTMLCanvasElement): PhotoQualityAssessment {
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width === 0 || canvas.height === 0) {
    return {
      acceptable: false,
      score: 0,
      brightness: 0,
      sharpness: 0,
      feedback: 'Gambar kosong atau kamera belum siap.',
    };
  }

  const sampleW = Math.min(canvas.width, 160);
  const sampleH = Math.min(canvas.height, 120);
  const off = document.createElement('canvas');
  off.width = sampleW;
  off.height = sampleH;
  const offCtx = off.getContext('2d');
  if (!offCtx) {
    return { acceptable: true, score: 80, brightness: 128, sharpness: 25, feedback: 'Kualitas baik.' };
  }
  offCtx.drawImage(canvas, 0, 0, sampleW, sampleH);
  const { data } = offCtx.getImageData(0, 0, sampleW, sampleH);

  const gray = new Float32Array(sampleW * sampleH);
  let brightnessSum = 0;
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    gray[p] = lum;
    brightnessSum += lum;
  }
  const brightness = brightnessSum / gray.length;

  let lapSum = 0;
  let lapSqSum = 0;
  let count = 0;
  for (let y = 1; y < sampleH - 1; y++) {
    for (let x = 1; x < sampleW - 1; x++) {
      const idx = y * sampleW + x;
      const lap =
        gray[idx - sampleW] +
        gray[idx + sampleW] +
        gray[idx - 1] +
        gray[idx + 1] -
        4 * gray[idx];
      lapSum += lap;
      lapSqSum += lap * lap;
      count++;
    }
  }
  const meanLap = count > 0 ? lapSum / count : 0;
  const variance = count > 0 ? lapSqSum / count - meanLap * meanLap : 0;
  const sharpness = Math.sqrt(Math.max(0, variance));

  if (brightness < 38) {
    return {
      acceptable: false,
      score: Math.round(brightness),
      brightness: Math.round(brightness),
      sharpness: Math.round(sharpness),
      feedback: 'Foto terlalu gelap. Nyalakan lampu/pindah ke tempat terang dan ambil ulang.',
    };
  }
  if (brightness > 248) {
    return {
      acceptable: false,
      score: 30,
      brightness: Math.round(brightness),
      sharpness: Math.round(sharpness),
      feedback: 'Foto terlalu silau/putih sehingga teks faktur tidak terbaca. Ambil ulang.',
    };
  }
  if (sharpness < 6) {
    return {
      acceptable: false,
      score: Math.min(45, Math.round(sharpness * 6)),
      brightness: Math.round(brightness),
      sharpness: Math.round(sharpness),
      feedback: 'Foto buram atau tidak fokus. Pastikan tulisan faktur dan stempel toko terbaca jelas.',
    };
  }

  const score = Math.min(100, Math.max(65, Math.round(50 + sharpness * 1.5)));
  return {
    acceptable: true,
    score,
    brightness: Math.round(brightness),
    sharpness: Math.round(sharpness),
    feedback: 'Kualitas foto layak dan terbaca.',
  };
}

/**
 * Generates an unmistakable UAT simulation receipt image on a canvas
 * ONLY used inside Mode Simulasi Uji when a test device lacks a physical webcam.
 */
export function renderUatTestReceiptCanvas(label: string, vendor: string, amountText: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 420;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 640, 420);

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, 592, 372);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 22px monospace';
  ctx.fillText(vendor || 'TOKO CONTOH SIMULASI UJI', 48, 72);

  ctx.font = '16px monospace';
  ctx.fillStyle = '#334155';
  ctx.fillText(`DOKUMEN UJI KAMERA — ${label}`, 48, 108);
  ctx.fillText(`WAKTU TANGKAP: ${new Date().toLocaleString('id-ID')}`, 48, 138);
  ctx.fillText(`NOMINAL FAKTUR: ${amountText}`, 48, 174);
  ctx.fillText('CATATAN: BUKTI SIMULASI UAT (BUKAN DATA AKTUAL)', 48, 210);

  // Draw crisp mock shop stamp ring
  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(490, 290, 64, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#1d4ed8';
  ctx.font = 'bold 13px monospace';
  ctx.fillText('STEMPEL TOKO', 442, 286);
  ctx.fillText('TERVERIFIKASI', 438, 306);

  return canvas;
}

/**
 * Obfuscated local offline draft vault (Section 16).
 * Offline drafts NEVER alter official balances or ledger until synced to server.
 */
function encodeVaultPayload(raw: string): string {
  const bytes = new TextEncoder().encode(raw);
  const xorKey = 0x5a;
  const scrambled = Array.from(bytes, (b) => b ^ xorKey);
  return btoa(String.fromCharCode(...scrambled));
}

function decodeVaultPayload(encoded: string): string {
  const bin = atob(encoded);
  const xorKey = 0x5a;
  const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0) ^ xorKey);
  return new TextDecoder().decode(bytes);
}

export function loadOfflineDrafts(): OfflineDraft[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_VAULT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(decodeVaultPayload(raw));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOfflineDrafts(drafts: OfflineDraft[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(OFFLINE_VAULT_KEY, encodeVaultPayload(JSON.stringify(drafts)));
  } catch {
    // Ignore quota errors gracefully
  }
}

import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  detail?: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error?.message || 'Terjadi kesalahan tidak terduga pada aplikasi.';
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === 'string') {
        const isPermission =
          parsed.error.toLowerCase().includes('permission') ||
          parsed.error.toLowerCase().includes('insufficient');
        return {
          hasError: true,
          message: isPermission
            ? 'Akses ditolak oleh aturan keamanan database pusat. Pastikan akun Anda aktif dan memiliki kewenangan proyek yang sesuai.'
            : parsed.error,
          detail: `Operasi: ${parsed.operationType || '-'} | Path: ${parsed.path || '-'}`,
        };
      }
    } catch {
      // Not a structured Firestore error JSON
    }
    return {
      hasError: true,
      message: raw,
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('AP Project Finance Control ErrorBoundary:', error, info.componentStack);
  }

  handleReload = (): void => {
    window.location.reload();
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-6 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-md bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-700" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base font-bold text-slate-900">
                  Gangguan Sistem Terdeteksi
                </h1>
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                  {this.state.message}
                </p>
                {this.state.detail && (
                  <p className="mt-2 text-xs font-mono text-slate-500 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5 break-all">
                    {this.state.detail}
                  </p>
                )}
              </div>
            </div>
            <div className="mt-5 pt-4 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                Muat Ulang Aplikasi
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

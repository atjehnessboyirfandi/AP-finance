import React, { useEffect, useState } from 'react';
import { LogOut, ShieldAlert } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginPortal } from './components/LoginPortal';
import { FieldMobileShell } from './components/field/FieldMobileShell';
import { HQDashboardShell } from './components/hq/HQDashboardShell';
import { FinanceStoreProvider, useFinanceStore } from './context/FinanceStoreContext';
import { canAccessHQDashboard } from './domain/financeEngine';

const AppRouter: React.FC = () => {
  const { mode, authReady, currentUser, logout } = useFinanceStore();

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="text-center">
          <div className="w-10 h-10 mx-auto rounded bg-slate-900 text-white flex items-center justify-center font-bold text-xs tracking-wider">
            AP
          </div>
          <p className="mt-3 text-sm font-medium text-slate-700">
            Menghubungkan ke AP Project Finance Control...
          </p>
        </div>
      </div>
    );
  }

  if (mode === 'unauthenticated' || !currentUser) {
    return <LoginPortal />;
  }

  if (!currentUser.active) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-6 text-center">
          <div className="w-11 h-11 mx-auto rounded-md bg-amber-50 border border-amber-200 flex items-center justify-center">
            <ShieldAlert className="w-5 h-5 text-amber-700" />
          </div>
          <h1 className="mt-3 text-base font-bold text-slate-900">
            Akun Belum Diaktifkan
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Akun <strong>{currentUser.email}</strong> saat ini belum aktif atau belum diberi penugasan proyek. Hubungi Super Administrator PT Alas Putra Banda Aceh untuk aktivasi.
          </p>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-5 inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Keluar
          </button>
        </div>
      </div>
    );
  }

  // Strict RBAC Routing: Field Officer can NEVER render HQ Dashboard
  if (currentUser.role === 'field_officer') {
    return <FieldMobileShell />;
  }

  if (canAccessHQDashboard(currentUser)) {
    return <HQDashboardShell />;
  }

  return <LoginPortal />;
};

export default function App() {
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  return (
    <ErrorBoundary>
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <FinanceStoreProvider>
        <AppRouter />
      </FinanceStoreProvider>
    </ErrorBoundary>
  );
}

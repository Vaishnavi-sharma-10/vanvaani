import { AlertCircle, Database, Lock, LogIn, RefreshCw, ShieldAlert } from 'lucide-react';
import { useApp } from '../context/AppContext';

interface LiveAccessGateProps {
  requireRanger?: boolean;
  title?: string;
}

export function LiveAccessGate({ requireRanger = false, title }: LiveAccessGateProps) {
  const {
    dataMode,
    setDataMode,
    isSupabaseConfigured,
    authUser,
    profile,
    authLoading,
    openAuthModal,
    refreshIncidents,
    incidentsError,
  } = useApp();

  if (dataMode === 'demo') return null;

  if (!isSupabaseConfigured) {
    return (
      <div className="bg-white rounded-2xl border border-[#202824]/12 p-6 sm:p-8 max-w-2xl mx-auto space-y-4">
        <div className="flex items-start gap-3">
          <Database className="w-6 h-6 text-[#7A4B08] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="text-lg font-bold text-[#153C32]">
              {title || 'Live Supabase Backend Not Configured'}
            </h2>
            <p className="text-sm text-[#202824]/75 mt-1 leading-relaxed">
              Add <code className="font-mono text-xs bg-[#F6F5EF] px-1.5 py-0.5 rounded">VITE_SUPABASE_URL</code> and{' '}
              <code className="font-mono text-xs bg-[#F6F5EF] px-1.5 py-0.5 rounded">VITE_SUPABASE_ANON_KEY</code> to your environment variables and run the SQL migrations in{' '}
              <code className="font-mono text-xs bg-[#F6F5EF] px-1.5 py-0.5 rounded">supabase/migrations/</code>.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="button"
            onClick={() => setDataMode('demo')}
            className="px-4 py-2.5 rounded-xl bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] cursor-pointer"
          >
            Switch to Demo Mode (Sample Data)
          </button>
        </div>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="bg-white rounded-2xl border border-[#202824]/10 p-8 text-center text-sm text-[#202824]/70">
        Verifying your Supabase session...
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="bg-white rounded-2xl border border-[#202824]/12 p-6 sm:p-8 max-w-2xl mx-auto space-y-4">
        <div className="flex items-start gap-3">
          <Lock className="w-6 h-6 text-[#153C32] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="text-lg font-bold text-[#153C32]">
              {requireRanger ? 'Authorized Ranger Sign-In Required' : 'Sign In Required for Live Records'}
            </h2>
            <p className="text-sm text-[#202824]/75 mt-1 leading-relaxed">
              {requireRanger
                ? 'Incident dispatch, evidence verification, and ranger assignments are protected by Supabase Row Level Security. Sign in with a provisioned Ranger account, or switch to Demo Mode to preview the interface.'
                : 'Sign in or create a Citizen account to submit and view your live wildlife incident reports.'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="button"
            onClick={() => openAuthModal('signin')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] cursor-pointer"
          >
            <LogIn className="w-4 h-4" aria-hidden="true" />
            <span>Sign In / Citizen Sign Up</span>
          </button>
          <button
            type="button"
            onClick={() => setDataMode('demo')}
            className="px-4 py-2.5 rounded-xl bg-[#F6F5EF] border border-[#202824]/15 text-[#153C32] text-xs font-semibold hover:bg-[#D9E5DC]/45 cursor-pointer"
          >
            Preview in Demo Mode
          </button>
        </div>
      </div>
    );
  }

  if (requireRanger && profile?.role !== 'ranger') {
    return (
      <div className="bg-white rounded-2xl border border-[#912018]/25 p-6 sm:p-8 max-w-2xl mx-auto space-y-4">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-6 h-6 text-[#912018] shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h2 className="text-lg font-bold text-[#912018]">Ranger Authorization Required</h2>
            <p className="text-sm text-[#202824]/80 mt-1 leading-relaxed">
              You are currently signed in as a <strong>Citizen</strong> ({authUser.email}). Citizen accounts can view and manage only their own reports in <strong>My Reports</strong> and cannot access department-wide Ranger Command operations.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="button"
            onClick={() => openAuthModal('profile')}
            className="px-4 py-2.5 rounded-xl bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] cursor-pointer"
          >
            Account / Switch User
          </button>
          <button
            type="button"
            onClick={() => setDataMode('demo')}
            className="px-4 py-2.5 rounded-xl bg-[#F6F5EF] border border-[#202824]/15 text-[#153C32] text-xs font-semibold hover:bg-[#D9E5DC]/45 cursor-pointer"
          >
            Preview Ranger UI in Demo Mode
          </button>
        </div>
      </div>
    );
  }

  if (incidentsError) {
    return (
      <div className="bg-white rounded-2xl border border-[#912018]/25 p-6 max-w-2xl mx-auto space-y-3">
        <div className="flex items-start gap-2.5 text-[#912018]">
          <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-bold">Database Error</h3>
            <p className="text-xs text-[#202824]/80 mt-1">{incidentsError}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void refreshIncidents()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#153C32] text-white text-xs font-semibold cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  return null;
}

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Loader2,
  LogOut,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { AuthModalTab, useApp } from '../context/AppContext';
import { Language } from '../types/incident';

export function AuthModal() {
  const {
    authModalOpen,
    authModalTab,
    openAuthModal,
    closeAuthModal,
    isSupabaseConfigured,
    authUser,
    profile,
    authError,
    clearAuthError,
    signIn,
    signUp,
    signOut,
    saveProfile,
    setDataMode,
  } = useApp();

  const [activeTab, setActiveTab] = useState<AuthModalTab>(authModalTab);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [preferredLanguage, setPreferredLanguage] = useState<Language>('en');

  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    setActiveTab(authUser ? 'profile' : authModalTab);
    setLocalError('');
    setSuccessMsg('');
    clearAuthError();
  }, [authModalTab, authModalOpen, authUser, clearAuthError]);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name || '');
      setPhone(profile.phone || '');
      setPreferredLanguage(profile.preferred_language || 'en');
    }
  }, [profile]);

  if (!authModalOpen) return null;

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    setSuccessMsg('');

    if (!email.trim() || !password) {
      setLocalError('Please enter both email and password.');
      return;
    }

    setSubmitting(true);
    try {
      await signIn(email, password);
      setDataMode('live');
      setPassword('');
      closeAuthModal();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    setSuccessMsg('');

    if (!fullName.trim()) {
      setLocalError('Full name is required.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setLocalError('Password must be at least 8 characters long.');
      return;
    }

    setSubmitting(true);
    try {
      const { needsEmailVerification } = await signUp({
        email,
        password,
        fullName,
        phone,
        preferredLanguage,
      });
      setPassword('');
      if (needsEmailVerification) {
        setSuccessMsg(
          'Citizen account created. Please check your email inbox to verify your address before signing in.'
        );
      } else {
        setDataMode('live');
        closeAuthModal();
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to create citizen account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError('');
    setSuccessMsg('');

    if (!fullName.trim()) {
      setLocalError('Full name cannot be empty.');
      return;
    }

    setSubmitting(true);
    try {
      await saveProfile({ fullName, phone, preferredLanguage });
      setSuccessMsg('Profile saved to database.');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    setSubmitting(true);
    setLocalError('');
    try {
      await signOut();
      setActiveTab('signin');
      setSuccessMsg('Signed out successfully.');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to sign out.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayError = localError || authError;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4 no-print"
    >
      <div className="bg-white rounded-2xl border border-[#202824]/10 shadow-xl max-w-md w-full p-6 space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="auth-modal-title" className="text-lg font-semibold text-[#153C32]">
              {authUser ? 'Account & Profile' : 'VanVaani Account'}
            </h2>
            <p className="text-xs text-[#202824]/70 mt-1">
              {authUser
                ? 'Manage your verified VanVaani profile and live reporting session.'
                : 'Sign in as a Citizen or Department Ranger, or register a new Citizen account.'}
            </p>
          </div>
          <button
            type="button"
            onClick={closeAuthModal}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[#F6F5EF] text-[#202824]/70 cursor-pointer"
            aria-label="Close account dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!isSupabaseConfigured ? (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-[#E7A64B]/18 border border-[#E7A64B]/40 text-xs text-[#202824] space-y-2">
              <p className="font-semibold text-[#7A4B08] flex items-center gap-1.5">
                <Database className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Supabase Environment Variables Not Set</span>
              </p>
              <p className="leading-relaxed">
                Live authentication, PostgreSQL persistence, and private Storage uploads require{' '}
                <code className="font-mono bg-white/80 px-1 rounded">VITE_SUPABASE_URL</code> and{' '}
                <code className="font-mono bg-white/80 px-1 rounded">VITE_SUPABASE_ANON_KEY</code>.
              </p>
              <p className="leading-relaxed">
                See <code className="font-mono bg-white/80 px-1 rounded">supabase/README.md</code>{' '}
                and <code className="font-mono bg-white/80 px-1 rounded">.env.example</code> for setup steps.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setDataMode('demo');
                closeAuthModal();
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] cursor-pointer"
            >
              Continue in Demo Mode (Sample Data)
            </button>
          </div>
        ) : (
          <>
            {!authUser && (
              <div
                role="tablist"
                aria-label="Authentication mode"
                className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F6F5EF] border border-[#202824]/10"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'signin'}
                  onClick={() => {
                    setActiveTab('signin');
                    openAuthModal('signin');
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'signin'
                      ? 'bg-white text-[#153C32] shadow-xs'
                      : 'text-[#202824]/70 hover:text-[#153C32]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'signup'}
                  onClick={() => {
                    setActiveTab('signup');
                    openAuthModal('signup');
                  }}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    activeTab === 'signup'
                      ? 'bg-white text-[#153C32] shadow-xs'
                      : 'text-[#202824]/70 hover:text-[#153C32]'
                  }`}
                >
                  Citizen Sign Up
                </button>
              </div>
            )}

            {displayError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-[#912018]/10 border border-[#912018]/25 text-xs text-[#912018] font-medium flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{displayError}</span>
              </div>
            )}

            {successMsg && (
              <div
                role="status"
                className="p-3 rounded-xl bg-[#D9E5DC] border border-[#153C32]/25 text-xs text-[#153C32] font-medium flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{successMsg}</span>
              </div>
            )}

            {authUser ? (
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="p-3.5 rounded-xl bg-[#F6F5EF] border border-[#202824]/10 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-[#153C32] text-white flex items-center justify-center shrink-0">
                      {profile?.role === 'ranger' ? (
                        <ShieldCheck className="w-4 h-4 text-[#E7A64B]" aria-hidden="true" />
                      ) : (
                        <User className="w-4 h-4" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#153C32] truncate">
                        {authUser.email}
                      </p>
                      <p className="text-[11px] text-[#202824]/70 mt-0.5">
                        Role:{' '}
                        <span className="font-semibold text-[#153C32] capitalize">
                          {profile?.role || 'citizen'}
                        </span>
                      </p>
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor="prof-name" className="block text-xs font-semibold text-[#202824] mb-1">
                    Full Name
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    required
                    className="w-full rounded-xl border border-[#202824]/20 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                  />
                </div>

                <div>
                  <label htmlFor="prof-phone" className="block text-xs font-semibold text-[#202824] mb-1">
                    Mobile Phone (Optional)
                  </label>
                  <input
                    id="prof-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98XXX XXXXX"
                    className="w-full rounded-xl border border-[#202824]/20 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                  />
                </div>

                <div>
                  <label htmlFor="prof-lang" className="block text-xs font-semibold text-[#202824] mb-1">
                    Preferred Language
                  </label>
                  <select
                    id="prof-lang"
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value as Language)}
                    className="w-full rounded-xl border border-[#202824]/20 bg-[#F6F5EF] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                  >
                    <option value="en">English</option>
                    <option value="hi">हिन्दी (Hindi)</option>
                    <option value="mwr">मेवाड़ी (Draft Placeholder)</option>
                  </select>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer min-h-[42px]"
                  >
                    {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                    <span>Save Profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    disabled={submitting}
                    className="py-2.5 px-4 rounded-xl border border-[#912018]/30 text-[#912018] text-xs font-semibold hover:bg-[#912018]/8 inline-flex items-center justify-center gap-1.5 cursor-pointer min-h-[42px]"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </form>
            ) : activeTab === 'signin' ? (
              <form onSubmit={handleSignIn} className="space-y-4">
                <div>
                  <label htmlFor="auth-email" className="block text-xs font-semibold text-[#202824] mb-1">
                    Email Address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="citizen@example.com or ranger@forest.gov.in"
                    required
                    className="w-full rounded-xl border border-[#202824]/20 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                  />
                </div>

                <div>
                  <label htmlFor="auth-pass" className="block text-xs font-semibold text-[#202824] mb-1">
                    Password
                  </label>
                  <input
                    id="auth-pass"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="w-full rounded-xl border border-[#202824]/20 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                  />
                </div>

                <p className="text-[11px] text-[#202824]/65 leading-relaxed">
                  Authorized Forest Rangers sign in with department-provisioned credentials. Citizen accounts can register using the Sign Up tab.
                </p>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 px-4 rounded-xl bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer min-h-[44px]"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  <span>Sign In</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleSignUp} className="space-y-3.5">
                <div>
                  <label htmlFor="reg-name" className="block text-xs font-semibold text-[#202824] mb-1">
                    Full Name
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g., Rameshwar Gameti"
                    required
                    className="w-full rounded-xl border border-[#202824]/20 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="reg-phone" className="block text-xs font-semibold text-[#202824] mb-1">
                      Phone Number
                    </label>
                    <input
                      id="reg-phone"
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98XXX XXXXX"
                      className="w-full rounded-xl border border-[#202824]/20 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                    />
                  </div>
                  <div>
                    <label htmlFor="reg-lang" className="block text-xs font-semibold text-[#202824] mb-1">
                      Language
                    </label>
                    <select
                      id="reg-lang"
                      value={preferredLanguage}
                      onChange={(e) => setPreferredLanguage(e.target.value as Language)}
                      className="w-full rounded-xl border border-[#202824]/20 bg-[#F6F5EF] px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                    >
                      <option value="en">English</option>
                      <option value="hi">हिन्दी</option>
                      <option value="mwr">मेवाड़ी (Draft)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label htmlFor="reg-email" className="block text-xs font-semibold text-[#202824] mb-1">
                    Email Address
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="w-full rounded-xl border border-[#202824]/20 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                  />
                </div>

                <div>
                  <label htmlFor="reg-pass" className="block text-xs font-semibold text-[#202824] mb-1">
                    Password (min 8 characters)
                  </label>
                  <input
                    id="reg-pass"
                    type="password"
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                    className="w-full rounded-xl border border-[#202824]/20 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                  />
                </div>

                <p className="text-[11px] text-[#202824]/65 leading-relaxed">
                  Public sign-up creates a Citizen reporter account only. Forest Ranger permissions cannot be self-assigned.
                </p>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 px-4 rounded-xl bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer min-h-[44px]"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  <span>Create Citizen Account</span>
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}

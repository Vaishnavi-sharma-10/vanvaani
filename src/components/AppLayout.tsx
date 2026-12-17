import React, { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Database,
  FileText,
  Globe,
  History as HistoryIcon,
  Home,
  LayoutDashboard,
  LogIn,
  MapPin,
  Menu,
  Mic,
  Radio,
  Settings,
  ShieldCheck,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import { GENERATED_IMAGES } from '../data/mockIncidents';
import { useApp } from '../context/AppContext';
import { translations } from '../i18n/translations';
import { Language } from '../types/incident';
import { AuthModal } from './AuthModal';
import { BrandMark } from './BrandMark';

export function AppLayout({ children }: { children: React.ReactNode }) {
  const {
    language,
    setLanguage,
    dataMode,
    setDataMode,
    isSupabaseConfigured,
    role,
    setDemoRole,
    profile,
    authUser,
    openAuthModal,
    rangerSettings,
  } = useApp();
  const t = translations[language];
  const location = useLocation();
  const navigate = useNavigate();
  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isRangerRoute =
    location.pathname.startsWith('/ranger') ||
    location.pathname === '/history' ||
    (role === 'ranger' && location.pathname === '/reports');

  const handleRoleSwitch = (nextRole: 'citizen' | 'ranger') => {
    if (dataMode === 'demo') {
      setDemoRole(nextRole);
    }
    setRoleModalOpen(false);
    setMobileMenuOpen(false);
    if (nextRole === 'ranger') {
      navigate('/ranger');
    } else {
      navigate('/');
    }
  };

  const handleSafetyGuideClick = (e: React.MouseEvent) => {
    e.preventDefault();
    setMobileMenuOpen(false);
    if (location.pathname !== '/') {
      navigate('/');
      setTimeout(() => {
        document.getElementById('safety-guide')?.scrollIntoView({ behavior: 'smooth' });
      }, 120);
    } else {
      document.getElementById('safety-guide')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const LanguageSwitcher = ({ compact = false }: { compact?: boolean }) => (
    <div
      role="group"
      aria-label="Select interface language"
      className="inline-flex items-center p-1 rounded-lg bg-[#EAE8DF] border border-[#202824]/10 shrink-0"
    >
      {(['en', 'hi', 'mwr'] as Language[]).map((lang) => {
        const active = language === lang;
        return (
          <button
            key={lang}
            type="button"
            onClick={() => setLanguage(lang)}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'bg-white text-[#153C32] shadow-xs'
                : 'text-[#202824]/75 hover:text-[#202824]'
            }`}
          >
            {compact ? (lang === 'en' ? 'EN' : lang === 'hi' ? 'हिन्दी' : 'मेवाड़ी') : t.languageNames[lang]}
          </button>
        );
      })}
    </div>
  );

  const DataModeSwitcher = () => (
    <div
      role="group"
      aria-label="Select data source mode"
      className="inline-flex items-center p-0.5 rounded-lg bg-white/85 border border-[#202824]/12 shrink-0"
    >
      <button
        type="button"
        onClick={() => setDataMode('live')}
        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
          dataMode === 'live'
            ? 'bg-[#153C32] text-white'
            : 'text-[#202824]/70 hover:text-[#153C32]'
        }`}
      >
        Live DB
      </button>
      <button
        type="button"
        onClick={() => setDataMode('demo')}
        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
          dataMode === 'demo'
            ? 'bg-[#E7A64B] text-[#202824]'
            : 'text-[#202824]/70 hover:text-[#153C32]'
        }`}
      >
        Demo Mode
      </button>
    </div>
  );

  const AccountButton = () => (
    <button
      type="button"
      onClick={() => openAuthModal(authUser ? 'profile' : 'signin')}
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#202824]/15 text-xs font-semibold text-[#153C32] hover:bg-[#D9E5DC]/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
    >
      {authUser ? (
        <>
          <User className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span className="max-w-[130px] truncate">{profile?.full_name || authUser.email}</span>
          <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-[#D9E5DC] text-[#153C32]">
            {profile?.role || 'citizen'}
          </span>
        </>
      ) : (
        <>
          <LogIn className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Sign In</span>
        </>
      )}
    </button>
  );

  // Ranger Command Desktop Sidebar Layout
  if (isRangerRoute) {
    const searchParams = new URLSearchParams(location.search);
    const activeView = searchParams.get('view') || 'overview';

    const sidebarLinks = [
      {
        label: t.nav.overview,
        to: '/ranger',
        active: location.pathname === '/ranger' && activeView === 'overview',
        icon: LayoutDashboard,
      },
      {
        label: t.nav.liveIncidents,
        to: '/ranger?view=live',
        active: location.pathname === '/ranger' && activeView === 'live',
        icon: Radio,
      },
      {
        label: t.nav.incidentMap,
        to: '/ranger?view=map',
        active: location.pathname === '/ranger' && activeView === 'map',
        icon: MapPin,
      },
      {
        label: t.nav.evidenceReports,
        to: '/reports',
        active: location.pathname === '/reports',
        icon: FileText,
      },
      {
        label: t.nav.history,
        to: '/history',
        active: location.pathname === '/history',
        icon: HistoryIcon,
      },
      {
        label: t.nav.settings,
        to: '/ranger?view=settings',
        active: location.pathname === '/ranger' && activeView === 'settings',
        icon: Settings,
      },
    ];

    const rangerDisplayName =
      dataMode === 'live' && profile?.role === 'ranger'
        ? profile.full_name
        : rangerSettings.shiftRangeOfficer;

    return (
      <div className="min-h-screen bg-[#F6F5EF] text-[#202824] flex flex-col lg:flex-row">
        <AuthModal />
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#153C32] text-white border-r border-[#153C32] no-print z-30">
          <div className="h-16 px-5 flex items-center gap-3 border-b border-white/10">
            <BrandMark className="w-8 h-8 shrink-0" />
            <span className="text-lg font-semibold tracking-tight whitespace-nowrap shrink-0">
              VanVaani
            </span>
          </div>

          <div className="px-4 py-4 border-b border-white/10 space-y-3">
            <div>
              <p className="text-[11px] font-medium text-[#D9E5DC]/80 mb-1.5">Data Source</p>
              <div className="grid grid-cols-2 gap-1 p-1 bg-black/20 rounded-lg">
                <button
                  type="button"
                  onClick={() => setDataMode('live')}
                  className={`px-2 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    dataMode === 'live' ? 'bg-white text-[#153C32]' : 'text-[#D9E5DC] hover:text-white'
                  }`}
                >
                  Live DB
                </button>
                <button
                  type="button"
                  onClick={() => setDataMode('demo')}
                  className={`px-2 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    dataMode === 'demo' ? 'bg-[#E7A64B] text-[#202824]' : 'text-[#D9E5DC] hover:text-white'
                  }`}
                >
                  Demo
                </button>
              </div>
            </div>

            <div>
              <p className="text-[11px] font-medium text-[#D9E5DC]/80 mb-1.5">Portal View</p>
              <div className="grid grid-cols-2 gap-1 p-1 bg-black/20 rounded-lg">
                <button
                  type="button"
                  onClick={() => handleRoleSwitch('citizen')}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-md text-[#D9E5DC] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t.nav.citizenPortal}
                </button>
                <button
                  type="button"
                  onClick={() => handleRoleSwitch('ranger')}
                  className="px-2.5 py-1.5 text-xs font-medium rounded-md bg-white text-[#153C32] shadow-xs whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {t.nav.rangerCommand}
                </button>
              </div>
            </div>
          </div>

          <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Ranger Navigation">
            {sidebarLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.label}
                  to={item.to}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    item.active
                      ? 'bg-[#D9E5DC] text-[#153C32]'
                      : 'text-[#D9E5DC]/85 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="p-4 border-t border-white/10 space-y-3">
            <button
              type="button"
              onClick={() => openAuthModal(authUser ? 'profile' : 'signin')}
              className="w-full flex items-center gap-3 text-left rounded-lg hover:bg-white/10 p-1.5 transition-colors cursor-pointer"
            >
              <img
                src={GENERATED_IMAGES.rangerAvatar}
                alt={rangerDisplayName}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover border border-white/20 shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">{rangerDisplayName}</p>
                <p className="text-[11px] text-[#D9E5DC]/80 truncate">
                  {dataMode === 'live'
                    ? profile?.role === 'ranger'
                      ? 'Authenticated Ranger'
                      : authUser
                        ? 'Citizen Session (Restricted)'
                        : 'Sign in required'
                    : 'Udaipur West Demo Range'}
                </p>
              </div>
            </button>
          </div>
        </aside>

        {/* Ranger Main Area */}
        <div className="flex-1 lg:pl-64 flex flex-col min-h-screen">
          {/* Ranger Top Bar */}
          <header className="sticky top-0 z-20 h-14 sm:h-16 bg-white/95 backdrop-blur-md border-b border-[#202824]/10 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 no-print">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg hover:bg-[#F6F5EF] text-[#202824]"
                aria-label="Toggle ranger navigation menu"
              >
                {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#153C32] truncate">
                  {t.ranger.headerTitle}
                </p>
                <p className="text-xs text-[#202824]/60 truncate hidden sm:block">
                  {dataMode === 'live'
                    ? isSupabaseConfigured
                      ? 'Supabase Live Operations · Udaipur Forest Circle'
                      : 'Live DB Selected — Configure Supabase Environment'
                    : t.ranger.demoTag}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <div className="hidden md:block">
                <LanguageSwitcher compact />
              </div>
              <div className="hidden sm:block">
                <DataModeSwitcher />
              </div>
              <AccountButton />
              <button
                type="button"
                onClick={() => handleRoleSwitch('citizen')}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-[#153C32]/20 text-[#153C32] hover:bg-[#D9E5DC]/40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t.nav.switchToCitizen}
              </button>
            </div>
          </header>

          {/* Mobile Drawer for Ranger */}
          {mobileMenuOpen && (
            <div className="lg:hidden bg-[#153C32] text-white px-4 py-4 space-y-3 border-b border-white/10 no-print">
              <div className="flex flex-wrap items-center gap-2 pb-2">
                <LanguageSwitcher />
                <DataModeSwitcher />
              </div>
              {sidebarLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.label}
                    to={item.to}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium ${
                      item.active ? 'bg-[#D9E5DC] text-[#153C32]' : 'text-white/90 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>
          )}

          {dataMode === 'demo' && (
            <div className="bg-[#E7A64B]/22 border-b border-[#E7A64B]/35 px-4 sm:px-6 lg:px-8 py-2 text-xs text-[#7A4B08] font-medium flex flex-wrap items-center justify-between gap-2 no-print">
              <span>
                Demo Mode Active: Viewing fictional sample incidents isolated from the Supabase database.
              </span>
              <button
                type="button"
                onClick={() => setDataMode('live')}
                className="underline font-semibold cursor-pointer"
              >
                Switch to Live DB
              </button>
            </div>
          )}

          <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1400px] w-full mx-auto">
            {children}
          </main>
        </div>
      </div>
    );
  }

  // Citizen Portal Layout (Strict 3-Zone Top Bar + Calm Mobile Thumb-Zone Bottom Bar)
  return (
    <div className="min-h-screen bg-[#F6F5EF] text-[#202824] flex flex-col pb-20 md:pb-0">
      <AuthModal />

      {/* Subtle Non-Sticky Utility Strip for Language, Data Mode, Account & Portal Switcher */}
      <div className="bg-[#EAE8DF] border-b border-[#202824]/10 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#202824]/80">
            <Globe className="w-3.5 h-3.5 text-[#153C32] shrink-0" aria-hidden="true" />
            <LanguageSwitcher />
            <DataModeSwitcher />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <AccountButton />
            <button
              type="button"
              onClick={() => {
                if (dataMode === 'live') {
                  navigate('/ranger');
                } else {
                  setRoleModalOpen(true);
                }
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#153C32] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              <UserCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t.nav.switchToRanger}</span>
            </button>
          </div>
        </div>
      </div>

      {dataMode === 'demo' && (
        <div className="bg-[#E7A64B]/22 border-b border-[#E7A64B]/35 px-4 sm:px-6 lg:px-8 py-2 no-print">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-[#7A4B08] font-medium">
            <span className="flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                Demo Mode — Fictional sample incidents only (isolated from Supabase user records).
              </span>
            </span>
            <button
              type="button"
              onClick={() => setDataMode('live')}
              className="font-semibold underline cursor-pointer whitespace-nowrap"
            >
              Switch to Live Backend
            </button>
          </div>
        </div>
      )}

      {/* Strict 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 h-14 sm:h-16 bg-white/95 backdrop-blur-md border-b border-[#202824]/10 no-print">
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Title */}
          <Link
            to="/"
            className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-[#153C32] whitespace-nowrap shrink-0"
          >
            <BrandMark className="w-7 h-7 shrink-0" />
            <span>VanVaani</span>
          </Link>

          {/* Zone 2: 4 Concise Nav Links */}
          <nav
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#202824]/80"
            aria-label="Citizen Navigation"
          >
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `hover:text-[#153C32] transition-colors whitespace-nowrap shrink-0 py-1 ${
                  isActive ? 'text-[#153C32] font-semibold underline underline-offset-8 decoration-2' : ''
                }`
              }
            >
              {t.nav.home}
            </NavLink>
            <NavLink
              to="/report"
              className={({ isActive }) =>
                `hover:text-[#153C32] transition-colors whitespace-nowrap shrink-0 py-1 ${
                  isActive ? 'text-[#153C32] font-semibold underline underline-offset-8 decoration-2' : ''
                }`
              }
            >
              {t.nav.reportIncident}
            </NavLink>
            <NavLink
              to="/reports"
              className={({ isActive }) =>
                `hover:text-[#153C32] transition-colors whitespace-nowrap shrink-0 py-1 ${
                  isActive ? 'text-[#153C32] font-semibold underline underline-offset-8 decoration-2' : ''
                }`
              }
            >
              {t.nav.myReports}
            </NavLink>
            <a
              href="/#safety-guide"
              onClick={handleSafetyGuideClick}
              className="hover:text-[#153C32] transition-colors whitespace-nowrap shrink-0 py-1"
            >
              {t.nav.safetyGuide}
            </a>
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center gap-3 shrink-0">
            <Link
              to="/report"
              className="px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg bg-[#153C32] text-white hover:bg-[#0F2D25] transition-colors whitespace-nowrap shrink-0 min-h-[40px] flex items-center"
            >
              {t.nav.reportIncident}
            </Link>
          </div>
        </div>
      </header>

      {/* Main Viewport */}
      <main className="flex-1 w-full">{children}</main>

      {/* Quiet Domain Footer */}
      <footer className="bg-white border-t border-[#202824]/10 mt-16 no-print">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-[#153C32]">
              VanVaani · {t.tagline}
            </p>
            <p className="text-xs text-[#202824]/65 mt-1">
              {dataMode === 'live'
                ? isSupabaseConfigured
                  ? 'Connected to Supabase PostgreSQL, Auth, and Private Evidence Storage.'
                  : 'Live Backend Mode selected — add Supabase credentials to .env to connect.'
                : t.demoNotice}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs font-medium text-[#153C32]">
            <button
              type="button"
              onClick={() => handleRoleSwitch('ranger')}
              className="hover:underline whitespace-nowrap cursor-pointer"
            >
              {t.nav.switchToRanger}
            </button>
            <span aria-hidden="true" className="text-[#202824]/30">·</span>
            <Link to="/history" className="hover:underline whitespace-nowrap">
              {t.nav.history}
            </Link>
            <span aria-hidden="true" className="text-[#202824]/30">·</span>
            <Link to="/reports" className="hover:underline whitespace-nowrap">
              {t.nav.evidenceReports}
            </Link>
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Thumb-Zone Navigation */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 backdrop-blur-md border-t border-[#202824]/10 grid grid-cols-4 items-center no-print"
      >
        <NavLink
          to="/"
          end
          className={({ isActive }) =>
            `flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium ${
              isActive ? 'text-[#153C32] font-semibold' : 'text-[#202824]/65'
            }`
          }
        >
          <Home className="w-5 h-5 mb-0.5" aria-hidden="true" />
          <span className="truncate max-w-[72px]">{t.nav.home}</span>
        </NavLink>
        <NavLink
          to="/report"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium ${
              isActive ? 'text-[#153C32] font-semibold' : 'text-[#202824]/65'
            }`
          }
        >
          <Mic className="w-5 h-5 mb-0.5" aria-hidden="true" />
          <span className="truncate max-w-[72px]">{t.nav.reportIncident}</span>
        </NavLink>
        <NavLink
          to="/reports"
          className={({ isActive }) =>
            `flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium ${
              isActive ? 'text-[#153C32] font-semibold' : 'text-[#202824]/65'
            }`
          }
        >
          <FileText className="w-5 h-5 mb-0.5" aria-hidden="true" />
          <span className="truncate max-w-[72px]">{t.nav.myReports}</span>
        </NavLink>
        <a
          href="/#safety-guide"
          onClick={handleSafetyGuideClick}
          className="flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium text-[#202824]/65"
        >
          <ShieldCheck className="w-5 h-5 mb-0.5" aria-hidden="true" />
          <span className="truncate max-w-[72px]">{t.nav.safetyGuide}</span>
        </a>
      </nav>

      {/* Demo Role Selector Modal */}
      {roleModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="role-modal-title"
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4 no-print"
        >
          <div className="bg-white rounded-2xl border border-[#202824]/10 shadow-xl max-w-md w-full p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="role-modal-title" className="text-lg font-semibold text-[#153C32]">
                  Select Demo Portal Role
                </h2>
                <p className="text-xs text-[#202824]/70 mt-1">
                  Demo Mode lets you preview both Citizen and Ranger interfaces using fictional sample data.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoleModalOpen(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg hover:bg-[#F6F5EF] text-[#202824]/70 cursor-pointer"
                aria-label="Close role dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                onClick={() => handleRoleSwitch('citizen')}
                className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  role === 'citizen'
                    ? 'border-[#153C32] bg-[#D9E5DC]/35'
                    : 'border-[#202824]/15 hover:bg-[#F6F5EF]'
                }`}
              >
                <p className="text-sm font-semibold text-[#153C32]">
                  {t.nav.citizenPortal} (Demo)
                </p>
                <p className="text-xs text-[#202824]/75 mt-1">
                  Simple mobile-first emergency reporting, voice agent prototype, safety guidance, and compensation drafts.
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleRoleSwitch('ranger')}
                className={`w-full text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  role === 'ranger'
                    ? 'border-[#153C32] bg-[#D9E5DC]/35'
                    : 'border-[#202824]/15 hover:bg-[#F6F5EF]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <img
                    src={GENERATED_IMAGES.rangerAvatar}
                    alt="Demo Ranger Officer"
                    referrerPolicy="no-referrer"
                    className="w-9 h-9 rounded-full object-cover border border-[#153C32]/20 shrink-0"
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#153C32]">
                      {t.nav.rangerCommand} — RFO D. Rathore (Demo)
                    </p>
                    <p className="text-xs text-[#202824]/75 mt-0.5">
                      Incident triage, Gogunda & Jhadol corridor map, alert drafts, and response analytics.
                    </p>
                  </div>
                </div>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

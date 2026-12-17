import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Bell,
  Camera,
  ChevronRight,
  Loader2,
  LogIn,
  Mic,
  PhoneCall,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { MewariNoticeBanner } from '../components/MewariNoticeBanner';
import { StatusBadge, UrgencyBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import { GENERATED_IMAGES } from '../data/mockIncidents';
import { translations } from '../i18n/translations';
import { Language } from '../types/incident';

export function CitizenHomePage() {
  const {
    language,
    setLanguage,
    dataMode,
    setDataMode,
    role,
    isSupabaseConfigured,
    authUser,
    profile,
    openAuthModal,
    incidents,
    incidentsLoading,
    incidentsError,
    refreshIncidents,
    communityAlerts,
  } = useApp();
  const t = translations[language];
  const [heroImgError, setHeroImgError] = useState(false);

  const recentIncidents = incidents.slice(0, 3);
  const approvedAlerts = communityAlerts.filter((a) => a.status === 'Approved');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-12">
      <MewariNoticeBanner />

      {/* Section 1: Calm, Reassuring Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#202824]/10 p-6 sm:p-10 flex flex-col justify-between">
          <div>
            {/* Brand Identity + Language Selector Row */}
            <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#202824]/10">
              <div className="flex items-center gap-3">
                <BrandMark className="w-9 h-9 shrink-0" />
                <div>
                  <p className="text-base font-bold text-[#153C32] leading-tight">VanVaani</p>
                  <p className="text-xs text-[#202824]/70">{t.tagline}</p>
                </div>
              </div>

              <div
                role="group"
                aria-label="Choose Language"
                className="inline-flex items-center p-1 rounded-xl bg-[#F6F5EF] border border-[#202824]/10"
              >
                {(['en', 'hi', 'mwr'] as Language[]).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => setLanguage(lang)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[36px] ${
                      language === lang
                        ? 'bg-[#153C32] text-white'
                        : 'text-[#202824]/80 hover:text-[#153C32]'
                    }`}
                  >
                    {t.languageNames[lang]}
                  </button>
                ))}
              </div>
            </div>

            <p className="text-xs font-medium text-[#153C32] mt-6">
              {t.citizenHome.regionLabel}
            </p>

            <h1 className="text-3xl sm:text-4xl lg:text-[2.65rem] font-bold tracking-tight text-[#153C32] mt-3 leading-[1.15] text-balance">
              {t.citizenHome.heroHeading}
            </h1>

            <p className="text-base text-[#202824]/80 mt-4 leading-relaxed max-w-2xl">
              {t.citizenHome.heroSubheading}
            </p>
          </div>

          {/* Primary Emergency Action Cluster (SOS vs Normal Sighting) */}
          <div className="mt-8 pt-6 border-t border-[#202824]/10 space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <Link
                to="/report?mode=sos"
                className="inline-flex items-center justify-center gap-3 px-6 py-4 rounded-xl bg-[#153C32] text-white font-semibold text-base hover:bg-[#0F2D25] transition-colors min-h-[54px] text-center sm:whitespace-nowrap shrink-0"
              >
                <Mic className="w-5 h-5 text-[#E7A64B] shrink-0" aria-hidden="true" />
                <span>{t.citizenHome.primaryCta} (SOS)</span>
                <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
              </Link>

              <Link
                to="/report?mode=sighting"
                className="inline-flex items-center justify-center gap-2 px-5 py-4 rounded-xl bg-[#F6F5EF] text-[#153C32] font-semibold text-sm hover:bg-[#D9E5DC]/60 transition-colors min-h-[54px] text-center sm:whitespace-nowrap shrink-0 border border-[#153C32]/20"
              >
                <span>{t.voiceReport.modeSightingTitle}</span>
              </Link>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#202824]/75">
              <span>{t.voiceReport.safetyReminder}</span>
              <Link
                to="/reports"
                className="inline-flex items-center gap-1.5 font-semibold text-[#153C32] hover:underline whitespace-nowrap"
              >
                <Camera className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t.citizenHome.quickPhotoCta}</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Right Visual Column: Voice Assistance Interactive Card + Aravalli Landscape */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          <Link
            to="/report"
            className="group bg-[#153C32] text-white rounded-2xl p-6 sm:p-8 flex flex-col items-center text-center justify-center transition-colors hover:bg-[#0F2D25] border border-[#153C32]"
          >
            <div className="relative w-24 h-24 rounded-full bg-[#D9E5DC]/15 flex items-center justify-center border border-[#D9E5DC]/30 mb-5 group-hover:scale-[1.03] transition-transform">
              <div className="w-16 h-16 rounded-full bg-[#E7A64B] text-[#202824] flex items-center justify-center shadow-sm">
                <Mic className="w-8 h-8" aria-hidden="true" />
              </div>
            </div>
            <h2 className="text-lg font-semibold text-white">
              {t.citizenHome.voiceCtaTitle}
            </h2>
            <p className="text-sm text-[#D9E5DC] mt-2 max-w-xs leading-relaxed">
              {t.citizenHome.voiceCtaSubtitle}
            </p>
            <span className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white/12 text-white text-xs font-semibold border border-white/15">
              <span>{t.citizenHome.voiceCtaButton}</span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </span>
          </Link>

          {/* Aravalli Landscape + Helpline Box */}
          <div className="flex-1 bg-white rounded-2xl border border-[#202824]/10 overflow-hidden flex flex-col">
            <div className="relative h-44 sm:h-48 w-full bg-[#D9E5DC]">
              {!heroImgError ? (
                <img
                  src={GENERATED_IMAGES.heroAravalli}
                  alt="Aravalli hills and stone perimeter near Udaipur rural community"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#153C32] to-[#2b5b4e] flex items-center justify-center text-white/80 text-xs">
                  Aravalli Forest Corridor · Udaipur
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent flex items-end p-5">
                <div className="text-white">
                  <p className="text-xs font-medium text-[#D9E5DC]">
                    {t.citizenHome.helplineLabel}
                  </p>
                  <p className="text-xl font-bold tabular-nums mt-0.5 flex items-center gap-2">
                    <PhoneCall className="w-4 h-4 text-[#E7A64B]" aria-hidden="true" />
                    <span>{t.citizenHome.helplineNumber}</span>
                  </p>
                </div>
              </div>
            </div>
            <div className="px-5 py-3.5 text-xs text-[#202824]/75 bg-white">
              {t.citizenHome.helplineNote}
            </div>
          </div>
        </div>
      </section>

      {/* Active Ranger-Approved Community Safety Advisories (In-App Notifications) */}
      <section aria-label="Community Safety Advisories" className="bg-white rounded-2xl border border-[#202824]/10 p-6 sm:p-7 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#202824]/10">
          <div className="flex items-center gap-2.5">
            <Bell className="w-5 h-5 text-[#153C32]" aria-hidden="true" />
            <div>
              <h2 className="text-lg font-bold text-[#153C32]">
                {language === 'hi'
                  ? 'सक्रिय ग्राम सुरक्षा चेतावनियाँ (इन-ऐप)'
                  : 'Active Community Safety Advisories (In-App)'}
              </h2>
              <p className="text-xs text-[#202824]/70">
                Ranger-verified wildlife movement advisories delivered inside VanVaani (SMS/WhatsApp disabled).
              </p>
            </div>
          </div>
          <span className="text-xs font-mono font-semibold text-[#153C32] bg-[#D9E5DC]/55 px-2.5 py-1 rounded-md">
            {approvedAlerts.length} active
          </span>
        </div>

        {approvedAlerts.length === 0 ? (
          <p className="text-xs text-[#202824]/70 bg-[#F6F5EF] rounded-xl p-4">
            No active Ranger-approved village advisories at this moment. When a Range Officer approves a community safety alert, it appears here immediately.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {approvedAlerts.map((alert) => (
              <div
                key={alert.id}
                className="rounded-xl border border-[#E7A64B]/45 bg-[#F6F5EF]/80 p-4 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[#153C32]">
                    {alert.targetVillages.join(', ')} ({alert.radiusKm} km radius)
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                      alert.severity === 'Critical'
                        ? 'bg-[#912018] text-white'
                        : 'bg-[#E7A64B] text-[#202824]'
                    }`}
                  >
                    {alert.severity} · {alert.deliveryStatus}
                  </span>
                </div>
                <p className="text-sm text-[#202824] leading-relaxed font-medium">
                  {language === 'hi' ? alert.messageHi : alert.messageEn}
                </p>
                <p className="text-xs text-[#202824]/75 leading-relaxed border-t border-[#202824]/10 pt-2">
                  {language === 'hi' ? alert.messageEn : alert.messageHi}
                </p>
                <p className="text-[11px] text-[#202824]/60">
                  Approved by {alert.reviewedBy || 'Range Officer'} ·{' '}
                  {alert.deliveredAt || alert.createdAt}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Short Safety Guidance */}
      <section id="safety-guide" className="scroll-mt-24">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 mb-6">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#153C32]">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>{t.nav.safetyGuide}</span>
            </div>
            <h2 className="text-2xl font-bold text-[#153C32] mt-1">
              {t.citizenHome.safetyTitle}
            </h2>
            <p className="text-sm text-[#202824]/75 mt-1">
              {t.citizenHome.safetySubtitle}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {t.citizenHome.safetySteps.map((step) => (
            <div
              key={step.title}
              className="bg-white rounded-2xl border border-[#202824]/10 p-6 flex flex-col justify-between"
            >
              <div>
                <h3 className="text-base font-semibold text-[#153C32]">{step.title}</h3>
                <p className="text-sm text-[#202824]/80 mt-2.5 leading-relaxed">{step.detail}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 3: Recent Report Status + Emergency Contacts Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 bg-white rounded-2xl border border-[#202824]/10 p-6 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#202824]/10">
            <div>
              <h2 className="text-lg font-bold text-[#153C32]">
                {t.citizenHome.recentReportsTitle}
              </h2>
              <p className="text-xs text-[#202824]/70 mt-0.5">
                {dataMode === 'live'
                  ? profile?.role === 'ranger'
                    ? 'Live Supabase records across your assigned forest circle.'
                    : 'Your submitted incident reports stored in Supabase.'
                  : `${t.citizenHome.recentReportsSubtitle} (Demo sample data)`}
              </p>
            </div>
            <Link
              to="/reports"
              className="text-xs font-semibold text-[#153C32] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              <span>{t.citizenHome.viewAllReports}</span>
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>

          {dataMode === 'live' && !isSupabaseConfigured ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-xs text-[#202824]/75">
                Live backend credentials are not configured yet. Switch to Demo Mode to browse sample reports or configure Supabase in <code className="font-mono">.env</code>.
              </p>
              <button
                type="button"
                onClick={() => setDataMode('demo')}
                className="px-4 py-2 rounded-lg bg-[#153C32] text-white text-xs font-semibold cursor-pointer"
              >
                View Demo Sample Reports
              </button>
            </div>
          ) : dataMode === 'live' && !authUser ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm font-medium text-[#153C32]">
                Sign in to view your submitted incident reports
              </p>
              <p className="text-xs text-[#202824]/70 max-w-md mx-auto">
                Citizen reports are protected by Row Level Security so only you and authorized Forest Rangers can inspect your records.
              </p>
              <div className="flex flex-wrap justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => openAuthModal('signin')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#153C32] text-white text-xs font-semibold cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Sign In / Register</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDataMode('demo')}
                  className="px-4 py-2 rounded-lg bg-[#F6F5EF] border border-[#202824]/15 text-xs font-semibold text-[#153C32] cursor-pointer"
                >
                  Explore Demo Mode
                </button>
              </div>
            </div>
          ) : dataMode === 'live' && incidentsLoading ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs text-[#202824]/70">
              <Loader2 className="w-4 h-4 animate-spin text-[#153C32]" aria-hidden="true" />
              <span>Loading your reports from Supabase...</span>
            </div>
          ) : dataMode === 'live' && incidentsError ? (
            <div className="py-6 space-y-3">
              <div className="p-3 rounded-xl bg-[#912018]/10 text-xs text-[#912018] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{incidentsError}</span>
              </div>
              <button
                type="button"
                onClick={() => void refreshIncidents()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#153C32] text-white text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Retry</span>
              </button>
            </div>
          ) : recentIncidents.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm text-[#202824]/75">
                You have not submitted any live wildlife reports yet.
              </p>
              <Link
                to="/report"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#153C32] text-white text-xs font-semibold"
              >
                Submit Your First Report
              </Link>
            </div>
          ) : (
            <div className="divide-y divide-[#202824]/10 mt-2">
              {recentIncidents.map((inc) => (
                <Link
                  key={inc.id}
                  to={
                    role === 'ranger'
                      ? `/ranger/incidents/${inc.id}`
                      : `/reports?incident=${encodeURIComponent(inc.id)}`
                  }
                  className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F6F5EF]/60 -mx-3 px-3 rounded-xl transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#202824]/65">
                      <span className="font-mono font-medium text-[#153C32] tabular-nums">
                        {inc.id}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{inc.village}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{inc.reportedAt}</span>
                    </div>
                    <p className="text-sm font-semibold text-[#202824] mt-1">
                      {inc.category} — {inc.locationDetail}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <UrgencyBadge urgency={inc.urgency} />
                    <StatusBadge status={inc.status} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Emergency Safety Contacts */}
        <div className="lg:col-span-5 bg-[#D9E5DC]/45 rounded-2xl border border-[#153C32]/15 p-6 sm:p-7">
          <h2 className="text-lg font-bold text-[#153C32]">
            {t.citizenHome.emergencyInfoTitle}
          </h2>
          <div className="mt-4 space-y-4">
            {t.citizenHome.emergencyContacts.map((item) => (
              <div
                key={item.office}
                className="bg-white rounded-xl border border-[#202824]/10 p-4"
              >
                <p className="text-sm font-semibold text-[#153C32]">{item.office}</p>
                <p className="text-xs text-[#202824]/75 mt-1">{item.area}</p>
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold text-[#202824] tabular-nums">
                    {item.contact}
                  </span>
                  <span className="text-[#153C32] font-medium">{item.hours}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

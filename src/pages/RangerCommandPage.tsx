import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  ChevronRight,
  Loader2,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { CorridorMap } from '../components/CorridorMap';
import { LiveAccessGate } from '../components/LiveAccessGate';
import { MewariNoticeBanner } from '../components/MewariNoticeBanner';
import { StatusBadge, UrgencyBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import { translations } from '../i18n/translations';
import { buildVillageOptions } from '../lib/browserPermissions';
import { IncidentCategory, IncidentUrgency } from '../types/incident';

export function RangerCommandPage() {
  const {
    language,
    dataMode,
    isSupabaseConfigured,
    realtimeConnected,
    authUser,
    profile,
    incidents,
    incidentsLoading,
    incidentsError,
    refreshIncidents,
    rangerSettings,
    setRangerSettings,
  } = useApp();
  const t = translations[language];
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const activeView = searchParams.get('view') || 'overview';

  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'week' | 'month'>('all');
  const [villageFilter, setVillageFilter] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [urgencyFilter, setUrgencyFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedMapId, setSelectedMapId] = useState<string>(incidents[0]?.id || '');
  const [settingsSaved, setSettingsSaved] = useState<boolean>(false);

  const kpis = useMemo(() => {
    const total = incidents.length;
    const urgent = incidents.filter(
      (i) => i.urgency === 'Urgent' || i.aiClassification?.priorityLevel === 'Critical'
    ).length;
    const pending = incidents.filter((i) => i.status === 'Pending Verification').length;
    const resolved = incidents.filter((i) => i.status === 'Resolved').length;
    return { total, urgent, pending, resolved };
  }, [incidents]);

  const filteredIncidents = useMemo(() => {
    return incidents.filter((inc) => {
      if (activeView === 'live' && (inc.status === 'Resolved' || inc.status === 'Rejected')) {
        return false;
      }
      if (dateFilter === 'today' && inc.dateBucket !== 'today') return false;
      if (dateFilter === 'week' && inc.dateBucket === 'month') return false;
      if (villageFilter !== 'All' && inc.village !== villageFilter) return false;
      if (categoryFilter !== 'All' && inc.category !== (categoryFilter as IncidentCategory)) {
        return false;
      }
      if (urgencyFilter !== 'All' && inc.urgency !== (urgencyFilter as IncidentUrgency)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const haystack =
          `${inc.id} ${inc.village} ${inc.category} ${inc.caller.name} ${inc.locationDetail} ${inc.speciesSuspected || ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [incidents, activeView, dateFilter, villageFilter, categoryFilter, urgencyFilter, searchQuery]);

  const resetFilters = () => {
    setDateFilter('all');
    setVillageFilter('All');
    setCategoryFilter('All');
    setUrgencyFilter('All');
    setSearchQuery('');
  };

  useEffect(() => {
    if (filteredIncidents.length > 0 && !filteredIncidents.some((i) => i.id === selectedMapId)) {
      setSelectedMapId(filteredIncidents[0].id);
    }
  }, [filteredIncidents, selectedMapId]);

  const liveBlocked =
    dataMode === 'live' &&
    (!isSupabaseConfigured || !authUser || profile?.role !== 'ranger' || Boolean(incidentsError));

  if (liveBlocked) {
    return (
      <div className="space-y-6">
        <MewariNoticeBanner />
        <LiveAccessGate requireRanger />
      </div>
    );
  }

  if (activeView === 'settings') {
    return (
      <div className="space-y-6 max-w-3xl">
        <MewariNoticeBanner />
        <div className="bg-white rounded-2xl border border-[#202824]/10 p-6 sm:p-8 space-y-6">
          <div className="border-b border-[#202824]/10 pb-4">
            <h1 className="text-xl font-bold text-[#153C32] flex items-center gap-2">
              <SlidersHorizontal className="w-5 h-5" aria-hidden="true" />
              <span>Ranger Command Preferences ({dataMode === 'live' ? 'Session UI' : 'Demo'})</span>
            </h1>
            <p className="text-xs text-[#202824]/70 mt-1">
              Configure local triage thresholds and advisory draft defaults for this browser session.
            </p>
          </div>

          <div className="space-y-5">
            <div>
              <label htmlFor="rfo-name" className="block text-xs font-semibold text-[#202824] mb-1.5">
                Active Shift Range Officer
              </label>
              <input
                id="rfo-name"
                type="text"
                value={
                  dataMode === 'live' && profile
                    ? profile.full_name
                    : rangerSettings.shiftRangeOfficer
                }
                readOnly={dataMode === 'live'}
                onChange={(e) =>
                  setRangerSettings((prev) => ({ ...prev, shiftRangeOfficer: e.target.value }))
                }
                className="w-full rounded-xl border border-[#202824]/20 px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#153C32]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="radius-km" className="block text-xs font-semibold text-[#202824] mb-1.5">
                  Default Advisory Radius (km)
                </label>
                <input
                  id="radius-km"
                  type="number"
                  min={1}
                  max={15}
                  value={rangerSettings.defaultAdvisoryRadiusKm}
                  onChange={(e) =>
                    setRangerSettings((prev) => ({
                      ...prev,
                      defaultAdvisoryRadiusKm: Number(e.target.value) || 3,
                    }))
                  }
                  className="w-full rounded-xl border border-[#202824]/20 px-3.5 py-2.5 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="sla-mins" className="block text-xs font-semibold text-[#202824] mb-1.5">
                  Target Dispatch SLA (minutes)
                </label>
                <input
                  id="sla-mins"
                  type="number"
                  min={5}
                  max={60}
                  value={rangerSettings.highUrgencyThresholdMinutes}
                  onChange={(e) =>
                    setRangerSettings((prev) => ({
                      ...prev,
                      highUrgencyThresholdMinutes: Number(e.target.value) || 15,
                    }))
                  }
                  className="w-full rounded-xl border border-[#202824]/20 px-3.5 py-2.5 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <label className="flex items-center justify-between gap-4 p-4 rounded-xl bg-[#F6F5EF] border border-[#202824]/10 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-[#153C32]">
                  Auto-prepare nearby village alert drafts
                </p>
                <p className="text-xs text-[#202824]/70 mt-0.5">
                  Delivered via In-App Citizen Advisories after explicit Ranger approval; SMS/WhatsApp disabled.
                </p>
              </div>
              <input
                type="checkbox"
                checked={rangerSettings.autoDraftVillageAlert}
                onChange={(e) =>
                  setRangerSettings((prev) => ({ ...prev, autoDraftVillageAlert: e.target.checked }))
                }
                className="w-5 h-5 accent-[#153C32]"
              />
            </label>

            <label className="flex items-center justify-between gap-4 p-4 rounded-xl bg-[#F6F5EF] border border-[#202824]/10 cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-[#153C32]">
                  Include Hindi + English in advisory drafts
                </p>
                <p className="text-xs text-[#202824]/70 mt-0.5">
                  Mewari text remains disabled until community review is completed.
                </p>
              </div>
              <input
                type="checkbox"
                checked={rangerSettings.bilingualBroadcastEnabled}
                onChange={(e) =>
                  setRangerSettings((prev) => ({
                    ...prev,
                    bilingualBroadcastEnabled: e.target.checked,
                  }))
                }
                className="w-5 h-5 accent-[#153C32]"
              />
            </label>
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setSettingsSaved(true);
                setTimeout(() => setSettingsSaved(false), 3000);
              }}
              className="px-5 py-2.5 rounded-xl bg-[#153C32] text-white text-sm font-semibold hover:bg-[#0F2D25] transition-colors cursor-pointer"
            >
              Save Preferences
            </button>
            {settingsSaved && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#14532D]">
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                Session preferences updated
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <MewariNoticeBanner />

      {/* Source & Realtime Status Notice */}
      <div className="bg-[#D9E5DC]/50 border border-[#153C32]/15 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <p className="text-xs font-medium text-[#153C32]">
            {dataMode === 'live'
              ? `Authenticated Ranger Operations (${profile?.full_name}) · Live Supabase PostgreSQL`
              : t.demoNotice}
          </p>
          {dataMode === 'live' && (
            <span
              className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded border ${
                realtimeConnected
                  ? 'bg-white text-[#14532D] border-[#166534]/25'
                  : 'bg-[#F6F5EF] text-[#202824]/70 border-[#202824]/15'
              }`}
            >
              <Radio className="w-3 h-3" aria-hidden="true" />
              <span>{realtimeConnected ? 'Realtime Sync Active' : 'Manual / On-Demand Sync'}</span>
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {dataMode === 'live' && (
            <button
              type="button"
              onClick={() => void refreshIncidents()}
              disabled={incidentsLoading}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#153C32] hover:underline cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${incidentsLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
          )}
          <Link
            to="/history"
            className="text-xs font-semibold text-[#153C32] hover:underline whitespace-nowrap"
          >
            View Analytics & History →
          </Link>
        </div>
      </div>

      {dataMode === 'live' && incidentsLoading && incidents.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#202824]/10 p-12 flex items-center justify-center gap-2 text-sm text-[#202824]/70">
          <Loader2 className="w-5 h-5 animate-spin text-[#153C32]" aria-hidden="true" />
          <span>Loading live incidents from Supabase...</span>
        </div>
      ) : (
        <>
          {/* 4 KPI Summary Cards */}
          <section aria-label="Incident Summary Metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-[#202824]/10 p-5">
              <p className="text-xs font-medium text-[#202824]/65">{t.ranger.totalIncidents}</p>
              <p className="text-3xl font-bold text-[#153C32] tabular-nums mt-2">{kpis.total}</p>
              <p className="text-xs text-[#202824]/60 mt-1">
                {dataMode === 'live' ? 'Supabase Live Circle' : 'Gogunda & Jhadol (Demo)'}
              </p>
            </div>
            <div className="bg-white rounded-xl border border-[#202824]/10 p-5">
              <p className="text-xs font-medium text-[#202824]/65">Critical / Urgent</p>
              <p className="text-3xl font-bold text-[#912018] tabular-nums mt-2">{kpis.urgent}</p>
              <p className="text-xs text-[#202824]/60 mt-1">Priority dispatch flagged</p>
            </div>
            <div className="bg-white rounded-xl border border-[#202824]/10 p-5">
              <p className="text-xs font-medium text-[#202824]/65">{t.ranger.pendingVerification}</p>
              <p className="text-3xl font-bold text-[#7A4B08] tabular-nums mt-2">{kpis.pending}</p>
              <p className="text-xs text-[#202824]/60 mt-1">Awaiting beat assessment</p>
            </div>
            <div className="bg-white rounded-xl border border-[#202824]/10 p-5">
              <p className="text-xs font-medium text-[#202824]/65">{t.ranger.resolvedIncidents}</p>
              <p className="text-3xl font-bold text-[#14532D] tabular-nums mt-2">{kpis.resolved}</p>
              <p className="text-xs text-[#202824]/60 mt-1">Area cleared or rescued</p>
            </div>
          </section>

          {/* Corridor Map Section */}
          {(activeView === 'overview' || activeView === 'map') && (
            <section className="bg-white rounded-2xl border border-[#202824]/10 p-5 sm:p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-lg font-bold text-[#153C32]">{t.ranger.mapSectionTitle}</h2>
                  <p className="text-xs text-[#202824]/70 mt-0.5">{t.ranger.mapSectionSubtitle}</p>
                </div>
                <span className="text-xs font-mono text-[#202824]/65 tabular-nums">
                  {filteredIncidents.length} markers plotted
                </span>
              </div>
              <CorridorMap
                incidents={filteredIncidents}
                selectedId={selectedMapId}
                onSelect={setSelectedMapId}
                expanded={activeView === 'map'}
              />
            </section>
          )}

          {/* Incident Dispatch Table */}
          {activeView !== 'map' && (
            <section className="bg-white rounded-2xl border border-[#202824]/10 p-5 sm:p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-[#153C32]">
                    {activeView === 'live' ? t.nav.liveIncidents : t.ranger.tableTitle}
                  </h2>
                  <p className="text-xs text-[#202824]/70 mt-0.5">
                    Click any incident row to verify evidence, review AI triage, assign officers, and publish in-app community advisories.
                  </p>
                </div>

                {/* Filters Bar */}
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative flex-1 sm:flex-initial min-w-[190px]">
                    <Search
                      className="w-4 h-4 text-[#202824]/45 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t.ranger.searchPlaceholder}
                      aria-label={t.ranger.searchPlaceholder}
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#202824]/15 bg-[#F6F5EF] text-xs text-[#202824] focus:outline-none focus:ring-2 focus:ring-[#153C32]"
                    />
                  </div>

                  <select
                    aria-label={t.ranger.filterDate}
                    value={dateFilter}
                    onChange={(e) => setDateFilter(e.target.value as typeof dateFilter)}
                    className="px-3 py-2 rounded-lg border border-[#202824]/15 bg-[#F6F5EF] text-xs font-medium text-[#202824]"
                  >
                    <option value="all">All Dates</option>
                    <option value="today">Today</option>
                    <option value="week">Last 7 Days</option>
                    <option value="month">Last 30 Days</option>
                  </select>

                  <select
                    aria-label={t.ranger.filterVillage}
                    value={villageFilter}
                    onChange={(e) => setVillageFilter(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-[#202824]/15 bg-[#F6F5EF] text-xs font-medium text-[#202824]"
                  >
                    <option value="All">All Villages</option>
                    {buildVillageOptions(incidents.map((i) => i.village)).map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by incident category"
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-[#202824]/15 bg-[#F6F5EF] text-xs font-medium text-[#202824]"
                  >
                    <option value="All">All Categories</option>
                    <option value="Leopard Sighting">Leopard Sighting</option>
                    <option value="Livestock Attack">Livestock Attack</option>
                    <option value="Human Injury">Human Injury</option>
                    <option value="Pugmark / Tracks">Pugmark / Tracks</option>
                    <option value="Animal Trapped / Injured">Animal Trapped / Injured</option>
                  </select>

                  <select
                    aria-label={t.ranger.filterUrgency}
                    value={urgencyFilter}
                    onChange={(e) => setUrgencyFilter(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-[#202824]/15 bg-[#F6F5EF] text-xs font-medium text-[#202824]"
                  >
                    <option value="All">All Urgency</option>
                    <option value="Urgent">Urgent</option>
                    <option value="High">High</option>
                    <option value="Standard">Standard</option>
                  </select>

                  {(dateFilter !== 'all' ||
                    villageFilter !== 'All' ||
                    categoryFilter !== 'All' ||
                    urgencyFilter !== 'All' ||
                    searchQuery) && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#153C32] hover:bg-[#D9E5DC]/50 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{t.ranger.resetFilters}</span>
                    </button>
                  )}
                </div>
              </div>

              {incidents.length === 0 ? (
                <div className="py-12 text-center border border-dashed border-[#202824]/15 rounded-xl bg-[#F6F5EF]/50 space-y-2">
                  <p className="text-sm font-medium text-[#202824]/75">
                    No wildlife incidents have been reported to the live database yet.
                  </p>
                  <p className="text-xs text-[#202824]/60">
                    New citizen reports submitted via Report Incident or My Reports will appear here.
                  </p>
                </div>
              ) : filteredIncidents.length === 0 ? (
                <div className="py-12 text-center border border-dashed border-[#202824]/15 rounded-xl bg-[#F6F5EF]/50">
                  <p className="text-sm font-medium text-[#202824]/75">{t.ranger.noResults}</p>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="mt-3 px-4 py-2 rounded-lg bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] cursor-pointer"
                  >
                    {t.ranger.resetFilters}
                  </button>
                </div>
              ) : (
                <>
                  {/* Mobile & Small Tablet Clickable Incident Cards */}
                  <div className="md:hidden space-y-3">
                    {filteredIncidents.map((inc) => (
                      <Link
                        key={inc.id}
                        to={`/ranger/incidents/${inc.id}`}
                        className="block rounded-xl border border-[#202824]/12 bg-[#F6F5EF]/60 p-4 hover:bg-[#D9E5DC]/35 transition-colors space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-[#153C32] tabular-nums">
                            {inc.id}
                          </span>
                          <span className="font-mono text-[11px] text-[#202824]/65 tabular-nums">
                            {inc.reportedAt}
                          </span>
                        </div>
                        <div>
                          <p className="text-sm font-bold text-[#202824]">
                            {inc.village} · {inc.category}
                          </p>
                          <p className="text-xs text-[#202824]/70 mt-0.5 line-clamp-2">
                            {inc.locationDetail}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <UrgencyBadge urgency={inc.urgency} />
                            <StatusBadge status={inc.status} />
                            {inc.aiClassification && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white text-[#153C32] border border-[#153C32]/20">
                                <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                                {inc.aiClassification.priorityLevel}
                              </span>
                            )}
                          </div>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#153C32]">
                            {t.ranger.openDetails}
                            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </span>
                        </div>
                      </Link>
                    ))}
                  </div>

                  {/* Desktop Data Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[820px]">
                      <thead>
                        <tr className="border-b border-[#202824]/12 text-[11px] font-semibold text-[#202824]/65">
                          <th className="py-3 px-4">Incident ID</th>
                          <th className="py-3 px-4">Reported Time</th>
                          <th className="py-3 px-4">Village & Landmark</th>
                          <th className="py-3 px-4">Category</th>
                          <th className="py-3 px-4">Urgency</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#202824]/10 text-sm">
                        {filteredIncidents.map((inc) => (
                          <tr
                            key={inc.id}
                            onClick={() => navigate(`/ranger/incidents/${inc.id}`)}
                            className="hover:bg-[#F6F5EF]/80 transition-colors cursor-pointer"
                          >
                            <td className="py-3.5 px-4 font-mono text-xs font-semibold text-[#153C32] tabular-nums whitespace-nowrap">
                              {inc.id}
                            </td>
                            <td className="py-3.5 px-4 font-mono text-xs text-[#202824]/75 tabular-nums whitespace-nowrap">
                              {inc.reportedAt}
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="font-semibold text-[#202824] text-sm">{inc.village}</p>
                              <p className="text-xs text-[#202824]/65 truncate max-w-[240px]">
                                {inc.locationDetail}
                              </p>
                            </td>
                            <td className="py-3.5 px-4 text-xs font-medium text-[#202824]">
                              <span>{inc.category}</span>
                              {inc.aiClassification && (
                                <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-[#153C32] bg-[#D9E5DC]/55 px-1.5 py-0.5 rounded ml-1.5">
                                  <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                                  AI: {inc.aiClassification.priorityLevel}
                                </span>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              <UrgencyBadge urgency={inc.urgency} />
                            </td>
                            <td className="py-3.5 px-4">
                              <StatusBadge status={inc.status} />
                            </td>
                            <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                              <Link
                                to={`/ranger/incidents/${inc.id}`}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#F6F5EF] border border-[#153C32]/20 text-xs font-semibold text-[#153C32] hover:bg-[#153C32] hover:text-white transition-colors whitespace-nowrap"
                              >
                                <span>{t.ranger.openDetails}</span>
                                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                              </Link>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

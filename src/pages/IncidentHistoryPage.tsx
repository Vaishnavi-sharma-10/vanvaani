import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, Download, Loader2, RotateCcw } from 'lucide-react';
import { LiveAccessGate } from '../components/LiveAccessGate';
import { MewariNoticeBanner } from '../components/MewariNoticeBanner';
import { StatusBadge, UrgencyBadge } from '../components/StatusBadge';
import { useApp } from '../context/AppContext';
import { translations } from '../i18n/translations';
import { buildVillageOptions } from '../lib/browserPermissions';
import { IncidentCategory, IncidentUrgency } from '../types/incident';

export function IncidentHistoryPage() {
  const {
    language,
    dataMode,
    isSupabaseConfigured,
    authUser,
    profile,
    incidents,
    incidentsLoading,
    incidentsError,
  } = useApp();
  const t = translations[language];
  const navigate = useNavigate();

  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'week' | 'month'>('all');
  const [villageFilter, setVillageFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [hoveredVillage, setHoveredVillage] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return incidents.filter((inc) => {
      if (dateFilter === 'today' && inc.dateBucket !== 'today') return false;
      if (dateFilter === 'week' && inc.dateBucket === 'month') return false;
      if (villageFilter !== 'All' && inc.village !== villageFilter) return false;
      if (statusFilter !== 'All' && inc.status !== statusFilter) return false;
      return true;
    });
  }, [incidents, dateFilter, villageFilter, statusFilter]);

  const resolutionStats = useMemo(() => {
    const total = filtered.length;
    const resolved = filtered.filter((i) => i.status === 'Resolved').length;
    const pending = filtered.filter((i) => i.status === 'Pending Verification').length;
    const activeDispatch = filtered.filter(
      (i) => i.status === 'Patrol Dispatched' || i.status === 'On-Site Assessment'
    ).length;
    const rejected = filtered.filter((i) => i.status === 'Rejected').length;
    const avgResponse =
      total > 0
        ? Math.round(filtered.reduce((acc, cur) => acc + cur.responseTimeMinutes, 0) / total)
        : 0;
    const resolutionRate = total > 0 ? Math.round((resolved / total) * 100) : 0;
    return { total, resolved, pending, activeDispatch, rejected, avgResponse, resolutionRate };
  }, [filtered]);

  const villageOptions = useMemo(
    () => buildVillageOptions(incidents.map((i) => i.village)),
    [incidents]
  );

  const responseByVillage = useMemo(() => {
    const villages = buildVillageOptions(filtered.map((i) => i.village));
    return villages.map((v) => {
      const matching = filtered.filter((i) => i.village === v);
      const avg =
        matching.length > 0
          ? Math.round(
              matching.reduce((acc, cur) => acc + cur.responseTimeMinutes, 0) / matching.length
            )
          : 0;
      return { village: v, avgMinutes: avg, count: matching.length };
    });
  }, [filtered]);

  const categoryDistribution = useMemo(() => {
    const categories: IncidentCategory[] = [
      'Leopard Sighting',
      'Livestock Attack',
      'Pugmark / Tracks',
      'Animal Trapped / Injured',
      'Human Injury',
    ];
    const total = filtered.length || 1;
    return categories.map((cat) => {
      const count = filtered.filter((i) => i.category === cat).length;
      return {
        category: cat,
        count,
        pct: Math.round((count / total) * 100),
      };
    });
  }, [filtered]);

  const speciesBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    filtered.forEach((inc) => {
      const label =
        inc.speciesSuspected?.trim() ||
        (inc.category === 'Leopard Sighting' ? 'Leopard (Suspected)' : 'Unspecified / Field Check');
      counts.set(label, (counts.get(label) || 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([species, count]) => ({ species, count }))
      .sort((a, b) => b.count - a.count);
  }, [filtered]);

  const priorityDistribution = useMemo(() => {
    const levels: IncidentUrgency[] = ['Urgent', 'High', 'Standard'];
    const total = filtered.length || 1;
    return levels.map((lvl) => {
      const count = filtered.filter((i) => i.urgency === lvl).length;
      return { level: lvl, count, pct: Math.round((count / total) * 100) };
    });
  }, [filtered]);

  const monthlyTrends = useMemo(() => {
    const counts = new Map<string, number>();
    filtered.forEach((inc) => {
      const month = (inc.dateISO || '').slice(0, 7) || 'Unknown';
      counts.set(month, (counts.get(month) || 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([month, count]) => ({ month, count }))
      .sort((a, b) => a.month.localeCompare(b.month));
  }, [filtered]);

  const handleExportCsv = () => {
    const headers = [
      'Incident ID',
      'Date ISO',
      'Reported At',
      'Village',
      'Location Detail',
      'GPS Source',
      'Category',
      'Suspected Species',
      'Urgency',
      'AI Priority',
      'Status',
      'Rejection Reason',
      'Response Time (min)',
    ];
    const rows = filtered.map((inc) => [
      inc.id,
      inc.dateISO,
      `"${inc.reportedAt.replace(/"/g, '""')}"`,
      inc.village,
      `"${inc.locationDetail.replace(/"/g, '""')}"`,
      inc.gpsSource || 'village_reference',
      inc.category,
      `"${(inc.speciesSuspected || '').replace(/"/g, '""')}"`,
      inc.urgency,
      inc.aiClassification?.priorityLevel || '',
      inc.status,
      `"${(inc.rejectionReason || '').replace(/"/g, '""')}"`,
      String(inc.responseTimeMinutes),
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `VanVaani_${dataMode === 'live' ? 'Live' : 'Demo'}_History_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const resetFilters = () => {
    setDateFilter('all');
    setVillageFilter('All');
    setStatusFilter('All');
  };

  const maxMinutes = Math.max(30, ...responseByVillage.map((d) => d.avgMinutes));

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

  return (
    <div className="space-y-6">
      <MewariNoticeBanner />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-[#153C32]">{t.historyPage.title}</h1>
            <span
              className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-md ${
                dataMode === 'live'
                  ? 'bg-[#D9E5DC] text-[#153C32]'
                  : 'bg-[#E7A64B]/25 text-[#7A4B08]'
              }`}
            >
              {dataMode === 'live' ? 'Live Supabase Records' : 'Demo Dataset Only'}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#202824]/75 mt-1">
            {dataMode === 'live'
              ? 'Computed directly from persisted Supabase PostgreSQL incident records across Udaipur range.'
              : 'Computed from local Demo Mode session records (switch to Live DB for real field metrics).'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filtered.length === 0}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>{t.historyPage.exportBtn}</span>
        </button>
      </div>

      {dataMode === 'live' && incidentsLoading && incidents.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#202824]/10 p-12 flex items-center justify-center gap-2 text-sm text-[#202824]/70">
          <Loader2 className="w-5 h-5 animate-spin text-[#153C32]" aria-hidden="true" />
          <span>Loading historical records from Supabase...</span>
        </div>
      ) : (
        <>
          {/* Filter Bar */}
          <div className="bg-white rounded-2xl border border-[#202824]/10 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Filter by date range"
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
                aria-label="Filter by village"
                value={villageFilter}
                onChange={(e) => setVillageFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[#202824]/15 bg-[#F6F5EF] text-xs font-medium text-[#202824]"
              >
                <option value="All">All Villages</option>
                {villageOptions.map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-lg border border-[#202824]/15 bg-[#F6F5EF] text-xs font-medium text-[#202824]"
              >
                <option value="All">All Statuses</option>
                <option value="Pending Verification">Pending Verification</option>
                <option value="Patrol Dispatched">Patrol Dispatched</option>
                <option value="On-Site Assessment">On-Site Assessment</option>
                <option value="Resolved">Resolved</option>
                <option value="Rejected">Rejected</option>
              </select>

              {(dateFilter !== 'all' || villageFilter !== 'All' || statusFilter !== 'All') && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-[#153C32] hover:bg-[#D9E5DC]/45 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset</span>
                </button>
              )}
            </div>

            <p className="text-xs text-[#202824]/65 font-mono tabular-nums">
              Showing {filtered.length} of {incidents.length} {dataMode === 'live' ? 'live' : 'demo'} records
            </p>
          </div>

          {/* Resolution Statistics KPI Row */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-[#202824]/10 p-4">
              <p className="text-xs text-[#202824]/65">Resolution Rate</p>
              <p className="text-2xl font-bold text-[#14532D] tabular-nums mt-1">
                {resolutionStats.resolutionRate}%
              </p>
              <p className="text-[11px] text-[#202824]/60 mt-0.5">
                {resolutionStats.resolved} resolved · {resolutionStats.rejected} rejected
              </p>
            </div>
            <div className="bg-white rounded-xl border border-[#202824]/10 p-4">
              <p className="text-xs text-[#202824]/65">Avg Response Time</p>
              <p className="text-2xl font-bold text-[#153C32] tabular-nums mt-1">
                {resolutionStats.avgResponse} min
              </p>
              <p className="text-[11px] text-[#202824]/60 mt-0.5">Target SLA: 15 min</p>
            </div>
            <div className="bg-white rounded-xl border border-[#202824]/10 p-4">
              <p className="text-xs text-[#202824]/65">Active Field Patrols</p>
              <p className="text-2xl font-bold text-[#7A4B08] tabular-nums mt-1">
                {resolutionStats.activeDispatch}
              </p>
              <p className="text-[11px] text-[#202824]/60 mt-0.5">Dispatched / On-Site</p>
            </div>
            <div className="bg-white rounded-xl border border-[#202824]/10 p-4">
              <p className="text-xs text-[#202824]/65">Pending Triage</p>
              <p className="text-2xl font-bold text-[#912018] tabular-nums mt-1">
                {resolutionStats.pending}
              </p>
              <p className="text-[11px] text-[#202824]/60 mt-0.5">Awaiting verification</p>
            </div>
          </div>

          {/* Primary Charts: Village Response + Category Distribution */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white rounded-2xl border border-[#202824]/10 p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
                <div>
                  <h2 className="text-base font-bold text-[#153C32]">
                    {t.historyPage.responseChartTitle}
                  </h2>
                  <p className="text-xs text-[#202824]/65 mt-0.5">
                    Includes village incident counts & 15-min dispatch target line
                  </p>
                </div>
                {hoveredVillage && (
                  <span className="text-xs font-semibold text-[#153C32] tabular-nums">
                    {hoveredVillage}
                  </span>
                )}
              </div>

              <div className="w-full overflow-x-auto">
                <svg
                  viewBox="0 0 540 225"
                  className="w-full h-56 min-w-[420px]"
                  role="img"
                  aria-label="Average response time in minutes across Udaipur villages"
                >
                  {[0, 10, 20, 30].map((val) => {
                    const y = 175 - (val / maxMinutes) * 140;
                    return (
                      <g key={val}>
                        <line
                          x1="40"
                          y1={y}
                          x2="520"
                          y2={y}
                          stroke="#202824"
                          strokeOpacity="0.08"
                          strokeDasharray={val === 0 ? undefined : '3 3'}
                        />
                        <text
                          x="32"
                          y={y + 4}
                          fontSize="10"
                          fill="#202824"
                          opacity="0.55"
                          textAnchor="end"
                        >
                          {val}m
                        </text>
                      </g>
                    );
                  })}

                  <line
                    x1="40"
                    y1={175 - (15 / maxMinutes) * 140}
                    x2="520"
                    y2={175 - (15 / maxMinutes) * 140}
                    stroke="#E7A64B"
                    strokeWidth="1.5"
                    strokeDasharray="5 4"
                  />

                  {responseByVillage.map((d, idx) => {
                    const barWidth = 42;
                    const x = 62 + idx * 78;
                    const height =
                      d.avgMinutes > 0 ? Math.max(8, (d.avgMinutes / maxMinutes) * 140) : 0;
                    const y = 175 - height;
                    return (
                      <g
                        key={d.village}
                        onMouseEnter={() =>
                          setHoveredVillage(`${d.village}: ${d.avgMinutes} min (${d.count} reports)`)
                        }
                        onMouseLeave={() => setHoveredVillage(null)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={x}
                          y={y}
                          width={barWidth}
                          height={height}
                          rx="6"
                          fill={d.avgMinutes > 20 ? '#E7A64B' : '#153C32'}
                        />
                        {d.avgMinutes > 0 && (
                          <text
                            x={x + barWidth / 2}
                            y={y - 6}
                            fontSize="10.5"
                            fontWeight="600"
                            fill="#202824"
                            textAnchor="middle"
                          >
                            {d.avgMinutes}m
                          </text>
                        )}
                        <text
                          x={x + barWidth / 2}
                          y="196"
                          fontSize="11"
                          fontWeight="500"
                          fill="#202824"
                          opacity="0.85"
                          textAnchor="middle"
                        >
                          {d.village}
                        </text>
                        <text
                          x={x + barWidth / 2}
                          y="212"
                          fontSize="9.5"
                          fill="#153C32"
                          opacity="0.7"
                          textAnchor="middle"
                        >
                          {d.count} rep
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            <div className="lg:col-span-5 bg-white rounded-2xl border border-[#202824]/10 p-6 flex flex-col justify-between">
              <div>
                <h2 className="text-base font-bold text-[#153C32]">
                  {t.historyPage.categoryChartTitle}
                </h2>
                <p className="text-xs text-[#202824]/65 mt-0.5">
                  Breakdown across filtered incidents
                </p>

                <div className="mt-5 space-y-4">
                  {categoryDistribution.map((row) => (
                    <div key={row.category}>
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-medium text-[#202824]">{row.category}</span>
                        <span className="font-mono text-[#153C32] font-semibold tabular-nums">
                          {row.count} ({row.pct}%)
                        </span>
                      </div>
                      <div className="h-2.5 w-full rounded-full bg-[#F6F5EF] overflow-hidden border border-[#202824]/8">
                        <div
                          style={{ width: `${row.pct}%` }}
                          className="h-full rounded-full bg-[#153C32] transition-all duration-300"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Secondary Analytics: Species Breakdown, Priority Distribution & Monthly Trends */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="bg-white rounded-2xl border border-[#202824]/10 p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#153C32]">Species-Wise Reports</h2>
              {speciesBreakdown.length === 0 ? (
                <p className="text-xs text-[#202824]/60">No records in filter.</p>
              ) : (
                <div className="space-y-2.5">
                  {speciesBreakdown.map((item) => (
                    <div key={item.species} className="flex items-center justify-between text-xs">
                      <span className="text-[#202824]/85 font-medium truncate pr-2">
                        {item.species}
                      </span>
                      <span className="font-mono font-bold text-[#153C32] tabular-nums">
                        {item.count}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-[#202824]/10 p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#153C32]">Priority Distribution</h2>
              <div className="space-y-3">
                {priorityDistribution.map((row) => (
                  <div key={row.level}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-medium text-[#202824]">{row.level}</span>
                      <span className="font-mono font-semibold text-[#153C32] tabular-nums">
                        {row.count} ({row.pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#F6F5EF] overflow-hidden">
                      <div
                        style={{ width: `${row.pct}%` }}
                        className={`h-full rounded-full ${
                          row.level === 'Urgent'
                            ? 'bg-[#912018]'
                            : row.level === 'High'
                              ? 'bg-[#E7A64B]'
                              : 'bg-[#153C32]'
                        }`}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-[#202824]/10 p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#153C32]">Monthly Incident Trends</h2>
              {monthlyTrends.length === 0 ? (
                <p className="text-xs text-[#202824]/60">No dated records in filter.</p>
              ) : (
                <div className="space-y-2.5">
                  {monthlyTrends.map((m) => (
                    <div key={m.month} className="flex items-center justify-between text-xs">
                      <span className="font-mono text-[#202824]/85">{m.month}</span>
                      <span className="font-mono font-bold text-[#153C32] bg-[#F6F5EF] px-2 py-0.5 rounded tabular-nums">
                        {m.count} incident{m.count === 1 ? '' : 's'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Historical Log Table */}
          <div className="bg-white rounded-2xl border border-[#202824]/10 p-5 sm:p-6">
            <h2 className="text-base font-bold text-[#153C32] mb-4">{t.historyPage.tableTitle}</h2>

            {filtered.length === 0 ? (
              <div className="py-10 text-center bg-[#F6F5EF]/60 rounded-xl border border-dashed border-[#202824]/15">
                <p className="text-sm text-[#202824]/75">No records match these filters.</p>
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-3 px-4 py-2 rounded-lg bg-[#153C32] text-white text-xs font-semibold cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <>
                <div className="md:hidden space-y-3">
                  {filtered.map((inc) => (
                    <Link
                      key={inc.id}
                      to={`/ranger/incidents/${inc.id}`}
                      className="block rounded-xl border border-[#202824]/12 bg-[#F6F5EF]/60 p-4 hover:bg-[#D9E5DC]/35 transition-colors space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono font-semibold text-[#153C32] tabular-nums">
                          {inc.id}
                        </span>
                        <span className="font-mono text-[#202824]/65 tabular-nums">
                          {inc.responseTimeMinutes} min
                        </span>
                      </div>
                      <p className="text-sm font-bold text-[#202824]">
                        {inc.village} · {inc.category}
                      </p>
                      <p className="text-[11px] font-mono text-[#202824]/65 tabular-nums">
                        {inc.reportedAt}
                      </p>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <UrgencyBadge urgency={inc.urgency} />
                          <StatusBadge status={inc.status} />
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#153C32]">
                          View
                          <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[760px]">
                    <thead>
                      <tr className="border-b border-[#202824]/12 text-[11px] font-semibold text-[#202824]/65">
                        <th className="py-3 px-4">Incident ID</th>
                        <th className="py-3 px-4">Date & Time</th>
                        <th className="py-3 px-4">Village</th>
                        <th className="py-3 px-4">Category</th>
                        <th className="py-3 px-4">Urgency</th>
                        <th className="py-3 px-4">Status</th>
                        <th className="py-3 px-4 text-right">Response</th>
                        <th className="py-3 px-4 text-right">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#202824]/10 text-sm">
                      {filtered.map((inc) => (
                        <tr
                          key={inc.id}
                          onClick={() => navigate(`/ranger/incidents/${inc.id}`)}
                          className="hover:bg-[#F6F5EF]/75 transition-colors cursor-pointer"
                        >
                          <td className="py-3.5 px-4 font-mono text-xs font-semibold text-[#153C32] tabular-nums whitespace-nowrap">
                            {inc.id}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs text-[#202824]/75 tabular-nums whitespace-nowrap">
                            {inc.reportedAt}
                          </td>
                          <td className="py-3.5 px-4 text-sm font-medium text-[#202824]">
                            {inc.village}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#202824]">{inc.category}</td>
                          <td className="py-3.5 px-4">
                            <UrgencyBadge urgency={inc.urgency} />
                          </td>
                          <td className="py-3.5 px-4">
                            <StatusBadge status={inc.status} />
                          </td>
                          <td className="py-3.5 px-4 text-right font-mono text-xs text-[#202824] tabular-nums">
                            {inc.responseTimeMinutes} min
                          </td>
                          <td className="py-3.5 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                            <Link
                              to={`/ranger/incidents/${inc.id}`}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#153C32] hover:underline whitespace-nowrap"
                            >
                              <span>View</span>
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
          </div>
        </>
      )}
    </div>
  );
}

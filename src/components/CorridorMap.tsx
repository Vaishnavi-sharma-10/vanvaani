import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, EyeOff, LocateFixed, MapPin, Shield } from 'lucide-react';
import {
  formatCoordinates,
  formatLatitude,
  formatLongitude,
  formatReverseGeocodeSummary,
  requestCurrentLocation,
} from '../lib/browserPermissions';
import { requestReverseGeocode } from '../services/locationApi';
import { projectLatLngToSvg } from '../services/vanvaaniApi';
import { Incident } from '../types/incident';
import { StatusBadge, UrgencyBadge } from './StatusBadge';

interface CorridorMapProps {
  incidents: Incident[];
  selectedId: string;
  onSelect: (id: string) => void;
  expanded?: boolean;
  hideRangerLink?: boolean;
}

const VILLAGE_LABELS = [
  { name: 'Sayra', x: 108, y: 158 },
  { name: 'Gogunda', x: 192, y: 102 },
  { name: 'Bagrunda', x: 268, y: 142 },
  { name: 'Jhadol', x: 350, y: 250 },
  { name: 'Phalasiya', x: 444, y: 280 },
  { name: 'Kotra', x: 152, y: 334 },
];

export function CorridorMap({
  incidents,
  selectedId,
  onSelect,
  expanded = false,
  hideRangerLink = false,
}: CorridorMapProps) {
  const selectedIncident = incidents.find((i) => i.id === selectedId) || incidents[0];
  const [maskExactCoords, setMaskExactCoords] = useState<boolean>(false);
  const [userGps, setUserGps] = useState<{
    lat: number;
    lng: number;
    x: number;
    y: number;
  } | null>(null);
  const [gpsSuccessMsg, setGpsSuccessMsg] = useState<string>('');
  const [gpsPlaceLabel, setGpsPlaceLabel] = useState<string>('');
  const [gpsErrorMsg, setGpsErrorMsg] = useState<string>('');
  const [locating, setLocating] = useState<boolean>(false);
  const geocodeRequestIdRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      geocodeRequestIdRef.current += 1;
    };
  }, []);

  const handleLocateMe = async () => {
    geocodeRequestIdRef.current += 1;
    const reqId = geocodeRequestIdRef.current;
    setGpsSuccessMsg('');
    setGpsPlaceLabel('');
    setGpsErrorMsg('');
    setUserGps(null);
    setLocating(true);
    try {
      const result = await requestCurrentLocation();
      if (geocodeRequestIdRef.current !== reqId) return;
      if (!result.ok) {
        setUserGps(null);
        setGpsErrorMsg(result.message);
        return;
      }
      const projected = projectLatLngToSvg(result.lat, result.lng);
      setUserGps({ lat: result.lat, lng: result.lng, x: projected.x, y: projected.y });
      setGpsSuccessMsg(result.formatted);

      void requestReverseGeocode(result.lat, result.lng).then((geoRes) => {
        if (geocodeRequestIdRef.current !== reqId || !geoRes.ok) return;
        const summary = formatReverseGeocodeSummary(geoRes.location);
        if (summary) setGpsPlaceLabel(summary);
      });
    } finally {
      if (geocodeRequestIdRef.current === reqId) {
        setLocating(false);
      }
    }
  };

  const formatIncidentCoords = (inc: Incident) => {
    const hasExact = inc.rawCoordinates != null;
    if (!hasExact) {
      if (inc.coordinates.lat === 'GPS Unavailable') {
        return `GPS Unavailable — ${inc.village} (approximate village marker)`;
      }
      return `${inc.coordinates.lat} · ${inc.coordinates.lng} (${inc.isDemo ? 'Demo village reference' : 'Approximate area'})`;
    }
    if (maskExactCoords) {
      return `${formatLatitude(inc.rawCoordinates!.lat, 2)}, ${formatLongitude(inc.rawCoordinates!.lng, 2)} (Sector Masked)`;
    }
    return formatCoordinates(inc.rawCoordinates!.lat, inc.rawCoordinates!.lng, 5);
  };

  return (
    <div className="space-y-3">
      {/* Map Controls Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={locating}
            onClick={handleLocateMe}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F6F5EF] border border-[#153C32]/20 text-[#153C32] font-semibold hover:bg-[#D9E5DC]/50 cursor-pointer disabled:opacity-60"
          >
            <LocateFixed className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{locating ? 'Locating...' : 'Locate My GPS'}</span>
          </button>

          <button
            type="button"
            onClick={() => setMaskExactCoords((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
              maskExactCoords
                ? 'bg-[#153C32] text-white border-[#153C32]'
                : 'bg-white text-[#202824]/80 border-[#202824]/15 hover:bg-[#F6F5EF]'
            }`}
          >
            {maskExactCoords ? (
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Shield className="w-3.5 h-3.5 text-[#153C32]" aria-hidden="true" />
            )}
            <span>
              {maskExactCoords ? 'Sensitive GPS Masked (~1km)' : 'Mask Sensitive Coordinates'}
            </span>
          </button>
        </div>

        {gpsSuccessMsg && userGps && (
          <span role="status" className="font-mono text-[11px] text-[#14532D] font-semibold">
            Captured: {gpsSuccessMsg}
            {gpsPlaceLabel ? <span className="font-sans"> — {gpsPlaceLabel}</span> : ''}
          </span>
        )}
        {gpsErrorMsg && (
          <span role="alert" className="text-[11px] text-[#912018] font-medium max-w-md">
            {gpsErrorMsg}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Topographic SVG Map */}
        <div className="xl:col-span-8 bg-[#F6F5EF] rounded-xl border border-[#202824]/12 overflow-hidden relative">
          <svg
            viewBox="0 0 600 380"
            className={`w-full ${expanded ? 'h-[360px] sm:h-[440px]' : 'h-[300px] sm:h-[340px]'} block`}
            role="img"
            aria-label="Corridor map of Gogunda and Jhadol ranges around Udaipur"
          >
            <rect width="600" height="380" fill="#F2F0E6" />

            {/* Aravalli Forest Reserve Zones */}
            <path
              d="M40,60 Q140,20 260,80 T460,60 L540,140 Q480,220 390,190 T220,240 L70,220 Z"
              fill="#D9E5DC"
              opacity="0.65"
            />
            <path
              d="M60,240 Q170,210 250,275 T420,340 L120,360 Z"
              fill="#D9E5DC"
              opacity="0.55"
            />

            {/* Subtle Topographic Contours */}
            <path
              d="M25,110 C120,85 210,145 310,115 C410,85 490,130 575,95"
              fill="none"
              stroke="#153C32"
              strokeOpacity="0.14"
              strokeWidth="1.2"
            />
            <path
              d="M20,195 C140,165 240,215 360,185 C460,160 520,210 580,190"
              fill="none"
              stroke="#153C32"
              strokeOpacity="0.12"
              strokeWidth="1.2"
            />
            <path
              d="M40,290 C160,260 280,320 410,280 C490,255 540,285 585,270"
              fill="none"
              stroke="#153C32"
              strokeOpacity="0.12"
              strokeWidth="1.2"
            />

            {/* Seasonal Stream / Corridor Line */}
            <path
              d="M118,175 Q220,185 256,158 T342,266 T432,294"
              fill="none"
              stroke="#153C32"
              strokeOpacity="0.35"
              strokeWidth="2"
              strokeDasharray="5 4"
            />

            <text x="82" y="56" fontSize="10" fill="#153C32" opacity="0.65" fontWeight="600">
              Kumbhalgarh Buffer Fringe
            </text>
            <text x="95" y="274" fontSize="10" fill="#153C32" opacity="0.65" fontWeight="600">
              Phulwari Corridor Belt
            </text>
            <text x="456" y="168" fontSize="10" fill="#202824" opacity="0.55" fontWeight="500">
              Towards Udaipur City →
            </text>

            {/* Village Reference Labels */}
            {VILLAGE_LABELS.map((v) => (
              <g key={v.name}>
                <circle cx={v.x} cy={v.y + 10} r="2.5" fill="#153C32" opacity="0.4" />
                <text
                  x={v.x}
                  y={v.y}
                  fontSize="11"
                  fontWeight="600"
                  fill="#202824"
                  opacity="0.78"
                  textAnchor="middle"
                >
                  {v.name}
                </text>
              </g>
            ))}

            {/* User Device GPS Marker (only when explicitly acquired) */}
            {userGps && (
              <g>
                <circle cx={userGps.x} cy={userGps.y} r="14" fill="#2563EB" opacity="0.2" />
                <circle
                  cx={userGps.x}
                  cy={userGps.y}
                  r="6"
                  fill="#2563EB"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
                <text
                  x={userGps.x}
                  y={userGps.y - 10}
                  fontSize="9"
                  fontWeight="700"
                  fill="#1E40AF"
                  textAnchor="middle"
                >
                  You (GPS)
                </text>
              </g>
            )}

            {/* Interactive Incident Markers */}
            {incidents.map((inc, idx) => {
              const isSelected = selectedIncident?.id === inc.id;
              const fill =
                inc.urgency === 'Urgent'
                  ? '#912018'
                  : inc.urgency === 'High'
                    ? '#E7A64B'
                    : '#153C32';
              const textFill = inc.urgency === 'High' ? '#202824' : '#FFFFFF';
              const hasGps = inc.rawCoordinates != null;
              const offsetX = maskExactCoords && hasGps ? ((idx % 3) - 1) * 10 : 0;
              const offsetY = maskExactCoords && hasGps ? ((idx % 2 === 0 ? 1 : -1) * 8) : 0;
              const cx = Math.max(24, Math.min(576, inc.coordinates.x + offsetX));
              const cy = Math.max(24, Math.min(356, inc.coordinates.y + offsetY));

              return (
                <g
                  key={inc.id}
                  onClick={() => onSelect(inc.id)}
                  className="cursor-pointer"
                  role="button"
                  tabIndex={0}
                  aria-label={`Select incident ${inc.id} in ${inc.village}`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelect(inc.id);
                    }
                  }}
                >
                  {isSelected && <circle cx={cx} cy={cy} r="18" fill={fill} opacity="0.2" />}
                  {hasGps && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isSelected ? 14 : 11.5}
                      fill="none"
                      stroke="#153C32"
                      strokeWidth="1.5"
                      strokeDasharray="2 2"
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={isSelected ? 11 : 8.5}
                    fill={fill}
                    stroke="#FFFFFF"
                    strokeWidth="2.5"
                  />
                  <text
                    x={cx}
                    y={cy + 3.5}
                    fontSize="8.5"
                    fontWeight="700"
                    fill={textFill}
                    textAnchor="middle"
                  >
                    {inc.id.slice(-2)}
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Map Legend Bar */}
          <div className="px-4 py-2.5 bg-white border-t border-[#202824]/10 flex flex-wrap items-center justify-between gap-3 text-xs text-[#202824]/75">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#912018]" aria-hidden="true" />
                Urgent
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#E7A64B]" aria-hidden="true" />
                High
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#153C32]" aria-hidden="true" />
                Standard
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-3 h-3 rounded-full border border-dashed border-[#153C32]"
                  aria-hidden="true"
                />
                Verified GPS Ring
              </span>
            </div>
            <span className="text-[11px] text-[#202824]/60">
              Projected Udaipur Range Map · {incidents.length} markers
            </span>
          </div>
        </div>

        {/* Selected Incident Summary Panel */}
        <div className="xl:col-span-4 bg-[#F6F5EF] rounded-xl border border-[#202824]/12 p-5 flex flex-col justify-between">
          {selectedIncident ? (
            <>
              <div>
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#202824]/10">
                  <span className="font-mono text-xs font-semibold text-[#153C32] tabular-nums">
                    {selectedIncident.id}
                  </span>
                  <UrgencyBadge urgency={selectedIncident.urgency} />
                </div>

                <h3 className="text-base font-bold text-[#153C32] mt-4">
                  {selectedIncident.village} · {selectedIncident.category}
                </h3>
                <p className="text-xs text-[#202824]/70 mt-1 flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#153C32]" aria-hidden="true" />
                  <span>{selectedIncident.locationDetail}</span>
                </p>

                <p className="text-xs font-mono text-[#202824]/70 mt-2 tabular-nums">
                  {formatIncidentCoords(selectedIncident)}
                </p>

                {selectedIncident.aiClassification && (
                  <p className="text-[11px] font-semibold text-[#153C32] bg-white px-2.5 py-1 rounded-md border border-[#153C32]/15 mt-2 inline-block">
                    AI Priority: {selectedIncident.aiClassification.priorityLevel} ·{' '}
                    {selectedIncident.aiClassification.aiCategoryLabel}
                  </p>
                )}

                <p className="text-sm text-[#202824]/85 mt-3 leading-relaxed">
                  {selectedIncident.descriptionEn}
                </p>

                <div className="mt-4">
                  <StatusBadge status={selectedIncident.status} />
                </div>
              </div>

              {!hideRangerLink && (
                <div className="mt-5 pt-4 border-t border-[#202824]/10">
                  <Link
                    to={`/ranger/incidents/${selectedIncident.id}`}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#153C32] text-white text-xs font-semibold hover:bg-[#0F2D25] transition-colors min-h-[42px]"
                  >
                    <span>Open Incident Details</span>
                    <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </>
          ) : (
            <p className="text-sm text-[#202824]/65">
              No incidents available for the current filter selection.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

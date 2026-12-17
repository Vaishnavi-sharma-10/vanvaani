export interface ReverseGeocodeResult {
  provider: 'nominatim' | 'google';
  displayName: string;
  village: string | null;
  cityOrTown: string | null;
  tehsil: string | null;
  district: string | null;
  state: string | null;
  postalCode: string | null;
  roadOrLandmark: string | null;
  country: string | null;
  countryCode: string | null;
}

export class ReverseGeocodeError extends Error {
  statusCode: number;
  code: 'INVALID_COORDINATES' | 'GEOCODE_TIMEOUT' | 'GEOCODE_UNAVAILABLE' | 'GEOCODE_NO_RESULT';

  constructor(
    message: string,
    code: ReverseGeocodeError['code'],
    statusCode = 502
  ) {
    super(message);
    this.name = 'ReverseGeocodeError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

interface CacheEntry {
  value: ReverseGeocodeResult;
  expiresAt: number;
}

const CACHE_TTL_MS = 15 * 60 * 1000;
const CACHE_MAX_ENTRIES = 500;
const geocodeCache = new Map<string, CacheEntry>();

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 200) : null;
}

function firstNonEmpty(values: unknown[]): string | null {
  for (const val of values) {
    const cleaned = cleanString(val);
    if (cleaned) return cleaned;
  }
  return null;
}

function parseNominatimPayload(payload: unknown): ReverseGeocodeResult | null {
  if (!payload || typeof payload !== 'object') return null;
  const data = payload as {
    error?: unknown;
    display_name?: unknown;
    name?: unknown;
    address?: Record<string, unknown>;
  };

  if (typeof data.error === 'string' && data.error.trim()) {
    return null;
  }

  const addr = data.address && typeof data.address === 'object' ? data.address : {};

  const village = firstNonEmpty([
    addr.village,
    addr.hamlet,
    addr.isolated_dwelling,
    addr.suburb,
    addr.neighbourhood,
    addr.quarter,
    addr.residential,
    addr.locality,
  ]);

  const cityOrTown = firstNonEmpty([
    addr.city,
    addr.town,
    addr.municipality,
    addr.city_district,
  ]);

  const rawCounty = cleanString(addr.county);
  const rawStateDistrict = cleanString(addr.state_district);
  const rawSubdistrict = firstNonEmpty([addr.subdistrict, addr.district]);

  let tehsil: string | null = rawSubdistrict;
  let district: string | null = rawStateDistrict;

  if (rawCounty) {
    const lowerCounty = rawCounty.toLowerCase();
    if (
      lowerCounty.includes('tehsil') ||
      lowerCounty.includes('taluk') ||
      lowerCounty.includes('block') ||
      lowerCounty.includes('mandal')
    ) {
      if (!tehsil) tehsil = rawCounty;
    } else if (!district) {
      district = rawCounty;
    } else if (!tehsil && rawCounty.toLowerCase() !== district.toLowerCase()) {
      tehsil = rawCounty;
    }
  }

  const state = cleanString(addr.state);
  const postalCode = cleanString(addr.postcode);
  const country = cleanString(addr.country);
  const countryCode = cleanString(addr.country_code)?.toUpperCase() ?? null;

  const landmarkPart = firstNonEmpty([
    addr.amenity,
    addr.building,
    addr.tourism,
    addr.leisure,
    addr.historic,
    addr.natural,
    addr.place_of_worship,
    addr.shop,
    addr.office,
    data.name,
  ]);
  const roadPart = firstNonEmpty([
    addr.road,
    addr.pedestrian,
    addr.path,
    addr.footway,
    addr.track,
  ]);

  // Avoid repeating the village/city name as a fake landmark when Nominatim sets `name` to the locality
  const localityNames = new Set(
    [village, cityOrTown, tehsil, district, state]
      .filter((v): v is string => Boolean(v))
      .map((v) => v.toLowerCase())
  );
  const distinctLandmark =
    landmarkPart && !localityNames.has(landmarkPart.toLowerCase()) ? landmarkPart : null;
  const distinctRoad =
    roadPart &&
    !localityNames.has(roadPart.toLowerCase()) &&
    roadPart.toLowerCase() !== distinctLandmark?.toLowerCase()
      ? roadPart
      : null;

  const roadOrLandmark = [distinctLandmark, distinctRoad].filter(Boolean).join(', ') || null;
  const displayName =
    cleanString(data.display_name) ||
    [roadOrLandmark, village, cityOrTown, district, state, postalCode, country]
      .filter(Boolean)
      .join(', ');

  if (!displayName && !village && !cityOrTown && !district && !state) {
    return null;
  }

  return {
    provider: 'nominatim',
    displayName,
    village,
    cityOrTown,
    tehsil,
    district,
    state,
    postalCode,
    roadOrLandmark,
    country,
    countryCode,
  };
}

function parseGooglePayload(payload: unknown): ReverseGeocodeResult | null {
  if (!payload || typeof payload !== 'object') return null;
  const data = payload as {
    status?: string;
    results?: Array<{
      formatted_address?: string;
      address_components?: Array<{ long_name?: string; short_name?: string; types?: string[] }>;
    }>;
  };
  if (data.status !== 'OK' || !Array.isArray(data.results) || data.results.length === 0) {
    return null;
  }

  const primary = data.results[0];
  const components = Array.isArray(primary.address_components) ? primary.address_components : [];
  const findComp = (types: string[], useShort = false): string | null => {
    for (const target of types) {
      const hit = components.find((c) => Array.isArray(c.types) && c.types.includes(target));
      if (hit) {
        const val = cleanString(useShort ? hit.short_name : hit.long_name);
        if (val) return val;
      }
    }
    return null;
  };

  const village = findComp([
    'sublocality_level_2',
    'sublocality_level_1',
    'sublocality',
    'neighborhood',
    'administrative_area_level_4',
  ]);
  const cityOrTown = findComp(['locality', 'postal_town']);
  const admin2 = findComp(['administrative_area_level_2']);
  const admin3 = findComp(['administrative_area_level_3']);
  const isDivision = Boolean(admin2 && /\bdivision\b/i.test(admin2));
  const district = isDivision ? (admin3 || admin2) : (admin2 || admin3);
  const tehsil =
    !isDivision && admin2 && admin3 && admin2.toLowerCase() !== admin3.toLowerCase()
      ? admin3
      : null;
  const state = findComp(['administrative_area_level_1']);
  const postalCode = findComp(['postal_code']);
  const country = findComp(['country']);
  const countryCode = findComp(['country'], true)?.toUpperCase() ?? null;

  const landmarkPart = findComp(['point_of_interest', 'establishment', 'landmark', 'premise']);
  const roadPart = findComp(['route']);
  const roadOrLandmark = [landmarkPart, roadPart].filter(Boolean).join(', ') || null;
  const displayName =
    cleanString(primary.formatted_address) ||
    [roadOrLandmark, village, cityOrTown, district, state, postalCode, country]
      .filter(Boolean)
      .join(', ');

  if (!displayName && !village && !cityOrTown && !district && !state) {
    return null;
  }

  return {
    provider: 'google',
    displayName,
    village,
    cityOrTown,
    tehsil,
    district,
    state,
    postalCode,
    roadOrLandmark,
    country,
    countryCode,
  };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetchFn: typeof fetch
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function clearReverseGeocodeCache(): void {
  geocodeCache.clear();
}

export interface ReverseGeocodeOptions {
  fetchFn?: typeof fetch;
  googleApiKey?: string;
  timeoutMs?: number;
  bypassCache?: boolean;
}

/**
 * Reverse-geocodes validated decimal coordinates using Google Geocoding API (when a
 * server-side key is configured) or OpenStreetMap Nominatim. Never invents place names.
 */
export async function reverseGeocodeCoordinates(
  lat: number,
  lng: number,
  options: ReverseGeocodeOptions = {}
): Promise<ReverseGeocodeResult> {
  if (
    typeof lat !== 'number' ||
    typeof lng !== 'number' ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    throw new ReverseGeocodeError(
      'Valid latitude (-90 to 90) and longitude (-180 to 180) are required.',
      'INVALID_COORDINATES',
      400
    );
  }

  const cacheKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;
  const now = Date.now();
  if (!options.bypassCache) {
    const cached = geocodeCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.value;
    }
    if (cached) geocodeCache.delete(cacheKey);
  }

  const fetchFn = options.fetchFn ?? fetch;
  const timeoutMs = options.timeoutMs ?? 8000;
  const googleKey = (options.googleApiKey ?? process.env.GOOGLE_GEOCODING_API_KEY ?? '').trim();
  const latParam = lat.toFixed(6);
  const lngParam = lng.toFixed(6);

  // 1. Optional Google Geocoding API when configured on the server
  if (googleKey) {
    try {
      const params = new URLSearchParams({
        latlng: `${latParam},${lngParam}`,
        key: googleKey,
        language: 'en',
      });
      const res = await fetchWithTimeout(
        `https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`,
        { headers: { Accept: 'application/json' } },
        timeoutMs,
        fetchFn
      );
      if (res.ok) {
        const json = await res.json();
        const parsed = parseGooglePayload(json);
        if (parsed) {
          storeCache(cacheKey, parsed, now);
          return parsed;
        }
      }
    } catch {
      // Fall through to Nominatim if Google Geocoding fails or times out
    }
  }

  // 2. OpenStreetMap Nominatim (hardcoded HTTPS endpoint, proper User-Agent)
  const nominatimParams = new URLSearchParams({
    format: 'jsonv2',
    lat: latParam,
    lon: lngParam,
    addressdetails: '1',
    zoom: '18',
  });
  const nominatimUrl = `https://nominatim.openstreetmap.org/reverse?${nominatimParams.toString()}`;

  let response: Response;
  try {
    response = await fetchWithTimeout(
      nominatimUrl,
      {
        headers: {
          Accept: 'application/json',
          'Accept-Language': 'en',
          'User-Agent': 'VanVaaniWildlifeResponse/1.0 (wildlife-emergency-reporting)',
        },
      },
      timeoutMs,
      fetchFn
    );
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    throw new ReverseGeocodeError(
      isAbort
        ? 'Address lookup timed out. Your GPS coordinates are preserved — please enter village and landmark manually.'
        : 'Address lookup service could not be reached. Your GPS coordinates are preserved — please enter village and landmark manually.',
      isAbort ? 'GEOCODE_TIMEOUT' : 'GEOCODE_UNAVAILABLE',
      isAbort ? 504 : 502
    );
  }

  if (!response.ok) {
    throw new ReverseGeocodeError(
      'Address lookup service returned an error. Your GPS coordinates are preserved — please select your village manually.',
      'GEOCODE_UNAVAILABLE',
      response.status === 429 ? 503 : 502
    );
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ReverseGeocodeError(
      'Address lookup returned an unreadable response. Your GPS coordinates are preserved — please select your village manually.',
      'GEOCODE_UNAVAILABLE',
      502
    );
  }

  const parsed = parseNominatimPayload(payload);
  if (!parsed) {
    throw new ReverseGeocodeError(
      'No administrative address was found for these coordinates. Your GPS coordinates are preserved — please select your village and landmark manually.',
      'GEOCODE_NO_RESULT',
      404
    );
  }

  storeCache(cacheKey, parsed, now);
  return parsed;
}

function storeCache(key: string, value: ReverseGeocodeResult, now: number): void {
  if (geocodeCache.size >= CACHE_MAX_ENTRIES) {
    for (const [k, entry] of geocodeCache.entries()) {
      if (entry.expiresAt <= now) geocodeCache.delete(k);
    }
    if (geocodeCache.size >= CACHE_MAX_ENTRIES) {
      const oldestKey = geocodeCache.keys().next().value;
      if (oldestKey) geocodeCache.delete(oldestKey);
    }
  }
  geocodeCache.set(key, { value, expiresAt: now + CACHE_TTL_MS });
}

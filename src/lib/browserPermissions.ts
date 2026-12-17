import { GpsSource, ReverseGeocodedLocation } from '../types/incident';

export const UDAIPUR_VILLAGES = [
  'Gogunda',
  'Jhadol',
  'Sayra',
  'Bagrunda',
  'Phalasiya',
  'Kotra',
] as const;

export const OTHER_VILLAGE_VALUE = '__other__';

export function isKnownVillage(value: string): boolean {
  return (UDAIPUR_VILLAGES as readonly string[]).includes(value);
}

export function buildVillageOptions(incidentVillages: string[]): string[] {
  const seen = new Set<string>(UDAIPUR_VILLAGES);
  const extras: string[] = [];
  for (const raw of incidentVillages) {
    const trimmed = raw.trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      extras.push(trimmed);
    }
  }
  return [...UDAIPUR_VILLAGES, ...extras];
}

export function formatLatitude(lat: number, decimals = 5): string {
  const hemi = lat >= 0 ? 'N' : 'S';
  return `${Math.abs(lat).toFixed(decimals)}° ${hemi}`;
}

export function formatLongitude(lng: number, decimals = 5): string {
  const hemi = lng >= 0 ? 'E' : 'W';
  return `${Math.abs(lng).toFixed(decimals)}° ${hemi}`;
}

export function formatCoordinates(lat: number, lng: number, decimals = 5): string {
  return `${formatLatitude(lat, decimals)}, ${formatLongitude(lng, decimals)}`;
}

export function parseManualCoordinates(
  latText: string,
  lngText: string
): { ok: true; lat: number; lng: number } | { ok: false; error: string } {
  const trimmedLat = latText.trim();
  const trimmedLng = lngText.trim();
  if (!trimmedLat && !trimmedLng) {
    return { ok: false, error: 'Enter both decimal latitude and longitude.' };
  }
  if (!trimmedLat || !trimmedLng) {
    return { ok: false, error: 'Both latitude and longitude are required when entering coordinates.' };
  }
  const lat = Number(trimmedLat);
  const lng = Number(trimmedLng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return { ok: false, error: 'Enter valid decimal latitude (-90 to 90) and longitude (-180 to 180).' };
  }
  return {
    ok: true,
    lat: Number(lat.toFixed(5)),
    lng: Number(lng.toFixed(5)),
  };
}

export type BrowserPermissionState = 'granted' | 'prompt' | 'denied' | 'unsupported' | 'unknown';

export type GeolocationErrorCode =
  | 'unsupported'
  | 'insecure_context'
  | 'policy_blocked'
  | 'permission_denied'
  | 'position_unavailable'
  | 'timeout'
  | 'unknown';

export type GeolocationResult =
  | {
      ok: true;
      lat: number;
      lng: number;
      accuracyMeters: number | null;
      formatted: string;
      gpsSource: Extract<GpsSource, 'device_gps'>;
      permissionState: BrowserPermissionState;
    }
  | {
      ok: false;
      code: GeolocationErrorCode;
      message: string;
      permissionState: BrowserPermissionState;
    };

export type MicrophoneErrorCode =
  | 'unsupported'
  | 'insecure_context'
  | 'policy_blocked'
  | 'permission_denied'
  | 'not_found'
  | 'not_readable'
  | 'unknown';

export type MicrophonePermissionResult =
  | {
      ok: true;
      permissionState: 'granted';
    }
  | {
      ok: false;
      code: MicrophoneErrorCode;
      message: string;
      permissionState: BrowserPermissionState;
    };

export interface BrowserEnvironment {
  windowObj?: Window & typeof globalThis;
  navigatorObj?: Navigator;
  documentObj?: Document;
}

interface PolicyCarrier {
  permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
  featurePolicy?: { allowsFeature?: (feature: string) => boolean };
}

function getEnv(env?: BrowserEnvironment) {
  return {
    win: env?.windowObj ?? (typeof window !== 'undefined' ? window : undefined),
    nav: env?.navigatorObj ?? (typeof navigator !== 'undefined' ? navigator : undefined),
    doc: env?.documentObj ?? (typeof document !== 'undefined' ? document : undefined),
  };
}

function isPolicyMessage(msg: string | undefined): boolean {
  if (!msg) return false;
  const lower = msg.toLowerCase();
  return (
    lower.includes('permissions policy') ||
    lower.includes('feature policy') ||
    lower.includes('disallowed in this document') ||
    lower.includes('not allowed in this document')
  );
}

/**
 * Checks whether the current document's Permissions-Policy explicitly forbids a feature
 * (for example, inside a sandboxed/embedded iframe without allow="geolocation; microphone").
 * Returns true if allowed or if the browser does not expose the inspection API.
 */
export function isFeatureAllowedByPolicy(
  feature: 'geolocation' | 'microphone',
  env?: BrowserEnvironment
): boolean {
  const { doc } = getEnv(env);
  if (!doc) return true;
  const carrier = doc as unknown as PolicyCarrier;
  try {
    if (typeof carrier.permissionsPolicy?.allowsFeature === 'function') {
      return carrier.permissionsPolicy.allowsFeature(feature);
    }
    if (typeof carrier.featurePolicy?.allowsFeature === 'function') {
      return carrier.featurePolicy.allowsFeature(feature);
    }
  } catch {
    return true;
  }
  return true;
}

/**
 * Inspects permission state WITHOUT triggering a browser prompt.
 */
export async function queryBrowserPermission(
  name: 'geolocation' | 'microphone',
  env?: BrowserEnvironment
): Promise<BrowserPermissionState> {
  const { nav } = getEnv(env);
  if (!nav) return 'unsupported';
  if (name === 'geolocation' && !nav.geolocation) return 'unsupported';
  if (name === 'microphone' && !nav.mediaDevices?.getUserMedia) return 'unknown';
  if (!isFeatureAllowedByPolicy(name, env)) return 'denied';
  if (!nav.permissions?.query) return 'unknown';

  try {
    const status = await nav.permissions.query({ name: name as PermissionName });
    if (status.state === 'granted' || status.state === 'prompt' || status.state === 'denied') {
      return status.state;
    }
    return 'unknown';
  } catch {
    return 'unknown';
  }
}

/**
 * Subscribes to read-only permission changes when supported. Never prompts the user.
 */
export function subscribeBrowserPermission(
  name: 'geolocation' | 'microphone',
  onChange: (state: BrowserPermissionState) => void,
  env?: BrowserEnvironment
): () => void {
  const { nav } = getEnv(env);
  if (!nav?.permissions?.query) return () => undefined;

  let active = true;
  let statusObj: PermissionStatus | null = null;
  const listener = () => {
    if (!active || !statusObj) return;
    onChange(statusObj.state);
  };

  void nav.permissions
    .query({ name: name as PermissionName })
    .then((status) => {
      if (!active) return;
      statusObj = status;
      if (!isFeatureAllowedByPolicy(name, env)) {
        onChange('denied');
      } else {
        onChange(status.state);
      }
      if (typeof status.addEventListener === 'function') {
        status.addEventListener('change', listener);
      } else {
        status.onchange = listener;
      }
    })
    .catch(() => {
      if (active) {
        onChange(isFeatureAllowedByPolicy(name, env) ? 'unknown' : 'denied');
      }
    });

  return () => {
    active = false;
    if (!statusObj) return;
    if (typeof statusObj.removeEventListener === 'function') {
      statusObj.removeEventListener('change', listener);
    } else if (statusObj.onchange === listener) {
      statusObj.onchange = null;
    }
  };
}

function getPositionOnce(
  geolocation: Geolocation,
  options: PositionOptions
): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    geolocation.getCurrentPosition(resolve, reject, options);
  });
}

function mapGeolocationError(
  err: unknown,
  permissionState: BrowserPermissionState,
  env?: BrowserEnvironment
): Extract<GeolocationResult, { ok: false }> {
  const code = typeof (err as { code?: unknown })?.code === 'number'
    ? (err as { code: number }).code
    : 0;
  const rawMessage = typeof (err as { message?: unknown })?.message === 'string'
    ? (err as { message: string }).message
    : '';

  if (!isFeatureAllowedByPolicy('geolocation', env) || isPolicyMessage(rawMessage)) {
    return {
      ok: false,
      code: 'policy_blocked',
      permissionState: 'denied',
      message:
        'Location access is blocked by this embedded frame policy. Refresh the preview, open the app directly in a new browser tab, or select your village and landmark manually below. No preset coordinates were used.',
    };
  }

  if (code === 1) {
    return {
      ok: false,
      code: 'permission_denied',
      permissionState: 'denied',
      message:
        'Location permission was denied. Allow location access in your browser site settings and retry, or select your village and landmark manually below. No preset coordinates were used.',
    };
  }

  if (code === 2) {
    return {
      ok: false,
      code: 'position_unavailable',
      permissionState,
      message:
        'Your device could not determine a GPS location right now (location services may be turned off or signal is unavailable). Please retry or select your village and landmark manually. No preset coordinates were used.',
    };
  }

  if (code === 3) {
    return {
      ok: false,
      code: 'timeout',
      permissionState,
      message:
        'Location request timed out before a GPS fix was received. Move near a window or open area to retry, or select your village and landmark manually. No preset coordinates were used.',
    };
  }

  return {
    ok: false,
    code: 'unknown',
    permissionState,
    message:
      'Unable to read device location. Please select your village and landmark manually below. No preset coordinates were used.',
  };
}

/**
 * Requests the user's real browser geolocation on explicit user action.
 * Never substitutes preset or default coordinates on failure.
 */
export async function requestCurrentLocation(
  options?: { highAccuracyTimeoutMs?: number; fallbackTimeoutMs?: number },
  env?: BrowserEnvironment
): Promise<GeolocationResult> {
  const { win, nav } = getEnv(env);
  if (!nav || !nav.geolocation) {
    return {
      ok: false,
      code: 'unsupported',
      permissionState: 'unsupported',
      message:
        'This browser does not support GPS geolocation. Please select your village and enter your nearest landmark manually. No preset coordinates were used.',
    };
  }

  if (win && win.isSecureContext === false) {
    return {
      ok: false,
      code: 'insecure_context',
      permissionState: 'denied',
      message:
        'Location access requires a secure HTTPS connection (or localhost). Please select your village and landmark manually.',
    };
  }

  if (!isFeatureAllowedByPolicy('geolocation', env)) {
    return mapGeolocationError({ code: 1, message: 'permissions policy' }, 'denied', env);
  }

  const highTimeout = options?.highAccuracyTimeoutMs ?? 10000;
  const fallbackTimeout = options?.fallbackTimeoutMs ?? 8000;

  let position: GeolocationPosition;
  try {
    position = await getPositionOnce(nav.geolocation, {
      enableHighAccuracy: true,
      timeout: highTimeout,
      maximumAge: 0,
    });
  } catch (err) {
    const errCode = (err as { code?: number })?.code;
    // Retry once with standard browser positioning (Wi-Fi/network) only on timeout or unavailable fix.
    // Never retry on permission denial, and never substitute preset coordinates.
    if (errCode === 2 || errCode === 3) {
      try {
        position = await getPositionOnce(nav.geolocation, {
          enableHighAccuracy: false,
          timeout: fallbackTimeout,
          maximumAge: 60000,
        });
      } catch (fallbackErr) {
        const currentPerm = await queryBrowserPermission('geolocation', env);
        return mapGeolocationError(fallbackErr, currentPerm, env);
      }
    } else {
      const currentPerm = await queryBrowserPermission('geolocation', env);
      return mapGeolocationError(err, currentPerm, env);
    }
  }

  const rawLat = position?.coords?.latitude;
  const rawLng = position?.coords?.longitude;
  if (
    typeof rawLat !== 'number' ||
    typeof rawLng !== 'number' ||
    !Number.isFinite(rawLat) ||
    !Number.isFinite(rawLng) ||
    rawLat < -90 ||
    rawLat > 90 ||
    rawLng < -180 ||
    rawLng > 180
  ) {
    return {
      ok: false,
      code: 'position_unavailable',
      permissionState: 'granted',
      message:
        'Received an invalid GPS reading from the browser. Please retry or select your village and landmark manually. No preset coordinates were used.',
    };
  }

  const lat = Number(rawLat.toFixed(5));
  const lng = Number(rawLng.toFixed(5));
  const rawAcc = position.coords.accuracy;
  const accuracyMeters =
    typeof rawAcc === 'number' && Number.isFinite(rawAcc) && rawAcc >= 0 ? Math.round(rawAcc) : null;
  const formatted =
    accuracyMeters !== null
      ? `${formatCoordinates(lat, lng)} (±${accuracyMeters}m Device GPS)`
      : `${formatCoordinates(lat, lng)} (Device GPS)`;

  return {
    ok: true,
    lat,
    lng,
    accuracyMeters,
    formatted,
    gpsSource: 'device_gps',
    permissionState: 'granted',
  };
}

/**
 * Requests microphone access via navigator.mediaDevices.getUserMedia({ audio: true })
 * strictly on explicit user click, then releases all audio tracks immediately so the
 * device stays free for SpeechRecognition.
 */
export async function requestMicrophonePermission(
  env?: BrowserEnvironment
): Promise<MicrophonePermissionResult> {
  const { win, nav } = getEnv(env);

  if (win && win.isSecureContext === false) {
    return {
      ok: false,
      code: 'insecure_context',
      permissionState: 'denied',
      message:
        'Microphone access requires a secure HTTPS connection (or localhost). Please use the text input below to submit your report.',
    };
  }

  if (!isFeatureAllowedByPolicy('microphone', env)) {
    return {
      ok: false,
      code: 'policy_blocked',
      permissionState: 'denied',
      message:
        'Microphone access is blocked by this embedded frame policy. Refresh the preview, open the app directly in a new browser tab, or type your report below.',
    };
  }

  if (!nav?.mediaDevices?.getUserMedia) {
    return {
      ok: false,
      code: 'unsupported',
      permissionState: 'unsupported',
      message:
        'This browser does not expose microphone recording permissions. Please type your report in the text box below.',
    };
  }

  let stream: MediaStream | null = null;
  try {
    stream = await nav.mediaDevices.getUserMedia({ audio: true });
    return { ok: true, permissionState: 'granted' };
  } catch (err) {
    const name = typeof (err as { name?: unknown })?.name === 'string'
      ? (err as { name: string }).name
      : '';
    const rawMessage = typeof (err as { message?: unknown })?.message === 'string'
      ? (err as { message: string }).message
      : '';

    if (isPolicyMessage(rawMessage)) {
      return {
        ok: false,
        code: 'policy_blocked',
        permissionState: 'denied',
        message:
          'Microphone access is blocked by this embedded frame policy. Open the app in a new tab or type your report below.',
      };
    }

    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
      return {
        ok: false,
        code: 'permission_denied',
        permissionState: 'denied',
        message:
          'Microphone permission was denied. Allow microphone access in your browser site settings and try again, or type your report below.',
      };
    }

    if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
      return {
        ok: false,
        code: 'not_found',
        permissionState: 'unknown',
        message:
          'No working microphone was detected on this device. Connect or enable a microphone and try again, or type your report below.',
      };
    }

    if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
      return {
        ok: false,
        code: 'not_readable',
        permissionState: 'granted',
        message:
          'Your microphone is currently busy in another app or could not be opened. Close other recording apps and retry, or type your report below.',
      };
    }

    return {
      ok: false,
      code: 'unknown',
      permissionState: 'unknown',
      message:
        'Could not access the microphone. Please check your browser settings or type your report below.',
    };
  } finally {
    if (stream) {
      for (const track of stream.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track cleanup failures
        }
      }
    }
  }
}

export function mapSpeechRecognitionError(errorCode: string): {
  message: string;
  isDenied: boolean;
} {
  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return {
        isDenied: true,
        message:
          'Microphone or speech recognition permission was denied. Allow microphone access in your browser site settings and retry, or type your report below.',
      };
    case 'audio-capture':
      return {
        isDenied: false,
        message:
          'No microphone audio could be captured. Check that your microphone is connected and not muted or used by another app, or type your report below.',
      };
    case 'no-speech':
      return {
        isDenied: false,
        message:
          'No speech was detected before recording stopped. Tap the microphone again and speak clearly, or type your report below.',
      };
    case 'network':
      return {
        isDenied: false,
        message:
          'Browser speech recognition encountered a network error. Check your connection and retry, or type your report below.',
      };
    case 'language-not-supported':
      return {
        isDenied: false,
        message:
          'The selected language is not supported by this browser’s speech engine. Switch language or type your report below.',
      };
    case 'aborted':
      return {
        isDenied: false,
        message: 'Voice recording stopped before completion. Tap the microphone to try again or type below.',
      };
    default:
      return {
        isDenied: false,
        message: `Voice recording failed (${errorCode || 'unknown error'}). Please retry or type your report below.`,
      };
  }
}

const PREFERRED_AUDIO_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
] as const;

export function isMediaRecorderSupported(env?: BrowserEnvironment): boolean {
  const { win, nav } = getEnv(env);
  if (!win || !nav) return false;
  return (
    typeof (win as unknown as { MediaRecorder?: unknown }).MediaRecorder === 'function' &&
    typeof nav.mediaDevices?.getUserMedia === 'function'
  );
}

export function pickSupportedAudioMimeType(env?: BrowserEnvironment): string {
  const { win } = getEnv(env);
  const recorderCtor = (win as unknown as {
    MediaRecorder?: { isTypeSupported?: (mime: string) => boolean };
  })?.MediaRecorder;
  if (!recorderCtor || typeof recorderCtor.isTypeSupported !== 'function') {
    return '';
  }
  for (const candidate of PREFERRED_AUDIO_MIME_TYPES) {
    try {
      if (recorderCtor.isTypeSupported(candidate)) {
        return candidate;
      }
    } catch {
      // Ignore unsupported probe errors
    }
  }
  return '';
}

export function normalizeAudioMimeType(rawMime: string | undefined): string {
  if (!rawMime) return 'audio/webm';
  const base = rawMime.split(';')[0].trim().toLowerCase();
  if (!base) return 'audio/webm';
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  if (base === 'audio/x-m4a' || base === 'audio/m4a' || base === 'video/mp4') return 'audio/mp4';
  if (base === 'video/webm') return 'audio/webm';
  return base;
}

export function mapMediaDeviceError(
  err: unknown,
  env?: BrowserEnvironment
): Extract<MicrophonePermissionResult, { ok: false }> {
  const name = typeof (err as { name?: unknown })?.name === 'string'
    ? (err as { name: string }).name
    : '';
  const rawMessage = typeof (err as { message?: unknown })?.message === 'string'
    ? (err as { message: string }).message
    : '';

  if (!isFeatureAllowedByPolicy('microphone', env) || isPolicyMessage(rawMessage)) {
    return {
      ok: false,
      code: 'policy_blocked',
      permissionState: 'denied',
      message:
        'Microphone access is blocked by this embedded frame policy. Refresh the preview, open the app in a new tab, or type your report below.',
    };
  }
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return {
      ok: false,
      code: 'permission_denied',
      permissionState: 'denied',
      message:
        'Microphone permission was denied. Allow microphone access in your browser site settings and retry, or type your report below.',
    };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return {
      ok: false,
      code: 'not_found',
      permissionState: 'unknown',
      message:
        'No working microphone was detected on this device. Connect or enable a microphone and retry, or type your report below.',
    };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return {
      ok: false,
      code: 'not_readable',
      permissionState: 'granted',
      message:
        'Your microphone is currently busy in another app or could not be opened. Close other recording apps and retry, or type your report below.',
    };
  }
  return {
    ok: false,
    code: 'unknown',
    permissionState: 'unknown',
    message:
      'Could not start microphone audio recording. Please check your browser settings or type your report below.',
  };
}

export function formatDurationSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function normalizePlaceName(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .toLowerCase()
    .replace(/\b(tehsil|tahsil|taluka|taluk|block|mandal|subdistrict|district|gram panchayat|nagar palika|nagar nigam|kasba|rural|urban|village|gaon|city|town)\b/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface VillageMatchResult {
  matchedVillage: string | null;
  selectionValue: string;
  customVillageValue: string;
  matchType: 'exact' | 'unlisted_locality' | 'none';
  detectedLocalityLabel: string;
}

export function matchVillageString(
  rawName: string | null | undefined,
  knownVillages: readonly string[] = UDAIPUR_VILLAGES
): string | null {
  const normalized = normalizePlaceName(rawName);
  if (!normalized) return null;
  for (const known of knownVillages) {
    if (normalizePlaceName(known) === normalized) {
      return known;
    }
  }
  return null;
}

/**
 * Matches a reverse-geocoded locality against the known village dropdown options.
 * Never invents a village name when no locality is returned.
 */
export function matchLocalityToKnownVillages(
  geo: ReverseGeocodedLocation,
  knownVillages: readonly string[] = UDAIPUR_VILLAGES
): VillageMatchResult {
  const candidates = [geo.village, geo.cityOrTown, geo.tehsil].filter(
    (v): v is string => Boolean(v && v.trim())
  );

  for (const candidate of candidates) {
    const matched = matchVillageString(candidate, knownVillages);
    if (matched) {
      return {
        matchedVillage: matched,
        selectionValue: matched,
        customVillageValue: '',
        matchType: 'exact',
        detectedLocalityLabel: candidate.trim(),
      };
    }
  }

  const closestLocality = (geo.village || geo.cityOrTown || geo.tehsil || geo.district || '').trim();
  if (closestLocality) {
    return {
      matchedVillage: null,
      selectionValue: OTHER_VILLAGE_VALUE,
      customVillageValue: closestLocality,
      matchType: 'unlisted_locality',
      detectedLocalityLabel: closestLocality,
    };
  }

  return {
    matchedVillage: null,
    selectionValue: '',
    customVillageValue: '',
    matchType: 'none',
    detectedLocalityLabel: '',
  };
}

export function formatReverseGeocodeSummary(geo: ReverseGeocodedLocation): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const raw of [geo.village, geo.cityOrTown, geo.district, geo.state, geo.postalCode]) {
    if (!raw) continue;
    const trimmed = raw.trim();
    const key = trimmed.toLowerCase();
    if (trimmed && !seen.has(key)) {
      seen.add(key);
      parts.push(trimmed);
    }
  }
  return parts.join(', ') || geo.displayName;
}

/**
 * Returns true if a caller-mentioned village/city/locality meaningfully differs from
 * the primary GPS-detected reverse-geocoded location.
 */
export function isDifferentMentionedLocation(
  gpsGeo: Pick<ReverseGeocodedLocation, 'village' | 'cityOrTown' | 'tehsil' | 'district'> | null,
  mentionedVillage: string | null | undefined
): boolean {
  if (!gpsGeo || !mentionedVillage) return false;
  const normMentioned = normalizePlaceName(mentionedVillage);
  if (!normMentioned) return false;

  const gpsNames = [gpsGeo.village, gpsGeo.cityOrTown, gpsGeo.tehsil, gpsGeo.district]
    .map((v) => normalizePlaceName(v))
    .filter(Boolean);

  if (gpsNames.length === 0) return false;

  for (const gpsNorm of gpsNames) {
    if (gpsNorm === normMentioned) return false;
    // Treat single-word core match (e.g., "Gogunda" vs "Gogunda Tehsil" already stripped, or multi-word sub-area containing exact token)
    const gpsTokens = new Set(gpsNorm.split(' '));
    const mentionedTokens = normMentioned.split(' ');
    if (mentionedTokens.every((tok) => tok.length >= 3 && gpsTokens.has(tok))) {
      return false;
    }
  }
  return true;
}

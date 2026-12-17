import { ReverseGeocodedLocation } from '../types/incident';

export type ReverseGeocodeClientResult =
  | { ok: true; location: ReverseGeocodedLocation }
  | { ok: false; error: string; code: string };

/**
 * Calls the backend reverse-geocoding endpoint for validated decimal coordinates.
 * Never fabricates or substitutes a locality name on failure.
 */
export async function requestReverseGeocode(
  lat: number,
  lng: number
): Promise<ReverseGeocodeClientResult> {
  try {
    const params = new URLSearchParams({
      lat: String(lat),
      lng: String(lng),
    });
    const res = await fetch(`/api/location/reverse-geocode?${params.toString()}`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      location?: ReverseGeocodedLocation;
      error?: string;
      code?: string;
    };
    if (!res.ok || !data.ok || !data.location) {
      return {
        ok: false,
        error:
          data.error ||
          'Address lookup is temporarily unavailable. Your GPS coordinates are preserved — please select your village manually.',
        code: data.code || 'GEOCODE_UNAVAILABLE',
      };
    }
    return { ok: true, location: data.location };
  } catch {
    return {
      ok: false,
      error:
        'Network error during address lookup. Your GPS coordinates are preserved — please select your village manually.',
      code: 'GEOCODE_UNAVAILABLE',
    };
  }
}

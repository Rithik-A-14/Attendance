const EARTH_RADIUS_METERS = 6_371_000;

export interface GeofenceCheckResult {
  allowed: boolean;
  distanceM: number;
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function assertValidCoordinates(lat: number, lng: number, label: string): void {
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    throw new RangeError(`${label} latitude must be a finite number between -90 and 90`);
  }
  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new RangeError(`${label} longitude must be a finite number between -180 and 180`);
  }
}

/**
 * Computes great-circle distance in meters between two WGS-84 coordinates using the Haversine formula.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  assertValidCoordinates(lat1, lng1, "Origin");
  assertValidCoordinates(lat2, lng2, "Target");

  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const rLat1 = toRadians(lat1);
  const rLat2 = toRadians(lat2);

  const sinHalfDLat = Math.sin(dLat / 2);
  const sinHalfDLng = Math.sin(dLng / 2);

  const a =
    sinHalfDLat * sinHalfDLat +
    Math.cos(rLat1) * Math.cos(rLat2) * sinHalfDLng * sinHalfDLng;

  const clampedA = Math.min(1, Math.max(0, a));
  const c = 2 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA));
  return EARTH_RADIUS_METERS * c;
}

/**
 * Checks whether target coordinates fall within the configured circular geofence radius (inclusive).
 */
export function isWithinGeofence(
  centerLat: number,
  centerLng: number,
  radiusM: number,
  targetLat: number,
  targetLng: number
): GeofenceCheckResult {
  if (!Number.isFinite(radiusM) || radiusM < 0) {
    throw new RangeError("radiusM must be a non-negative finite number");
  }

  const distanceM = haversineDistanceMeters(centerLat, centerLng, targetLat, targetLng);
  return {
    allowed: distanceM <= radiusM,
    distanceM,
  };
}

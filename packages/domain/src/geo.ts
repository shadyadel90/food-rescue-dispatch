export interface Point { lat: number; lng: number }
const RAD = Math.PI / 180;
export function haversineMeters(a: Point, b: Point): number {
  const h = Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lng - a.lng) * RAD) / 2) ** 2;
  return 2 * 6_371_008.8 * Math.asin(Math.sqrt(h));
}

/** Zones are pluggable. The MVP runs one fixed district. The H3 version is in packages/platform. */
export interface Cell { scheme: 'fixed' | 'h3'; cell: string; resolution: number }
export interface SpatialIndex { cellFor(p: Point): Cell; neighbours(c: Cell, rings: number): Cell[] }
export class FixedDistrictIndex implements SpatialIndex {
  readonly district: string;
  constructor(district: string) { this.district = district; }
  cellFor(_p: Point): Cell { return { scheme: 'fixed', cell: this.district, resolution: 0 }; }
  neighbours(c: Cell): Cell[] { return [c]; }
}

/** Design for later batching: accept a stop on the way when the detour stays under the ratio. Not used by the MVP. */
export function isColinearStop(from: Point, to: Point, stop: Point, maxDetourRatio: number): boolean {
  const direct = haversineMeters(from, to);
  return direct > 0 && (haversineMeters(from, stop) + haversineMeters(stop, to)) / direct <= maxDetourRatio;
}

/** Arrival needs dwell time, so driving past the bakery does not count as being there. */
export interface Geofence { state: 'OUTSIDE' | 'ENTERED' | 'ARRIVED'; enteredAt: number | null }
export const initialGeofence = (): Geofence => ({ state: 'OUTSIDE', enteredAt: null });
export function geofenceStep(g: Geofence, fix: { at: number; distance: number }, cfg: { radiusMeters: number; dwellSeconds: number }): Geofence {
  if (fix.distance > cfg.radiusMeters) return initialGeofence();
  if (g.enteredAt === null) return { state: 'ENTERED', enteredAt: fix.at };
  return { state: fix.at - g.enteredAt >= cfg.dwellSeconds ? 'ARRIVED' : 'ENTERED', enteredAt: g.enteredAt };
}

/** A cautious plan for one trip: time to reach the donor, then city speed plus loading. */
export function planRun(now: string, donor: Point, receiver: Point): { pickupAt: string; dropoffAt: string; meters: number } {
  const meters = haversineMeters(donor, receiver) * 1.4; // streets are longer than a straight line
  const pickupAt = new Date(Date.parse(now) + 45 * 60_000).toISOString();
  const minutes = 10 + Math.ceil(meters / 250); // 15 km/h
  return { pickupAt, dropoffAt: new Date(Date.parse(pickupAt) + minutes * 60_000).toISOString(), meters: Math.round(meters) };
}

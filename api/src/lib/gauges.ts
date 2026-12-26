import { haversineKm, type LatLon } from './geo.js';

/**
 * Rain gauges on people's balconies. There are many of them, so together they say well whether it
 * rains in a neighbourhood, but one alone says nothing: some leak, are watered with the plants or
 * drip long after the rain. So they vote, like the models do.
 */
export interface Gauge extends LatLon {
  /** ms */
  observedAt: number;
  /** mm at the last measurement (about 5 minutes) */
  live: number;
  /** mm in the last 60 minutes */
  hour: number;
  /** mm in the last 24 hours */
  day: number;
}

export interface GaugeSummary {
  /** gauges with rain in the last hour */
  wet: number;
  /** gauges that were asked, without the stale and the broken ones */
  total: number;
  raining: boolean;
  nearestKm: number;
  /** ms, the newest measurement */
  observedAt: number;
}

const FRESH_MS = 20 * 60_000;
/** Fewer than this cannot confirm each other. */
const MIN_GAUGES = 3;
/** One tip of the bucket is 0.1 mm and may be a leftover drop; two are rain. */
const WET_HOUR_MM = 0.15;
const MIN_WET = 2;
const MIN_WET_SHARE = 1 / 3;

/** The gauges within `km` of a place that can be trusted: recent, and not far above their neighbours. */
export function usableGauges(all: Gauge[], home: LatLon, km: number, now: number): (Gauge & { km: number })[] {
  const near = all
    .map((g) => ({ ...g, km: haversineKm(home, g) }))
    .filter((g) => g.km <= km && now - g.observedAt <= FRESH_MS);
  // Far more rain in a day than the neighbours: a broken gauge, not a local storm.
  const limit = 3 * median(near.map((g) => g.day)) + 10;
  return near.filter((g) => g.day <= limit);
}

export const isWet = (g: Gauge): boolean => g.hour >= WET_HOUR_MM;

/** What the gauges within `km` of a place agree on; null when too few of them can tell. */
export function summarizeGauges(all: Gauge[], home: LatLon, km: number, now: number): GaugeSummary | null {
  const good = usableGauges(all, home, km, now);
  if (good.length < MIN_GAUGES) return null;

  const wet = good.filter(isWet);
  const wetNow = wet.filter((g) => g.live > 0).length;
  return {
    wet: wet.length,
    total: good.length,
    raining: wetNow >= MIN_WET && wet.length / good.length >= MIN_WET_SHARE,
    nearestKm: Math.round(Math.min(...good.map((g) => g.km)) * 10) / 10,
    observedAt: Math.max(...good.map((g) => g.observedAt)),
  };
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const v = [...values].sort((a, b) => a - b);
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

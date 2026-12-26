import { config } from '../config.js';
import { haversineKm, type LatLon } from '../lib/geo.js';
import { metarHasRain, metarSeesWeather } from '../lib/metar.js';
import { cached } from './cache.js';
import { log } from '../log.js';
import { fetchJson } from './http.js';
import { fetchOpenHi } from './openhi.js';

/**
 * The weather stations of the airports in the area (METAR, aviationweather.gov: free, no key).
 * They are few (Elefsina and Eleftherios Venizelos around Athens), so they cannot say that rain is
 * coming; they confirm that it is falling, and afterwards whether a warning came true.
 */
export interface StationReport extends LatLon {
  id: string;
  name: string;
  /** ISO time of the observation */
  observedAt: string;
  raining: boolean;
  raw: string;
}

export interface NearStation extends StationReport {
  distanceKm: number;
  /** set when this stands for the private gauges of a neighbourhood (weather/netatmo.ts) */
  gauges?: { wet: number; total: number; radiusKm: number };
}

interface Metar {
  icaoId: string;
  name?: string;
  lat: number;
  lon: number;
  obsTime: number;
  rawOb: string;
}

/** A report older than this says nothing about "now". */
const FRESH_MS = 75 * 60_000;

const NAMES: Record<string, string> = { LGAV: 'Ελ. Βενιζέλος', LGEL: 'Ελευσίνα', LGTT: 'Τατόι', LGMG: 'Μέγαρα' };

/** The newest report of every station that can see the weather: airports in the scanned area, and OpenHI. */
export function fetchStations(): Promise<StationReport[]> {
  if (!config.stations.enabled || config.scan.provider === 'mock') return Promise.resolve([]);
  return cached('stations', 5 * 60_000, load);
}

/** One source that fails does not hide the other. */
async function load(): Promise<StationReport[]> {
  const results = await Promise.allSettled([loadMetar(), fetchOpenHi()]);
  const failed = results.filter((r) => r.status === 'rejected');
  if (failed.length === results.length) throw failed[0].reason;
  for (const f of failed) log.warn({ reason: (f.reason as Error).message }, 'some weather stations unavailable');
  return results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
}

async function loadMetar(): Promise<StationReport[]> {
  const { center, radiusKm } = config.scan;
  const dLat = radiusKm / 110.6;
  const dLon = radiusKm / (111.3 * Math.cos((center.lat * Math.PI) / 180));
  const url = new URL('https://aviationweather.gov/api/data/metar');
  url.searchParams.set('bbox', [center.lat - dLat, center.lon - dLon, center.lat + dLat, center.lon + dLon].map((n) => n.toFixed(2)).join(','));
  url.searchParams.set('format', 'json');
  url.searchParams.set('hours', '2');

  const list = (await fetchJson<Metar[] | null>(url.toString(), 15_000)) ?? [];
  const newest = new Map<string, Metar>();
  for (const m of list) {
    if (!metarSeesWeather(m.rawOb)) continue;
    const seen = newest.get(m.icaoId);
    if (!seen || m.obsTime > seen.obsTime) newest.set(m.icaoId, m);
  }
  return [...newest.values()]
    .filter((m) => Date.now() - m.obsTime * 1000 < FRESH_MS)
    .map((m) => ({
      id: m.icaoId,
      name: NAMES[m.icaoId] ?? m.name?.split(',')[0] ?? m.icaoId,
      lat: m.lat,
      lon: m.lon,
      observedAt: new Date(m.obsTime * 1000).toISOString(),
      raining: metarHasRain(m.rawOb),
      raw: m.rawOb,
    }));
}

/** The stations within `km` of a place, nearest first. */
export const stationsNear = (all: StationReport[], p: LatLon, km: number): NearStation[] =>
  all
    .map((s) => ({ ...s, distanceKm: Math.round(haversineKm(p, s) * 10) / 10 }))
    .filter((s) => s.distanceKm <= km)
    .sort((a, b) => a.distanceKm - b.distanceKm);

import { config } from '../config.js';
import { pool } from '../db.js';
import type { LatLon } from '../lib/geo.js';
import { isWet, summarizeGauges, usableGauges, type Gauge } from '../lib/gauges.js';
import { log } from '../log.js';
import { cached } from './cache.js';
import { fetchJson, HttpError } from './http.js';
import type { NearStation } from './stations.js';

/**
 * The private weather stations of Netatmo with a rain gauge (dev.netatmo.com, free, needs an app
 * of your own). Only the total of a neighbourhood is stored; the single gauges are shown on the map
 * of the person who lives there and forgotten.
 */
interface PublicStation {
  place: { location: [number, number] };
  measures: Record<string, { rain_live?: number; rain_60min?: number; rain_24h?: number; rain_timeutc?: number }>;
}

const API = 'https://api.netatmo.com';
const { clientId, clientSecret, refreshToken, radiusKm } = config.netatmo;

export const netatmoEnabled = (): boolean =>
  config.stations.enabled && config.scan.provider !== 'mock' && Boolean(clientId && clientSecret && refreshToken);

/** What the gauges around a home say, as one station; null when it is off or too few can tell. */
export async function fetchGauges(home: LatLon): Promise<NearStation | null> {
  if (!netatmoEnabled()) return null;
  const s = summarizeGauges(await around(home), home, radiusKm, Date.now());
  if (!s) return null;
  return {
    id: 'netatmo',
    name: 'Βροχόμετρα γειτονιάς',
    ...home,
    distanceKm: s.nearestKm,
    observedAt: new Date(s.observedAt).toISOString(),
    raining: s.raining,
    raw: `${s.wet}/${s.total}`,
    gauges: { wet: s.wet, total: s.total, radiusKm },
  };
}

export interface GaugePoint extends LatLon {
  hourMm: number;
  wet: boolean;
  observedAt: string;
}

/** The gauges that vote, one by one, for the map. */
export async function fetchGaugePoints(home: LatLon): Promise<GaugePoint[]> {
  if (!netatmoEnabled()) return [];
  return usableGauges(await around(home), home, radiusKm, Date.now()).map((g) => ({
    lat: g.lat,
    lon: g.lon,
    hourMm: Math.round(g.hour * 10) / 10,
    wet: isWet(g),
    observedAt: new Date(g.observedAt).toISOString(),
  }));
}

const around = (home: LatLon) => cached(`netatmo:${home.lat.toFixed(3)},${home.lon.toFixed(3)}`, 5 * 60_000, () => load(home));

async function load(home: LatLon): Promise<Gauge[]> {
  const dLat = radiusKm / 110.6;
  const dLon = radiusKm / (111.3 * Math.cos((home.lat * Math.PI) / 180));
  const url = new URL(`${API}/api/getpublicdata`);
  const box = { lat_sw: home.lat - dLat, lon_sw: home.lon - dLon, lat_ne: home.lat + dLat, lon_ne: home.lon + dLon };
  for (const [k, v] of Object.entries(box)) url.searchParams.set(k, v.toFixed(5));
  url.searchParams.set('required_data', 'rain');

  const get = async () => fetchJson<{ body?: PublicStation[] }>(url.toString(), 15_000, { Authorization: `Bearer ${await accessToken()}` });
  let answer: { body?: PublicStation[] };
  try {
    answer = await get();
  } catch (err) {
    // The token may have been revoked before its time: once more with a new one.
    if (!(err instanceof HttpError) || (err.status !== 401 && err.status !== 403)) throw err;
    access = null;
    answer = await get();
  }
  return (answer.body ?? []).flatMap((s) =>
    Object.values(s.measures).flatMap((m) =>
      m.rain_timeutc === undefined
        ? []
        : [{ lon: s.place.location[0], lat: s.place.location[1], observedAt: m.rain_timeutc * 1000, live: m.rain_live ?? 0, hour: m.rain_60min ?? 0, day: m.rain_24h ?? 0 }],
    ),
  );
}

// ---- tokens ----

let access: { token: string; until: number } | null = null;
let refreshing: Promise<string> | null = null;

/** Two homes at once must not both spend the refresh token. */
function accessToken(): Promise<string> {
  if (access && Date.now() < access.until) return Promise.resolve(access.token);
  refreshing ??= refresh().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/**
 * Netatmo may answer with a new refresh token, and then the old one is dead. So the .env only
 * gives the first; the newest lives in app_settings, until somebody puts another one in .env.
 */
async function refresh(): Promise<string> {
  const { rows } = await pool.query<{ key: string; value: string }>(`SELECT key, value FROM app_settings WHERE key IN ('netatmo_seed', 'netatmo_refresh')`);
  const saved = (key: string) => rows.find((r) => r.key === key)?.value;
  const current = (saved('netatmo_seed') === refreshToken && saved('netatmo_refresh')) || refreshToken;

  const res = await fetch(`${API}/oauth2/token`, {
    method: 'POST',
    headers: { 'User-Agent': config.scan.userAgent },
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: current, client_id: clientId, client_secret: clientSecret }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; expires_in?: number; error?: string };
  if (!res.ok || !body.access_token) throw new Error(`Netatmo token: HTTP ${res.status} ${body.error ?? ''}`.trim());

  if (body.refresh_token && body.refresh_token !== current) {
    await pool.query(
      `INSERT INTO app_settings (key, value) VALUES ('netatmo_seed', $1), ('netatmo_refresh', $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      [refreshToken, body.refresh_token],
    );
    log.info('saved a new Netatmo refresh token');
  }
  access = { token: body.access_token, until: Date.now() + ((body.expires_in ?? 10_800) - 300) * 1000 };
  return access.token;
}

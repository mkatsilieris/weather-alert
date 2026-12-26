import { config, gridConfig } from './config.js';
import { pool } from './db.js';
import { log } from './log.js';
import { gridPoints, type LatLon } from './lib/geo.js';
import { evaluate, type Evaluation, type RainCell, type RainStatus } from './lib/approach.js';
import { createProvider, type ObservationProvider } from './weather/provider.js';
import { fetchHomeForecast, forecastEtaMin, type HomeForecast } from './weather/forecast.js';
import { fetchModels } from './weather/models.js';
import { fetchGauges } from './weather/netatmo.js';
import { fetchStations, stationsNear, type NearStation } from './weather/stations.js';
import { outlook, type Outlook } from './lib/outlook.js';
import { updateEpisode } from './alerts.js';
import { loadSettings } from './settings.js';

/**
 * Two rhythms. Every SCAN_INTERVAL_MIN the grid around the centre is read from the provider and
 * stored as one `scans` row: the map, and the rain around. Every CHECK_INTERVAL_MIN every
 * person's home is evaluated (what the models and the stations say there, plus the latest grid)
 * and alerts.ts decides whether they should be told.
 */

export interface ScanRow {
  id: number;
  scanned_at: string;
  provider: string;
  reason: string;
  center_lat: number;
  center_lon: number;
  radius_km: number;
  spacing_km: number;
  point_count: number;
  rain_count: number;
  max_rate: number;
  /** [[lat, lon, rate, steeringKmh, steeringFromDeg, sizeKm], ...] (older scans have no sizeKm) */
  cells: number[][];
  duration_ms: number;
  error: string | null;
}

export interface StatusDetail {
  evaluation: Evaluation;
  forecast: HomeForecast | null;
  forecast_error?: string;
  /** airport weather stations around home, nearest first */
  stations?: NearStation[];
}

export interface StatusRow {
  user_id: number;
  scan_id: number | null;
  status: RainStatus;
  eta_min: number | null;
  distance_km: number | null;
  from_deg: number | null;
  detail: StatusDetail;
  evaluated_at: string;
}

export type ScanReason = 'startup' | 'schedule' | 'manual';

let provider: ObservationProvider | null = null;
const getProvider = () => (provider ??= createProvider());

export const cellsOf = (scan: ScanRow): RainCell[] =>
  scan.cells.map(([lat, lon, rate, steeringKmh, steeringFromDeg, sizeKm]) => ({
    lat,
    lon,
    rate,
    steeringKmh,
    steeringFromDeg,
    ...(sizeKm ? { sizeKm } : {}),
  }));

export async function latestScan(): Promise<ScanRow | null> {
  const { rows } = await pool.query<ScanRow>('SELECT * FROM scans WHERE error IS NULL ORDER BY scanned_at DESC LIMIT 1');
  return rows[0] ?? null;
}

let inFlight: Promise<ScanRow> | null = null;

/** Scans now; a scan already running is shared instead of started twice. */
export function runScan(reason: ScanReason): Promise<ScanRow> {
  if (inFlight) return inFlight;
  inFlight = doScan(reason).finally(() => {
    inFlight = null;
  });
  return inFlight;
}

export const scanInProgress = (): boolean => inFlight !== null;

async function doScan(reason: ScanReason): Promise<ScanRow> {
  const started = Date.now();
  const { center, radiusKm, spacingKm, minRate } = config.scan;
  const grid = gridConfig();
  const homes = await watchedPlaces();
  const points = gridPoints(center, radiusKm, spacingKm, { around: homes, radiusKm: grid.denseKm, split: grid.split });
  // Open-Meteo allows about 10,000 points a day for non-commercial use.
  const perDay = points.length * Math.ceil((24 * 60) / Math.max(1, config.scan.intervalMin));
  if (perDay > 9000) log.warn({ points: points.length, perDay, homes: homes.length }, 'the grid is getting close to the daily API limit');
  const prov = getProvider();

  let cells: RainCell[];
  try {
    const observed = await prov.observe(points);
    if (observed.length !== points.length) throw new Error(`${prov.name} returned ${observed.length} points for ${points.length} requested`);
    // providers answer in the order they were asked; each point keeps the size of its square
    cells = observed.map((c, i) => ({ ...c, sizeKm: points[i].sizeKm }));
  } catch (err) {
    const message = (err as Error).message;
    await pool.query(
      `INSERT INTO scans (provider, reason, center_lat, center_lon, radius_km, spacing_km, point_count, rain_count, max_rate, cells, duration_ms, error)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 0, 0, '[]', $8, $9)`,
      [prov.name, reason, center.lat, center.lon, radiusKm, spacingKm, points.length, Date.now() - started, message],
    );
    log.error({ err, provider: prov.name, points: points.length }, 'scan failed');
    throw err;
  }

  const raining = cells.filter((c) => c.rate >= minRate);
  const maxRate = raining.reduce((m, c) => Math.max(m, c.rate), 0);
  const packed = cells.map((c) => [c.lat, c.lon, round2(c.rate), c.steeringKmh, c.steeringFromDeg, c.sizeKm ?? spacingKm]);
  const { rows } = await pool.query<ScanRow>(
    `INSERT INTO scans (provider, reason, center_lat, center_lon, radius_km, spacing_km, point_count, rain_count, max_rate, cells, duration_ms)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
    [prov.name, reason, center.lat, center.lon, radiusKm, spacingKm, cells.length, raining.length, maxRate, JSON.stringify(packed), Date.now() - started],
  );
  const scan = rows[0];
  log.info(
    { scan: scan.id, reason, provider: prov.name, points: cells.length, raining: raining.length, maxRate: round2(maxRate), ms: scan.duration_ms },
    'scan done',
  );
  await evaluateAll(scan);
  // Old scans are not needed once their alerts carry the facts (alerts.scan_id becomes NULL).
  await pool.query(`DELETE FROM scans WHERE scanned_at < now() - interval '60 days'`).catch((err) => log.warn({ err }, 'scan cleanup failed'));
  return scan;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Every user's home (a user without settings yet watches the default place). */
async function watchedPlaces(): Promise<LatLon[]> {
  const { rows } = await pool.query<{ lat: number | null; lon: number | null }>(
    'SELECT s.home_lat AS lat, s.home_lon AS lon FROM users u LEFT JOIN user_settings s ON s.user_id = u.id',
  );
  return rows.map((r) => (r.lat !== null && r.lon !== null ? { lat: r.lat, lon: r.lon } : config.defaultHome));
}

/** Scans now unless the last scan is younger than the manual cooldown. Returns whether it started one. */
export async function scanSoon(reason: ScanReason): Promise<boolean> {
  if (inFlight) return false;
  const last = await latestScan();
  if (last && Date.now() - new Date(last.scanned_at).getTime() < config.scan.manualCooldownMin * 60_000) return false;
  runScan(reason).catch(() => {
    /* already logged */
  });
  return true;
}

/** Evaluates (and notifies) every account. One person's failure never stops the others. */
export async function evaluateAll(scan: ScanRow | null): Promise<void> {
  const { rows } = await pool.query<{ id: number }>('SELECT id FROM users ORDER BY id');
  for (const u of rows) {
    try {
      await evaluateUser(u.id, scan, { notify: true });
    } catch (err) {
      log.error({ err, user: u.id, scan: scan?.id }, 'evaluation failed');
    }
  }
}

interface EvaluateOptions {
  /** may send a message (false for a dashboard that is only looking) */
  notify: boolean;
}

/** A failed source is logged and left out; the others still say something. */
async function optional<T>(what: string, userId: number, load: Promise<T>): Promise<{ value: T | null; error?: string }> {
  try {
    return { value: await load };
  } catch (err) {
    const error = (err as Error).message;
    log.warn({ user: userId, reason: error }, `${what} unavailable`);
    return { value: null, error };
  }
}

export async function evaluateUser(userId: number, scan: ScanRow | null, opts: EvaluateOptions): Promise<StatusRow> {
  const s = await loadSettings(userId);
  const home = { lat: s.home_lat, lon: s.home_lon };

  const [point, models, reports, gauges] = await Promise.all([
    optional('home forecast', userId, fetchHomeForecast(home)),
    optional('weather models', userId, fetchModels(home)),
    optional('weather stations', userId, fetchStations()),
    optional('rain gauges', userId, fetchGauges(home)),
  ]);
  const forecast = point.value;
  const look: Outlook | null = models.value
    ? outlook(models.value, Date.now(), { horizonMin: s.horizon_min, hourMm: config.outlook.hourMm, minModels: config.outlook.minModels })
    : null;
  // The gauges of the neighbourhood first: they are the closest to home.
  const stations: NearStation[] = [...(gauges.value ? [gauges.value] : []), ...stationsNear(reports.value ?? [], home, config.stations.confirmKm)];

  // A grid from hours ago (the provider is down) says nothing about the rain now.
  const fresh = scan && Date.now() - new Date(scan.scanned_at).getTime() < 2.5 * config.scan.intervalMin * 60_000;
  const homeNow = {
    rateNow: forecast?.current.precipitation ?? 0,
    forecastEtaMin: forecast ? forecastEtaMin(forecast) : null,
    outlook: look,
    stationRain: stations.some((st) => st.raining && st.distanceKm <= config.stations.atHomeKm),
  };
  const evaluation = evaluate(
    scan && fresh ? cellsOf(scan) : [],
    home,
    {
      alertRadiusKm: s.alert_radius_km,
      horizonMin: s.horizon_min,
      minRate: config.scan.minRate,
      cellRadiusKm: (scan?.spacing_km ?? config.scan.spacingKm) / 2,
    },
    homeNow,
  );

  const detail: StatusDetail = { evaluation, forecast, stations, ...(look === null ? { forecast_error: models.error ?? 'χωρίς δεδομένα' } : {}) };
  const { rows } = await pool.query<StatusRow>(
    `INSERT INTO user_status (user_id, scan_id, status, eta_min, distance_km, from_deg, detail, evaluated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now())
     ON CONFLICT (user_id) DO UPDATE SET scan_id = EXCLUDED.scan_id, status = EXCLUDED.status, eta_min = EXCLUDED.eta_min,
       distance_km = EXCLUDED.distance_km, from_deg = EXCLUDED.from_deg, detail = EXCLUDED.detail, evaluated_at = now()
     RETURNING *`,
    [userId, scan?.id ?? null, evaluation.status, evaluation.etaMin, evaluation.distanceKm, evaluation.fromDeg, JSON.stringify(detail)],
  );
  log.debug({ user: userId, scan: scan?.id, status: evaluation.status, eta: evaluation.etaMin, votes: look?.votes, models: look?.models }, 'evaluated');

  // With no word from any model, "no rain" would be a guess: leave the open episode as it is.
  const known = look !== null || forecast !== null || evaluation.status === 'raining';
  if (opts.notify && known) await updateEpisode(userId, s, evaluation, stations, scan?.id ?? null);
  return rows[0];
}

// ---- scheduler ----

let nextAt: Date | null = null;

/** Checks every home each CHECK_INTERVAL_MIN minutes, with a new grid scan when one is due. */
export function startScheduler(): void {
  const scanEveryMs = Math.max(1, config.scan.intervalMin) * 60_000;
  const checkEveryMs = Math.min(config.outlook.checkMin * 60_000, scanEveryMs);
  let reason: ScanReason = 'startup';
  nextAt = new Date(Date.now() + 5_000);

  const tick = async () => {
    const started = Date.now();
    try {
      // half a minute of slack, so that a timer firing a little early does not skip a whole round
      if (nextAt && started >= nextAt.getTime() - 30_000) {
        nextAt = new Date(started + scanEveryMs);
        await runScan(reason).catch(async () => {
          // already logged; the homes do not depend on the grid
          await evaluateAll(await latestScan());
        });
        reason = 'schedule';
      } else {
        await evaluateAll(await latestScan());
      }
    } catch (err) {
      log.error({ err }, 'check failed');
    }
    setTimeout(tick, Math.max(1_000, checkEveryMs - (Date.now() - started))).unref();
  };
  setTimeout(tick, 5_000).unref();
}

export const nextScanAt = (): Date | null => nextAt;

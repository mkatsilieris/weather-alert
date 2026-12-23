import { config } from '../config.js';
import type { LatLon } from '../lib/geo.js';
import type { ModelRain } from '../lib/outlook.js';
import { cached } from './cache.js';
import { fetchJson } from './http.js';
import { mockCells } from './mock.js';

/**
 * The hourly rain at a home from several independent models, in one Open-Meteo call.
 * What they are worth together is decided in lib/outlook.ts.
 */
interface Response {
  hourly: { time: number[] } & Record<string, (number | null)[] | undefined>;
}

export function fetchModels(p: LatLon): Promise<ModelRain[]> {
  if (config.scan.provider === 'mock') return Promise.resolve(mockModels(p));
  return cached(`models:${p.lat.toFixed(3)},${p.lon.toFixed(3)}`, 5 * 60_000, () => load(p));
}

async function load(p: LatLon): Promise<ModelRain[]> {
  const names = config.outlook.models;
  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', String(p.lat));
  url.searchParams.set('longitude', String(p.lon));
  url.searchParams.set('hourly', 'precipitation');
  url.searchParams.set('models', names.join(','));
  // From the running hour (labelled with its end, so the next full hour) to past the longest horizon (6 h).
  url.searchParams.set('forecast_hours', '9');
  url.searchParams.set('timeformat', 'unixtime');
  url.searchParams.set('timezone', 'UTC');

  const { hourly } = await fetchJson<Response>(url.toString());
  return names.map((model) => {
    // With a single model Open-Meteo leaves its name out of the key.
    const mm = hourly[`precipitation_${model}`] ?? (names.length === 1 ? hourly.precipitation : undefined) ?? [];
    return {
      model,
      hours: hourly.time.flatMap((t, i) => {
        const v = mm[i];
        return v === null || v === undefined ? [] : [{ time: t * 1000, mm: Math.max(0, v) }];
      }),
    };
  });
}

/** The simulated rain band as two agreeing models would forecast it (WEATHER_PROVIDER=mock). */
function mockModels(p: LatLon): ModelRain[] {
  const now = Date.now();
  const end = Math.ceil((now + 1) / 3_600_000) * 3_600_000;
  const hours = Array.from({ length: 9 }, (_, i) => {
    const time = end + i * 3_600_000;
    const middle = Math.max(now, time - 1_800_000);
    return { time, mm: mockCells([p], now + (middle - now) / config.scan.mock.timeFactor)[0].rate };
  });
  return ['mock-a', 'mock-b'].map((model) => ({ model, hours }));
}

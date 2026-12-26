import { parseOpenHi } from '../lib/openhi.js';
import { fetchText } from './http.js';
import type { StationReport } from './stations.js';

/**
 * The rain gauges of OpenHI (openhi.net, no key) in Mandra, west of Athens. The other OpenHI
 * stations in the city measure the level of the streams, not rain.
 */
const GAUGES = [
  { id: 8424, series: '907/timeseries/10305', name: 'Μάνδρα (ρέμα)', lat: 38.0981, lon: 23.4563 },
  { id: 8425, series: '906/timeseries/10283', name: 'Μάνδρα (εκτροπή)', lat: 38.0802, lon: 23.4802 },
  { id: 8426, series: '905/timeseries/10294', name: 'Μάνδρα (κόμβος)', lat: 38.0723, lon: 23.5095 },
];

const MIN = 60_000;
/** The data arrive about half an hour late. */
const FRESH_MS = 75 * MIN;
/** Rain in the last rows of the series, not only in the very last one. */
const RECENT_MS = 30 * MIN;

/** The gauges that answered with something recent. Fails only when none of them answered. */
export async function fetchOpenHi(): Promise<StationReport[]> {
  const results = await Promise.allSettled(GAUGES.map(load));
  if (results.every((r) => r.status === 'rejected')) throw (results[0] as PromiseRejectedResult).reason;
  return results.flatMap((r) => (r.status === 'fulfilled' && r.value ? [r.value] : []));
}

async function load({ id, series, name, lat, lon }: (typeof GAUGES)[number]): Promise<StationReport | null> {
  const url = new URL(`https://system.openhi.net/api/stations/${id}/timeseriesgroups/${series}/data/`);
  url.searchParams.set('fmt', 'csv');
  url.searchParams.set('start_date', new Date(Date.now() - FRESH_MS - RECENT_MS).toISOString().slice(0, 16));
  const rows = parseOpenHi(await fetchText(url.toString(), 10_000));
  const last = rows.at(-1);
  if (!last || Date.now() - last.time > FRESH_MS) return null;
  const mm = rows.filter((r) => last.time - r.time < RECENT_MS).reduce((sum, r) => sum + r.mm, 0);
  return { id: `openhi-${id}`, name, lat, lon, observedAt: new Date(last.time).toISOString(), raining: mm > 0, raw: `${mm.toFixed(1)} mm/30min` };
}

/**
 * Is rain coming to this point? Several independent weather models are asked, and rain is
 * expected when enough of them agree. No single model is good enough around Athens: replayed
 * against the reports of two airports (Nov-Dec 2026), the best model at one was among the worst
 * at the other, while "two of five agree" held up at both.
 */

/** The hourly rain of one model at one point. */
export interface ModelRain {
  model: string;
  /** `time` is the END of the hour the rain (mm) fell in, as Open-Meteo labels it (ms since epoch) */
  hours: { time: number; mm: number }[];
}

export interface OutlookOptions {
  /** how far ahead to look, minutes */
  horizonMin: number;
  /** mm in an hour from which a model counts as saying "rain" */
  hourMm: number;
  /** how many models have to agree */
  minModels: number;
}

/** likely: enough models agree; possible: fewer do; none: no model expects rain. */
export type OutlookLevel = 'likely' | 'possible' | 'none';

export interface Outlook {
  level: OutlookLevel;
  /** minutes until the first hour with rain starts (0 = it is this hour), null when level is none */
  etaMin: number | null;
  /** models that expect rain in that hour, and how many answered */
  votes: number;
  models: number;
  /** the most rain a model expects in one hour within the horizon, mm */
  peakMm: number;
  /** enough models expect rain in the hour that is running now */
  now: boolean;
  /** ... and more than a drizzle */
  strongNow: boolean;
}

const HOUR = 3_600_000;
/** mm in an hour that is more than a drizzle */
export const STRONG_MM = 0.3;

/** Null when no model covers the period: then nothing is known, which is not the same as "dry". */
export function outlook(models: ModelRain[], now: number, opts: OutlookOptions): Outlook | null {
  const until = now + opts.horizonMin * 60_000;
  const byHour = new Map<number, number[]>();
  const answered = new Set<string>();
  for (const m of models) {
    for (const h of m.hours) {
      if (h.time <= now || h.time - HOUR > until) continue; // the hour is over, or starts too late
      answered.add(m.model);
      byHour.set(h.time, [...(byHour.get(h.time) ?? []), h.mm]);
    }
  }
  if (answered.size === 0) return null;

  // With fewer models than needed (some did not answer), all that did have to agree.
  const need = Math.min(opts.minModels, answered.size);
  const count = (values: number[], mm: number) => values.filter((v) => v >= mm).length;
  const hours = [...byHour].sort((a, b) => a[0] - b[0]);
  const likely = hours.find(([, v]) => count(v, opts.hourMm) >= need);
  const possible = hours.find(([, v]) => count(v, opts.hourMm) > 0);
  const first = likely ?? possible ?? null;
  const running = hours.find(([end]) => end - HOUR <= now)?.[1] ?? [];

  return {
    level: likely ? 'likely' : possible ? 'possible' : 'none',
    etaMin: first ? Math.max(0, Math.round((first[0] - HOUR - now) / 60_000)) : null,
    votes: first ? count(first[1], opts.hourMm) : 0,
    models: answered.size,
    peakMm: Math.max(0, ...hours.flatMap(([, v]) => v)),
    now: running.length > 0 && count(running, opts.hourMm) >= need,
    strongNow: running.length > 0 && count(running, STRONG_MM) >= need,
  };
}

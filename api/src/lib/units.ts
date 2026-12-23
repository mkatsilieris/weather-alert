/**
 * Open-Meteo gives the "current" precipitation as the mm that fell during the last `interval`
 * seconds (900 around Europe), not as a rate. Read as mm/h it is four times too small.
 */
export const mmPerHour = (mm: number | null, intervalSec: number): number =>
  Math.max(0, mm ?? 0) * (3600 / (intervalSec > 0 ? intervalSec : 900));

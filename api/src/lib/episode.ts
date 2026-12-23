/**
 * When to tell somebody. A "rain episode" opens when rain is expected and closes when it has not
 * been expected for a while; the person hears about it once, however often the estimate flickers.
 *
 * What was SENT is kept here, apart from what the dashboard shows. So a message held back (quiet
 * hours, a push service that is down) is not lost: it goes out at the next check, if it still holds.
 */
export interface Episode {
  openedAt: number;
  /** since when no rain is expected, null while it is */
  drySince: number | null;
  /** the last message that went out, null when none did yet */
  lastAlertAt: number | null;
  /** it was raining (more than a drizzle) at the last check, and the person knows or was told lately */
  strong: boolean;
}

export type EpisodeAlert = 'warn' | 'again' | 'clear';

export interface Signal {
  /** rain is expected within the horizon, or falling */
  active: boolean;
  /** rain is falling now, more than a drizzle */
  strong: boolean;
}

/** An episode ends after this long without rain expected. */
export const CLOSE_AFTER_MIN = 90;
/** In a long episode, rain that sets in is news again this long after the last message. */
export const AGAIN_AFTER_MIN = 180;

export interface Step {
  /** the episode after this check, null when there is none */
  episode: Episode | null;
  /** the episode that was open ended with this check */
  closed: boolean;
  /** the message that is due; call `told` once it was delivered */
  alert: EpisodeAlert | null;
}

export function step(prev: Episode | null, signal: Signal, now: number): Step {
  if (!signal.active) {
    if (!prev) return { episode: null, closed: false, alert: null };
    const drySince = prev.drySince ?? now;
    if (now - drySince < CLOSE_AFTER_MIN * 60_000) {
      return { episode: { ...prev, drySince, strong: false }, closed: false, alert: null };
    }
    return { episode: null, closed: true, alert: prev.lastAlertAt !== null ? 'clear' : null };
  }

  const e: Episode = prev ? { ...prev, drySince: null } : { openedAt: now, drySince: null, lastAlertAt: null, strong: false };
  if (e.lastAlertAt === null) return { episode: e, closed: false, alert: 'warn' };
  const setsIn = signal.strong && !e.strong;
  if (setsIn && now - e.lastAlertAt >= AGAIN_AFTER_MIN * 60_000) return { episode: e, closed: false, alert: 'again' };
  return { episode: { ...e, strong: signal.strong }, closed: false, alert: null };
}

/** The episode after its message was delivered. */
export const told = (e: Episode, signal: Signal, now: number): Episode => ({ ...e, lastAlertAt: now, strong: signal.strong });

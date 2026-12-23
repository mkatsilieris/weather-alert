import { config } from './config.js';
import { pool } from './db.js';
import { log } from './log.js';
import type { Evaluation } from './lib/approach.js';
import { step, told, type Episode, type EpisodeAlert, type Signal } from './lib/episode.js';
import { composeAlert } from './lib/message.js';
import { sendPushToUser } from './notify.js';
import { sendAlertEmail } from './mail.js';
import { inQuietHours, type Settings } from './settings.js';
import type { NearStation } from './weather/stations.js';

/**
 * From an evaluation to a notification: loads the person's rain episode, lets lib/episode.ts say
 * what is due, sends it and writes down what happened.
 */

interface EpisodeRow {
  id: number;
  opened_at: Date;
  dry_since: Date | null;
  last_alert_at: Date | null;
  strong: boolean;
  held: string | null;
  observed: boolean;
  rained_at: Date | null;
}

const ms = (d: Date | null) => (d ? d.getTime() : null);
const date = (t: number | null) => (t === null ? null : new Date(t));

/** One at a time per person: a scheduled check and saved settings must not both send the same message. */
const queues = new Map<number, Promise<unknown>>();
function inTurn<T>(userId: number, job: () => Promise<T>): Promise<T> {
  const run = (queues.get(userId) ?? Promise.resolve()).catch(() => undefined).then(job);
  queues.set(userId, run);
  return run;
}

export const updateEpisode = (userId: number, s: Settings, ev: Evaluation, stations: NearStation[], scanId: number | null): Promise<void> =>
  inTurn(userId, () => update(userId, s, ev, stations, scanId));

/** Forgets the open episode, e.g. because the home moved. */
export async function closeEpisode(userId: number): Promise<void> {
  await inTurn(userId, () => pool.query('UPDATE rain_episodes SET closed_at = now(), void = true WHERE user_id = $1 AND closed_at IS NULL', [userId]));
}

async function update(userId: number, s: Settings, ev: Evaluation, stations: NearStation[], scanId: number | null): Promise<void> {
  const now = Date.now();
  const signal: Signal = {
    active: ev.status === 'raining' || ev.status === 'approaching' || (ev.status === 'forecast' && s.notify_forecast),
    strong: ev.status === 'raining' && (ev.outlook?.strongNow ?? true),
  };
  let row = (await pool.query<EpisodeRow>('SELECT * FROM rain_episodes WHERE user_id = $1 AND closed_at IS NULL', [userId])).rows[0] ?? null;
  const prev: Episode | null = row
    ? { openedAt: row.opened_at.getTime(), drySince: ms(row.dry_since), lastAlertAt: ms(row.last_alert_at), strong: row.strong }
    : null;
  const { episode, closed, alert } = step(prev, signal, now);
  if (!row) {
    if (!episode) return;
    row = (await pool.query<EpisodeRow>('INSERT INTO rain_episodes (user_id) VALUES ($1) RETURNING *', [userId])).rows[0];
  }

  // What the stations saw. The report may be older than the episode: rain a little before it counts too.
  const observed = row.observed || stations.length > 0;
  const rainedAt = row.rained_at ?? (stations.some((st) => st.raining) ? new Date(now) : null);

  let next = episode;
  let held = row.held;
  if (alert) {
    const outcome = await deliver(userId, s, ev, alert, { scanId, episodeId: row.id, stations, rained: rainedAt !== null, held });
    held = outcome.held;
    if (outcome.delivered && next) next = told(next, signal, now);
  }

  await pool.query(
    `UPDATE rain_episodes SET dry_since = $2, last_alert_at = $3, strong = $4, held = $5, observed = $6, rained_at = $7,
       closed_at = CASE WHEN $8 THEN now() END WHERE id = $1`,
    [row.id, date(next?.drySince ?? null), next ? date(next.lastAlertAt) : row.last_alert_at, next?.strong ?? false, held, observed, rainedAt, closed],
  );
}

interface Context {
  scanId: number | null;
  episodeId: number;
  stations: NearStation[];
  rained: boolean;
  held: string | null;
}

/**
 * Sends the message, or holds it back. A held message is written to the history once and tried
 * again at every check; `delivered` is false until it went out.
 */
async function deliver(userId: number, s: Settings, ev: Evaluation, kind: EpisodeAlert, ctx: Context): Promise<{ delivered: boolean; held: string | null }> {
  if (kind === 'clear' && !s.notify_clear) return { delivered: false, held: null };
  const msg = composeAlert(kind, ev, { place: s.home_name, timeZone: config.timeZone, horizonMin: s.horizon_min, stations: ctx.stations, rained: ctx.rained });

  let suppressed: string | null = null;
  let pushSent = 0;
  let emailSent = false;
  if (!s.notify_push && !s.notify_email) suppressed = 'disabled';
  else if (inQuietHours(s)) suppressed = 'quiet';
  else {
    let broken = false;
    if (s.notify_push) {
      try {
        const result = await sendPushToUser(userId, { title: msg.title, body: msg.body, tag: 'rain', url: '/' });
        pushSent = result.sent;
        broken ||= result.failed > 0;
      } catch (err) {
        broken = true;
        log.error({ err, user: userId }, 'push notification failed');
      }
    }
    if (s.notify_email) {
      try {
        const { rows } = await pool.query<{ email: string }>('SELECT email FROM users WHERE id = $1', [userId]);
        if (rows[0]) emailSent = await sendAlertEmail(rows[0].email, msg.title, msg.body);
      } catch (err) {
        broken = true;
        log.error({ err, user: userId }, 'alert e-mail failed');
      }
    }
    // Nothing went out because something failed: try again. No device at all is not a failure.
    if (broken && pushSent === 0 && !emailSent) suppressed = 'failed';
  }

  if (suppressed && suppressed === ctx.held) return { delivered: false, held: suppressed }; // already in the history
  await pool.query(
    `INSERT INTO alerts (user_id, scan_id, episode_id, status, title, body, eta_min, distance_km, from_deg, push_sent, email_sent, suppressed)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [userId, ctx.scanId, ctx.episodeId, ev.status, msg.title, msg.body, ev.etaMin, ev.distanceKm, ev.fromDeg, pushSent, emailSent, suppressed],
  );
  log.info(
    { user: userId, episode: ctx.episodeId, kind, status: ev.status, eta: ev.etaMin, votes: ev.outlook?.votes, models: ev.outlook?.models, pushSent, emailSent, suppressed, title: msg.title },
    'alert',
  );
  return { delivered: suppressed === null, held: suppressed };
}

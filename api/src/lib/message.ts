import type { Evaluation } from './approach.js';
import type { EpisodeAlert } from './episode.js';

export interface MessageContext {
  place: string;
  timeZone: string;
  horizonMin: number;
  /** weather stations around home, nearest first */
  stations: { name: string; distanceKm: number; raining: boolean; gauges?: { wet: number; total: number; radiusKm: number } }[];
  /** a station nearby saw rain during the episode */
  rained: boolean;
}

/** The text of a notification. */
export function composeAlert(kind: EpisodeAlert, ev: Evaluation, ctx: MessageContext, now = new Date()): { title: string; body: string } {
  const { place } = ctx;
  if (kind === 'clear') {
    return ctx.rained
      ? { title: `Σταμάτησε η βροχή: ${place}`, body: `Δεν αναμένεται άλλη βροχή ${within(ctx.horizonMin)}.` }
      : { title: `Δεν αναμένεται πια βροχή: ${place}`, body: `Τα μοντέλα δεν δείχνουν πλέον βροχή ${within(ctx.horizonMin)}.` };
  }

  const wet = ctx.stations.find((s) => s.raining);
  const seen = wet?.gauges
    ? ` Βροχή γράφουν ήδη ${wet.gauges.wet} από ${wet.gauges.total} βροχόμετρα ως ${wet.gauges.radiusKm} km.`
    : wet
      ? ` Ο σταθμός «${wet.name}» (${Math.round(wet.distanceKm)} km) καταγράφει ήδη βροχή.`
      : '';
  const look = ev.outlook;
  const votes = look && look.votes > 0 ? ` Συμφωνούν ${look.votes} από ${look.models} μοντέλα.` : '';

  if (ev.status === 'raining') {
    const rate = ev.rateNow >= 0.1 ? `Βροχή περίπου ${ev.rateNow.toFixed(1)} mm/h στην περιοχή σας.` : 'Βροχή στην περιοχή σας.';
    return { title: `Βρέχει τώρα: ${place}`, body: `${rate}${seen}` };
  }
  const eta = Math.round(ev.etaMin ?? 0);
  // The models speak in whole hours, so no more precision than that is promised.
  const when = eta <= 5 ? 'μέσα στην επόμενη ώρα' : `μετά τις ${time(new Date(now.getTime() + eta * 60_000), ctx.timeZone)}`;
  const title = ev.status === 'forecast' ? `Πιθανή βροχή: ${place}` : `Έρχεται βροχή: ${place}`;
  return { title, body: `Αναμένεται βροχή ${when}.${votes}${seen}` };
}

const time = (d: Date, timeZone: string) => new Intl.DateTimeFormat('el-GR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone }).format(d);

const within = (min: number) => (min < 60 ? `τα επόμενα ${min} λεπτά` : min === 60 ? 'την επόμενη ώρα' : `τις επόμενες ${String(min / 60).replace('.', ',')} ώρες`);

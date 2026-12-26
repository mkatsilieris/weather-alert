import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from './approach.js';
import { composeAlert } from './message.js';

const home = { lat: 37.96, lon: 23.73 };
const opts = { alertRadiusKm: 10, horizonMin: 120, minRate: 0.2, cellRadiusKm: 0 };
const ctx = { place: 'Σπίτι', timeZone: 'Europe/Athens', horizonMin: 120, stations: [], rained: false };
const look = { level: 'likely' as const, etaMin: 40, votes: 3, models: 5, peakMm: 1, now: false, strongNow: false };

test('the warning says when, how sure, and what a station already sees', () => {
  const ev = evaluate([], home, opts, { rateNow: 0, forecastEtaMin: null, outlook: look });
  const m = composeAlert('warn', ev, { ...ctx, stations: [{ name: 'Ελευσίνα', distanceKm: 19.1, raining: true }] }, new Date('2026-12-23T14:20:00Z'));
  assert.equal(m.title, 'Έρχεται βροχή: Σπίτι');
  assert.equal(m.body, 'Αναμένεται βροχή μετά τις 17:00. Συμφωνούν 3 από 5 μοντέλα. Ο σταθμός «Ελευσίνα» (19 km) καταγράφει ήδη βροχή.');
});

test('the gauges of the neighbourhood speak as one', () => {
  const ev = evaluate([], home, opts, { rateNow: 0, forecastEtaMin: null, outlook: look, stationRain: true });
  const gauges = { name: 'Βροχόμετρα γειτονιάς', distanceKm: 1.8, raining: true, gauges: { wet: 5, total: 12, radiusKm: 5 } };
  assert.equal(composeAlert('warn', ev, { ...ctx, stations: [gauges] }).body, 'Βροχή στην περιοχή σας. Βροχή γράφουν ήδη 5 από 12 βροχόμετρα ως 5 km.');
});

test('raining, and the end', () => {
  const ev = evaluate([], home, opts, { rateNow: 0, forecastEtaMin: null, outlook: look, stationRain: true });
  assert.equal(composeAlert('warn', ev, ctx).title, 'Βρέχει τώρα: Σπίτι');
  assert.equal(composeAlert('clear', ev, { ...ctx, rained: true }).title, 'Σταμάτησε η βροχή: Σπίτι');
  assert.match(composeAlert('clear', ev, ctx).body, /τις επόμενες 2 ώρες/);
});

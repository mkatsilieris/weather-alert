import { test } from 'node:test';
import assert from 'node:assert/strict';
import { outlook, type ModelRain } from './outlook.js';

const H = 3_600_000;
const at = (hhmm: string) => Date.parse(`2026-12-23T${hhmm}:00Z`);
const opts = { horizonMin: 120, hourMm: 0.1, minModels: 2 };
/** mm for the hours ending 15:00, 16:00, ... */
const model = (name: string, ...mm: number[]): ModelRain => ({ model: name, hours: mm.map((v, i) => ({ time: at('15:00') + i * H, mm: v })) });

test('one model is "possible", two are "likely"', () => {
  const now = at('14:20');
  assert.equal(outlook([model('a', 0, 0), model('b', 0, 0)], now, opts)?.level, 'none');
  const one = outlook([model('a', 0, 0.5), model('b', 0, 0)], now, opts);
  assert.deepEqual([one?.level, one?.votes, one?.models], ['possible', 1, 2]);
  const two = outlook([model('a', 0, 0.5), model('b', 0, 0.1), model('c', 0, 0)], now, opts);
  assert.deepEqual([two?.level, two?.votes, two?.models, two?.peakMm], ['likely', 2, 3, 0.5]);
});

test('the models have to agree about the same hour', () => {
  assert.equal(outlook([model('a', 1, 0), model('b', 0, 1)], at('14:20'), opts)?.level, 'possible');
});

test('a value is the rain of the hour BEFORE its label', () => {
  // rain labelled 16:00 falls 15:00-16:00: 40 minutes from 14:20
  assert.equal(outlook([model('a', 0, 1), model('b', 0, 1)], at('14:20'), opts)?.etaMin, 40);
  const running = outlook([model('a', 1, 0), model('b', 0.1, 0)], at('14:20'), opts);
  assert.deepEqual([running?.etaMin, running?.now, running?.strongNow], [0, true, false]);
  assert.equal(outlook([model('a', 1), model('b', 1)], at('14:20'), opts)?.strongNow, true);
});

test('only hours that are not over and start within the horizon', () => {
  const late = [model('a', 0, 0, 0, 1), model('b', 0, 0, 0, 1)]; // falls 17:00-18:00
  assert.equal(outlook(late, at('14:20'), opts)?.level, 'none');
  assert.equal(outlook(late, at('15:00'), opts)?.level, 'likely');
  assert.equal(outlook([model('a', 1, 0), model('b', 1, 0)], at('15:00'), opts)?.level, 'none');
});

test('missing models: those that answered decide, none at all is not "dry"', () => {
  assert.equal(outlook([model('a', 1), { model: 'b', hours: [] }], at('14:20'), opts)?.level, 'likely');
  assert.equal(outlook([{ model: 'a', hours: [] }], at('14:20'), opts), null);
  assert.equal(outlook([], at('14:20'), opts), null);
});

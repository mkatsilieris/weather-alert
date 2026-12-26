import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarizeGauges, type Gauge } from './gauges.js';

const home = { lat: 37.96, lon: 23.73 };
const now = Date.parse('2026-12-26T21:48:00Z');
const gauge = (live: number, hour: number, day: number, over: Partial<Gauge> = {}): Gauge => ({ lat: 37.97, lon: 23.73, observedAt: now - 5 * 60_000, live, hour, day, ...over });
const dry = (n: number) => Array.from({ length: n }, () => gauge(0, 0, 4));
const wet = (n: number) => Array.from({ length: n }, () => gauge(0.1, 0.5, 5));

test('rain needs several gauges that agree', () => {
  assert.equal(summarizeGauges([...wet(4), ...dry(6)], home, 5, now)?.raining, true);
  assert.equal(summarizeGauges([...wet(1), ...dry(9)], home, 5, now)?.raining, false);
  // two at the edge of the area are not rain at home
  assert.equal(summarizeGauges([...wet(2), ...dry(10)], home, 5, now)?.raining, false);
});

test('rain that has stopped is not rain now', () => {
  const s = summarizeGauges([gauge(0, 2, 6), gauge(0, 3, 6), gauge(0, 2, 6), ...dry(1)], home, 5, now);
  assert.deepEqual([s?.wet, s?.total, s?.raining], [3, 4, false]);
});

test('a single leftover tip does not count', () => {
  assert.deepEqual([summarizeGauges([gauge(0.101, 0.101, 4), gauge(0.101, 0.101, 4), gauge(0, 0, 4)], home, 5, now)?.wet], [0]);
});

test('a gauge far above its neighbours is broken (four at one spot on 26/12/2026)', () => {
  const s = summarizeGauges([gauge(0, 0, 1.9), gauge(0, 0, 2.1), gauge(0, 0, 4.9), gauge(0, 0, 4), gauge(0.101, 0.909, 28.1), gauge(0, 0, 34.8)], home, 5, now);
  assert.deepEqual([s?.wet, s?.total, s?.raining], [0, 4, false]);
});

test('heavy rain everywhere breaks nothing', () => {
  assert.deepEqual(summarizeGauges([gauge(1, 9, 60), gauge(2, 12, 75), gauge(1, 8, 48)], home, 5, now)?.total, 3);
});

test('old and distant gauges are left out, and too few say nothing', () => {
  const old = gauge(1, 5, 5, { observedAt: now - 46 * 60_000 });
  const far = gauge(1, 5, 5, { lat: 38.1 });
  assert.equal(summarizeGauges([...dry(3), old, far], home, 5, now)?.total, 3);
  assert.equal(summarizeGauges([...dry(2), old, far], home, 5, now), null);
  assert.equal(summarizeGauges([], home, 5, now), null);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseOpenHi } from './openhi.js';

test('rows of a series, in UTC+2 also in summer', () => {
  assert.deepEqual(parseOpenHi('2026-12-26 13:00,0,\r\n2026-12-26 13:15,0.2,\r\n'), [
    { time: Date.parse('2026-12-26T11:00:00Z'), mm: 0 },
    { time: Date.parse('2026-12-26T11:15:00Z'), mm: 0.2 },
  ]);
  assert.equal(parseOpenHi('2026-07-01 13:00,1,')[0].time, Date.parse('2026-07-01T11:00:00Z'));
});

test('missing values and error pages give nothing', () => {
  assert.deepEqual(parseOpenHi('2026-12-26 13:00,,MISS\r\n{"detail":"x"}'), []);
});

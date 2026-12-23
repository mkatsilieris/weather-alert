import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mmPerHour } from './units.js';

test('mm over 15 minutes become mm/h', () => {
  assert.equal(mmPerHour(0.05, 900), 0.2);
  assert.equal(mmPerHour(1.3, 3600), 1.3);
  assert.equal(mmPerHour(null, 900), 0);
  assert.equal(mmPerHour(0.1, 0), 0.4); // no interval given: Open-Meteo's usual 15 minutes
});

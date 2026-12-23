import { test } from 'node:test';
import assert from 'node:assert/strict';
import { step, told, type Episode, type EpisodeAlert, type Signal } from './episode.js';

const MIN = 60_000;
const DRY: Signal = { active: false, strong: false };
const COMING: Signal = { active: true, strong: false };
const POURING: Signal = { active: true, strong: true };

/** Runs a check every 15 minutes; `canSend` says whether a message gets through at that minute. */
function run(signals: Signal[], canSend: (min: number) => boolean = () => true) {
  let episode: Episode | null = null;
  const sent: [number, EpisodeAlert][] = [];
  signals.forEach((signal, i) => {
    const now = i * 15 * MIN;
    const r = step(episode, signal, now);
    episode = r.episode;
    if (r.alert && canSend(i * 15)) {
      sent.push([i * 15, r.alert]);
      if (episode) episode = told(episode, signal, now);
    }
  });
  return sent;
}
const times = (n: number, s: Signal) => Array<Signal>(n).fill(s);

test('one message when rain is expected, one when it is over', () => {
  assert.deepEqual(run([DRY, ...times(4, COMING), ...times(4, POURING), ...times(8, DRY)]), [[15, 'warn'], [225, 'clear']]);
});

test('an estimate that flickers is still one episode', () => {
  assert.deepEqual(run([COMING, DRY, COMING, DRY, DRY, COMING, DRY]), [[0, 'warn']]);
});

test('a message held back goes out as soon as it can, if it still holds', () => {
  assert.deepEqual(run(times(6, COMING), (m) => m >= 60), [[60, 'warn']]);
  assert.deepEqual(run([...times(3, COMING), ...times(10, DRY)], (m) => m >= 60), []); // over before it could: silence
});

test('rain that sets in long after the warning is news again, once', () => {
  assert.deepEqual(run([...times(16, COMING), ...times(8, POURING)]), [[0, 'warn'], [240, 'again']]);
  assert.deepEqual(run([...times(4, COMING), ...times(20, POURING)]), [[0, 'warn']]); // the warning was enough
});

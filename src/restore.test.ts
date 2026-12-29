import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GRACE_MS, markInterrupted, restoreArgs, track } from './restore';

const a = { id: 'a', cwd: 'C:\\w', busy: true };
const b = { id: 'b', cwd: 'C:\\w', busy: false };

test('track records live sessions with their latest status', () => {
  const t = track([], [a, b], 1000);
  assert.deepEqual(t, [
    { ...a, lastSeen: 1000 },
    { ...b, lastSeen: 1000 },
  ]);
  assert.equal(track(t, [{ ...a, busy: false }, b], 2000).find((x) => x.id === 'a')?.busy, false);
});

test('a session closed while VS Code runs is forgotten after the grace period', () => {
  const t = track([], [a, b], 0);
  assert.equal(track(t, [b], GRACE_MS - 1).length, 2, 'kept within the grace period');
  assert.deepEqual(
    track(t, [b], GRACE_MS + 1).map((x) => x.id),
    ['b'],
  );
});

test('at startup every tracked session that is not running is interrupted, and stays until handled', () => {
  const t = markInterrupted(track([], [a, b], 0), new Set(['b']));
  assert.deepEqual(
    t.map((x) => [x.id, !!x.interrupted]),
    [
      ['a', true],
      ['b', false],
    ],
  );
  assert.deepEqual(
    track(t, [b], GRACE_MS * 10).map((x) => x.id),
    ['a', 'b'],
  );
  assert.equal(track(t, [a, b], 5).find((x) => x.id === 'a')?.interrupted, undefined, 'running again clears it');
});

test('restoreArgs keeps the last permission mode and sends the prompt only to unfinished work', () => {
  assert.equal(
    restoreArgs('id1', 'bypassPermissions', true, 'continue'),
    '--resume id1 --dangerously-skip-permissions "continue"',
  );
  assert.equal(restoreArgs('id1', 'plan', false, 'continue'), '--resume id1 --permission-mode plan');
  assert.equal(restoreArgs('id1', 'default', true, ' say "go" '), `--resume id1 "say 'go'"`);
  assert.equal(restoreArgs('id1', undefined, true, ''), '--resume id1');
});

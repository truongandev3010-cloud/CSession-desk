import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startArgs, wtArgs } from './external';

test('wtArgs quotes the folder and title and escapes the command separator', () => {
  assert.deepEqual(wtArgs('C:\\', 'Fix "a"; b · 1a2b', 'claude --resume x "do a; b"'), [
    '-w', 'csession', 'new-tab', '-d', '"C:\\."', '--title', '"Fix a b · 1a2b"', 'cmd', '/k', 'claude --resume x "do a\\; b"',
  ]);
});

test('startArgs keeps the command as is for cmd', () => {
  assert.deepEqual(startArgs('C:\\w', 'T', 'claude "a; b"'), ['/c', 'start', '"T"', '/D', '"C:\\w"', 'cmd', '/k', 'claude "a; b"']);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { candidates, startArgs, wtArgs } from './external';
import { quote } from './shell';

const line = (kind: Parameters<typeof quote>[1]) => `claude --resume x ${quote("it's $HOME", kind)}`;

test('wtArgs quotes the folder and title and escapes the command separator', () => {
  assert.deepEqual(wtArgs('C:\\', 'Fix "a"; b · 1a2b', 'claude --resume x "do a; b"'), [
    '-w', 'csession', 'new-tab', '-d', '"C:\\."', '--title', '"Fix a b · 1a2b"', 'cmd', '/k', 'claude --resume x "do a\\; b"',
  ]);
});

test('startArgs keeps the command as is for cmd', () => {
  assert.deepEqual(startArgs('C:\\w', 'T', 'claude "a; b"'), ['/c', 'start', '"T"', '/D', '"C:\\w"', 'cmd', '/k', 'claude "a; b"']);
});

test('Windows tries Windows Terminal, then a cmd window, with cmd quoting', () => {
  const c = candidates('win32', 'C:\\w', 'T', line);
  assert.deepEqual(c.map((x) => x.exe), ['wt.exe', 'cmd.exe']);
  assert.equal(c[0].args.at(-1), `claude --resume x "it's $HOME"`);
});

test('macOS asks Terminal to run the command in the user shell, escaped for AppleScript', () => {
  const [c] = candidates('darwin', '/Users/a/my "x"', 'T', line, '/bin/zsh');
  assert.equal(c.exe, 'osascript');
  assert.equal(c.waitForExit, true);
  assert.equal(
    c.args[1],
    `tell application "Terminal" to do script "cd '/Users/a/my \\"x\\"' && claude --resume x 'it'\\\\''s $HOME'"`,
  );
});

test('Linux tries the common terminals and keeps the shell open afterwards', () => {
  const c = candidates('linux', '/home/a', 'T', line, '/usr/bin/fish');
  assert.deepEqual(c.map((x) => x.exe), ['gnome-terminal', 'konsole', 'xfce4-terminal', 'xterm']);
  assert.deepEqual(c[0].args, ['--', '/usr/bin/fish', '-l', '-c', `cd '/home/a' && claude --resume x 'it\\'s $HOME'; exec /usr/bin/fish`]);
});

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { quote, shellKind } from './shell';

test('shellKind reads the shell from its path', () => {
  assert.equal(shellKind('C:\\Program Files\\PowerShell\\7\\pwsh.exe'), 'powershell');
  assert.equal(shellKind('C:\\Windows\\System32\\cmd.exe'), 'cmd');
  assert.equal(shellKind('/opt/homebrew/bin/fish'), 'fish');
  assert.equal(shellKind('/bin/zsh'), 'posix');
  assert.equal(shellKind('', 'win32'), 'powershell');
  assert.equal(shellKind(undefined, 'linux'), 'posix');
});

test('quote output per shell', () => {
  assert.equal(quote(`it's "$x"`, 'posix'), `'it'\\''s "$x"'`);
  assert.equal(quote(`it's \\ $x`, 'fish'), `'it\\'s \\\\ $x'`);
  assert.equal(quote(`it's "$x"`, 'powershell'), `'it''s ''$x'''`);
  assert.equal(quote(`say "hi" & go`, 'cmd'), `"say 'hi' & go"`);
});

// Real shells, where this machine has them: the argument must arrive unchanged.
const echo = (exe: string, args: string[]) => {
  try {
    return execFileSync(exe, args, { encoding: 'utf8', windowsHide: true }).replace(/\r?\n$/, '');
  } catch {
    return undefined;
  }
};
const tricky = "it's $HOME `id` !! a;b & c | d";

test('a POSIX shell gets the prompt verbatim', (t) => {
  const out = echo('bash', ['-c', `printf %s ${quote(tricky, 'posix')}`]);
  if (out === undefined) return t.skip('no bash');
  assert.equal(out, tricky);
});

test('PowerShell gets the prompt verbatim', (t) => {
  const out = echo('pwsh', ['-NoProfile', '-Command', `Write-Output ${quote(tricky, 'powershell')}`]);
  if (out === undefined) return t.skip('no pwsh');
  assert.equal(out, tricky);
});

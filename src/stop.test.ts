import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { test } from 'node:test';
import { isClaude, processName, stopProcess } from './stop';

test('isClaude accepts the CLI binary and node or bun hosts only', () => {
  assert.equal(isClaude('claude.exe'), true);
  assert.equal(isClaude('node'), true);
  assert.equal(isClaude('chrome.exe'), false);
  assert.equal(isClaude(undefined), false);
});

test('stopProcess ends a running process that processName can see', async () => {
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  await once(child, 'spawn');
  const pid = child.pid as number;
  assert.match((await processName(pid)) ?? '', /node/i);
  const exited = once(child, 'exit');
  await stopProcess(pid);
  await exited;
  assert.equal(await processName(pid), undefined);
});

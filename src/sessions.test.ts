import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';
import { deleteSession, encodePath, findProjectDirs, finished, listSessions, liveSessions } from './sessions';

const root = mkdtempSync(path.join(os.tmpdir(), 'claude-sessions-'));
const jsonl = (...rows: unknown[]) => rows.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n') + '\n';
const user = (content: unknown, extra = {}) => ({ type: 'user', cwd: 'C:\\w', gitBranch: 'main', version: '2.1.0', message: { content }, ...extra });

function project(name: string, files: Record<string, string>): string {
  const dir = path.join(root, name);
  mkdirSync(dir, { recursive: true });
  for (const [f, body] of Object.entries(files)) writeFileSync(path.join(dir, f), body);
  return dir;
}

test('encodePath replaces every non-alphanumeric character', () => {
  assert.equal(encodePath('C:\\projects\\SMDG_V3\\core.x'), 'C--projects-SMDG-V3-core-x');
});

test('findProjectDirs matches the drive letter in either case on Windows', { skip: process.platform !== 'win32' }, async () => {
  project('C--case-a', {});
  assert.deepEqual(await findProjectDirs(root, 'c:\\case\\a'), [path.join(root, 'C--case-a')]);
});

test('custom title beats ai title beats prompt; the last one written wins', async () => {
  const dir = project('titles', {
    'a.jsonl': jsonl(
      { type: 'ai-title', aiTitle: 'old ai' },
      user('hello'),
      { type: 'ai-title', aiTitle: 'new ai' },
      { type: 'permission-mode', permissionMode: 'bypassPermissions' },
    ),
    'b.jsonl': jsonl({ type: 'custom-title', customTitle: 'mine' }, { type: 'ai-title', aiTitle: 'ai' }),
  });
  const byId = Object.fromEntries((await listSessions([dir])).map((s) => [s.id, s]));
  assert.equal(byId.a.title, 'new ai');
  assert.equal(byId.a.permissionMode, 'bypassPermissions');
  assert.equal(byId.a.cwd, 'C:\\w');
  assert.equal(byId.a.branch, 'main');
  assert.equal(byId.b.title, 'mine');
});

test('prompt fallback skips command tags, meta and summaries; broken lines are ignored', async () => {
  const dir = project('prompt', {
    'p.jsonl': jsonl(
      '{"type":"user", broken',
      user('<command-name>/clear</command-name><command-message>clear</command-message>'),
      user('meta text', { isMeta: true }),
      user('This session is being continued from a previous conversation'),
      user([{ type: 'tool_result', content: 'x' }]),
      user([{ type: 'text', text: '<ide_opened_file>f</ide_opened_file> fix   the bug' }]),
    ),
    'empty.jsonl': jsonl({ type: 'mode', mode: 'normal' }),
  });
  const sessions = await listSessions([dir]);
  assert.deepEqual(
    sessions.map((s) => s.title),
    ['fix the bug'],
  );
});

test('a large file reads the title from its tail', async () => {
  const filler = jsonl(...Array.from({ length: 3000 }, (_, i) => ({ type: 'assistant', n: i, pad: 'x'.repeat(100) })));
  const dir = project('large', {
    'l.jsonl': jsonl(user('first prompt')) + filler + jsonl({ type: 'ai-title', aiTitle: 'tail title' }, { gitBranch: 'feat/x' }),
  });
  const [s] = await listSessions([dir]);
  assert.equal(s.title, 'tail title');
  assert.equal(s.branch, 'feat/x');
});

test('deleteSession removes the transcript and its folder', async () => {
  const dir = project('del', { 'd.jsonl': jsonl(user('bye')) });
  mkdirSync(path.join(dir, 'd', 'subagents'), { recursive: true });
  const [s] = await listSessions([dir]);
  await deleteSession(s);
  assert.equal(existsSync(path.join(dir, 'd.jsonl')), false);
  assert.equal(existsSync(path.join(dir, 'd')), false);
  assert.deepEqual(await listSessions([dir]), []);
});

test('liveSessions keeps only live processes and prefers a busy one', async () => {
  const dir = project('processes', {
    [`${process.pid}.json`]: JSON.stringify({ pid: process.pid, sessionId: 'a', status: 'busy' }),
    '999999.json': JSON.stringify({ pid: 999999, sessionId: 'b', status: 'idle' }),
    '1.json': '{ half written',
    'note.txt': 'x',
  });
  const live = await liveSessions(dir);
  assert.deepEqual([...live.keys()], ['a']);
  assert.equal(live.get('a')?.busy, true);
  assert.equal(live.get('a')?.panel, false);
});

test('liveSessions marks a session that one of its processes runs in the Claude Code panel', async () => {
  const dir = project('processes-panel', {
    [`${process.pid}.json`]: JSON.stringify({ pid: process.pid, sessionId: 'p', status: 'busy', entrypoint: 'cli' }),
    [`${process.ppid}.json`]: JSON.stringify({ pid: process.ppid, sessionId: 'p', status: 'idle', entrypoint: 'claude-vscode' }),
  });
  const live = await liveSessions(dir);
  assert.equal(live.get('p')?.panel, true);
  assert.equal(live.get('p')?.busy, true);
});

test('parseSession keeps the entrypoint of the last process that wrote', async () => {
  const dir = project('entry', { 'e.jsonl': jsonl(user('go', { entrypoint: 'cli' }), user('again', { entrypoint: 'claude-vscode' })) });
  const [s] = await listSessions([dir]);
  assert.equal(s.entrypoint, 'claude-vscode');
});

test('midTurn is set while a tool call or a prompt has no answer', async () => {
  const done = { type: 'system', subtype: 'turn_duration' };
  const tool = { type: 'assistant', message: { stop_reason: 'tool_use', content: [{ type: 'tool_use' }] } };
  const end = { type: 'assistant', message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] } };
  const result = { type: 'user', message: { content: [{ type: 'tool_result' }] } };
  const esc = user([{ type: 'text', text: '[Request interrupted by user]' }]);
  const dir = project('turns', {
    'tool.jsonl': jsonl(user('go'), tool),
    'result.jsonl': jsonl(user('go'), tool, result, { type: 'cost-state' }),
    'prompt.jsonl': jsonl(user('go'), end, done, user('next')),
    'ended.jsonl': jsonl(user('go'), tool, result, end, done, { type: 'last-prompt' }),
    'esc.jsonl': jsonl(user('go'), tool, esc),
  });
  const byId = Object.fromEntries((await listSessions([dir])).map((s) => [s.id, s.midTurn]));
  assert.deepEqual(byId, { tool: true, result: true, prompt: true, ended: false, esc: false });
});

test('midTurn ignores an open turn in the head when the tail of a large file has no turn line', async () => {
  const tool = { type: 'assistant', message: { stop_reason: 'tool_use', content: [{ type: 'tool_use' }] } };
  const filler = { type: 'attachment', data: 'x'.repeat(1000) };
  const dir = project('turns-large', { 'big.jsonl': jsonl(user('go'), tool, ...Array(300).fill(filler)) });
  const [s] = await listSessions([dir]);
  assert.equal(s.midTurn, false);
});

test('finished lists sessions that went from busy to waiting, not the ones that exited or just appeared', () => {
  const was = new Map([['a', true], ['b', true], ['c', false], ['gone', true]]);
  const now = new Map([
    ['a', { pid: 1, busy: false }],
    ['b', { pid: 2, busy: true }],
    ['c', { pid: 3, busy: false }],
    ['new', { pid: 4, busy: false }],
  ]);
  assert.deepEqual(finished(was, now), ['a']);
});

import { promises as fs } from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

export interface Session {
  id: string;
  file: string;
  title: string;
  cwd?: string;
  branch?: string;
  version?: string;
  permissionMode?: string;
  mtime: number;
  // The transcript stops in the middle of a turn: a tool call or a prompt that got no answer.
  midTurn?: boolean;
  // Where it last ran: `cli` in a terminal, `claude-vscode` in the Claude Code for VS Code panel.
  entrypoint?: string;
}

export const PANEL_ENTRYPOINT = 'claude-vscode';

// Claude Code re-appends titles near the end of a transcript; the first real prompt sits within ~90 KB of the start.
const HEAD_BYTES = 128 * 1024;
const TAIL_BYTES = 64 * 1024;

export const projectsRoot = (): string => path.join(os.homedir(), '.claude', 'projects');
export const processesRoot = (): string => path.join(os.homedir(), '.claude', 'sessions');

// Claude Code names a project's transcript folder this way.
// shortcut: very long paths that Claude Code shortens with a hash are not matched; add a cwd scan if that bites.
export const encodePath = (p: string): string => p.replace(/[^a-zA-Z0-9]/g, '-');

// VS Code reports the drive as `c:`, the CLI as `C:`, so Windows holds both spellings.
const fold = (s: string): string => (process.platform === 'win32' ? s.toLowerCase() : s);

export async function findProjectDirs(root: string, workspacePath: string): Promise<string[]> {
  const want = fold(encodePath(workspacePath));
  const names = await fs.readdir(root).catch(() => [] as string[]);
  return names.filter((n) => fold(n) === want).map((n) => path.join(root, n));
}

type Line = Record<string, any>;

function* lines(text: string): Generator<Line> {
  for (const raw of text.split('\n')) {
    if (!raw) continue;
    try {
      yield JSON.parse(raw);
    } catch {
      // the read window cut this line
    }
  }
}

const TAG_BLOCK = /<([\w-]+)[^>]*>[\s\S]*?<\/\1>|<[\w-]+\s*\/>/g;

function promptText(o: Line): string | undefined {
  if (o.type !== 'user' || o.isMeta || o.isSidechain || o.isCompactSummary) return undefined;
  const c = o.message?.content;
  const text =
    typeof c === 'string'
      ? c
      : Array.isArray(c)
        ? c
            .filter((p) => p?.type === 'text')
            .map((p) => p.text)
            .join(' ')
        : '';
  const clean = text.replace(TAG_BLOCK, ' ').replace(/\s+/g, ' ').trim();
  if (!clean || clean.startsWith('This session is being continued')) return undefined;
  return clean;
}

// True while a turn is open, false once it ended, undefined for lines that say neither.
function turnOpen(o: Line): boolean | undefined {
  if (o.isSidechain || o.isMeta || o.isCompactSummary) return undefined;
  if (o.type === 'system') return o.subtype === 'turn_duration' ? false : undefined;
  if (o.type === 'assistant') return o.message?.stop_reason === 'tool_use';
  if (o.type !== 'user') return undefined;
  const c = o.message?.content;
  const first = typeof c === 'string' ? c : Array.isArray(c) ? (c[0]?.text ?? '') : '';
  return !first.startsWith('[Request interrupted');
}

async function read(fh: fs.FileHandle, position: number, length: number): Promise<string> {
  const buf = Buffer.alloc(length);
  const { bytesRead } = await fh.read(buf, 0, length, position);
  return buf.toString('utf8', 0, bytesRead);
}

export async function parseSession(file: string, size: number, mtime: number): Promise<Session | undefined> {
  const fh = await fs.open(file, 'r');
  let head: string;
  let tail = '';
  try {
    head = await read(fh, 0, Math.min(HEAD_BYTES, size));
    const tailStart = Math.max(HEAD_BYTES, size - TAIL_BYTES);
    if (tailStart < size) tail = await read(fh, tailStart, size - tailStart);
  } finally {
    await fh.close();
  }

  let customTitle: string | undefined;
  let aiTitle: string | undefined;
  let prompt: string | undefined;
  let cwd: string | undefined;
  let branch: string | undefined;
  let version: string | undefined;
  let permissionMode: string | undefined;
  let entrypoint: string | undefined;
  for (const o of [...lines(head), ...lines(tail)]) {
    if (o.type === 'custom-title' && o.customTitle) customTitle = o.customTitle;
    if (o.type === 'ai-title' && o.aiTitle) aiTitle = o.aiTitle;
    if (o.type === 'permission-mode' && o.permissionMode) permissionMode = o.permissionMode;
    prompt ??= promptText(o);
    cwd ??= o.cwd;
    if (o.gitBranch) branch = o.gitBranch;
    if (o.version) version = o.version;
    if (o.entrypoint) entrypoint = o.entrypoint;
  }
  // Only the end tells: a head-only answer would be a tool call from hours ago. Unknown counts as finished.
  let midTurn = false;
  for (const o of lines(tail || head)) midTurn = turnOpen(o) ?? midTurn;
  const title = customTitle ?? aiTitle ?? prompt?.slice(0, 80);
  if (!title) return undefined;
  return { id: path.basename(file, '.jsonl'), file, title, cwd, branch, version, permissionMode, mtime, midTurn, entrypoint };
}

const cache = new Map<string, { key: string; session?: Session }>();

export async function listSessions(dirs: string[]): Promise<Session[]> {
  const out: Session[] = [];
  for (const dir of dirs) {
    const names = await fs.readdir(dir).catch(() => [] as string[]);
    await Promise.all(
      names
        .filter((n) => n.endsWith('.jsonl'))
        .map(async (n) => {
          const file = path.join(dir, n);
          const st = await fs.stat(file).catch(() => undefined);
          if (!st) return;
          const key = `${st.mtimeMs}:${st.size}`;
          let hit = cache.get(file);
          if (hit?.key !== key) {
            hit = { key, session: await parseSession(file, st.size, st.mtimeMs).catch(() => undefined) };
            cache.set(file, hit);
          }
          if (hit.session) out.push(hit.session);
        }),
    );
  }
  return out.sort((a, b) => b.mtime - a.mtime);
}

export async function deleteSession(s: Session): Promise<void> {
  await fs.rm(s.file, { force: true });
  await fs.rm(s.file.replace(/\.jsonl$/, ''), { recursive: true, force: true });
  cache.delete(s.file);
}

export interface Live {
  pid: number;
  busy: boolean;
  cwd?: string;
  // One of its processes is the Claude Code for VS Code panel.
  panel?: boolean;
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

// Each running Claude Code process keeps `<pid>.json` with its sessionId and busy/idle status; a crash leaves the file behind.
// shortcut: a pid reused after such a crash reads as running; compare `procStart` if that shows up.
export async function liveSessions(root = processesRoot()): Promise<Map<string, Live>> {
  const live = new Map<string, Live>();
  const names = await fs.readdir(root).catch(() => [] as string[]);
  await Promise.all(
    names
      .filter((n) => /^\d+\.json$/.test(n))
      .map(async (n) => {
        try {
          const m = JSON.parse(await fs.readFile(path.join(root, n), 'utf8'));
          if (typeof m.sessionId !== 'string' || typeof m.pid !== 'number' || !alive(m.pid)) return;
          const busy = m.status === 'busy';
          const prev = live.get(m.sessionId);
          const panel = !!prev?.panel || m.entrypoint === PANEL_ENTRYPOINT;
          if (!prev?.busy) live.set(m.sessionId, { pid: m.pid, busy, cwd: m.cwd, panel });
          else prev.panel = panel;
        } catch {
          // being rewritten right now; the next refresh reads it
        }
      }),
  );
  return live;
}

// Sessions that were busy at the last look and now wait for input; one that exited is not "finished".
export const finished = (wasBusy: Map<string, boolean>, live: Map<string, Live>): string[] =>
  [...live].filter(([id, l]) => !l.busy && wasBusy.get(id) === true).map(([id]) => id);

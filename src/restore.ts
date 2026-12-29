export interface Seen {
  id: string;
  cwd: string;
  busy: boolean;
}

export interface Tracked extends Seen {
  lastSeen: number;
  interrupted?: boolean;
}

// A session that stops while VS Code runs was closed on purpose and is forgotten after this grace period.
// One killed with VS Code stays, because the extension stops with it before the grace period ends.
export const GRACE_MS = 15_000;

export function track(prev: Tracked[], seen: Seen[], now: number): Tracked[] {
  const ids = new Set(seen.map((s) => s.id));
  const gone = prev.filter((t) => !ids.has(t.id) && (t.interrupted || now - t.lastSeen < GRACE_MS));
  return [...gone, ...seen.map((s) => ({ ...s, lastSeen: now }))];
}

export const markInterrupted = (prev: Tracked[], liveIds: Set<string>): Tracked[] =>
  prev.map((t) => (liveIds.has(t.id) ? t : { ...t, interrupted: true }));

export const MODE_ARGS: Record<string, string> = {
  bypassPermissions: '--dangerously-skip-permissions',
  plan: '--permission-mode plan',
  acceptEdits: '--permission-mode acceptEdits',
};

// shortcut: `"` in the prompt becomes `'` so one quoting works in PowerShell, cmd and bash; `$` is not escaped.
export function restoreArgs(id: string, mode: string | undefined, busy: boolean, prompt: string): string {
  const text = prompt.trim().replace(/"/g, "'");
  return [`--resume ${id}`, MODE_ARGS[mode ?? ''], busy && text ? `"${text}"` : undefined].filter(Boolean).join(' ');
}

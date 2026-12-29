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

// `orphans` are sessions found cut off mid-turn in their transcript: they cover a run that tracked nothing,
// such as an older version of this extension or a crash before the first sync.
export function markInterrupted(prev: Tracked[], liveIds: Set<string>, orphans: Seen[] = [], now = 0): Tracked[] {
  const known = new Set(prev.map((t) => t.id));
  return [
    ...prev.map((t) => (liveIds.has(t.id) ? t : { ...t, interrupted: true })),
    ...orphans.filter((o) => !known.has(o.id) && !liveIds.has(o.id)).map((o) => ({ ...o, lastSeen: now, interrupted: true })),
  ];
}

export const MODE_ARGS: Record<string, string> = {
  bypassPermissions: '--dangerously-skip-permissions',
  plan: '--permission-mode plan',
  acceptEdits: '--permission-mode acceptEdits',
};

// The continue prompt is not part of it: only the launcher knows which shell has to quote it.
export const restoreArgs = (id: string, mode: string | undefined): string =>
  [`--resume ${id}`, MODE_ARGS[mode ?? '']].filter(Boolean).join(' ');

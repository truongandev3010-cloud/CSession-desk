import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { openExternal } from './external';
import { ShellKind, quote, shellKind } from './shell';
import { isClaude, processName, stopProcess } from './stop';
import { Seen, Tracked, markInterrupted, restoreArgs, track } from './restore';
import {
  Live,
  PANEL_ENTRYPOINT,
  Session,
  deleteSession,
  encodePath,
  findProjectDirs,
  finished,
  listSessions,
  liveSessions,
  processesRoot,
  projectsRoot,
} from './sessions';

const SKIP = '--dangerously-skip-permissions';
const FORK = '--fork-session';

const config = () => vscode.workspace.getConfiguration('claudeSessions');

// Tells the view a new VS Code start from a re-shown view, so its branch filter starts at All once per start.
const LAUNCH = Date.now();

// Terminals this extension opened, by session, so a click brings one back instead of starting a second copy.
const terminals = new Map<string, vscode.Terminal>();

// The id suffix keeps forks apart: their titles share the first characters.
const terminalName = (s: Session) => `${s.title.slice(0, 28)} · ${s.id.slice(0, 4)}`;

const inWorkspace = (cwd?: string) =>
  !!cwd &&
  (vscode.workspace.workspaceFolders ?? []).some(
    (f) => encodePath(f.uri.fsPath).toLowerCase() === encodePath(cwd).toLowerCase(),
  );

type GitApi = { getRepository(uri: vscode.Uri): { state: { HEAD?: { name?: string } } } | null };

// The built-in git extension knows the repository even when the folder is a subfolder of it.
function headBranch(folder: vscode.WorkspaceFolder): string | undefined {
  const git = vscode.extensions.getExtension<{ getAPI(v: 1): GitApi }>('vscode.git');
  return git?.isActive ? git.exports.getAPI(1).getRepository(folder.uri)?.state.HEAD?.name : undefined;
}

const TRACKED = 'claudeSessions.tracked';
const LAST_START = 'claudeSessions.lastStart';
const DAY = 24 * 60 * 60 * 1000;
// Sessions stopped from the list during this run: their transcript ends mid-turn, but nobody wants them back.
const STOPPED = 'claudeSessions.stopped';

// Sessions of the workspace cut off mid-turn since the previous start: what that run stopped without tracking.
async function orphans(state: vscode.Memento, live: Map<string, Live>): Promise<Seen[]> {
  const now = Date.now();
  const since = state.get<number>(LAST_START, now - DAY);
  await state.update(LAST_START, now);
  const stopped = new Set(state.get<string[]>(STOPPED, []));
  await state.update(STOPPED, []);
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '';
  const sessions = await workspaceSessions().catch(() => []);
  return sessions
    .filter((s) => s.midTurn && s.mtime > since && !live.has(s.id) && !stopped.has(s.id))
    .map((s) => ({ id: s.id, cwd: s.cwd ?? folder, busy: true }));
}

class Tracker {
  constructor(private readonly state: vscode.Memento) {}

  get all(): Tracked[] {
    return this.state.get<Tracked[]>(TRACKED, []);
  }

  interrupted(): Tracked[] {
    return this.all.filter((t) => t.interrupted);
  }

  async sync(live: Map<string, Live>): Promise<void> {
    const seen: Seen[] = [...live]
      .filter(([, l]) => inWorkspace(l.cwd))
      .map(([id, l]) => ({ id, cwd: l.cwd as string, busy: l.busy }));
    await this.state.update(TRACKED, track(this.all, seen, Date.now()));
  }

  async startup(live: Map<string, Live>, orphans: Seen[]): Promise<void> {
    await this.state.update(TRACKED, markInterrupted(this.all, new Set(live.keys()), orphans, Date.now()));
  }

  async forget(ids: string[]): Promise<void> {
    await this.state.update(
      TRACKED,
      this.all.filter((t) => !ids.includes(t.id)),
    );
  }

  // A restored session that fails to start is forgotten after the grace period instead of being offered forever.
  async restarted(ids: string[]): Promise<void> {
    const now = Date.now();
    await this.state.update(
      TRACKED,
      this.all.map((t) => (ids.includes(t.id) ? { ...t, interrupted: false, lastSeen: now } : t)),
    );
  }
}

let tracker: Tracker;

async function confirmSkip(): Promise<boolean> {
  if (!config().get<boolean>('confirmSkipPermissions', true)) return true;
  const run = 'Run';
  const always = "Run, don't ask again";
  const pick = await vscode.window.showWarningMessage(
    `Start Claude with ${SKIP}? It will run every tool without asking.`,
    { modal: true },
    run,
    always,
  );
  if (pick === always) await config().update('confirmSkipPermissions', false, vscode.ConfigurationTarget.Global);
  return pick === run || pick === always;
}

const EXTERNAL = 'external';

async function launch(
  cwd: string,
  name: string,
  args: string,
  opts: { confirmed?: boolean; reuse?: boolean; prompt?: string } = {},
): Promise<vscode.Terminal | typeof EXTERNAL | undefined> {
  if (!opts.confirmed && args.includes(SKIP) && !(await confirmSkip())) return undefined;
  const line = (kind: ShellKind) =>
    [config().get<string>('command', 'claude'), args.trim(), opts.prompt && quote(opts.prompt, kind)].filter(Boolean).join(' ');
  if (config().get<string>('terminal', 'editor') === EXTERNAL) {
    if (await openExternal(cwd, name, line)) return EXTERNAL;
    vscode.window.showWarningMessage('No external terminal could be started; opened in VS Code instead.');
  }
  // VS Code revives a closed window's terminal tabs as idle shells; reuse that tab instead of opening a twin.
  const own = new Set(terminals.values());
  const revived = opts.reuse ? vscode.window.terminals.find((t) => t.name === name && !own.has(t)) : undefined;
  const terminal =
    revived ??
    vscode.window.createTerminal({
      name,
      cwd,
      location: vscode.TerminalLocation.Editor,
      iconPath: new vscode.ThemeIcon('sparkle'),
    });
  terminal.show();
  terminal.sendText(line(shellKind(vscode.env.shell)));
  return terminal;
}

async function allowSecondCopy(s: Session): Promise<boolean> {
  const go = 'Open anyway';
  const pick = await vscode.window.showWarningMessage(
    `"${s.title}" is already running elsewhere. A second copy writes to the same transcript.`,
    { modal: true },
    go,
  );
  return pick === go;
}

async function resume(s: Session, extra = '', confirmed = false): Promise<void> {
  const fork = extra.includes(FORK);
  if (!fork && (await liveSessions()).has(s.id)) {
    const own = terminals.get(s.id);
    if (own) {
      own.show();
      return;
    }
    if (!(await allowSecondCopy(s))) return;
  }
  const cwd = s.cwd ?? vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? path.dirname(s.file);
  const name = fork ? s.title.slice(0, 30) : terminalName(s);
  const terminal = await launch(cwd, name, `--resume ${s.id} ${extra}`, { confirmed });
  if (terminal && terminal !== EXTERNAL && !fork) terminals.set(s.id, terminal);
}

async function workspaceSessions(): Promise<Session[]> {
  const folders = vscode.workspace.workspaceFolders ?? [];
  const dirs = await Promise.all(folders.map((f) => findProjectDirs(projectsRoot(), f.uri.fsPath)));
  return listSessions(dirs.flat());
}

// Reopens sessions in the permission mode they last ran in, and sends the continue prompt to those that were mid-task.
async function restore(ids: string[]): Promise<void> {
  const byId = new Map((await workspaceSessions()).map((s) => [s.id, s]));
  const entries = tracker.all.filter((t) => ids.includes(t.id));
  const prompt = config().get<string>('continuePrompt', 'continue').trim();
  await tracker.forget(entries.filter((t) => !byId.has(t.id)).map((t) => t.id));
  const restarted: string[] = [];
  for (const t of entries) {
    const s = byId.get(t.id);
    if (!s) continue;
    if (s.entrypoint === PANEL_ENTRYPOINT && vscode.extensions.getExtension(CLAUDE_EXT)) {
      // The panel types the prompt into its input box instead of sending it; it offers no way to send one.
      await vscode.commands.executeCommand('claude-vscode.editor.open', s.id, t.busy && prompt ? prompt : undefined);
      restarted.push(s.id);
      continue;
    }
    const terminal = await launch(s.cwd ?? t.cwd, terminalName(s), restoreArgs(s.id, s.permissionMode), {
      confirmed: true,
      reuse: true,
      prompt: t.busy && prompt ? prompt : undefined,
    });
    if (!terminal) continue;
    if (terminal !== EXTERNAL) terminals.set(s.id, terminal);
    restarted.push(s.id);
  }
  await tracker.restarted(restarted);
}

async function offerRestore(): Promise<void> {
  const list = tracker.interrupted();
  const mode = config().get<string>('restoreOnStartup', 'ask');
  if (!list.length || mode === 'never') return;
  const ids = list.map((t) => t.id);
  if (mode === 'always') return restore(ids);
  const unfinished = list.filter((t) => t.busy).length;
  const restoreAll = 'Restore all';
  const dismiss = 'Dismiss';
  const pick = await vscode.window.showInformationMessage(
    `${list.length} Claude session(s) stopped when VS Code closed${unfinished ? `, ${unfinished} in the middle of a task` : ''}. ` +
      'Restore reopens each where it last ran: a terminal in its last permission mode, with the continue prompt sent to ' +
      'unfinished ones, or the Claude Code panel, with the prompt typed in for you to send.',
    restoreAll,
    dismiss,
  );
  if (pick === restoreAll) await restore(ids);
  else if (pick === dismiss) await tracker.forget(ids);
}

let wasBusy = new Map<string, boolean>();

// Status bar counts, and a notification when a session of this workspace finishes its turn.
async function announce(live: Map<string, Live>, bar: vscode.StatusBarItem): Promise<void> {
  const mine = new Map([...live].filter(([, l]) => inWorkspace(l.cwd)));
  const done = finished(wasBusy, mine);
  wasBusy = new Map([...mine].map(([id, l]) => [id, l.busy]));

  const busy = [...mine.values()].filter((l) => l.busy).length;
  bar.text = `$(${busy ? 'loading~spin' : 'sparkle'}) ${busy} working · ${mine.size - busy} waiting`;
  if (mine.size) bar.show();
  else bar.hide();

  if (!done.length || !config().get<boolean>('notifyOnFinish', true)) return;
  const byId = new Map((await workspaceSessions()).map((s) => [s.id, s]));
  for (const id of done) {
    const own = terminals.get(id);
    if (own && vscode.window.state.focused && vscode.window.activeTerminal === own) continue;
    const open = 'Open';
    void vscode.window
      .showInformationMessage(`Claude is waiting for you: ${byId.get(id)?.title ?? id.slice(0, 8)}`, ...(own ? [open] : []))
      .then((pick) => pick === open && own?.show());
  }
}

async function resumeWith(s: Session): Promise<void> {
  const presets = config().get<{ label: string; args: string }[]>('presets', []);
  if (!presets.length) {
    await vscode.commands.executeCommand('workbench.action.openSettings', 'claudeSessions.presets');
    return;
  }
  const pick = await vscode.window.showQuickPick(
    presets.map((p) => ({ label: p.label, description: p.args, args: p.args })),
    { placeHolder: 'Resume with…' },
  );
  if (pick) await resume(s, pick.args);
}

const NEW_MODES = [
  { label: '$(add) New session', args: '' },
  { label: '$(zap) New session, skip permissions', args: SKIP },
  { label: '$(checklist) New session in plan mode', args: '--permission-mode plan' },
];

async function pickNew(folder?: vscode.WorkspaceFolder): Promise<void> {
  const pick = await vscode.window.showQuickPick(NEW_MODES, { placeHolder: 'Start Claude' });
  if (pick) await newSession(pick.args, folder);
}

async function newSession(args: string, folder?: vscode.WorkspaceFolder): Promise<void> {
  const folders = vscode.workspace.workspaceFolders ?? [];
  const target = folder ?? (folders.length > 1 ? await vscode.window.showWorkspaceFolderPick() : folders[0]);
  if (target) await launch(target.uri.fsPath, `Claude: ${target.name}`, args);
}

const CLAUDE_EXT = 'anthropic.claude-code';

// The command the Claude Code extension's own session list runs on a click; its first argument is the session id.
async function openInPanel(s: Session): Promise<void> {
  if (!vscode.extensions.getExtension(CLAUDE_EXT)) {
    vscode.window.showWarningMessage('Install the Claude Code for VS Code extension (anthropic.claude-code) first.');
    return;
  }
  const live = (await liveSessions()).get(s.id);
  // Already in a panel: the command just brings that tab forward.
  if (live && !live.panel && !(await allowSecondCopy(s))) return;
  await vscode.commands.executeCommand('claude-vscode.editor.open', s.id);
}

let workspaceState: vscode.Memento;

async function stop(s: Session): Promise<void> {
  const live = (await liveSessions()).get(s.id);
  if (!live) return;
  if (!isClaude(await processName(live.pid))) {
    vscode.window.showWarningMessage(`Process ${live.pid} is not Claude any more; "${s.title}" is not running.`);
    return;
  }
  const go = 'Stop';
  const pick = await vscode.window.showWarningMessage(
    `Stop "${s.title}"?`,
    {
      modal: true,
      detail: `${live.busy ? 'It is in the middle of a task, which stops where it is. ' : ''}You can resume the session later.`,
    },
    go,
  );
  if (pick !== go) return;
  try {
    await stopProcess(live.pid);
  } catch (e) {
    vscode.window.showErrorMessage(`Could not stop "${s.title}": ${e instanceof Error ? e.message : String(e)}`);
    return;
  }
  await workspaceState.update(STOPPED, [...workspaceState.get<string[]>(STOPPED, []), s.id]);
  await tracker.forget([s.id]);
  // A killed process leaves its marker behind, so no watcher fires; the status bar and the list need a sync.
  await vscode.commands.executeCommand('claudeSessions.refresh');
}

const ACTIONS: Record<string, (s: Session) => unknown> = {
  resume: (s) => resume(s),
  resumeSkip: (s) => resume(s, SKIP),
  resumePlan: (s) => resume(s, '--permission-mode plan'),
  fork: (s) => resume(s, FORK),
  resumeWith,
  openInPanel,
  stop,
  copyId: async (s) => {
    await vscode.env.clipboard.writeText(s.id);
    vscode.window.setStatusBarMessage('Claude session ID copied', 2000);
  },
  openTranscript: (s) => vscode.window.showTextDocument(vscode.Uri.file(s.file)),
};

class SessionsView implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private byId = new Map<string, Session>();

  constructor(private readonly media: vscode.Uri) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true, localResourceRoots: [this.media] };
    view.webview.html = this.html(view.webview);
    view.webview.onDidReceiveMessage((m) => this.onMessage(m));
    view.onDidChangeVisibility(() => this.refresh());
  }

  async refresh(): Promise<void> {
    if (!this.view?.visible || !tracker) return;
    try {
      await this.load(this.view);
    } catch (e) {
      void this.view.webview.postMessage({ type: 'error', message: e instanceof Error ? e.message : String(e) });
    }
  }

  private async load(view: vscode.WebviewView): Promise<void> {
    const folders = vscode.workspace.workspaceFolders ?? [];
    const live = await liveSessions();
    const interrupted = new Map(tracker.interrupted().map((t) => [t.id, t.busy ? 'busy' : 'idle']));
    const rank = (s: { running?: string; interrupted?: string }) => (s.running ? 2 : s.interrupted ? 1 : 0);
    const groups = await Promise.all(
      folders.map(async (f) => {
        const head = headBranch(f);
        const sessions = (await listSessions(await findProjectDirs(projectsRoot(), f.uri.fsPath)))
          .map((s) => {
            const running = live.has(s.id) ? (live.get(s.id)?.busy ? 'busy' : 'idle') : undefined;
            return {
              ...s,
              running,
              interrupted: running ? undefined : interrupted.get(s.id),
              attached: !!running && adopt(s),
              inPanel: s.entrypoint === PANEL_ENTRYPOINT,
              offBranch: head && s.branch && s.branch !== head ? head : undefined,
            };
          })
          .sort((a, b) => rank(b) - rank(a));
        return { name: f.name, index: f.index, head, sessions };
      }),
    );
    this.byId = new Map(groups.flatMap((g) => g.sessions).map((s) => [s.id, s]));
    void view.webview.postMessage({
      type: 'state',
      groups,
      claudeExt: !!vscode.extensions.getExtension(CLAUDE_EXT),
      launch: LAUNCH,
    });
  }

  private async onMessage(m: { type: string; id?: string; ids?: string[]; action?: string; folder?: number }) {
    if (m.type === 'ready' || m.type === 'refresh') return this.refresh();
    if (m.type === 'settings') return vscode.commands.executeCommand('workbench.action.openSettings', 'claudeSessions');
    if (m.type === 'new') {
      return pickNew(m.folder === undefined ? undefined : vscode.workspace.workspaceFolders?.[m.folder]);
    }
    if (m.type === 'delete') return this.deleteMany(m.ids ?? []);
    if (m.type === 'restore' && m.id) return this.after(restore([m.id]));
    if (m.type === 'restoreAll') return this.after(restore(tracker.interrupted().map((t) => t.id)));
    if (m.type === 'dismissInterrupted') return this.after(tracker.forget(tracker.interrupted().map((t) => t.id)));
    if (m.type === 'bulk') {
      const skip = m.action === 'resumeSkip';
      // One confirmation for the batch instead of one dialog per session.
      if (skip && !(await confirmSkip())) return;
      const run = skip ? (s: Session) => resume(s, SKIP, true) : ACTIONS[m.action ?? ''];
      for (const id of m.ids ?? []) {
        const s = this.byId.get(id);
        if (run && s) await run(s);
      }
      return;
    }
    const s = m.id ? this.byId.get(m.id) : undefined;
    if (s) await ACTIONS[m.type]?.(s);
  }

  private async deleteMany(ids: string[]): Promise<void> {
    const picked = ids.map((id) => this.byId.get(id)).filter((s): s is Session => !!s);
    const live = await liveSessions();
    const targets = picked.filter((s) => !live.has(s.id));
    if (!targets.length) {
      if (picked.length) await vscode.window.showWarningMessage('Running sessions cannot be deleted. Close them first.');
      return;
    }
    const kept = picked.length - targets.length;
    const del = 'Delete';
    const pick = await vscode.window.showWarningMessage(
      targets.length === 1 ? `Delete "${targets[0].title}"?` : `Delete ${targets.length} sessions?`,
      {
        modal: true,
        detail: `Their transcripts and tool results are removed for good.${kept ? ` ${kept} running session(s) are kept.` : ''}`,
      },
      del,
    );
    if (pick !== del) return;
    await Promise.all(targets.map(deleteSession));
    await tracker.forget(targets.map((s) => s.id));
    await this.refresh();
  }

  private async after(work: Promise<void>): Promise<void> {
    await work;
    await this.refresh();
  }

  private html(webview: vscode.Webview): string {
    const nonce = randomUUID().replace(/-/g, '');
    const uri = (file: string) => webview.asWebviewUri(vscode.Uri.joinPath(this.media, file)).toString();
    return readFileSync(path.join(this.media.fsPath, 'view.html'), 'utf8')
      .replace(/\{\{csp\}\}/g, webview.cspSource)
      .replace(/\{\{nonce\}\}/g, nonce)
      .replace('{{css}}', uri('view.css'))
      .replace('{{js}}', uri('view.js'));
  }
}

// After a window reload the terminals survive but this map does not; find them again by name.
function adopt(s: Session): boolean {
  if (terminals.has(s.id)) return true;
  const found = vscode.window.terminals.find((t) => t.name === terminalName(s));
  if (found) terminals.set(s.id, found);
  return !!found;
}

export function activate(context: vscode.ExtensionContext): void {
  const provider = new SessionsView(vscode.Uri.joinPath(context.extensionUri, 'media'));
  tracker = new Tracker(context.workspaceState);
  workspaceState = context.workspaceState;

  const bar = vscode.window.createStatusBarItem('claudeSessions.status', vscode.StatusBarAlignment.Left, 50);
  bar.name = 'CSession-desk';
  bar.tooltip = 'Claude sessions of this workspace. Click to open CSession-desk.';
  bar.command = 'workbench.view.extension.claudeSessions';

  // Mark what VS Code's last exit killed before any sync runs, or the grace period would drop those sessions first.
  const started = (async () => {
    const live = await liveSessions();
    await tracker.startup(live, await orphans(context.workspaceState, live));
  })();
  // The 30 s clock also picks up a branch checkout for the off-branch warning.
  const sync = async () => {
    await started;
    const live = await liveSessions();
    await tracker.sync(live);
    await announce(live, bar);
    await watchProjects();
    await provider.refresh();
  };

  // Throttle, not debounce: a running session writes many times a second and would postpone a debounce forever.
  let pending: NodeJS.Timeout | undefined;
  const refreshSoon = () => {
    pending ??= setTimeout(() => {
      pending = undefined;
      void sync();
    }, 1000);
  };
  const watch = (root: string, glob: string) => {
    const w = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(root), glob));
    w.onDidCreate(refreshSoon);
    w.onDidChange(refreshSoon);
    w.onDidDelete(refreshSoon);
    return w;
  };
  // Only this workspace's project folders, not all of ~/.claude/projects: a recursive watch there can exhaust
  // Linux's inotify watches. A first session in a new folder starts a process, whose marker triggers a sync.
  let projectWatchers: vscode.Disposable[] = [];
  let watched = '';
  const watchProjects = async () => {
    const folders = vscode.workspace.workspaceFolders ?? [];
    const dirs = (await Promise.all(folders.map((f) => findProjectDirs(projectsRoot(), f.uri.fsPath)))).flat();
    if (dirs.join('|') === watched) return;
    watched = dirs.join('|');
    for (const w of projectWatchers) w.dispose();
    projectWatchers = dirs.map((d) => watch(d, '*.jsonl'));
  };

  // Keeps "5m ago", the running marker and the tracked sessions current while nothing is written.
  const clock = setInterval(() => void sync(), 30_000);

  void started.then(async () => {
    await sync();
    await offerRestore();
    await provider.refresh();
  });

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('claudeSessions.list', provider),
    vscode.commands.registerCommand('claudeSessions.refresh', sync),
    vscode.commands.registerCommand('claudeSessions.new', () => pickNew()),
    vscode.commands.registerCommand('claudeSessions.newSkip', () => newSession(SKIP)),
    vscode.commands.registerCommand('claudeSessions.restore', async () => {
      const ids = tracker.interrupted().map((t) => t.id);
      if (!ids.length) {
        vscode.window.showInformationMessage('No interrupted Claude session to restore.');
        return;
      }
      await restore(ids);
      await provider.refresh();
    }),
    watch(processesRoot(), '*.json'),
    vscode.window.onDidCloseTerminal((t) => {
      for (const [id, own] of terminals) if (own === t) terminals.delete(id);
      refreshSoon();
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => provider.refresh()),
    bar,
    { dispose: () => clearInterval(clock) },
    { dispose: () => projectWatchers.forEach((w) => w.dispose()) },
  );
}

export function deactivate(): void {}

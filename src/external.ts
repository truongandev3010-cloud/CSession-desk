import { spawn } from 'node:child_process';
import { ShellKind, quote, shellKind } from './shell';

type Candidate = { exe: string; args: string[]; waitForExit?: boolean };

const strip = (s: string) => s.replace(/["&|<>^;%]/g, '');
// `"C:\"` would escape its own closing quote.
const dir = (cwd: string) => `"${cwd.replace(/\\$/, '\\.')}"`;

// Windows Terminal splits its command line at `;`. Every session opens as a tab of one window named csession.
export const wtArgs = (cwd: string, title: string, cmdline: string) =>
  ['-w', 'csession', 'new-tab', '-d', dir(cwd), '--title', `"${strip(title)}"`, 'cmd', '/k', cmdline.replace(/;/g, '\\;')];

export const startArgs = (cwd: string, title: string, cmdline: string) =>
  ['/c', 'start', `"${strip(title)}"`, '/D', dir(cwd), 'cmd', '/k', cmdline];

const appleString = (s: string) => `"${s.replace(/[\\"]/g, '\\$&')}"`;

export function candidates(
  platform: NodeJS.Platform,
  cwd: string,
  title: string,
  line: (kind: ShellKind) => string,
  shell = process.env.SHELL || '/bin/sh',
): Candidate[] {
  if (platform === 'win32') {
    const cmdline = line('cmd');
    return [
      { exe: 'wt.exe', args: wtArgs(cwd, title, cmdline) },
      { exe: 'cmd.exe', args: startArgs(cwd, title, cmdline) },
    ];
  }
  const kind = shellKind(shell, platform);
  const script = `cd ${quote(cwd, kind)} && ${line(kind)}`;
  if (platform === 'darwin') {
    // Terminal runs the user's login shell. The first run asks for permission to control Terminal; a refusal exits 1.
    const tell = `tell application "Terminal" to do script ${appleString(script)}`;
    return [{ exe: 'osascript', args: ['-e', tell, '-e', 'tell application "Terminal" to activate'], waitForExit: true }];
  }
  // Keeps the window open as a shell once Claude exits, like `cmd /k` does.
  const run = [shell, '-l', '-c', `${script}; exec ${shell}`];
  return [
    { exe: 'gnome-terminal', args: ['--', ...run] },
    { exe: 'konsole', args: ['-e', ...run] },
    { exe: 'xfce4-terminal', args: ['-x', ...run] },
    { exe: 'xterm', args: ['-e', ...run] },
  ];
}

// Opens a terminal outside VS Code, so the session outlives the window. Resolves false when none could start.
export function openExternal(cwd: string, title: string, line: (kind: ShellKind) => string): Promise<boolean> {
  const list = candidates(process.platform, cwd, title, line);
  return new Promise((resolve) => {
    const next = (i: number) => {
      const c = list[i];
      if (!c) return resolve(false);
      const p = spawn(c.exe, c.args, { detached: true, stdio: 'ignore', windowsVerbatimArguments: true });
      p.once('error', () => next(i + 1));
      if (c.waitForExit) p.once('exit', (code) => (code === 0 ? resolve(true) : next(i + 1)));
      else
        p.once('spawn', () => {
          p.unref();
          resolve(true);
        });
    };
    next(0);
  });
}

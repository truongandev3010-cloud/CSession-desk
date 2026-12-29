import { spawn } from 'node:child_process';

const strip = (s: string) => s.replace(/["&|<>^;%]/g, '');
// `"C:\"` would escape its own closing quote.
const dir = (cwd: string) => `"${cwd.replace(/\\$/, '\\.')}"`;

// Windows Terminal splits its command line at `;`. Every session opens as a tab of one window named csession.
export const wtArgs = (cwd: string, title: string, cmdline: string) =>
  ['-w', 'csession', 'new-tab', '-d', dir(cwd), '--title', `"${strip(title)}"`, 'cmd', '/k', cmdline.replace(/;/g, '\\;')];

export const startArgs = (cwd: string, title: string, cmdline: string) =>
  ['/c', 'start', `"${strip(title)}"`, '/D', dir(cwd), 'cmd', '/k', cmdline];

// Opens a terminal outside VS Code, so the session outlives the window. False where that is not supported.
// shortcut: Windows only (Windows Terminal, else a cmd window); add macOS Terminal and Linux when someone asks.
export function openExternal(cwd: string, title: string, cmdline: string): boolean {
  if (process.platform !== 'win32') return false;
  const run = (exe: string, args: string[]) =>
    spawn(exe, args, { detached: true, stdio: 'ignore', windowsVerbatimArguments: true });
  const wt = run('wt.exe', wtArgs(cwd, title, cmdline));
  wt.on('error', () => run('cmd.exe', startArgs(cwd, title, cmdline)).unref());
  wt.unref();
  return true;
}

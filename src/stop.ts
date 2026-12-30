import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

// The executable behind a pid, or undefined when no process has it.
export async function processName(pid: number): Promise<string | undefined> {
  try {
    if (process.platform === 'win32') {
      const { stdout } = await run('tasklist', ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'], { windowsHide: true });
      return /^"([^"]+)"/.exec(stdout.trim())?.[1];
    }
    const { stdout } = await run('ps', ['-p', String(pid), '-o', 'comm=']);
    return stdout.trim() || undefined;
  } catch {
    return undefined;
  }
}

// A marker left by a crash can name a pid that the system has since given to another program.
export const isClaude = (name: string | undefined) => !!name && /claude|node|bun/i.test(name);

// Windows has no signal another process can catch, so the tree goes at once, tool and MCP children included.
export async function stopProcess(pid: number): Promise<void> {
  if (process.platform === 'win32') await run('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true });
  else process.kill(pid, 'SIGTERM');
}

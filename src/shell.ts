export type ShellKind = 'posix' | 'fish' | 'powershell' | 'cmd';

export function shellKind(shell: string | undefined, platform = process.platform): ShellKind {
  const name = (shell ?? '').split(/[\\/]/).pop()?.toLowerCase() ?? '';
  if (!name) return platform === 'win32' ? 'powershell' : 'posix';
  if (/^(pwsh|powershell)/.test(name)) return 'powershell';
  if (/^cmd(\.exe)?$/.test(name)) return 'cmd';
  if (/^fish/.test(name)) return 'fish';
  return 'posix';
}

// One argument that the shell passes through untouched: no variable, history or command expansion.
// shortcut: `"` becomes `'` for PowerShell 5.1's native-argument bug and for cmd; cmd still expands %NAME%.
export function quote(s: string, kind: ShellKind): string {
  if (kind === 'powershell') return `'${s.replace(/"/g, "'").replace(/['‘’‚‛]/g, '$&$&')}'`;
  if (kind === 'cmd') return `"${s.replace(/"/g, "'")}"`;
  if (kind === 'fish') return `'${s.replace(/[\\']/g, '\\$&')}'`;
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

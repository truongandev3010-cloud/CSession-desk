# CSession-desk

Lists the Claude Code sessions of each open workspace folder (read from `~/.claude/projects`) and reopens one in an
editor terminal tab: resume, resume with `--dangerously-skip-permissions`, resume in plan mode, fork, or any preset.
A session counts as running while a live Claude Code process lists it in `~/.claude/sessions/<pid>.json`.

The branch picker next to the search box shows all sessions, those of the branch each folder has checked out
(it follows a checkout), or those of one branch; clicking a branch chip on a card picks that branch. A session's
branch is the last one its transcript records.

**Stop** on a running card ends that session's Claude process, wherever it runs, after a confirmation (on Windows
with its child processes). It first checks that the pid still belongs to Claude, and a session stopped this way is
not offered for restore.

With the Claude Code for VS Code extension installed, the orange ✳ on a card opens that session in its graphical
panel instead of a terminal.

The status bar counts the workspace's running sessions (`2 working · 3 waiting`). When a session finishes its turn
and waits for input, a notification says so, unless you are looking at its terminal. A card whose session ran on
another git branch than the workspace is on now shows its branch in amber.

## Install

1. Download `csession-desk-<version>.vsix` from the
   [latest release](https://github.com/truongandev3010-cloud/CSession-desk/releases/latest).
2. In VS Code, run **Extensions: Install from VSIX…** (`Ctrl+Shift+P`) and pick the file, or run
   `code --install-extension csession-desk-<version>.vsix`.
3. Open **CSession-desk** from the Activity Bar.

It needs the Claude Code CLI (`claude`) on the `PATH`. To update, install the newer `.vsix` the same way.

## Settings

- `claudeSessions.command`: the CLI to run (default `claude`).
- `claudeSessions.presets`: extra `{ "label", "args" }` entries for **Resume with…**.
- `claudeSessions.confirmSkipPermissions`: ask before a skip-permissions run (default `true`).
- `claudeSessions.restoreOnStartup`: `ask` (default), `always` or `never`; see below.
- `claudeSessions.continuePrompt`: sent to a restored session that was mid-task (default `continue`; empty to only reopen).
- `claudeSessions.terminal`: `editor` (default) or `external`. `external` opens each session outside VS Code, so it
  keeps running when VS Code closes: a tab of one Windows Terminal window (or a cmd window) on Windows, Terminal.app
  on macOS (it asks once for permission to control Terminal), and the first of gnome-terminal, konsole,
  xfce4-terminal or xterm on Linux. The list still shows these sessions as running, but **Open** cannot bring their
  window forward.
- `claudeSessions.notifyOnFinish`: notify when a session waits for input (default `true`).

## Sessions stopped by a VS Code exit

Closing VS Code kills the Claude processes in its terminals. The extension remembers which sessions of the workspace
were running, and whether each was in the middle of a task. On the next start it offers **Restore all**: each session
reopens in the permission mode it last ran in, and the unfinished ones receive the continue prompt. The list marks
them **Interrupted** until you restore or dismiss them. A session you exit or close yourself while VS Code runs is
not offered. A session that last ran in the Claude Code for VS Code panel (its transcript says so) reopens in that
panel instead; the panel only types the continue prompt into its input box, so press Enter to send it. With
`claudeSessions.terminal` set to `external`, VS Code closing does not stop the sessions at all.

A session that nothing tracked, because the window ran an older version of the extension or crashed before it
looked, is still offered when its transcript stops in the middle of a turn (a tool call or a prompt with no answer)
and it was written after the previous start. A session you stopped yourself mid-turn with `Ctrl+C` is offered too;
**Dismiss** removes it.

An update of the extension takes effect after **Developer: Reload Window**; until then the window runs the old one.

## Build

```
npm install
npm test          # compile, then node --test
npm run package   # csession-desk-<version>.vsix
code --install-extension csession-desk-<version>.vsix
```

## Release

Bump `version` in `package.json`, commit, then push a matching tag, for example
`git tag v0.4.1 && git push origin v0.4.1`. The Release workflow tests, packages and attaches the `.vsix` to a
GitHub release.

The transcript format is internal to Claude Code and can change with a new version; a line the parser does not
understand is skipped, and a session without a title falls back to its first prompt.

An unofficial tool; it is not made or endorsed by Anthropic.

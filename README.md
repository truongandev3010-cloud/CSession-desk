# CSession-desk

Lists the Claude Code sessions of each open workspace folder (read from `~/.claude/projects`) and reopens one in an
editor terminal tab: resume, resume with `--dangerously-skip-permissions`, resume in plan mode, fork, or any preset.
A session counts as running while a live Claude Code process lists it in `~/.claude/sessions/<pid>.json`.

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

## Sessions stopped by a VS Code exit

Closing VS Code kills the Claude processes in its terminals. The extension remembers which sessions of the workspace
were running, and whether each was in the middle of a task. On the next start it offers **Restore all**: each session
reopens in the permission mode it last ran in, and the unfinished ones receive the continue prompt. The list marks
them **Interrupted** until you restore or dismiss them. A session you exit or close yourself while VS Code runs is
not offered.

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

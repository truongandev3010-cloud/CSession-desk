# Claude Session Desk

Lists the Claude Code sessions of each open workspace folder (read from `~/.claude/projects`) and reopens one in an
editor terminal tab: resume, resume with `--dangerously-skip-permissions`, resume in plan mode, fork, or any preset.
A session counts as running while a live Claude Code process lists it in `~/.claude/sessions/<pid>.json`.

## Install

1. Download `claude-session-desk-<version>.vsix` from the
   [latest release](https://github.com/truongandev3010-cloud/claude-session-desk/releases/latest).
2. In VS Code, run **Extensions: Install from VSIX…** (`Ctrl+Shift+P`) and pick the file, or run
   `code --install-extension claude-session-desk-<version>.vsix`.
3. Open **Claude Session Desk** from the Activity Bar.

It needs the Claude Code CLI (`claude`) on the `PATH`. To update, install the newer `.vsix` the same way.

## Settings

- `claudeSessions.command`: the CLI to run (default `claude`).
- `claudeSessions.presets`: extra `{ "label", "args" }` entries for **Resume with…**.
- `claudeSessions.confirmSkipPermissions`: ask before a skip-permissions run (default `true`).

## Build

```
npm install
npm test          # compile, then node --test
npm run package   # claude-session-desk-<version>.vsix
code --install-extension claude-session-desk-<version>.vsix
```

## Release

Bump `version` in `package.json`, commit, then push a matching tag, for example
`git tag v0.4.1 && git push origin v0.4.1`. The Release workflow tests, packages and attaches the `.vsix` to a
GitHub release.

The transcript format is internal to Claude Code and can change with a new version; a line the parser does not
understand is skipped, and a session without a title falls back to its first prompt.

An unofficial tool; it is not made or endorsed by Anthropic.

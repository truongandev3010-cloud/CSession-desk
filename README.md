# Claude Session Desk

Lists the Claude Code sessions of each open workspace folder (read from `~/.claude/projects`) and reopens one in an
editor terminal tab: resume, resume with `--dangerously-skip-permissions`, resume in plan mode, fork, or any preset.
A session counts as running while a live Claude Code process lists it in `~/.claude/sessions/<pid>.json`.

## Settings

- `claudeSessions.command`: the CLI to run (default `claude`).
- `claudeSessions.presets`: extra `{ "label", "args" }` entries for **Resume with…**.
- `claudeSessions.confirmSkipPermissions`: ask before a skip-permissions run (default `true`).

## Build

```
npm install
npm test          # compile, then node --test
npm run package   # claude-session-desk-<version>.vsix
code --install-extension claude-session-desk-0.4.0.vsix
```

The transcript format is internal to Claude Code and can change with a new version; a line the parser does not
understand is skipped, and a session without a title falls back to its first prompt.

An unofficial tool; it is not made or endorsed by Anthropic.

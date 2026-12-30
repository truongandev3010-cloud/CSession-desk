# CSession-desk

**See every Claude Code session of the folder you have open, and pick one up again in one click.**

CSession-desk is a VS Code side bar that lists the [Claude Code](https://github.com/anthropics/claude-code)
sessions of your workspace: which ones are working right now, which are waiting for you, and which stopped when VS
Code closed. Resume any of them, with or without permission prompts, in plan mode, as a fork, or in the Claude Code
panel.

<p align="center"><img src="docs/images/overview.png" alt="The CSession-desk side bar with a running session, a background session, an interrupted session and two older ones" width="470"></p>

> An unofficial tool. It is not made or endorsed by Anthropic.

## Contents

- [What it does](#what-it-does)
- [Install](#install)
- [Getting started](#getting-started)
- [Reading a card](#reading-a-card)
- [Actions](#actions)
- [Finding a session](#finding-a-session)
- [Working on many sessions at once](#working-on-many-sessions-at-once)
- [When VS Code closes with sessions running](#when-vs-code-closes-with-sessions-running)
- [Status bar and notifications](#status-bar-and-notifications)
- [Settings](#settings)
- [Windows, macOS and Linux](#windows-macos-and-linux)
- [How it works and privacy](#how-it-works-and-privacy)
- [Limits](#limits)
- [Build and release](#build-and-release)

## What it does

- **Lists the sessions of each workspace folder**, newest first, with their title, git branch, permission mode and
  age. Running sessions come first.
- **Shows what runs right now**: *Working*, *Waiting for input*, or *Interrupted*, wherever the session runs: a
  VS Code terminal, another terminal, or the Claude Code panel.
- **Resumes in one click**: Skip (no permission prompts), Resume, Plan, Fork, or a preset of your own. A session
  opens in an editor tab, so it sits next to your code.
- **Brings sessions back after VS Code closes**, each where it last ran and in its last permission mode, and sends
  `continue` to the ones that were mid-task.
- **Stops** a session that runs somewhere you forgot.
- **Opens a session in the Claude Code for VS Code panel**, with its full history.
- **Filters** by title and by git branch, and acts on many sessions at once.
- Counts running sessions in the **status bar** and **notifies you** when one finishes its turn.

## Install

1. Download `csession-desk-<version>.vsix` from the
   [latest release](https://github.com/truongandev3010-cloud/CSession-desk/releases/latest).
2. In VS Code, open the Command Palette (`Ctrl+Shift+P`, or `Cmd+Shift+P` on macOS), run
   **Extensions: Install from VSIX…** and pick the file. From a terminal, the same is
   `code --install-extension csession-desk-<version>.vsix`.
3. Run **Developer: Reload Window**.

You need the Claude Code CLI (`claude`) on your `PATH`. The panel button also needs the
[Claude Code for VS Code](https://marketplace.visualstudio.com/items?itemName=anthropic.claude-code) extension.

To update, install the newer `.vsix` the same way, then **reload the window**. Until you reload, VS Code keeps
running the version it started with.

## Getting started

1. Open a folder you have used Claude Code in.
2. Click the **CSession-desk** icon in the Activity Bar. The list shows every session Claude Code saved for that
   folder.
3. Click **Skip** on a card to continue that session without permission prompts, or **Resume** to continue it with
   them. It opens in an editor tab.
4. Click **+** at the top to start a new session.

## Reading a card

<p align="center"><img src="docs/images/branch-filter.png" alt="Cards in the running, waiting and interrupted states, filtered to the current branch" width="470"></p>

Each card shows the session's title, then one status:

| Status | Meaning |
| --- | --- |
| **Working** (green, pulsing) | Claude is busy on a turn right now. |
| **Waiting for input** (green) | The session runs and waits for your next message. |
| **Interrupted mid-task** (amber) | It stopped when VS Code closed while Claude was still working. |
| **Interrupted** (amber) | It stopped when VS Code closed while it waited for you. |
| `5h ago` | It is not running; that is when it last changed. |

After the status come the **git branch** the session last ran on and its **permission mode** (Skip permissions,
Plan mode, Accept edits). The branch turns **amber with a warning sign** when it differs from the branch your
workspace has checked out, so you do not resume work on the wrong branch by accident.

Hover a card for its session ID, Claude Code version and last update.

## Actions

The buttons change with the session's state.

| Session | Buttons |
| --- | --- |
| Not running | **Skip** · Resume · Plan · Fork |
| Running in a terminal this extension opened | **Open** · Fork · Stop |
| Running somewhere else | **Stop** · Skip · Resume · Fork |
| Interrupted | **Restore** · Skip · Plan · Fork |

| Button | What it does |
| --- | --- |
| **Skip** (red) | Resumes with `--dangerously-skip-permissions`: Claude runs every tool without asking. The first time, VS Code asks you to confirm and offers *Run, don't ask again*. |
| **Resume** | `claude --resume <id>`, with the usual permission prompts. |
| **Plan** | Resumes in plan mode: Claude plans and does not change files. |
| **Fork** | Resumes as a new session that starts from this one's history (`--fork-session`); the original stays as it was. |
| **Open** (green) | Brings forward the terminal tab the session runs in. |
| **Stop** | Ends the session's Claude process after a confirmation. You can resume it later. |
| **Restore** (amber) | Reopens an interrupted session where it last ran; see [below](#when-vs-code-closes-with-sessions-running). |
| **✳** (orange) | Opens the session in the Claude Code for VS Code panel, with its full history. |
| **⋯** | More: resume with a preset, copy the session ID, open the raw transcript, delete. |

<p align="center"><img src="docs/images/card-menu.png" alt="The more-actions menu of a card" width="470"></p>

Resuming a session that already runs elsewhere asks first, because two copies would write to the same transcript.
**Delete** removes the transcript for good and refuses running sessions.

## Finding a session

- **Search** (`Ctrl+K` / `Cmd+K`) filters by title.
- **Branch picker**, next to the search box:
  - **All branches**: every session. The list starts here each time VS Code starts.
  - **Current branch · `<name>`**: only the sessions of the branch each folder has checked out. It follows a
    `git checkout`, so if you keep one project per branch, the list switches with the project.
  - **One branch**, with its number of sessions.
- **Click a branch chip** on a card to show only that branch.

## Working on many sessions at once

<p align="center"><img src="docs/images/bulk-select.png" alt="Two sessions selected, with the bulk Skip, Resume, Plan, Fork and Delete buttons enabled" width="470"></p>

Tick the checkboxes, or **Select all**, then use the bar at the top: Skip, Resume, Plan, Fork or Delete. Bulk
actions only touch the sessions the filters show, so a hidden session is never deleted by surprise. **Skip** asks
for confirmation once for the whole batch. `Esc` clears the selection.

## When VS Code closes with sessions running

Closing VS Code ends the Claude processes in its terminals. CSession-desk keeps track of which sessions were running
and whether each was mid-task, so on the next start it shows a notification and a banner with **Restore all**
(as in the first screenshot):

- A session that last ran **in a terminal** reopens in one, in the permission mode it last used. If it was
  mid-task, the extension also sends `continue` so Claude picks up where it stopped.
- A session that last ran **in the Claude Code panel** reopens in the panel. The panel does not let another
  extension send a message, so `continue` is typed into its input box; press **Enter**.
- **Dismiss** forgets them. A session you exited or stopped yourself is not offered.

Even when nothing was tracked, for instance after a crash or when the window ran an older version of the
extension, a session whose transcript stops in the middle of a turn is offered too.

To avoid the problem altogether, set `claudeSessions.terminal` to `external`: sessions then open outside VS Code
and keep running when it closes.

## Status bar and notifications

- The status bar shows the running sessions of the workspace, for example `2 working · 3 waiting`. Click it to open
  the list. Right-click the status bar to hide it.
- When a session finishes its turn and waits for you, a notification says so. If the session runs in a terminal
  this extension opened, **Open** jumps to it. It stays quiet while you are looking at that terminal.

## Settings

Open them with the ⚙ button at the top of the list.

| Setting | Default | What it does |
| --- | --- | --- |
| `claudeSessions.command` | `claude` | The Claude Code CLI to run. |
| `claudeSessions.confirmSkipPermissions` | `true` | Ask before a Skip run. |
| `claudeSessions.presets` | Fork, skip permissions | Extra `{ "label", "args" }` argument sets for **⋯ → Resume with preset**. |
| `claudeSessions.restoreOnStartup` | `ask` | `ask` shows a notification, `always` restores without asking, `never` only marks the sessions *Interrupted*. |
| `claudeSessions.continuePrompt` | `continue` | Sent to a restored session that was mid-task. Empty: only reopen it. |
| `claudeSessions.terminal` | `editor` | `editor`: an editor tab in VS Code. `external`: a terminal outside VS Code, so sessions survive closing it. |
| `claudeSessions.notifyOnFinish` | `true` | Notify when a session waits for input. |

Presets example:

```json
"claudeSessions.presets": [
  { "label": "Fork, skip permissions", "args": "--fork-session --dangerously-skip-permissions" },
  { "label": "Accept edits", "args": "--permission-mode acceptEdits" }
]
```

## Windows, macOS and Linux

Everything works on all three. What differs:

- **External terminal** (`claudeSessions.terminal: external`): Windows Terminal, or a cmd window without it, on
  Windows; Terminal.app on macOS, which asks once for permission to be controlled; the first of gnome-terminal,
  konsole, xfce4-terminal and xterm on Linux. If none starts, the session opens in VS Code instead.
- **Stop** ends the whole process tree at once on Windows, which has no gentle way to stop another program. On
  macOS and Linux it sends `SIGTERM`, so Claude can exit cleanly.
- The continue prompt is quoted for your shell (bash, zsh, fish, PowerShell or cmd), so characters such as `$`, `!`
  and quotes reach Claude unchanged. In cmd, `%NAME%` is still replaced by that environment variable.

## How it works and privacy

CSession-desk only reads files Claude Code already keeps on your machine:

- `~/.claude/projects/<folder>/<session>.jsonl`: one transcript per session. Titles, branches, permission modes and
  whether a turn was cut off come from here.
- `~/.claude/sessions/<pid>.json`: one file per running Claude process, with its session and *busy* or *idle*
  status.

It sends nothing over the network and changes no Claude Code file, except **Delete**, which removes a session's
transcript and its tool results. To resume, it runs the `claude` CLI, as you would yourself.

## Limits

- The transcript format belongs to Claude Code and can change in a new version. Lines the extension does not
  understand are skipped, and a session without a title shows its first prompt.
- A session's branch is the last one its transcript records; a session that switched branches is listed under the
  last.
- The *Current branch* entry and the amber branch warning need VS Code's built-in Git extension, and a branch
  checked out (not a detached `HEAD`).
- The ✳ button uses an undocumented command of the Claude Code for VS Code extension. A future version of that
  extension could change it.
- **Open** cannot bring forward a session that runs in an external terminal or in a terminal this extension did not
  open.

## Build and release

```
npm install
npm test          # compile, then run the unit tests
npm run package   # writes csession-desk-<version>.vsix
code --install-extension csession-desk-<version>.vsix
```

To release, bump `version` in `package.json`, commit, and push a matching tag, for example
`git tag v1.0.0 && git push origin v1.0.0`. The Release workflow runs the tests, packages the extension and
attaches the `.vsix` to a GitHub release.

## License

[MIT](LICENSE)

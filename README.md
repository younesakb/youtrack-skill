# YouTrack skill for AI coding agents

An [Agent Skill](https://agentskills.io) that lets your AI coding agent read and update
[YouTrack](https://www.jetbrains.com/youtrack/) issues directly from a session:
show an issue, create one, change Stage / State / Priority / Assignee, add a
comment, or link the current git commit (and where it was deployed) to a ticket.

Works with YouTrack Cloud and self-hosted YouTrack, on Windows, macOS and Linux.
The only requirement is Node.js 18.3+ (which you already have if `npx` works).
No dependencies to install.

## Works with

| Agent | Skills folder used | Start it with |
|---|---|---|
| [Claude Code](https://claude.com/claude-code) | `~/.claude/skills/youtrack` | `/youtrack` |
| [OpenAI Codex](https://developers.openai.com/codex) | `~/.agents/skills/youtrack` | `$youtrack`, or just ask |
| [GitHub Copilot](https://github.com/features/copilot) (CLI, VS Code) | `~/.agents/skills/youtrack` | `/youtrack`, or just ask |
| [Gemini CLI](https://github.com/google-gemini/gemini-cli) | `~/.agents/skills/youtrack` | just ask ("show youtrack issue PROJ-12") |
| [OpenCode](https://opencode.ai) | `~/.agents/skills/youtrack` | `@youtrack`, or just ask |
| Any other tool that supports Agent Skills | `~/.agents/skills/youtrack` | see its docs |

The installer puts a copy in both folders. `~/.agents/skills` is the shared folder of the open
Agent Skills standard. Claude Code has a few extras (the setup status is filled in automatically,
and the menus are clickable buttons); in other agents the skill does the same steps itself
and offers numbered choices instead.

Only want one? Add `--claude-only` or `--agents-only` after the install command.

## Install: one command

Run this in a normal terminal (not inside your AI agent, so the installer can ask its questions):

```
npx --yes https://github.com/younesakb/youtrack-skill/archive/refs/heads/main.tar.gz
```

It installs the skill into `~/.claude/skills/youtrack` (or `$CLAUDE_CONFIG_DIR/skills/youtrack`) and `~/.agents/skills/youtrack`, then asks for anything missing:

- **Your YouTrack address**: the one you open in the browser, e.g. `https://yourcompany.youtrack.cloud`,
  `https://yourcompany.myjetbrains.com/youtrack` or `http://youtrack.internal:8080` (no `/api`).
- **Your personal token**: YouTrack > your avatar > Profile > Account Security > New token
  (scope: YouTrack). It is masked while you paste it and never printed.

It saves both for your user account and tests the connection: `STATUS: READY - connected as <you>`.
Then start it from your agent (see the table above). If it isn't listed yet, restart the agent.

Run the same command again any time to update the skill. Your settings are kept.

> Use the `.tar.gz` link above rather than `npx git+https://...`: npm fetches git
> packages with `--recurse-submodules`, which needs a working Git `sh`; on locked-down
> machines that fails silently with exit code 128. The archive link doesn't need git.

## Where settings are stored

The skill uses two values. The token is never printed.

- `YOUTRACK_URL`: your YouTrack address (no `/api`).
- `YOUTRACK_API_TOKEN`: your personal token.

| OS | Saved to | Change it |
|---|---|---|
| Windows | user environment variables (read directly, no restart needed) | `setx YOUTRACK_URL "https://..."`, `setx YOUTRACK_API_TOKEN "perm:..."` |
| macOS / Linux | `~/.config/youtrack-skill/config.json` (readable only by you), plus an `export` line in your shell profile (`~/.zshrc`, `~/.bashrc`, `~/.bash_profile` on macOS bash, or fish `conf.d`) | run the installer again, or edit that file |

On macOS / Linux the settings file means the skill works however your agent was started,
including from the Dock, an app launcher or an IDE, which never read shell profiles.
An environment variable, if set, always wins over the file.

## Verify

In your agent, run (Codex: `$youtrack`; Gemini CLI: ask "check my youtrack setup"):

```
/youtrack
```

If setup is correct it reports `STATUS: READY` and lets you pick a project.
If something's missing, it tells you exactly what to fix.

## How to use it

There are three ways to drive it: use whichever is quickest for you.

### 1. Click through the menu

Type `/youtrack` with nothing after it. Claude asks which project, shows the
shortcut table below with that project's real field values, then offers a menu:
**Create issue**, **Update an issue**, **Comment / link commit**, **Show issue**.

### 2. Shortcuts

Type the action straight after `/youtrack` (Codex: `$youtrack`, OpenCode: `@youtrack`; examples use project `PROJ`; use your
own project's prefix):

| You type | What happens |
|---|---|
| `/youtrack PROJ-12` | show the issue (fields, description, last comments) |
| `/youtrack new "Login button misaligned" "On mobile the button overlaps the logo"` | draft a new issue, ask you to confirm, then create it. Title and description each in double quotes; the description is optional |
| `/youtrack stage PROJ-12 dev` | set Stage (short or lower-case values are fine: `dev` = Develop) |
| `/youtrack kanban PROJ-12 ready` | set Kanban State |
| `/youtrack prio PROJ-12 critical` | set Priority |
| `/youtrack me PROJ-12` | assign the issue to you |
| `/youtrack assign PROJ-12 <name>` | assign it to someone else |
| `/youtrack c PROJ-12 Fixed on staging, please retest` | add a comment |
| `/youtrack link PROJ-12` | comment with your latest commit (full message, branch, repo) |
| `/youtrack link PROJ-12 9ef12128` | link a specific commit |
| `/youtrack link PROJ-12 3` | link your last 3 commits (one line each) |
| `/youtrack link PROJ-12 abc123..def456` | link every commit in a range |
| `/youtrack link PROJ-12 "staging,prod"` | link the latest commit and note where it was deployed |
| `/youtrack fields` | list the project's fields and their allowed values |
| `/youtrack help` | show the usage guide inside your agent |

Field names differ between projects (`Stage`, `State`, `Kanban State`...): the skill reads
each project's real fields and values, so use the names your project has.

`link` reads the git repo you're working in, so run it from that project's agent session.

### 3. Plain language

The skill also triggers on normal requests, so you can just say what you want:

- "create a youtrack issue for the bug we just fixed"
- "move PROJ-12 to Develop, assign it to me and comment 'starting'"
- "link this commit to PROJ-12, deployed to staging"
- "what's the status of PROJ-12?"

### Good to know

- **Creating an issue always shows you a draft first** and waits for your OK.
  Other changes you ask for explicitly (stage, priority, comment...) are applied
  directly, then Claude shows what changed, e.g. `Stage: Backlog -> Develop`.
- Say **"preview"** (or "dry run") to see the exact request without sending it.
- A typical flow while working on a ticket:
  `/youtrack stage PROJ-12 dev` -> `/youtrack me PROJ-12` -> ...code, commit... ->
  `/youtrack link PROJ-12 "staging"` -> `/youtrack stage PROJ-12 done`

## Using the helper directly

The skill drives a small script you can also run yourself:

```
node ~/.claude/skills/youtrack/yt.mjs check
node ~/.claude/skills/youtrack/yt.mjs get --id PROJ-12
node ~/.claude/skills/youtrack/yt.mjs update --id PROJ-12 --command "Priority Critical" --dry-run
```

Commands: `envcheck`, `check`, `projects`, `newproject`, `fields`, `get`, `create`, `update`, `comment`, `link`.
Run it with no arguments for the full option list.

## Security

- The token is only sent to your YouTrack address, as a `Bearer` header.
- Neither the installer nor the skill ever prints it, and Claude is told never to read or echo it.
- On macOS / Linux the settings file is created with mode `600` in a `700` folder.

## Contributing

Issues and pull requests are welcome. The whole skill is three files:
`bin/install.mjs` (installer), `skill/yt.mjs` (YouTrack API helper) and
`skill/SKILL.md` (instructions for Claude). Please keep it dependency-free.

## License

[MIT](LICENSE)

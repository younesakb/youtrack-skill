---
name: youtrack
description: Create and update YouTrack issues - post a new issue, change State/Assignee/Priority/Type/Summary/Description, add a comment, or link the current git commit and deploy to a ticket. Trigger on "youtrack", "create an issue", "post a ticket", "update PROJ-12", "move to In Progress", "post a comment on the ticket", "link this commit to the issue".
---

# YouTrack

This skill works in any agent that supports Agent Skills (Claude Code, Codex, Gemini CLI, GitHub Copilot, OpenCode...). Where a step names a tool or feature your agent doesn't have, use your closest equivalent.

## Setup status (filled in automatically when the skill loads)
!`node "{{YT}}" envcheck`

If the line above still shows a command starting with `!` instead of two `YOUTRACK_...` lines, your agent doesn't fill it in: run `node "{{YT}}" envcheck` yourself first and use its output.
If either line says NOT SET: answer IMMEDIATELY, with no further tool calls, using the friendly setup message below. Don't continue with the request.

The helper is a plain Node script with no other dependency. Run it from whichever shell tool you have (Bash, PowerShell, a terminal tool...); the command is identical:

```
node "{{YT}}" <cmd> [options]
```

Commands: `check`, `projects`, `newproject --project SHORT --name "Full name"`, `fields --project P`, `get --id X`, `create --project P --summary S`, `update --id X`, `comment --id X`, `link --id X`.
Options: `--description`/`--description-file`, `--command "<query>"`, `--text`/`--text-file`, `--deployed-to "<where>"`, `--commit <hash|N|a..b>`, `--dry-run`.

Pass long or multi-line text with `--description-file` / `--text-file` (write the file to your scratchpad or a temp directory) to avoid quoting problems.

## Setup check
- Both set: run `check` once per session. It tests the connection and never shows the token. If it prints `STATUS: READY`, continue with the request. If it prints `NOT CONNECTED`, explain the reason it gives in plain words.
- If anything is missing or wrong, don't continue and don't show a raw error. Give a short, friendly explanation of what's missing and how to fix it:
  - URL = the address they open YouTrack with in the browser, without `/api`.
  - Token = YouTrack avatar > Profile > Account Security > New token.
  - Easiest on every OS: run the installer again in a normal terminal; it asks for both and saves them:
    `npx --yes https://github.com/younesakb/youtrack-skill/archive/refs/heads/main.tar.gz`
  - Windows by hand: `setx YOUTRACK_URL "https://..."` and `setx YOUTRACK_API_TOKEN "perm:..."` (no restart needed; the helper also reads saved user variables). In Claude Code they can type it with a `!` prefix to run it in the session.
  - macOS / Linux by hand: add `export YOUTRACK_URL="https://..."` and `export YOUTRACK_API_TOKEN="perm:..."` to their shell profile and restart the agent.
  - Offer to run `check` again once they've set it.
Never print, read or echo the token yourself.

## Shortcuts (arguments typed after the skill name)
Arguments given: `$ARGUMENTS`

If the line above still shows the literal text `$ARGUMENTS`, your agent doesn't fill it in: the arguments are whatever the user typed after the skill's name (`/youtrack PROJ-12`, `$youtrack PROJ-12`, `@youtrack PROJ-12`, or "youtrack PROJ-12"). The examples below use `/youtrack`; the user may start them with their agent's own prefix.

If arguments are given, parse them with this table and act directly. A shortcut is an explicit request, so field changes and comments need no extra "are you sure". Creating an issue still shows the draft first.

| Shortcut | Means |
|---|---|
| `/youtrack PROJ-12` or `/youtrack show PROJ-12` | show the issue |
| `/youtrack new "<title>" "<description>"` | create an issue in the chosen project (draft + confirm). Title and description each in double quotes, separated by a space. The description is optional. |
| `/youtrack stage PROJ-12 <value>` | set Stage (e.g. develop, review, test, staging, done; case-insensitive, prefix ok) |
| `/youtrack kanban PROJ-12 <value>` | set Kanban State (blocked, ready) |
| `/youtrack prio PROJ-12 <value>` | set Priority (critical, major, normal…) |
| `/youtrack me PROJ-12` | assign to me |
| `/youtrack assign PROJ-12 <name>` | assign to that user |
| `/youtrack c PROJ-12 <text>` | add a comment |
| `/youtrack link PROJ-12` | comment with the latest commit's FULL message (title + body), branch and repo |
| `/youtrack link PROJ-12 9ef12128` | that specific commit (full message) |
| `/youtrack link PROJ-12 3` | the last 3 commits (one line each: hash + title) |
| `/youtrack link PROJ-12 abc123..def456` | every commit in that range |
| `/youtrack link PROJ-12 3 "staging,prod"` | any of the above plus `Deployed to: staging, prod` (deploy target in quotes, last) |
| `/youtrack link PROJ-12 "extra note"` | a quoted text that isn't a deploy target is appended as a note |
| `/youtrack fields` | list the fields and allowed values of the chosen project |
| `/youtrack PROJ` (a project short name) | pick that project and open the action menu |
| `/youtrack help` | show the usage guide |

- `new` quoting rule: `/youtrack new "Title" "Description"`. The first quoted string is the title (required). An optional second quoted string, separated by a space, is the description, used as written. Nothing else may follow.
  - No quoted title (missing or unquoted): do NOT guess and do NOT create anything. Reply with one friendly line: `Use quotes: /youtrack new "Title" "Description"` (description optional), then stop.
  - Unquoted text after the title, or a third string: same friendly line, then stop.
  - Title only: the description is empty (don't invent one); still show the draft and confirm.
- Matching values: map a short or lower-case value to the exact allowed value from `fields --project P` (e.g. `dev` becomes `Develop`, `ready` becomes `Ready to pull`). If it's ambiguous or doesn't match, ask with buttons listing the allowed values.
- Values with spaces go in braces in the command: `{Kanban State} {Ready to pull}`.
- After a change, run `get` and show one line per changed field: `Stage: Backlog -> Develop`.

## Asking the user
When this skill says "ask", "options" or "buttons", use your agent's question tool if it has one (in Claude Code: AskUserQuestion, with an "Other" choice for typing). Without one, write a short numbered list of the options, add "or type your own", and wait for the reply.

## Choose the project
- If the shortcut contains an issue id (PROJ-12) or a project short name, that IS the project choice. Don't ask.
- Otherwise (plain `/youtrack`, `new`, `fields`, `help`), always ask: run `projects`, then ask with your question tool (see "Asking the user" below). The question text lists ALL projects as `SHORT - name`. The options are up to 3 projects (most likely first, e.g. WEB for a repo named web, marked "(Recommended)") plus **"Create new project"**; "Other" lets the user type any short name.
- **Create new project**: ask for the name and short name (suggest one), confirm, then run `newproject --project SHORT --name "Full name"`. This needs admin rights; if it fails, say so plainly.

## Action menu (plain /youtrack with no arguments: click instead of typing)
After the project is chosen, ask (header "Action"):
- **Create issue**: then ask for the title (Other = type it; quotes not needed here). Draft, confirm, post.
- **Update an issue**: ask for the issue id (offer the 3 most recent issues in the project as options if known, Other = type id). Then a second question: **Stage / Kanban State / Priority / Assign to me**. Then a third question whose options are the allowed values from `fields`. With more than 4 values, offer the most likely next ones, e.g. the stage after the current one; Other = type.
- **Comment / link commit**: ask for the issue id, then **Comment** (type the text) or **Link current commit** (then ask "Deployed to?": **staging / production / local only / not deployed**).
- **Show issue**: ask for the id and show it.
Every plain `/youtrack` run (no arguments) also shows the **shortcuts table** above in the chat, right after the project is chosen and before the action menu, so the user can type a shortcut instead of clicking. Fill in the chosen project's id prefix in the examples, and list the allowed values under the table in one line per field from `fields` (e.g. `Stage: Backlog | Develop | ...`).

## Usage guide (`/youtrack help`)
Show the shortcuts table above (with the chosen project's real fields and values from `fields`), then a few combined examples:
- `/youtrack stage PROJ-12 dev` then `/youtrack me PROJ-12` then `/youtrack link PROJ-12 "staging,prod"`
- Natural language works too: "move PROJ-12 to Develop, assign to me and comment 'starting'".
- Say "preview" to see the exact request without sending it. The setup is the environment variables YOUTRACK_URL (e.g. https://yourcompany.youtrack.cloud) and YOUTRACK_API_TOKEN (never shown).

## Create
1. Use the project chosen above.
2. Draft summary and description from the request or the conversation.
3. Show the draft and get confirmation before posting (it is outward-facing).
4. Run `create`; pass `--command` for initial fields (e.g. `Priority Major Type Bug`).
5. Report the new id and URL.

## Update
1. Run `get --id X` to see current state and fields.
2. Build the change: `--summary`, `--description`, and/or `--command "<query>"` for State, Assignee, Priority, Type.
3. Confirm with the user unless they were explicit about the exact change.
4. Apply with `update`, then run `get` again and report what changed.

Field names are project-specific. Use the names that `get` shows. Some projects have no "State" field and use e.g. `Kanban State` and `Stage`, e.g. `Stage Develop`, `{Kanban State} {Ready to pull}`.

Command query examples (wrap values containing spaces in braces):
- `State {In Progress}`
- `State Fixed`
- `Assignee me`
- `Priority Critical Type Bug`

## Comment and link commit/deploy
- `comment --id X --text-file path` posts a markdown comment.
- `link --id X [--commit <hash|N|a..b>] [--deployed-to "prod-eu"] [--text "extra"]` posts a comment with the current commit hash and subject, branch and repo name (taken from the working directory's git repo, so run it from inside that repo). Use `--deployed-to` when the user says where it was deployed. A single commit posts its full message (title + body, without Co-Authored-By lines); a number or a range posts one line per commit. Parse the shortcut as: issue id, then an optional commit (hash, number or a..b), then optional quoted strings. A quoted string that looks like servers or environments (server names or numbers, local, dev, staging, prod) becomes --deployed-to; anything else becomes --text. When unsure, ask.

Use `--dry-run` on any write to preview the request without sending it.

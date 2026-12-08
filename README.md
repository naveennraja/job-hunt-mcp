# job-hunt-mcp

[![CI](https://github.com/naveennraja/job-hunt-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/naveennraja/job-hunt-mcp/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A small local [MCP](https://modelcontextprotocol.io) server that lets Claude read and update my job-hunt tracker, so I never apply to the same role twice and never miss a follow-up.

I ask in plain English ("What's due today?", "Have I applied to Acme before?") and Claude calls the right tool.

![Demo: Claude answering "What follow-ups are due today?" using the job-hunt MCP server with sample data](docs/demo.gif)

## Why I built it

- **Duplicate applications.** The same role is often advertised by several recruitment agencies, and the same company posts similar roles. Applying twice looks careless and can break an agency's "exclusive right to represent".
- **Missed follow-ups.** With dozens of applications in flight, follow-up dates slip.
- **Learning MCP properly** by building something I use every day, not a toy.

## What it looks like

> **Me:** Have I applied to Globex for a frontend role?
>
> **Claude** *(calls `check_duplicate` with company "Globex", role "frontend")*: Yes. You applied for **Senior Frontend Engineer** at Globex on 2026-12-03 and it's still at *Applied*. This looks like a duplicate. You were also rejected for Platform Engineer there in November.

> **Me:** What follow-ups are due today?
>
> **Claude** *(calls `due_followups`)*: Two: Stark Labs, Senior AI Engineer (due yesterday), and Acme Fintech, Senior Frontend Engineer (due today).

## How it works

```mermaid
flowchart LR
    C["Claude Desktop / Claude Code"] -- "MCP over stdio" --> S["server.ts<br/>(@modelcontextprotocol/sdk)"]
    S --> T["src/tools/*<br/>one file per tool, zod-validated"]
    T --> ST["store.ts<br/>validate · atomic write"]
    ST --> D[("data/applications.json<br/>(git-ignored)")]
    ST -. "falls back to, read-only" .-> SA[("data/sample-applications.json")]
```

Everything runs on your machine. There are no network calls, and your data never leaves your disk.

## Tools

| # | Tool | What it does |
|---|---|---|
| R1 | `list_applications` | List applications, newest updated first. Optional filters: `status`, `company` (substring, case-insensitive). |
| R2 | `get_application` | One application by `id` (case-insensitive), or a clear "not found" error. |
| R3 | `due_followups` | Active applications (To apply, Applied, Interviewing, Submitted) with a follow-up on or before `date` (default: today in Europe/Dublin), oldest first. |
| R4 | `check_duplicate` | **Use before applying.** Past applications (any status) at a matching company, with where you applied. With `role`, matches sharing role words are flagged `likelyDuplicate` and ranked first. |
| R5 | `add_application` | Add an application with a generated `company-role` id. If a similar one exists, it refuses and Claude asks you for the posting's job id: saved as `company-role-<jobId>`, or `company-role-2` if there isn't one. Marking it Applied or Submitted needs to know where you applied (LinkedIn, Company site, Indeed, Agency, Referral, Other); Claude asks if you didn't say. |
| R6 | `update_application` | Change any fields of an application by `id`. `updated` is set automatically. Moving it to Applied or Submitted asks where you applied if that isn't recorded yet. |

Rules every tool follows:
- **R7:** inputs are validated with zod, and errors are plain English, never stack traces.
- **R8:** writes are atomic (temp file, then rename), so the JSON file is never half-written.
- **R9:** dates are `YYYY-MM-DD`, and "today" means Europe/Dublin.
- **R10:** no network calls.

## The duplicate guard

This is the feature that made me build the server. There are two layers.

**1. Check before you apply.** The sample data has a contract role that I was put forward for through an agency:

```
Agency: BluePeak Recruitment. Client: Global Bank (unnamed)   Front End Developer (contract)   Submitted
```

A week later a *different* agency messages me about a "Front End Developer at a global bank". I ask Claude:

> **Me:** Have I already applied for a front end role at Global Bank?
>
> **Claude** *(calls `check_duplicate` with company "global bank", role "Front End Developer", then `get_application` for the details)*: Yes. BluePeak (source: *Agency*) submitted you for **Front End Developer (contract)** on 2026-12-01 (`likelyDuplicate: true`), and its next action says you signed an exclusive right to represent. Don't let a second agency submit you.

The company match is a case-insensitive substring, so "global bank" finds the record even though the agency name comes first. Role words are compared without regard to case or punctuation, and records that share them are ranked first.

**2. The add itself refuses duplicates.** Every application gets a readable id made from company and role, e.g. `acme-fintech-senior-frontend-engineer`. If I try to add the same company and role again, `add_application` **refuses**. Claude then asks me whether the new posting has a job id:

| My answer | Saved as |
|---|---|
| "Yes, REQ-4521" | `acme-fintech-senior-frontend-engineer-req-4521` |
| "No, but it's a different team" | `acme-fintech-senior-frontend-engineer-2` |
| "Oh, it's the same job" | nothing is added; Claude uses `update_application` instead |

A duplicate can't slip in silently. A second posting at the same company and role only gets saved after I've confirmed it's a different job.

## Install it in Claude Desktop

You need macOS or Windows with the [Claude Desktop app](https://claude.ai/download), [Node.js 20+](https://nodejs.org) (or [nvm](https://github.com/nvm-sh/nvm)), and git.

**1. Get the code and build it**

```bash
git clone https://github.com/naveennraja/job-hunt-mcp.git
cd job-hunt-mcp
nvm use          # switches to Node 20 from .nvmrc (skip if you installed Node 20 directly)
npm install
npm run build    # creates dist/index.js
```

**2. Note two full paths.** You need these for the config:

```bash
which node       # e.g. /Users/you/.nvm/versions/node/v20.18.2/bin/node
pwd              # e.g. /Users/you/code/job-hunt-mcp
```

Use the **full path to node**, not just `node`. Claude Desktop doesn't load your shell or nvm, so it often can't find a plain `node`. On Windows, use `where node` and `cd`.

**3. Add the server to Claude Desktop's config**

In Claude Desktop open **Settings → Developer → Edit Config**. This opens `claude_desktop_config.json`:
- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

Add a `job-hunt` entry under `"mcpServers"`, using your two paths from step 2 (with `/dist/index.js` added to the second):

```json
{
  "mcpServers": {
    "job-hunt": {
      "command": "/Users/you/.nvm/versions/node/v20.18.2/bin/node",
      "args": ["/Users/you/code/job-hunt-mcp/dist/index.js"]
    }
  }
}
```

If the file already has other settings (for example `"preferences"`), keep them. Add `"mcpServers"` as one more top-level key, and put a comma after the `}` that comes before it. A missing comma is the most common mistake.

**4. Restart Claude Desktop.** Quit it completely (**Cmd+Q** on macOS, or right-click the tray icon → Quit on Windows) and open it again. Closing the window isn't enough.

**5. Check it works**

- In a new chat, open the tools menu in the message box. **job-hunt** should be listed with six tools. Make sure it's switched on.
- Ask: *"What follow-ups are due today?"* or *"Have I applied to Globex?"* Allow the tool when Claude asks.
- Claude's reply shows a collapsible tool call (e.g. `due_followups`). Expand it to see exactly what came back.

You start on the made-up sample data. Your first *"Add an application for …"* creates your own `data/applications.json` (see [Your data](#your-data)).

**Using Claude Code instead?** After step 1, run this one command:

```bash
claude mcp add job-hunt -- "$(which node)" "$(pwd)/dist/index.js"
```

**Troubleshooting**

| Symptom | Fix |
|---|---|
| Claude Desktop says the config is invalid | Usually a missing or extra comma or brace. Paste the file into a JSON validator. |
| job-hunt doesn't appear in the tools menu | Check that both paths exist (`ls <path>`), that you ran `npm run build`, and that you fully quit Claude Desktop. |
| It still doesn't load | Read the log: `~/Library/Logs/Claude/mcp-server-job-hunt.log` (macOS) or `%APPDATA%\Claude\logs\mcp-server-job-hunt.log` (Windows). |
| You changed the code | Run `npm run build` again, then restart Claude Desktop. |

## Your data

- Out of the box the server shows **`data/sample-applications.json`**: 12 made-up records at fake companies. The sample is **read-only**.
- Your first `add_application` creates **`data/applications.json`**, and from then on the server uses only that file. It is **git-ignored**, so real data is never committed.
- `applied` and `follow` must be `YYYY-MM-DD` or empty. A bad date stops the file from loading, with a message naming the record and field.
- To go back to the sample data, delete `data/applications.json`. If you tried a test add before importing your real tracker, delete the file first so the test entry doesn't end up in your real data.

Each record has these fields: `id`, `company`, `role`, `status` (To apply · Applied · Interviewing · Submitted · Rejected · Closed), `fit` (Green · Yellow · Orange), `applied`, `source` (where you applied: LinkedIn · Company site · Indeed · Agency · Referral · Other, or empty), `follow`, `salary`, `mode`, `next`, `notes`, `updated`.

## Development

```bash
npm test            # Vitest: all six tools, storage and dates
npm run typecheck   # tsc --noEmit over src/ and test/
npm run dev         # run the server on stdio with tsx
npx @modelcontextprotocol/inspector@latest npm run dev   # try tools by hand
```

```
src/
  index.ts          stdio entry point
  server.ts         registers the tools; injectable data path and clocks for tests
  schema.ts         Application schema (zod)
  store.ts          load / validate / atomic save
  dates.ts          ISO date checks, today in Europe/Dublin
  errors.ts         plain-English tool errors
  tools/            one file per tool (R1–R6)
test/               one test file per tool + store; test names cite SPEC rule numbers
data/               sample data (committed) and your real data (git-ignored)
```

## How I built it

- **Spec first.** [SPEC.md](SPEC.md) defines what to build: six tools (R1–R6), four rules (R7–R10) and the portfolio requirements. [AGENTS.md](AGENTS.md) defines how to work: plan first, one tool at a time, tests before code, review every diff.
- **Built with Claude Code** as a pair programmer. For each tool I approved a plan listing every file it would touch, it wrote failing tests, then the code, then ran the checks. I read every diff before it was committed.
- **Tests are the gate.** Each tool has unit tests for its logic and end-to-end tests through a real MCP client (in-memory transport). Test names cite the SPEC rule they prove, e.g. `R4 check_duplicate "globex" finds 2`. The clock is injected, so date tests never depend on the real date.
- **Small, meaningful commits:** one per tool.
- **CI:** GitHub Actions runs the typecheck and the full test suite on every push and pull request.

## What's next

- **SQLite storage**, with an import from my existing tracker export. Vague dates become empty, with the original text kept in `notes`.
- **`weekly_summary` tool:** applied / interviewing / rejected counts for the week.
- **MCP resource** `applications://summary`.
- **Smarter duplicate matching:** ignore generic role words like "engineer" and "senior".

## Licence

[MIT](LICENSE) © 2026 Naveen N Raja

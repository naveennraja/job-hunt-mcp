# Job Hunt MCP Server — SPEC v0.1

## What it is
A small local MCP server that lets Claude (Claude Code or Claude Desktop) read and update my job-hunt tracker. I ask in plain English ("what's due today?", "have I applied to Stripe before?") and Claude calls these tools.

## Why
1. Stop duplicate applications (same role via two agencies, same company twice).
2. Never miss a follow-up date.
3. Learn MCP properly by building a real, useful server.

## Stack
- TypeScript, Node.js 20+
- `@modelcontextprotocol/sdk` (official MCP TypeScript SDK), stdio transport
- `zod` for input validation
- Storage: a local JSON file `data/applications.json` (v0.1). SQLite later (v0.2).
- Tests: Vitest
- Debugging: MCP Inspector (`npx @modelcontextprotocol/inspector`)

## Data model: Application
| Field | Type | Notes |
|---|---|---|
| id | string | kebab-case, e.g. `stripe-payments-intelligence` |
| company | string | include agency + client if via recruiter |
| role | string | |
| status | enum | `To apply`, `Applied`, `Interviewing`, `Submitted`, `Rejected`, `Closed` |
| fit | enum | `Green`, `Yellow`, `Orange` |
| applied | string | ISO date or empty |
| source | enum | where applied: `LinkedIn`, `Company site`, `Indeed`, `Agency`, `Referral`, `Other`, or empty (not applied yet); missing in older files = empty |
| follow | string | ISO date of next follow-up, or empty |
| salary | string | free text |
| mode | string | location / hybrid / remote |
| next | string | next action |
| notes | string | free text |
| updated | string | ISO timestamp, set automatically |

## Tools (v0.1)
| # | Tool | Input | Returns |
|---|---|---|---|
| R1 | `list_applications` | optional `status`, `company` (substring, case-insensitive) | matching applications, newest `updated` first |
| R2 | `get_application` | `id` | one application, or a clear "not found" error |
| R3 | `due_followups` | optional `date` (default today) | active applications (`Applied`, `Interviewing`, `Submitted`, `To apply`) with `follow` on or before `date`, oldest first |
| R4 | `check_duplicate` | `company`, optional `role` | possible matches by company (and role words), each with status, applied date and source — used BEFORE applying |
| R5 | `add_application` | company, role, status, fit, optional others; optional `jobId` or `differentPosting` | the new record; generated `id` (`company-role`, kebab-case); refuses if `id` already exists and asks for the posting's job id: with `jobId` saves as `company-role-<jobId>`, with `differentPosting` saves as `company-role-2` (or next free number); status `Applied`/`Submitted` requires `source`, otherwise refuses and asks where the user applied |
| R6 | `update_application` | `id` + fields to change | the updated record; `updated` set automatically; unknown `id` is an error; changing status to `Applied`/`Submitted` requires `source` if the record has none |

## Rules
- R7: Every tool validates input with zod and returns a clear error message, never a stack trace.
- R8: Writes are atomic: write to a temp file, then rename, so the JSON is never half-written.
- R9: Dates are ISO (`YYYY-MM-DD`). "Today" uses Europe/Dublin.
- R10: No network calls. Data stays on my machine.

## Acceptance checks
- `npm test` passes, with at least one test per tool (R1–R6) plus R8.
- MCP Inspector lists all six tools and each one runs.
- In Claude Desktop or Claude Code: "What follow-ups are due today?" calls `due_followups` and gives the right answer.
- "Have I applied to Mastercard?" calls `check_duplicate` and lists the past applications.

## Portfolio readiness (public GitHub repo)
- P1: Real data stays private. `data/applications.json` is in `.gitignore`. The repo ships `data/sample-applications.json` with 10–15 made-up records (fake companies, no real names, emails or salaries). The server uses the real file if it exists, otherwise the sample.
- P2: README.md with: one-line pitch; why I built it (duplicate applications, missed follow-ups); a demo GIF of Claude Desktop answering "What's due today?" and "Have I applied to Acme before?"; a simple architecture diagram (Claude → MCP stdio → tools → JSON store); the tool table; setup in under 5 steps (install, build, add to Claude Desktop config); how I built it (spec-first with SPEC.md + AGENTS.md, Claude Code, tests as the gate); what I'd do next (SQLite, summary tool).
- P3: GitHub Actions workflow runs typecheck + tests on every push; status badge in README.
- P4: MIT licence. Clear, small commits with meaningful messages.
- P5: `docs/demo.gif` recorded with sample data only.

## Later (v0.2+)
- SQLite storage; import from a JSON export of the tracker.
- `weekly_summary` tool (applied / rejected / interviewing counts).
- MCP resource: `applications://summary`.

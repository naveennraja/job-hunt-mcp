# AGENTS.md — job-hunt-mcp

## Sources of truth
- SPEC.md = what to build (tools R1–R6, rules R7–R10).
- This file = how to work.

## How to work
1. Plan first: list the files you will touch, then wait for my OK.
2. Small steps: one tool at a time. Write the test, make it pass, then move on.
3. Show me the diff before committing. I read every diff.
4. Run `npm run typecheck && npm test` before saying a step is done.

## Rules
- Follow SPEC.md exactly. If something is unclear, ask; don't guess.
- Never weaken or delete a test to make it pass.
- No new dependencies beyond: @modelcontextprotocol/sdk, zod, vitest, typescript, tsx, @types/node. Ask before adding any other.
- No network calls (R10).
- Never commit real data: `data/applications.json` must stay git-ignored. Tests and demos use `data/sample-applications.json` only (P1).
- Keep files small: one file per tool in `src/tools/`, storage in `src/store.ts`.
- Error messages must be plain English for the user, not stack traces (R7).

## Commands
- `npm run dev` — run the server (stdio)
- `npm test` — Vitest
- `npm run typecheck` — tsc --noEmit
- `npx @modelcontextprotocol/inspector@latest npm run dev` — test tools by hand

## Definition of done (per tool)
- Test exists and passes.
- Typecheck passes.
- Works in MCP Inspector.
- SPEC rule numbers mentioned in the test names (e.g. `R4 check_duplicate finds same company`).

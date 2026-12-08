import { z } from "zod";
import type { Application } from "../schema.js";
import { loadApplications } from "../store.js";
import { runTool, toolText, type ToolResult } from "../errors.js";

export const CHECK_DUPLICATE = "check_duplicate";

export const checkDuplicateInput = {
  company: z
    .string({ error: (issue) => (issue.input === undefined ? "company is required" : "company must be text") })
    .trim()
    .min(1, "company must not be empty")
    .describe(
      "Company (or agency/client) to check BEFORE applying. Case-insensitive; partial names work, e.g. 'global bank'.",
    ),
  role: z
    .string({ error: "role must be text" })
    .optional()
    .describe("Optional role title. Matches sharing role words are flagged likelyDuplicate and ranked first."),
};

export type CheckDuplicateInput = { company: string; role?: string };

export type DuplicateMatch = Pick<Application, "id" | "company" | "role" | "status" | "applied" | "source"> & {
  /** True when the company matches AND at least one role word overlaps. */
  likelyDuplicate: boolean;
};

/** Lowercase words of a role, split on anything that isn't a letter or digit. */
export function roleWords(role: string): Set<string> {
  return new Set(role.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean));
}

function companyMatches(recordCompany: string, query: string): boolean {
  const a = recordCompany.toLowerCase();
  return a.includes(query) || query.includes(a);
}

/**
 * R4: past applications at a matching company (any status).
 * Ranked by role-word overlap (if role given), then most recent applied, then id.
 */
export function checkDuplicate(apps: Application[], company: string, role?: string): DuplicateMatch[] {
  const query = company.trim().toLowerCase();
  const wanted = role ? roleWords(role) : new Set<string>();

  return apps
    .filter((a) => companyMatches(a.company, query))
    .map((a) => {
      const have = roleWords(a.role);
      const score = [...wanted].filter((w) => have.has(w)).length;
      return { app: a, score };
    })
    .sort(
      (x, y) =>
        y.score - x.score ||
        // most recent applied first; empty applied last
        (y.app.applied || "0000").localeCompare(x.app.applied || "0000") ||
        x.app.id.localeCompare(y.app.id),
    )
    .map(({ app, score }) => ({
      id: app.id,
      company: app.company,
      role: app.role,
      status: app.status,
      applied: app.applied,
      source: app.source,
      likelyDuplicate: score > 0,
    }));
}

export function checkDuplicateHandler(dataPath?: string) {
  return (input: CheckDuplicateInput): Promise<ToolResult> =>
    runTool(async () => {
      const apps = await loadApplications(dataPath);
      const matches = checkDuplicate(apps, input.company, input.role);
      if (matches.length === 0) return toolText("No previous applications found.");
      return toolText(JSON.stringify(matches, null, 2));
    });
}

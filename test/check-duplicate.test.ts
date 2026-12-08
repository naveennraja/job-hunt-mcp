import { describe, it, expect, beforeAll } from "vitest";
import { checkDuplicate, roleWords, type DuplicateMatch } from "../src/tools/check-duplicate.js";
import { loadApplications } from "../src/store.js";
import type { Application } from "../src/schema.js";
import { SAMPLE_PATH, connectClient, textOf, tempDataDir, writeRaw } from "./helpers.js";

let apps: Application[];
beforeAll(async () => {
  apps = await loadApplications(SAMPLE_PATH);
});

const ids = (list: DuplicateMatch[]) => list.map((m) => m.id);

function record(overrides: Partial<Application>): Application {
  return {
    id: "x",
    company: "X Co",
    role: "Engineer",
    status: "Applied",
    fit: "Green",
    applied: "",
    source: "",
    follow: "",
    salary: "",
    mode: "",
    next: "",
    notes: "",
    updated: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

describe("R4 check_duplicate (logic)", () => {
  it('R4 check_duplicate "globex" finds 2', () => {
    const result = checkDuplicate(apps, "globex");
    expect(ids(result).sort()).toEqual(["globex-platform-engineer", "globex-senior-frontend"]);
  });

  it("R4 check_duplicate without role lists most recent applied first, none flagged", () => {
    const result = checkDuplicate(apps, "globex");
    expect(ids(result)).toEqual(["globex-senior-frontend", "globex-platform-engineer"]); // 12-03, 11-10
    expect(result.every((m) => m.likelyDuplicate === false)).toBe(true);
  });

  it('R4 check_duplicate "GLOBEX" with role "frontend" puts globex-senior-frontend first', () => {
    const result = checkDuplicate(apps, "GLOBEX", "frontend");
    expect(ids(result)).toEqual(["globex-senior-frontend", "globex-platform-engineer"]);
  });

  it("R4 check_duplicate flags likelyDuplicate only when company and role words both match", () => {
    const result = checkDuplicate(apps, "globex", "frontend");
    expect(result.find((m) => m.id === "globex-senior-frontend")!.likelyDuplicate).toBe(true);
    expect(result.find((m) => m.id === "globex-platform-engineer")!.likelyDuplicate).toBe(false);
  });

  it("R4 check_duplicate ranks likely duplicates above company-only matches even if older", () => {
    const list = [
      record({ id: "newer-other-role", company: "Acme", role: "Data Analyst", applied: "2026-12-05" }),
      record({ id: "older-same-role", company: "Acme", role: "Frontend Engineer", applied: "2026-10-01" }),
    ];
    expect(ids(checkDuplicate(list, "acme", "Frontend Developer"))).toEqual([
      "older-same-role",
      "newer-other-role",
    ]);
  });

  it("R4 check_duplicate ranks more overlapping role words first", () => {
    const list = [
      record({ id: "one-word", company: "Acme", role: "Senior Data Engineer", applied: "2026-12-05" }),
      record({ id: "two-words", company: "Acme", role: "Senior Frontend Engineer", applied: "2026-11-01" }),
    ];
    expect(ids(checkDuplicate(list, "acme", "frontend engineer"))).toEqual(["two-words", "one-word"]);
  });

  it('R4 check_duplicate "global bank" finds the agency contract', () => {
    const result = checkDuplicate(apps, "global bank");
    expect(ids(result)).toEqual(["agency-bluepeak-client-bank-frontend"]);
  });

  it("R4 check_duplicate shows where each past application was made", () => {
    const [match] = checkDuplicate(apps, "global bank");
    expect(match!.source).toBe("Agency");
  });

  it('R4 check_duplicate "unknown co" returns no matches', () => {
    expect(checkDuplicate(apps, "unknown co")).toEqual([]);
  });

  it("R4 check_duplicate ignores case and punctuation in role words", () => {
    expect(roleWords("Full-Stack Developer (Java, React)")).toEqual(
      new Set(["full", "stack", "developer", "java", "react"]),
    );
    const list = [
      record({ id: "cyberdyne-qa", company: "Cyberdyne", role: "QA Analyst", applied: "2026-12-06" }),
      record({ id: "cyberdyne-full-stack-java", company: "Cyberdyne", role: "Full Stack Developer (Java, React)", applied: "2026-12-04" }),
    ];
    const result = checkDuplicate(list, "cyberdyne", "FULL-STACK (java)");
    expect(ids(result)).toEqual(["cyberdyne-full-stack-java", "cyberdyne-qa"]);
    expect(result[0]!.likelyDuplicate).toBe(true);
  });

  it("R4 check_duplicate includes Rejected and Closed applications", () => {
    const list = [
      record({ id: "rejected", company: "Acme", status: "Rejected" }),
      record({ id: "closed", company: "Acme", status: "Closed" }),
    ];
    expect(ids(checkDuplicate(list, "acme")).sort()).toEqual(["closed", "rejected"]);
  });

  it("R4 check_duplicate returns only id, company, role, status, applied, source, likelyDuplicate", () => {
    const [match] = checkDuplicate(apps, "acme fintech");
    expect(Object.keys(match!).sort()).toEqual(
      ["applied", "company", "id", "likelyDuplicate", "role", "source", "status"].sort(),
    );
  });
});

describe("R4 check_duplicate (via MCP client)", () => {
  it("R4 server lists check_duplicate with described inputs, company required", async () => {
    const client = await connectClient();
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "check_duplicate");
    expect(tool).toBeDefined();
    expect(tool!.inputSchema.required).toEqual(["company"]);
    const props = tool!.inputSchema.properties as Record<string, { description?: string }>;
    expect(props.company!.description).toBeTruthy();
    expect(props.role!.description).toBeTruthy();
  });

  it("R4 check_duplicate returns matches as JSON", async () => {
    const client = await connectClient();
    const result = await client.callTool({
      name: "check_duplicate",
      arguments: { company: "GLOBEX", role: "frontend" },
    });
    expect(result.isError).toBeFalsy();
    const matches = JSON.parse(textOf(result)) as DuplicateMatch[];
    expect(ids(matches)).toEqual(["globex-senior-frontend", "globex-platform-engineer"]);
    expect(matches[0]).toEqual({
      id: "globex-senior-frontend",
      company: "Globex",
      role: "Senior Frontend Engineer",
      status: "Applied",
      applied: "2026-12-03",
      source: "LinkedIn",
      likelyDuplicate: true,
    });
  });

  it('R4 check_duplicate "unknown co" says no previous applications found (not an error)', async () => {
    const client = await connectClient();
    const result = await client.callTool({ name: "check_duplicate", arguments: { company: "unknown co" } });
    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toBe("No previous applications found.");
  });

  it("R7 check_duplicate rejects a missing company", async () => {
    const client = await connectClient();
    const result = await client.callTool({ name: "check_duplicate", arguments: { role: "frontend" } });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("company is required");
    expect(textOf(result)).not.toMatch(/\n\s+at /);
  });

  it("R7 check_duplicate rejects an empty company", async () => {
    const client = await connectClient();
    const result = await client.callTool({ name: "check_duplicate", arguments: { company: "  " } });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("company must not be empty");
  });

  it("R7 check_duplicate returns a plain-English error when the data file is broken", async () => {
    const dir = await tempDataDir();
    const path = await writeRaw(dir, "applications.json", "{ not json");
    const client = await connectClient(path);
    const result = await client.callTool({ name: "check_duplicate", arguments: { company: "globex" } });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/is not valid JSON/);
  });
});

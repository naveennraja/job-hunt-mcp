import { describe, it, expect, beforeAll } from "vitest";
import { dueFollowups } from "../src/tools/due-followups.js";
import { todayInDublin, isIsoDate } from "../src/dates.js";
import { loadApplications } from "../src/store.js";
import type { Application } from "../src/schema.js";
import { SAMPLE_PATH, connectClient, textOf, tempDataDir, writeRaw } from "./helpers.js";

let apps: Application[];
beforeAll(async () => {
  apps = await loadApplications(SAMPLE_PATH);
});

const ids = (list: Application[]) => list.map((a) => a.id);
const fixedToday = () => "2026-12-08";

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

describe("R3 due_followups (logic)", () => {
  it("R3 due_followups on 2026-12-08 returns stark-labs-ai-engineer then acme-fintech-senior-frontend", () => {
    expect(ids(dueFollowups(apps, "2026-12-08"))).toEqual([
      "stark-labs-ai-engineer", // follow 2026-12-07
      "acme-fintech-senior-frontend", // follow 2026-12-08
    ]);
  });

  it("R3 due_followups never returns Rejected or Closed", () => {
    const list = [
      record({ id: "rejected-old", status: "Rejected", follow: "2026-11-01" }),
      record({ id: "closed-old", status: "Closed", follow: "2026-11-01" }),
      record({ id: "applied-old", status: "Applied", follow: "2026-11-01" }),
    ];
    expect(ids(dueFollowups(list, "2026-12-08"))).toEqual(["applied-old"]);
  });

  it("R3 due_followups includes every active status", () => {
    const list = [
      record({ id: "a", status: "To apply", follow: "2026-12-01" }),
      record({ id: "b", status: "Applied", follow: "2026-12-02" }),
      record({ id: "c", status: "Interviewing", follow: "2026-12-03" }),
      record({ id: "d", status: "Submitted", follow: "2026-12-04" }),
    ];
    expect(ids(dueFollowups(list, "2026-12-08"))).toEqual(["a", "b", "c", "d"]);
  });

  it("R3 due_followups skips applications with an empty follow date", () => {
    const list = [record({ id: "no-follow", status: "Applied", follow: "" })];
    expect(dueFollowups(list, "2026-12-08")).toEqual([]);
  });

  it("R3 due_followups sorts oldest follow first, then by id on the same date", () => {
    const list = [
      record({ id: "zeta", follow: "2026-12-05" }),
      record({ id: "beta", follow: "2026-12-06" }),
      record({ id: "alpha", follow: "2026-12-05" }),
    ];
    expect(ids(dueFollowups(list, "2026-12-08"))).toEqual(["alpha", "zeta", "beta"]);
  });

  it("R3 due_followups returns an empty list when nothing is due", () => {
    expect(dueFollowups(apps, "2026-11-01")).toEqual([]);
  });
});

describe("R9 dates", () => {
  it("R9 todayInDublin uses Irish summer time (UTC+1)", () => {
    expect(todayInDublin(new Date("2026-07-01T23:30:00Z"))).toBe("2026-07-02");
  });

  it("R9 todayInDublin uses winter time (UTC+0)", () => {
    expect(todayInDublin(new Date("2026-12-08T23:30:00Z"))).toBe("2026-12-08");
  });

  it("R9 isIsoDate accepts real YYYY-MM-DD dates only", () => {
    expect(isIsoDate("2026-12-08")).toBe(true);
    expect(isIsoDate("2028-02-29")).toBe(true); // leap year
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2026-02-30")).toBe(false);
    expect(isIsoDate("08/12/2026")).toBe(false);
    expect(isIsoDate("2026-12-8")).toBe(false);
    expect(isIsoDate("")).toBe(false);
  });
});

describe("R3 due_followups (via MCP client)", () => {
  it("R3 server lists due_followups with a described date input", async () => {
    const client = await connectClient();
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "due_followups");
    expect(tool).toBeDefined();
    expect(tool!.inputSchema.required ?? []).toEqual([]);
    const props = tool!.inputSchema.properties as Record<string, { description?: string }>;
    expect(props.date!.description).toBeTruthy();
  });

  it("R3 due_followups returns due applications as JSON for a given date", async () => {
    const client = await connectClient();
    const result = await client.callTool({ name: "due_followups", arguments: { date: "2026-12-08" } });
    expect(result.isError).toBeFalsy();
    expect(ids(JSON.parse(textOf(result)))).toEqual([
      "stark-labs-ai-engineer",
      "acme-fintech-senior-frontend",
    ]);
  });

  it("R3 due_followups defaults to the injected today when no date is given", async () => {
    const client = await connectClient(SAMPLE_PATH, { today: fixedToday });
    const result = await client.callTool({ name: "due_followups", arguments: {} });
    expect(result.isError).toBeFalsy();
    expect(ids(JSON.parse(textOf(result)))).toEqual([
      "stark-labs-ai-engineer",
      "acme-fintech-senior-frontend",
    ]);
  });

  it("R3 due_followups says no applications match when nothing is due (not an error)", async () => {
    const client = await connectClient();
    const result = await client.callTool({ name: "due_followups", arguments: { date: "2026-11-01" } });
    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toBe("No applications match.");
  });

  it("R7 due_followups rejects a badly formatted date", async () => {
    const client = await connectClient();
    const result = await client.callTool({ name: "due_followups", arguments: { date: "08/12/2026" } });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("date must be a real date in YYYY-MM-DD format, e.g. 2026-12-08");
    expect(textOf(result)).not.toMatch(/\n\s+at /);
  });

  it("R7 due_followups rejects an impossible date", async () => {
    const client = await connectClient();
    const result = await client.callTool({ name: "due_followups", arguments: { date: "2026-02-30" } });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("date must be a real date in YYYY-MM-DD format");
  });

  it("R7 due_followups returns a plain-English error when the data file is broken", async () => {
    const dir = await tempDataDir();
    const path = await writeRaw(dir, "applications.json", "{ not json");
    const client = await connectClient(path, { today: fixedToday });
    const result = await client.callTool({ name: "due_followups", arguments: {} });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/is not valid JSON/);
  });
});

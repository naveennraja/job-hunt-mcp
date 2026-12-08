import { describe, it, expect, beforeAll } from "vitest";
import { join } from "node:path";
import { listApplications } from "../src/tools/list-applications.js";
import { loadApplications } from "../src/store.js";
import type { Application } from "../src/schema.js";
import { SAMPLE_PATH, connectClient, textOf, tempDataDir, writeRaw } from "./helpers.js";

let apps: Application[];
beforeAll(async () => {
  apps = await loadApplications(SAMPLE_PATH);
});

const ids = (list: Application[]) => list.map((a) => a.id);
const isNewestFirst = (list: Application[]) =>
  list.every((a, i) => i === 0 || Date.parse(list[i - 1]!.updated) >= Date.parse(a.updated));

describe("R1 list_applications (logic)", () => {
  it("R1 list_applications returns all records, newest updated first", () => {
    const result = listApplications(apps, {});
    expect(result).toHaveLength(12);
    expect(result[0]!.id).toBe("umbrella-health-ui-engineer"); // updated 2026-12-07
    expect(result.at(-1)!.id).toBe("globex-platform-engineer"); // updated 2026-11-14
    expect(isNewestFirst(result)).toBe(true);
  });

  it("R1 list_applications filters by status", () => {
    const result = listApplications(apps, { status: "Interviewing" });
    expect(ids(result)).toEqual(["stark-labs-ai-engineer", "acme-fintech-senior-frontend"]);
  });

  it("R1 list_applications filters by company substring, case-insensitive", () => {
    const result = listApplications(apps, { company: "GLOBEX" });
    expect(ids(result)).toEqual(["globex-senior-frontend", "globex-platform-engineer"]);
  });

  it("R1 list_applications matches agency + client company text", () => {
    const result = listApplications(apps, { company: "bluepeak" });
    expect(ids(result)).toEqual(["agency-bluepeak-client-bank-frontend"]);
  });

  it("R1 list_applications combines status and company filters", () => {
    const result = listApplications(apps, { status: "Rejected", company: "globex" });
    expect(ids(result)).toEqual(["globex-platform-engineer"]);
  });

  it("R1 list_applications returns an empty list when nothing matches", () => {
    expect(listApplications(apps, { company: "no-such-company" })).toEqual([]);
  });

  it("R1 list_applications does not mutate the input array", () => {
    const before = ids(apps);
    listApplications(apps, {});
    expect(ids(apps)).toEqual(before);
  });
});

describe("R1 list_applications (via MCP client)", () => {
  it("R1 server lists list_applications with status enum and descriptions", async () => {
    const client = await connectClient();
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "list_applications");
    expect(tool).toBeDefined();
    const props = tool!.inputSchema.properties as Record<string, { enum?: string[]; description?: string }>;
    expect(props.status!.enum).toEqual(["To apply", "Applied", "Interviewing", "Submitted", "Rejected", "Closed"]);
    expect(props.status!.description).toBeTruthy();
    expect(props.company!.description).toBeTruthy();
  });

  it("R1 list_applications returns matching records as JSON", async () => {
    const client = await connectClient();
    const result = await client.callTool({ name: "list_applications", arguments: { company: "globex" } });
    expect(result.isError).toBeFalsy();
    const records = JSON.parse(textOf(result)) as Application[];
    expect(ids(records)).toEqual(["globex-senior-frontend", "globex-platform-engineer"]);
  });

  it("R1 list_applications says so in plain English when nothing matches", async () => {
    const client = await connectClient();
    const result = await client.callTool({ name: "list_applications", arguments: { company: "zzz" } });
    expect(result.isError).toBeFalsy();
    expect(textOf(result)).toBe("No applications match.");
  });

  it("R7 list_applications rejects an unknown status (SDK validates before the handler)", async () => {
    const client = await connectClient();
    const result = await client.callTool({ name: "list_applications", arguments: { status: "Pending" } });
    expect(result.isError).toBe(true);
    const text = textOf(result);
    expect(text).toContain("status must be one of: To apply, Applied, Interviewing, Submitted, Rejected, Closed");
    expect(text).not.toMatch(/\n\s+at /); // no stack trace
  });

  it("R7 list_applications rejects a non-text company in plain English", async () => {
    const client = await connectClient();
    const result = await client.callTool({ name: "list_applications", arguments: { company: 42 } });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("company must be text");
  });

  it("R7 list_applications returns a plain-English error when the data file is broken", async () => {
    const dir = await tempDataDir();
    const path = await writeRaw(dir, "applications.json", "{ not json");
    const client = await connectClient(path);
    const result = await client.callTool({ name: "list_applications", arguments: {} });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/is not valid JSON/);
    expect(textOf(result)).not.toMatch(/\n\s+at /);
  });

  it("R7 list_applications returns a plain-English error when the data file is missing", async () => {
    const dir = await tempDataDir();
    const client = await connectClient(join(dir, "missing.json"));
    const result = await client.callTool({ name: "list_applications", arguments: {} });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/Could not read the applications file/);
  });
});

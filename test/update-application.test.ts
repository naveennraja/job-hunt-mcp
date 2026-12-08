import { describe, it, expect } from "vitest";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { updateApplication } from "../src/tools/update-application.js";
import { loadApplications, REAL_FILE } from "../src/store.js";
import { UserError } from "../src/errors.js";
import type { Application } from "../src/schema.js";
import { SAMPLE_PATH, connectClient, textOf, tempDataDir, copySampleTo } from "./helpers.js";

const NOW = new Date("2026-12-08T12:00:00.000Z");
const now = () => NOW;
const ACME = "acme-fintech-senior-frontend";

async function setup() {
  const dir = await tempDataDir();
  const path = await copySampleTo(dir, REAL_FILE);
  const client = await connectClient(path, { now });
  return { dir, path, client };
}

describe("R6 update_application (logic)", () => {
  it("R6 update_application changes only the given fields and sets updated", async () => {
    const apps = await loadApplications(SAMPLE_PATH);
    const before = apps.find((a) => a.id === ACME)!;
    const { app, apps: after } = updateApplication(apps, { id: ACME, status: "Rejected", next: "Move on" }, now);
    expect(app).toEqual({ ...before, status: "Rejected", next: "Move on", updated: "2026-12-08T12:00:00.000Z" });
    expect(after).toHaveLength(apps.length);
    expect(after.map((a) => a.id)).toEqual(apps.map((a) => a.id)); // order kept
    expect(apps.find((a) => a.id === ACME)).toEqual(before); // input not mutated
  });

  it("R6 update_application matches the id case-insensitively", async () => {
    const apps = await loadApplications(SAMPLE_PATH);
    const { app } = updateApplication(apps, { id: "  ACME-Fintech-Senior-Frontend ", fit: "Orange" }, now);
    expect(app.id).toBe(ACME);
    expect(app.fit).toBe("Orange");
  });

  it('R6 update_application can clear the follow date with ""', async () => {
    const apps = await loadApplications(SAMPLE_PATH);
    const { app } = updateApplication(apps, { id: ACME, follow: "" }, now);
    expect(app.follow).toBe("");
  });

  it("R6 update_application unknown id is an error", async () => {
    const apps = await loadApplications(SAMPLE_PATH);
    expect(() => updateApplication(apps, { id: "foo-bar", status: "Applied" }, now)).toThrow(
      'No application found with id "foo-bar". Use list_applications to see existing ids.',
    );
  });

  it("R7 update_application with no fields to change is an error", async () => {
    const apps = await loadApplications(SAMPLE_PATH);
    const err = (() => {
      try {
        updateApplication(apps, { id: ACME }, now);
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(UserError);
    expect((err as Error).message).toBe(
      "Nothing to update: give at least one field to change (company, role, status, fit, applied, source, follow, salary, mode, next, notes).",
    );
  });
});

describe("R6 update_application (via MCP client)", () => {
  it("R6 server lists update_application with only id required", async () => {
    const client = await connectClient();
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "update_application");
    expect(tool).toBeDefined();
    expect(tool!.inputSchema.required).toEqual(["id"]);
    const props = tool!.inputSchema.properties as Record<string, { description?: string }>;
    for (const name of ["id", "status", "follow", "notes"]) expect(props[name]?.description, name).toBeTruthy();
    expect(props.updated).toBeUndefined(); // set automatically, not an input
    expect(tool!.annotations?.readOnlyHint).toBe(false);
  });

  it("R6 update_application saves the change and returns the updated record", async () => {
    const { path, client } = await setup();
    const result = await client.callTool({
      name: "update_application",
      arguments: { id: ACME, status: "Submitted", follow: "2026-12-15" },
    });
    expect(result.isError).toBeFalsy();
    const app = JSON.parse(textOf(result)) as Application;
    expect(app).toMatchObject({ id: ACME, status: "Submitted", follow: "2026-12-15", updated: "2026-12-08T12:00:00.000Z" });

    const saved = await loadApplications(path);
    expect(saved).toHaveLength(12);
    expect(saved.find((a) => a.id === ACME)).toEqual(app);
  });

  it("R6 update_application change is seen by get_application and list_applications", async () => {
    const { client } = await setup();
    await client.callTool({ name: "update_application", arguments: { id: ACME, status: "Closed" } });
    const got = JSON.parse(textOf(await client.callTool({ name: "get_application", arguments: { id: ACME } })));
    expect(got.status).toBe("Closed");
    const list = JSON.parse(textOf(await client.callTool({ name: "list_applications", arguments: {} })));
    expect(list[0].id).toBe(ACME); // newest updated first
  });

  it("R6 update_application unknown id returns a plain-English error and changes nothing", async () => {
    const { path, client } = await setup();
    const before = await readFile(path, "utf8");
    const result = await client.callTool({ name: "update_application", arguments: { id: "foo-bar", status: "Applied" } });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe('No application found with id "foo-bar". Use list_applications to see existing ids.');
    expect(await readFile(path, "utf8")).toBe(before);
  });

  it("R6 update_application refuses when there is no real data file yet (sample is read-only)", async () => {
    const dir = await tempDataDir();
    const client = await connectClient(join(dir, REAL_FILE), { now });
    const sampleBefore = await readFile(SAMPLE_PATH, "utf8");
    const result = await client.callTool({ name: "update_application", arguments: { id: ACME, status: "Applied" } });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/sample data is read-only/);
    expect(await readFile(SAMPLE_PATH, "utf8")).toBe(sampleBefore);
  });

  it("R7 update_application rejects bad values in plain English", async () => {
    const { client } = await setup();
    const cases: [Record<string, unknown>, string][] = [
      [{ id: ACME, status: "Pending" }, "status must be one of"],
      [{ id: ACME, fit: "Red" }, "fit must be one of"],
      [{ id: ACME, follow: "15/12/2026" }, "follow must be a date in YYYY-MM-DD format or empty"],
      [{ id: ACME, company: "  " }, "company must not be empty"],
      [{ status: "Applied" }, "id is required"],
      [{ id: ACME }, "Nothing to update"],
    ];
    for (const [args, message] of cases) {
      const result = await client.callTool({ name: "update_application", arguments: args });
      expect(result.isError, message).toBe(true);
      expect(textOf(result)).toContain(message);
      expect(textOf(result)).not.toMatch(/\n\s+at /);
    }
  });
});

describe("R6 update_application source (where applied)", () => {
  const ASK =
    "Where did you apply? Ask the user: LinkedIn, Company site, Indeed, Agency, Referral or Other, then call update_application again with source.";
  const UMBRELLA = "umbrella-health-ui-engineer"; // To apply, no source

  it("R6 update_application refuses changing status to Applied when there is no source", async () => {
    const apps = await loadApplications(SAMPLE_PATH);
    expect(() => updateApplication(apps, { id: UMBRELLA, status: "Applied" }, now)).toThrow(ASK);
  });

  it("R6 update_application refuses changing status to Submitted when there is no source", async () => {
    const apps = await loadApplications(SAMPLE_PATH);
    expect(() => updateApplication(apps, { id: UMBRELLA, status: "Submitted" }, now)).toThrow(ASK);
  });

  it("R6 update_application allows status Applied together with a source", async () => {
    const apps = await loadApplications(SAMPLE_PATH);
    const { app } = updateApplication(apps, { id: UMBRELLA, status: "Applied", source: "Company site", applied: "2026-12-08" }, now);
    expect(app).toMatchObject({ status: "Applied", source: "Company site", applied: "2026-12-08" });
  });

  it("R6 update_application allows status Applied when the record already has a source", async () => {
    const apps = await loadApplications(SAMPLE_PATH);
    const { app } = updateApplication(apps, { id: "stark-labs-ai-engineer", status: "Applied" }, now); // source Agency
    expect(app.status).toBe("Applied");
  });

  it("R6 update_application can set the source on its own", async () => {
    const apps = await loadApplications(SAMPLE_PATH);
    expect(updateApplication(apps, { id: UMBRELLA, source: "Referral" }, now).app.source).toBe("Referral");
  });

  it("R6 update_application does not block other changes on records without a source", async () => {
    const apps = await loadApplications(SAMPLE_PATH);
    const { app } = updateApplication(apps, { id: "soylent-data-frontend", status: "Rejected" }, now); // Closed, no source
    expect(app.status).toBe("Rejected");
    const applied = apps.map((a) => (a.id === UMBRELLA ? { ...a, status: "Applied" as const } : a)); // Applied, no source
    expect(updateApplication(applied, { id: UMBRELLA, notes: "Chased by email" }, now).app.notes).toBe("Chased by email");
  });

  it("R6 update_application via client: Applied without source is refused and the file is unchanged", async () => {
    const { path, client } = await setup();
    const before = await readFile(path, "utf8");
    const result = await client.callTool({ name: "update_application", arguments: { id: UMBRELLA, status: "Applied" } });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(ASK);
    expect(await readFile(path, "utf8")).toBe(before);
  });
});

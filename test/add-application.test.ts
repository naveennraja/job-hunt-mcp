import { describe, it, expect } from "vitest";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { addApplication, makeId, slugify, type AddApplicationInput } from "../src/tools/add-application.js";
import { loadApplications, REAL_FILE } from "../src/store.js";
import { UserError } from "../src/errors.js";
import type { Application } from "../src/schema.js";
import { SAMPLE_PATH, connectClient, textOf, tempDataDir, copySampleTo } from "./helpers.js";

const NOW = new Date("2026-12-08T10:00:00.000Z");
const now = () => NOW;

const base: AddApplicationInput = {
  company: "Mastercard",
  role: "Senior Software Engineer",
  status: "Applied",
  fit: "Green",
  source: "LinkedIn",
};

function existing(overrides: Partial<Application>): Application {
  return {
    id: "x",
    company: "Mastercard",
    role: "Senior Software Engineer",
    status: "Applied",
    fit: "Green",
    applied: "2026-11-20",
    source: "",
    follow: "",
    salary: "",
    mode: "",
    next: "",
    notes: "",
    updated: "2026-11-20T00:00:00Z",
    ...overrides,
  };
}

/** Temp copy of the sample as the real file, plus a client connected to it with a fixed clock. */
async function setup() {
  const dir = await tempDataDir();
  const path = await copySampleTo(dir, REAL_FILE);
  const client = await connectClient(path, { now });
  return { dir, path, client };
}

describe("R5 add_application (logic)", () => {
  it("R5 add_application makes a kebab-case id from company and role", () => {
    expect(makeId("Acme Fintech", "Senior Frontend Engineer")).toBe("acme-fintech-senior-frontend-engineer");
    expect(makeId("Agency: BluePeak. Client: Global Bank", "Front End Developer (contract)")).toBe(
      "agency-bluepeak-client-global-bank-front-end-developer-contract",
    );
    expect(slugify("  Café Zürich  ")).toBe("cafe-zurich");
  });

  it('R5 add_application fills optional fields with "" and sets updated automatically', () => {
    const app = addApplication([], base, now);
    expect(app).toEqual({
      id: "mastercard-senior-software-engineer",
      company: "Mastercard",
      role: "Senior Software Engineer",
      status: "Applied",
      fit: "Green",
      applied: "",
      source: "LinkedIn",
      follow: "",
      salary: "",
      mode: "",
      next: "",
      notes: "",
      updated: "2026-12-08T10:00:00.000Z",
    });
  });

  it("R5 add_application keeps the optional fields it is given", () => {
    const app = addApplication(
      [],
      { ...base, applied: "2026-12-08", follow: "2026-12-15", salary: "EUR 100k", mode: "Remote", next: "Wait", notes: "Ref by Sam" },
      now,
    );
    expect(app).toMatchObject({ applied: "2026-12-08", follow: "2026-12-15", salary: "EUR 100k", mode: "Remote", next: "Wait", notes: "Ref by Sam" });
  });

  it("R5 add_application refuses a clash and tells Claude to ask for a job id", () => {
    const apps = [existing({ id: "mastercard-senior-software-engineer" })];
    const err = (() => {
      try {
        addApplication(apps, base, now);
      } catch (e) {
        return e as Error;
      }
    })();
    expect(err).toBeInstanceOf(UserError);
    expect(err!.message).toBe(
      'A similar application already exists: "mastercard-senior-software-engineer" (Applied, applied 2026-11-20). ' +
        "If it is the same job, use update_application instead. " +
        "Otherwise ask the user if this posting has a job id. If yes, call add_application again with jobId. " +
        'If not, call again with differentPosting: true and it will be saved as "mastercard-senior-software-engineer-2".',
    );
  });

  it("R5 add_application clash + jobId saves as company-role-<jobid>", () => {
    const apps = [existing({ id: "mastercard-senior-software-engineer" })];
    const app = addApplication(apps, { ...base, jobId: "REQ 4521/A" }, now);
    expect(app.id).toBe("mastercard-senior-software-engineer-req-4521-a");
  });

  it("R5 add_application clash + differentPosting saves as -2, then -3", () => {
    const apps = [existing({ id: "mastercard-senior-software-engineer" })];
    const second = addApplication(apps, { ...base, differentPosting: true }, now);
    expect(second.id).toBe("mastercard-senior-software-engineer-2");
    const third = addApplication([...apps, second], { ...base, differentPosting: true }, now);
    expect(third.id).toBe("mastercard-senior-software-engineer-3");
  });

  it("R5 add_application refuses when company-role-<jobid> already exists", () => {
    const apps = [
      existing({ id: "mastercard-senior-software-engineer" }),
      existing({ id: "mastercard-senior-software-engineer-req-4521" }),
    ];
    expect(() => addApplication(apps, { ...base, jobId: "REQ-4521" }, now)).toThrow(
      'An application with id "mastercard-senior-software-engineer-req-4521" already exists, so this posting is already saved. Use update_application to change it.',
    );
  });

  it("R5 add_application ignores jobId and differentPosting when there is no clash", () => {
    expect(addApplication([], { ...base, jobId: "REQ-1" }, now).id).toBe("mastercard-senior-software-engineer");
    expect(addApplication([], { ...base, differentPosting: true }, now).id).toBe("mastercard-senior-software-engineer");
  });

  it("R5 add_application treats existing ids case-insensitively", () => {
    const apps = [existing({ id: "Mastercard-Senior-Software-Engineer" })];
    expect(() => addApplication(apps, base, now)).toThrow(/A similar application already exists/);
  });

  it("R7 add_application rejects jobId together with differentPosting", () => {
    const apps = [existing({ id: "mastercard-senior-software-engineer" })];
    expect(() => addApplication(apps, { ...base, jobId: "REQ-1", differentPosting: true }, now)).toThrow(
      "Give either jobId or differentPosting, not both.",
    );
  });

  it("R7 add_application rejects a jobId with no letters or digits", () => {
    const apps = [existing({ id: "mastercard-senior-software-engineer" })];
    expect(() => addApplication(apps, { ...base, jobId: "///" }, now)).toThrow("jobId must contain letters or digits.");
  });

  it("R7 add_application rejects a company and role with no letters or digits", () => {
    expect(() => addApplication([], { ...base, company: "!!!", role: "???" }, now)).toThrow(
      "Could not make an id: company and role need some letters or digits.",
    );
  });
});

describe("R5 add_application (via MCP client)", () => {
  it("R5 server lists add_application with required company, role, status, fit", async () => {
    const client = await connectClient();
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "add_application");
    expect(tool).toBeDefined();
    expect([...(tool!.inputSchema.required ?? [])].sort()).toEqual(["company", "fit", "role", "status"]);
    const props = tool!.inputSchema.properties as Record<string, { description?: string }>;
    for (const name of ["company", "role", "status", "fit", "applied", "follow", "jobId", "differentPosting"]) {
      expect(props[name]?.description, name).toBeTruthy();
    }
    expect(tool!.annotations?.readOnlyHint).toBe(false);
  });

  it("R5 add_application saves the record and returns it", async () => {
    const { path, client } = await setup();
    const result = await client.callTool({
      name: "add_application",
      arguments: { company: "Mastercard", role: "Senior Software Engineer", status: "Applied", fit: "Green", source: "LinkedIn", applied: "2026-12-08" },
    });
    expect(result.isError).toBeFalsy();
    const app = JSON.parse(textOf(result)) as Application;
    expect(app.id).toBe("mastercard-senior-software-engineer");
    expect(app.updated).toBe("2026-12-08T10:00:00.000Z");

    const saved = await loadApplications(path);
    expect(saved).toHaveLength(13);
    expect(saved.at(-1)).toEqual(app);
  });

  it("R5 add_application persists: list_applications and get_application see the new record", async () => {
    const { client } = await setup();
    await client.callTool({
      name: "add_application",
      arguments: { company: "Mastercard", role: "Senior Software Engineer", status: "Applied", fit: "Green", source: "LinkedIn" },
    });
    const list = await client.callTool({ name: "list_applications", arguments: { company: "mastercard" } });
    expect((JSON.parse(textOf(list)) as Application[]).map((a) => a.id)).toEqual(["mastercard-senior-software-engineer"]);
    const got = await client.callTool({ name: "get_application", arguments: { id: "mastercard-senior-software-engineer" } });
    expect(got.isError).toBeFalsy();
  });

  it("R5 add_application clash flow: refuse, then differentPosting saves -2", async () => {
    const { path, client } = await setup();
    const args = { company: "Mastercard", role: "Senior Software Engineer", status: "Applied", fit: "Green", source: "LinkedIn" };
    await client.callTool({ name: "add_application", arguments: args });

    const before = await readFile(path, "utf8");
    const clash = await client.callTool({ name: "add_application", arguments: args });
    expect(clash.isError).toBe(true);
    expect(textOf(clash)).toMatch(/ask the user if this posting has a job id/);
    expect(await readFile(path, "utf8")).toBe(before); // refused add changes nothing

    const second = await client.callTool({ name: "add_application", arguments: { ...args, differentPosting: true } });
    expect(second.isError).toBeFalsy();
    expect((JSON.parse(textOf(second)) as Application).id).toBe("mastercard-senior-software-engineer-2");
  });

  it("R5 add_application creates data/applications.json when it does not exist", async () => {
    const dir = await tempDataDir();
    const path = join(dir, REAL_FILE);
    const client = await connectClient(path, { now });
    const result = await client.callTool({
      name: "add_application",
      arguments: { company: "Mastercard", role: "Senior Software Engineer", status: "To apply", fit: "Yellow" },
    });
    expect(result.isError).toBeFalsy();
    expect((await loadApplications(path)).map((a) => a.id)).toEqual(["mastercard-senior-software-engineer"]);
  });

  it("R7 add_application rejects a bad status, fit, date or empty company in plain English", async () => {
    const { client } = await setup();
    const ok = { company: "Mastercard", role: "Engineer", status: "Applied", fit: "Green", source: "LinkedIn" };
    const cases: [Record<string, unknown>, string][] = [
      [{ ...ok, status: "Pending" }, "status must be one of"],
      [{ ...ok, fit: "Red" }, "fit must be one of"],
      [{ ...ok, applied: "8 Dec" }, "applied must be a date in YYYY-MM-DD format or empty"],
      [{ ...ok, follow: "2026-02-30" }, "follow must be a date in YYYY-MM-DD format or empty"],
      [{ ...ok, company: "  " }, "company must not be empty"],
      [{ role: "Engineer", status: "Applied", fit: "Green", source: "LinkedIn" }, "company is required"],
    ];
    for (const [args, message] of cases) {
      const result = await client.callTool({ name: "add_application", arguments: args });
      expect(result.isError, message).toBe(true);
      expect(textOf(result)).toContain(message);
      expect(textOf(result)).not.toMatch(/\n\s+at /);
    }
  });

  it("R7 add_application with jobId and differentPosting returns a plain-English error", async () => {
    const { client } = await setup();
    const args = { company: "Globex", role: "Senior Frontend Engineer", status: "Applied", fit: "Green", source: "LinkedIn" };
    await client.callTool({ name: "add_application", arguments: args });
    const result = await client.callTool({
      name: "add_application",
      arguments: { ...args, jobId: "R-1", differentPosting: true },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe("Give either jobId or differentPosting, not both.");
  });

  it("R5 add_application never touches the sample file", async () => {
    const before = await readFile(SAMPLE_PATH, "utf8");
    const { client } = await setup();
    await client.callTool({
      name: "add_application",
      arguments: { company: "Mastercard", role: "Engineer", status: "Applied", fit: "Green", source: "LinkedIn" },
    });
    expect(await readFile(SAMPLE_PATH, "utf8")).toBe(before);
  });
});

describe("R5 add_application source (where applied)", () => {
  const ASK =
    "Where did you apply? Ask the user: LinkedIn, Company site, Indeed, Agency, Referral or Other, then call add_application again with source.";
  const { source: _source, ...noSource } = base;

  it("R5 add_application refuses status Applied without a source and tells Claude to ask", () => {
    expect(() => addApplication([], { ...noSource, status: "Applied" }, now)).toThrow(ASK);
  });

  it("R5 add_application refuses status Submitted without a source", () => {
    expect(() => addApplication([], { ...noSource, status: "Submitted" }, now)).toThrow(ASK);
  });

  it("R5 add_application allows To apply without a source", () => {
    expect(addApplication([], { ...noSource, status: "To apply" }, now).source).toBe("");
  });

  it("R5 add_application saves the source it is given", () => {
    expect(addApplication([], { ...noSource, status: "Applied", source: "Indeed" }, now).source).toBe("Indeed");
  });

  it("R5 add_application reports a duplicate before asking where they applied", () => {
    const apps = [existing({ id: "mastercard-senior-software-engineer" })];
    expect(() => addApplication(apps, noSource, now)).toThrow(/A similar application already exists/);
  });

  it("R5 add_application via client: Applied without source is refused and nothing is saved", async () => {
    const { path, client } = await setup();
    const before = await readFile(path, "utf8");
    const result = await client.callTool({
      name: "add_application",
      arguments: { company: "Initrode", role: "Engineer", status: "Applied", fit: "Green" },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(ASK);
    expect(await readFile(path, "utf8")).toBe(before);
  });

  it("R7 add_application rejects an unknown source in plain English", async () => {
    const { client } = await setup();
    const result = await client.callTool({
      name: "add_application",
      arguments: { company: "Initrode", role: "Engineer", status: "Applied", fit: "Green", source: "Glassdoor" },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("source must be one of: LinkedIn, Company site, Indeed, Agency, Referral, Other, or empty");
  });
});

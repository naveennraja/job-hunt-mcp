import { describe, it, expect, beforeAll } from "vitest";
import { getApplication } from "../src/tools/get-application.js";
import { loadApplications } from "../src/store.js";
import type { Application } from "../src/schema.js";
import { SAMPLE_PATH, connectClient, textOf, tempDataDir, writeRaw } from "./helpers.js";

let apps: Application[];
beforeAll(async () => {
  apps = await loadApplications(SAMPLE_PATH);
});

describe("R2 get_application (logic)", () => {
  it("R2 get_application returns the record for a known id", () => {
    const app = getApplication(apps, "acme-fintech-senior-frontend");
    expect(app?.company).toBe("Acme Fintech");
    expect(app?.status).toBe("Interviewing");
  });

  it("R2 get_application ignores case and surrounding spaces in the id", () => {
    expect(getApplication(apps, "  ACME-Fintech-Senior-Frontend ")?.id).toBe("acme-fintech-senior-frontend");
  });

  it("R2 get_application returns undefined for an unknown id", () => {
    expect(getApplication(apps, "no-such-id")).toBeUndefined();
  });
});

describe("R2 get_application (via MCP client)", () => {
  it("R2 server lists get_application with a described id input", async () => {
    const client = await connectClient();
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === "get_application");
    expect(tool).toBeDefined();
    expect(tool!.inputSchema.required).toEqual(["id"]);
    const props = tool!.inputSchema.properties as Record<string, { description?: string }>;
    expect(props.id!.description).toBeTruthy();
  });

  it("R2 get_application returns the record as JSON for a known id", async () => {
    const client = await connectClient();
    const result = await client.callTool({
      name: "get_application",
      arguments: { id: "Globex-Senior-Frontend" },
    });
    expect(result.isError).toBeFalsy();
    const app = JSON.parse(textOf(result)) as Application;
    expect(app.id).toBe("globex-senior-frontend");
    expect(app.status).toBe("Applied");
  });

  it("R2 get_application returns a plain-English not-found error for an unknown id", async () => {
    const client = await connectClient();
    const result = await client.callTool({ name: "get_application", arguments: { id: "foo-bar" } });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toBe(
      'No application found with id "foo-bar". Use list_applications to see existing ids.',
    );
  });

  it("R7 get_application rejects a missing id", async () => {
    const client = await connectClient();
    const result = await client.callTool({ name: "get_application", arguments: {} });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("id is required");
    expect(textOf(result)).not.toMatch(/\n\s+at /);
  });

  it("R7 get_application rejects an empty id", async () => {
    const client = await connectClient();
    const result = await client.callTool({ name: "get_application", arguments: { id: "   " } });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("id must not be empty");
  });

  it("R7 get_application returns a plain-English error when the data file is broken", async () => {
    const dir = await tempDataDir();
    const path = await writeRaw(dir, "applications.json", "{ not json");
    const client = await connectClient(path);
    const result = await client.callTool({
      name: "get_application",
      arguments: { id: "acme-fintech-senior-frontend" },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/is not valid JSON/);
    expect(textOf(result)).not.toMatch(/\n\s+at /);
  });
});

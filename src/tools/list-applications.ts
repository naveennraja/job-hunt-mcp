import { z } from "zod";
import { StatusSchema, type Application } from "../schema.js";
import { loadApplications } from "../store.js";
import { runTool, toolText, type ToolResult } from "../errors.js";

export const LIST_APPLICATIONS = "list_applications";

export const listApplicationsInput = {
  status: StatusSchema.optional().describe("Only return applications with this status."),
  company: z
    .string({ error: "company must be text" })
    .optional()
    .describe("Only return applications whose company contains this text (case-insensitive)."),
};

export type ListApplicationsInput = {
  status?: Application["status"];
  company?: string;
};

/** R1: filter by status and company substring (case-insensitive), newest `updated` first. */
export function listApplications(apps: Application[], input: ListApplicationsInput): Application[] {
  const company = input.company?.trim().toLowerCase();
  return apps
    .filter((a) => (input.status ? a.status === input.status : true))
    .filter((a) => (company ? a.company.toLowerCase().includes(company) : true))
    .sort((a, b) => Date.parse(b.updated) - Date.parse(a.updated));
}

export function listApplicationsHandler(dataPath?: string) {
  return (input: ListApplicationsInput): Promise<ToolResult> =>
    runTool(async () => {
      const apps = await loadApplications(dataPath);
      const matches = listApplications(apps, input);
      if (matches.length === 0) return toolText("No applications match.");
      return toolText(JSON.stringify(matches, null, 2));
    });
}

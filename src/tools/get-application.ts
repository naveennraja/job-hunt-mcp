import { z } from "zod";
import type { Application } from "../schema.js";
import { loadApplications } from "../store.js";
import { UserError, runTool, toolText, type ToolResult } from "../errors.js";

export const GET_APPLICATION = "get_application";

export const getApplicationInput = {
  id: z
    .string({ error: (issue) => (issue.input === undefined ? "id is required" : "id must be text") })
    .trim()
    .min(1, "id must not be empty")
    .describe("The application id, e.g. acme-fintech-senior-frontend (case-insensitive)."),
};

export type GetApplicationInput = { id: string };

const normalise = (id: string) => id.trim().toLowerCase();

/** R2: find one application by id, ignoring case and surrounding spaces. */
export function getApplication(apps: Application[], id: string): Application | undefined {
  const wanted = normalise(id);
  return apps.find((a) => normalise(a.id) === wanted);
}

export function getApplicationHandler(dataPath?: string) {
  return (input: GetApplicationInput): Promise<ToolResult> =>
    runTool(async () => {
      const apps = await loadApplications(dataPath);
      const app = getApplication(apps, input.id);
      if (!app) {
        throw new UserError(
          `No application found with id "${input.id}". Use list_applications to see existing ids.`,
        );
      }
      return toolText(JSON.stringify(app, null, 2));
    });
}

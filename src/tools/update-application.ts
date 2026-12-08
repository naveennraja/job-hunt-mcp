import { existsSync } from "node:fs";
import { StatusSchema, FitSchema, SourceSchema, NEEDS_SOURCE, askForSource, type Application } from "../schema.js";
import { loadApplications, saveApplications, resolveWritePath } from "../store.js";
import { isoDateOrEmpty } from "../dates.js";
import { UserError, runTool, toolText, type ToolResult } from "../errors.js";
import { getApplication, getApplicationInput } from "./get-application.js";
import { requiredText, optionalText } from "./add-application.js";

export const UPDATE_APPLICATION = "update_application";

const EDITABLE = ["company", "role", "status", "fit", "applied", "source", "follow", "salary", "mode", "next", "notes"] as const;
type Editable = (typeof EDITABLE)[number];

export const updateApplicationInput = {
  id: getApplicationInput.id.describe("Id of the application to change (case-insensitive)."),
  company: requiredText("company").optional().describe("New company name."),
  role: requiredText("role").optional().describe("New role title."),
  status: StatusSchema.optional().describe("New status."),
  fit: FitSchema.optional().describe("New fit: Green, Yellow or Orange."),
  applied: isoDateOrEmpty("applied").optional().describe('Date applied (YYYY-MM-DD), or "" to clear.'),
  source: SourceSchema.optional().describe(
    "Where the user applied: LinkedIn, Company site, Indeed, Agency, Referral or Other. Required when changing status to Applied or Submitted if the record has no source yet.",
  ),
  follow: isoDateOrEmpty("follow").optional().describe('Next follow-up date (YYYY-MM-DD), or "" to clear.'),
  salary: optionalText("salary").describe("Salary or rate, free text."),
  mode: optionalText("mode").describe("Location / hybrid / remote."),
  next: optionalText("next").describe("Next action."),
  notes: optionalText("notes").describe("Free-text notes (replaces the existing notes)."),
};

export type UpdateApplicationInput = { id: string } & Partial<Pick<Application, Editable>>;

/**
 * R6: apply the given fields to one application and set `updated`.
 * Returns the updated record and the full new list (order kept, input not mutated).
 */
export function updateApplication(
  apps: Application[],
  input: UpdateApplicationInput,
  now: () => Date,
): { app: Application; apps: Application[] } {
  const current = getApplication(apps, input.id);
  if (!current) {
    throw new UserError(`No application found with id "${input.id.trim()}". Use list_applications to see existing ids.`);
  }

  const changes: Partial<Pick<Application, Editable>> = {};
  for (const field of EDITABLE) {
    const value = input[field];
    if (value !== undefined) Object.assign(changes, { [field]: value });
  }
  if (Object.keys(changes).length === 0) {
    throw new UserError(`Nothing to update: give at least one field to change (${EDITABLE.join(", ")}).`);
  }

  const app: Application = { ...current, ...changes, updated: now().toISOString() };

  const becomesApplied =
    input.status !== undefined && input.status !== current.status && NEEDS_SOURCE.includes(input.status);
  if (becomesApplied && !app.source) {
    throw new UserError(askForSource(UPDATE_APPLICATION));
  }
  return { app, apps: apps.map((a) => (a === current ? app : a)) };
}

export type UpdateApplicationOptions = {
  /** File to read and write. Defaults to data/applications.json. */
  dataPath?: string;
  now?: () => Date;
};

export function updateApplicationHandler({ dataPath, now = () => new Date() }: UpdateApplicationOptions = {}) {
  return (input: UpdateApplicationInput): Promise<ToolResult> =>
    runTool(async () => {
      const path = dataPath ?? resolveWritePath();
      if (!existsSync(path)) {
        throw new UserError(
          `There is no ${path} yet, so you are looking at sample data. The sample data is read-only. ` +
            "Add an application with add_application first; that creates your own data file.",
        );
      }
      const result = updateApplication(await loadApplications(path), input, now);
      await saveApplications(path, result.apps);
      return toolText(JSON.stringify(result.app, null, 2));
    });
}

import { z } from "zod";
import { StatusSchema, FitSchema, SourceSchema, NEEDS_SOURCE, askForSource, type Application } from "../schema.js";
import { loadApplications, saveApplications, resolveWritePath } from "../store.js";
import { isoDateOrEmpty } from "../dates.js";
import { UserError, runTool, toolText, type ToolResult } from "../errors.js";

export const ADD_APPLICATION = "add_application";

export const requiredText = (field: string) =>
  z
    .string({ error: (issue) => (issue.input === undefined ? `${field} is required` : `${field} must be text`) })
    .trim()
    .min(1, `${field} must not be empty`);

export const optionalText = (field: string) => z.string({ error: `${field} must be text` }).optional();

export const addApplicationInput = {
  company: requiredText("company").describe("Company name. If via a recruiter, include agency and client."),
  role: requiredText("role").describe("Role title, e.g. Senior Software Engineer."),
  status: StatusSchema.describe("Current status."),
  fit: FitSchema.describe("How well the role fits: Green, Yellow or Orange."),
  applied: isoDateOrEmpty("applied").optional().describe("Date applied (YYYY-MM-DD), or leave out."),
  source: SourceSchema.optional().describe(
    "Where the user applied: LinkedIn, Company site, Indeed, Agency, Referral or Other. Required when status is Applied or Submitted; ask the user if unknown.",
  ),
  follow: isoDateOrEmpty("follow").optional().describe("Next follow-up date (YYYY-MM-DD), or leave out."),
  salary: optionalText("salary").describe("Salary or rate, free text."),
  mode: optionalText("mode").describe("Location / hybrid / remote."),
  next: optionalText("next").describe("Next action."),
  notes: optionalText("notes").describe("Free-text notes."),
  jobId: optionalText("jobId").describe(
    "Only after this tool reported a similar application: the employer's job/requisition id. Saved as company-role-<jobId>.",
  ),
  differentPosting: z
    .boolean({ error: "differentPosting must be true or false" })
    .optional()
    .describe(
      "Only after this tool reported a similar application and the user confirmed it is a different posting with no job id. Saved as company-role-2 (or -3, ...).",
    ),
};

export type AddApplicationInput = {
  company: string;
  role: string;
  status: Application["status"];
  fit: Application["fit"];
  applied?: string;
  source?: Application["source"];
  follow?: string;
  salary?: string;
  mode?: string;
  next?: string;
  notes?: string;
  jobId?: string;
  differentPosting?: boolean;
};

/** kebab-case: strip accents, lowercase, anything that isn't a letter or digit becomes "-". */
export function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function makeId(company: string, role: string): string {
  return slugify(`${company} ${role}`);
}

/**
 * R5: build the new record, choosing its id.
 * - company-role if free.
 * - On a clash: refuse, unless jobId (-> company-role-<jobId>) or differentPosting (-> company-role-2, -3, ...).
 * Throws UserError with guidance for Claude when it refuses.
 */
export function addApplication(apps: Application[], input: AddApplicationInput, now: () => Date): Application {
  const baseId = makeId(input.company, input.role);
  if (!baseId) throw new UserError("Could not make an id: company and role need some letters or digits.");

  const taken = new Set(apps.map((a) => a.id.toLowerCase()));
  const nextFree = () => {
    let n = 2;
    while (taken.has(`${baseId}-${n}`)) n++;
    return `${baseId}-${n}`;
  };

  let id = baseId;
  if (taken.has(baseId)) {
    if (input.jobId !== undefined && input.differentPosting) {
      throw new UserError("Give either jobId or differentPosting, not both.");
    }
    if (input.jobId !== undefined) {
      const jobSlug = slugify(input.jobId);
      if (!jobSlug) throw new UserError("jobId must contain letters or digits.");
      id = `${baseId}-${jobSlug}`;
      if (taken.has(id)) {
        throw new UserError(
          `An application with id "${id}" already exists, so this posting is already saved. Use update_application to change it.`,
        );
      }
    } else if (input.differentPosting) {
      id = nextFree();
    } else {
      const existing = apps.find((a) => a.id.toLowerCase() === baseId)!;
      throw new UserError(
        `A similar application already exists: "${existing.id}" (${existing.status}, ${existing.applied ? `applied ${existing.applied}` : "no applied date yet"}). ` +
          "If it is the same job, use update_application instead. " +
          "Otherwise ask the user if this posting has a job id. If yes, call add_application again with jobId. " +
          `If not, call again with differentPosting: true and it will be saved as "${nextFree()}".`,
      );
    }
  }

  // Checked after the id, so a duplicate is reported before asking where they applied.
  if (NEEDS_SOURCE.includes(input.status) && !input.source) {
    throw new UserError(askForSource(ADD_APPLICATION));
  }

  return {
    id,
    company: input.company,
    role: input.role,
    status: input.status,
    fit: input.fit,
    applied: input.applied ?? "",
    source: input.source ?? "",
    follow: input.follow ?? "",
    salary: input.salary ?? "",
    mode: input.mode ?? "",
    next: input.next ?? "",
    notes: input.notes ?? "",
    updated: now().toISOString(),
  };
}

export type AddApplicationOptions = {
  /** File to read and write. Defaults to data/applications.json (created on first add). */
  dataPath?: string;
  now?: () => Date;
};

export function addApplicationHandler({ dataPath, now = () => new Date() }: AddApplicationOptions = {}) {
  return (input: AddApplicationInput): Promise<ToolResult> =>
    runTool(async () => {
      const path = dataPath ?? resolveWritePath();
      const apps = await loadApplications(path, { missingOk: true });
      const app = addApplication(apps, input, now);
      await saveApplications(path, [...apps, app]);
      return toolText(JSON.stringify(app, null, 2));
    });
}

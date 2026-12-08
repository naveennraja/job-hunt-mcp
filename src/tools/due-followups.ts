import type { Application, Status } from "../schema.js";
import { loadApplications } from "../store.js";
import { isoDateInput, todayInDublin } from "../dates.js";
import { runTool, toolText, type ToolResult } from "../errors.js";

export const DUE_FOLLOWUPS = "due_followups";

/** Statuses that still need follow-ups (R3). Rejected and Closed are excluded. */
export const ACTIVE_STATUSES: readonly Status[] = ["To apply", "Applied", "Interviewing", "Submitted"];

export const dueFollowupsInput = {
  date: isoDateInput("date")
    .optional()
    .describe("Include follow-ups due on or before this date (YYYY-MM-DD). Defaults to today in Europe/Dublin."),
};

export type DueFollowupsInput = { date?: string };

/** R3: active applications with a follow date on or before `date`, oldest first (ties by id). */
export function dueFollowups(apps: Application[], date: string): Application[] {
  return apps
    .filter((a) => ACTIVE_STATUSES.includes(a.status))
    .filter((a) => a.follow !== "" && a.follow <= date) // ISO dates compare correctly as strings
    .sort((a, b) => a.follow.localeCompare(b.follow) || a.id.localeCompare(b.id));
}

export type DueFollowupsOptions = {
  dataPath?: string;
  /** Returns today's date as YYYY-MM-DD. Injectable so tests don't depend on the real clock. */
  today?: () => string;
};

export function dueFollowupsHandler({ dataPath, today = todayInDublin }: DueFollowupsOptions = {}) {
  return (input: DueFollowupsInput): Promise<ToolResult> =>
    runTool(async () => {
      const apps = await loadApplications(dataPath);
      const due = dueFollowups(apps, input.date ?? today());
      if (due.length === 0) return toolText("No applications match.");
      return toolText(JSON.stringify(due, null, 2));
    });
}

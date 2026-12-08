import { z } from "zod";
import { isoDateOrEmpty } from "./dates.js";

export const STATUSES = [
  "To apply",
  "Applied",
  "Interviewing",
  "Submitted",
  "Rejected",
  "Closed",
] as const;

export const FITS = ["Green", "Yellow", "Orange"] as const;

/** Status enum with a plain-English error message (R7). */
export const StatusSchema = z.enum(STATUSES, {
  error: `status must be one of: ${STATUSES.join(", ")}`,
});

export const FitSchema = z.enum(FITS, {
  error: `fit must be one of: ${FITS.join(", ")}`,
});

/** Where the application was made. */
export const SOURCES = ["LinkedIn", "Company site", "Indeed", "Agency", "Referral", "Other"] as const;

/** A source, or "" when not applied yet (R7 message lists the options). */
export const SourceSchema = z.enum(["", ...SOURCES], {
  error: `source must be one of: ${SOURCES.join(", ")}, or empty`,
});

/** Statuses that mean "I have applied": a source is required when a record moves into one of them. */
export const NEEDS_SOURCE: readonly Status[] = ["Applied", "Submitted"];

/** Plain-English refusal that tells Claude to ask the user where they applied. */
export function askForSource(tool: string): string {
  const options = `${SOURCES.slice(0, -1).join(", ")} or ${SOURCES.at(-1)}`;
  return `Where did you apply? Ask the user: ${options}, then call ${tool} again with source.`;
}

/** One application record, as stored in the JSON file (see SPEC data model). */
export const ApplicationSchema = z.object({
  id: z.string(),
  company: z.string(),
  role: z.string(),
  status: StatusSchema,
  fit: FitSchema,
  applied: isoDateOrEmpty("applied"),
  source: SourceSchema.default(""), // older files without source still load
  follow: isoDateOrEmpty("follow"),
  salary: z.string(),
  mode: z.string(),
  next: z.string(),
  notes: z.string(),
  updated: z.string(),
});

export type Application = z.infer<typeof ApplicationSchema>;
export type Status = z.infer<typeof StatusSchema>;

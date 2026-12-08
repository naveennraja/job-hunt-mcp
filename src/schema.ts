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

/** One application record, as stored in the JSON file (see SPEC data model). */
export const ApplicationSchema = z.object({
  id: z.string(),
  company: z.string(),
  role: z.string(),
  status: StatusSchema,
  fit: FitSchema,
  applied: isoDateOrEmpty("applied"),
  follow: isoDateOrEmpty("follow"),
  salary: z.string(),
  mode: z.string(),
  next: z.string(),
  notes: z.string(),
  updated: z.string(),
});

export type Application = z.infer<typeof ApplicationSchema>;
export type Status = z.infer<typeof StatusSchema>;

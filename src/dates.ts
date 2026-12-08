import { z } from "zod";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** R9: true only for a real calendar date written as YYYY-MM-DD. */
export function isIsoDate(value: string): boolean {
  const m = ISO_DATE.exec(value);
  if (!m) return false;
  const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

/** Tool input: a required real YYYY-MM-DD date, with a plain-English error (R7, R9). */
export function isoDateInput(field: string) {
  const message = `${field} must be a real date in YYYY-MM-DD format, e.g. 2026-12-08`;
  return z.string({ error: message }).refine(isIsoDate, { error: message });
}

/** Stored record field: a YYYY-MM-DD date or empty (R9). */
export function isoDateOrEmpty(field: string) {
  const message = `${field} must be a date in YYYY-MM-DD format or empty`;
  return z.string({ error: message }).refine((v) => v === "" || isIsoDate(v), { error: message });
}

/** R9: "today" as YYYY-MM-DD in Europe/Dublin. Pass `now` to make it deterministic. */
export function todayInDublin(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Dublin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

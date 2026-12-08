import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { ApplicationSchema, type Application } from "./schema.js";
import { UserError } from "./errors.js";

export const REAL_FILE = "applications.json";
export const SAMPLE_FILE = "sample-applications.json";

/** Default data directory: <repo>/data (works from src/ under tsx and from dist/ after build). */
export const DEFAULT_DATA_DIR = resolve(dirname(fileURLToPath(import.meta.url)), "..", "data");

/** P1: use the real file if it exists, otherwise the sample. */
export function resolveDataPath(dataDir: string = DEFAULT_DATA_DIR): string {
  const real = join(dataDir, REAL_FILE);
  return existsSync(real) ? real : join(dataDir, SAMPLE_FILE);
}

const ApplicationsFileSchema = z.array(ApplicationSchema);

/** Read and validate all applications. Throws UserError with a plain-English message on failure (R7). */
export async function loadApplications(path: string = resolveDataPath()): Promise<Application[]> {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch {
    throw new UserError(`Could not read the applications file at ${path}. Check that it exists.`);
  }

  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new UserError(`The applications file at ${path} is not valid JSON. Fix or restore it, then try again.`);
  }

  const parsed = ApplicationsFileSchema.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? ` (at ${issue.path.join(".")})` : "";
    throw new UserError(
      `The applications file at ${path} has an invalid record${where}: ${issue?.message ?? "unknown problem"}.`,
    );
  }
  return parsed.data;
}

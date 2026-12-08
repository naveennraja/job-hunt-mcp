import { existsSync } from "node:fs";
import { readFile, writeFile, rename, rm } from "node:fs/promises";
import { join, resolve, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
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

/** P1: writes always go to the real file (created on first write); the sample is never modified. */
export function resolveWritePath(dataDir: string = DEFAULT_DATA_DIR): string {
  return join(dataDir, REAL_FILE);
}

const ApplicationsFileSchema = z.array(ApplicationSchema);

export type LoadOptions = {
  /** Return [] instead of an error when the file does not exist (used before the first write). */
  missingOk?: boolean;
};

/** Read and validate all applications. Throws UserError with a plain-English message on failure (R7). */
export async function loadApplications(
  path: string = resolveDataPath(),
  options: LoadOptions = {},
): Promise<Application[]> {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (err) {
    if (options.missingOk && (err as NodeJS.ErrnoException).code === "ENOENT") return [];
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

/**
 * R8: atomic write. Validate, write a temp file in the same folder, then rename it over the target,
 * so the JSON file is never half-written. On failure the original file is untouched.
 */
export async function saveApplications(path: string, apps: Application[]): Promise<void> {
  const parsed = ApplicationsFileSchema.safeParse(apps);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const where = issue?.path.length ? ` (at ${issue.path.join(".")})` : "";
    throw new UserError(`Refusing to save an invalid record${where}: ${issue?.message ?? "unknown problem"}. Nothing was saved.`);
  }

  const tmp = join(dirname(path), `.${basename(path)}.${randomUUID()}.tmp`);
  try {
    await writeFile(tmp, JSON.stringify(parsed.data, null, 2) + "\n", "utf8");
    await rename(tmp, path);
  } catch {
    await rm(tmp, { force: true }).catch(() => {});
    throw new UserError(`Could not save the applications file at ${path}. Nothing was changed.`);
  }
}

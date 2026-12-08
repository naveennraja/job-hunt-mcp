import { describe, it, expect, vi, afterEach } from "vitest";
import { join } from "node:path";
import { readFile, readdir } from "node:fs/promises";
import {
  loadApplications,
  saveApplications,
  resolveDataPath,
  resolveWritePath,
  REAL_FILE,
  SAMPLE_FILE,
} from "../src/store.js";
import { UserError } from "../src/errors.js";
import type { Application } from "../src/schema.js";
import { SAMPLE_PATH, tempDataDir, copySampleTo, writeRaw } from "./helpers.js";

// Lets one R8 test make rename() fail, to prove the original file survives.
const renameControl = vi.hoisted(() => ({ fail: false }));
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    rename: async (...args: Parameters<typeof actual.rename>) => {
      if (renameControl.fail) throw new Error("simulated rename failure");
      return actual.rename(...args);
    },
  };
});
afterEach(() => {
  renameControl.fail = false;
});

describe("store (P1, R7, R9)", () => {
  it("P1 uses the sample file when the real file is missing", async () => {
    const dir = await tempDataDir();
    await copySampleTo(dir, SAMPLE_FILE);
    expect(resolveDataPath(dir)).toBe(join(dir, SAMPLE_FILE));
  });

  it("P1 uses the real file when it exists", async () => {
    const dir = await tempDataDir();
    await copySampleTo(dir, SAMPLE_FILE);
    await copySampleTo(dir, REAL_FILE);
    expect(resolveDataPath(dir)).toBe(join(dir, REAL_FILE));
  });

  it("P1 sample file loads and passes validation (12 records)", async () => {
    const apps = await loadApplications(SAMPLE_PATH);
    expect(apps).toHaveLength(12);
  });

  it("R7 reports a missing file in plain English", async () => {
    const dir = await tempDataDir();
    const err = await loadApplications(join(dir, "nope.json")).catch((e) => e);
    expect(err).toBeInstanceOf(UserError);
    expect(err.message).toMatch(/Could not read the applications file/);
  });

  it("R7 reports invalid JSON in plain English", async () => {
    const dir = await tempDataDir();
    const path = await writeRaw(dir, REAL_FILE, "{ not json");
    const err = await loadApplications(path).catch((e) => e);
    expect(err).toBeInstanceOf(UserError);
    expect(err.message).toMatch(/is not valid JSON/);
  });

  it("R7 reports an invalid record in plain English", async () => {
    const dir = await tempDataDir();
    const bad = [{ id: "x", company: "X", role: "Dev", status: "Pending" }];
    const path = await writeRaw(dir, REAL_FILE, JSON.stringify(bad));
    const err = await loadApplications(path).catch((e) => e);
    expect(err).toBeInstanceOf(UserError);
    expect(err.message).toMatch(/invalid record \(at 0\.status\): status must be one of/);
  });

  it("R9 rejects a record whose follow date is not YYYY-MM-DD", async () => {
    const dir = await tempDataDir();
    const sample = await loadApplications(SAMPLE_PATH);
    const bad = sample.map((a, i) => (i === 3 ? { ...a, follow: "8 Dec" } : a));
    const path = await writeRaw(dir, REAL_FILE, JSON.stringify(bad));
    const err = await loadApplications(path).catch((e) => e);
    expect(err).toBeInstanceOf(UserError);
    expect(err.message).toMatch(/invalid record \(at 3\.follow\): follow must be a date in YYYY-MM-DD format or empty/);
  });

  it("R9 rejects a record whose applied date is impossible", async () => {
    const dir = await tempDataDir();
    const sample = await loadApplications(SAMPLE_PATH);
    const bad = sample.map((a, i) => (i === 0 ? { ...a, applied: "2026-02-30" } : a));
    const path = await writeRaw(dir, REAL_FILE, JSON.stringify(bad));
    const err = await loadApplications(path).catch((e) => e);
    expect(err).toBeInstanceOf(UserError);
    expect(err.message).toMatch(/invalid record \(at 0\.applied\): applied must be a date in YYYY-MM-DD format or empty/);
  });

  it("R9 accepts empty applied and follow dates", async () => {
    const apps = await loadApplications(SAMPLE_PATH);
    expect(apps.some((a) => a.applied === "")).toBe(true);
    expect(apps.some((a) => a.follow === "")).toBe(true);
  });

  it("P1 writes always go to the real file, even when it does not exist yet", async () => {
    const dir = await tempDataDir();
    await copySampleTo(dir, SAMPLE_FILE);
    expect(resolveWritePath(dir)).toBe(join(dir, REAL_FILE));
  });

  it("R5 before the first add, a missing real file reads as no applications", async () => {
    const dir = await tempDataDir();
    expect(await loadApplications(join(dir, REAL_FILE), { missingOk: true })).toEqual([]);
  });
});

describe("R8 atomic writes", () => {
  it("R8 saveApplications writes valid JSON and leaves no temp files", async () => {
    const dir = await tempDataDir();
    const path = await copySampleTo(dir, REAL_FILE);
    const apps = await loadApplications(path);
    const changed = apps.slice(0, 3);
    await saveApplications(path, changed);
    expect(await loadApplications(path)).toEqual(changed);
    expect(await readdir(dir)).toEqual([REAL_FILE]);
  });

  it("R8 saveApplications creates the file if it does not exist", async () => {
    const dir = await tempDataDir();
    const path = join(dir, REAL_FILE);
    const [one] = await loadApplications(SAMPLE_PATH);
    await saveApplications(path, [one!]);
    expect(await loadApplications(path)).toEqual([one]);
    expect(await readdir(dir)).toEqual([REAL_FILE]);
  });

  it("R8 saveApplications leaves the original file untouched if the rename fails", async () => {
    const dir = await tempDataDir();
    const path = await copySampleTo(dir, REAL_FILE);
    const before = await readFile(path, "utf8");
    renameControl.fail = true;
    const err = await saveApplications(path, []).catch((e) => e);
    expect(err).toBeInstanceOf(UserError);
    expect(err.message).toMatch(/Could not save the applications file .* Nothing was changed\./);
    expect(await readFile(path, "utf8")).toBe(before);
    expect(await readdir(dir)).toEqual([REAL_FILE]); // temp file cleaned up
  });

  it("R8 saveApplications refuses to write invalid records and leaves the file untouched", async () => {
    const dir = await tempDataDir();
    const path = await copySampleTo(dir, REAL_FILE);
    const before = await readFile(path, "utf8");
    const bad = [{ id: "x", status: "Pending" }] as unknown as Application[];
    const err = await saveApplications(path, bad).catch((e) => e);
    expect(err).toBeInstanceOf(UserError);
    expect(err.message).toMatch(/Nothing was saved/);
    expect(await readFile(path, "utf8")).toBe(before);
  });
});

describe("source field (R5, R6)", () => {
  it('R5 source is read as "" when an older file has no source field', async () => {
    const dir = await tempDataDir();
    const sample = await loadApplications(SAMPLE_PATH);
    const old = sample.map(({ source: _source, ...rest }) => rest);
    const path = await writeRaw(dir, REAL_FILE, JSON.stringify(old));
    const apps = await loadApplications(path);
    expect(apps.every((a) => a.source === "")).toBe(true);
  });

  it("R7 an invalid source in the file is reported in plain English", async () => {
    const dir = await tempDataDir();
    const sample = await loadApplications(SAMPLE_PATH);
    const bad = sample.map((a, i) => (i === 2 ? { ...a, source: "Glassdoor" } : a));
    const path = await writeRaw(dir, REAL_FILE, JSON.stringify(bad));
    const err = await loadApplications(path).catch((e) => e);
    expect(err).toBeInstanceOf(UserError);
    expect(err.message).toMatch(
      /invalid record \(at 2\.source\): source must be one of: LinkedIn, Company site, Indeed, Agency, Referral, Other, or empty/,
    );
  });
});

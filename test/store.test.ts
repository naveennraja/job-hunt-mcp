import { describe, it, expect } from "vitest";
import { join } from "node:path";
import { loadApplications, resolveDataPath, REAL_FILE, SAMPLE_FILE } from "../src/store.js";
import { UserError } from "../src/errors.js";
import { SAMPLE_PATH, tempDataDir, copySampleTo, writeRaw } from "./helpers.js";

describe("store", () => {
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

  it("loads and validates all sample records", async () => {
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
});

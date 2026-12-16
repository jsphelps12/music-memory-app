import { describe, it, expect, vi, beforeEach } from "vitest";

const storage = await vi.hoisted(async () => (await import("./helpers/asyncStorageMock")).createAsyncStorageMock());
vi.mock("@react-native-async-storage/async-storage", () => ({ default: storage, ...storage }));

import {
  isBoolean,
  isNumber,
  isRecord,
  isString,
  isStringArray,
  isStringRecord,
  orNull,
  readJson,
  writeJson,
} from "../jsonStore";

beforeEach(() => storage.reset());

describe("readJson", () => {
  it("gives the fallback when nothing is stored", async () => {
    expect(await readJson("k", 3)).toBe(3);
  });

  it("gives the stored value", async () => {
    storage.seed("k", JSON.stringify(["a", "b"]));
    expect(await readJson<string[]>("k", [], isStringArray)).toEqual(["a", "b"]);
  });

  it("gives the fallback for a value that doesn't parse", async () => {
    storage.seed("k", "{not json");
    expect(await readJson("k", "x")).toBe("x");
  });

  it("gives the fallback for a value of the wrong shape", async () => {
    storage.seed("k", JSON.stringify({ a: 1 }));
    expect(await readJson<string[]>("k", [], isStringArray)).toEqual([]);
    storage.seed("k", JSON.stringify("yes"));
    expect(await readJson("k", false, isBoolean)).toBe(false);
  });

  it("gives the fallback when the read fails", async () => {
    storage.getItem.mockRejectedValueOnce(new Error("disk"));
    expect(await readJson("k", 0, isNumber)).toBe(0);
  });

  it("keeps a stored null when null is allowed", async () => {
    storage.seed("k", "null");
    expect(await readJson<string | null>("k", "fallback", orNull(isString))).toBeNull();
  });
});

describe("writeJson", () => {
  it("stores JSON", async () => {
    await writeJson("k", { a: "b" });
    expect(storage.map.get("k")).toBe('{"a":"b"}');
  });

  it("drops a failed write", async () => {
    storage.setItem.mockRejectedValueOnce(new Error("full"));
    await expect(writeJson("k", 1)).resolves.toBeUndefined();
  });
});

describe("checks", () => {
  it("tell the stored shapes apart", () => {
    expect(isNumber(1)).toBe(true);
    expect(isNumber(Number.NaN)).toBe(false);
    expect(isRecord({})).toBe(true);
    expect(isRecord([])).toBe(false);
    expect(isRecord(null)).toBe(false);
    expect(isStringRecord({ a: "b" })).toBe(true);
    expect(isStringRecord({ a: 1 })).toBe(false);
    expect(isStringArray(["a", 1])).toBe(false);
  });
});

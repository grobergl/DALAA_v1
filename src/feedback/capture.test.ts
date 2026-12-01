import { describe, expect, it, vi } from "vitest";
import { isCodeGone, once, PICTURE_CODE_GONE, pictureProblem } from "./capture";

function chunkLoadError() {
  const error = new Error("Failed to load chunk /_next/static/chunks/25krc87vvzx7z.js from module 63400");
  error.name = "ChunkLoadError";
  return error;
}

describe("pictureProblem", () => {
  it("tells the teacher to reload when a deploy removed the screenshot code (feedback 31dee5c9)", () => {
    expect(pictureProblem(chunkLoadError())).toBe(PICTURE_CODE_GONE);
    expect(PICTURE_CODE_GONE).toMatch(/Reload the page/);
    expect(PICTURE_CODE_GONE).toMatch(/can still be sent without one/);
  });

  it("recognizes the browsers' own wording for a dynamic import that couldn't be fetched", () => {
    for (const message of [
      "Failed to fetch dynamically imported module: https://x/_next/a.js",
      "Importing a module script failed.",
      "error loading dynamically imported module",
      "Loading chunk 123 failed.",
    ]) {
      expect(isCodeGone(new TypeError(message))).toBe(true);
    }
  });

  it("says nothing extra when the picture itself failed", () => {
    expect(pictureProblem(new Error("canvas too large"))).toBeNull();
    expect(pictureProblem("nope")).toBeNull();
    expect(pictureProblem(null)).toBeNull();
  });
});

describe("once", () => {
  it("loads once and shares the result", async () => {
    const load = vi.fn(async () => 7);
    const get = once(load);
    expect(await Promise.all([get(), get()])).toEqual([7, 7]);
    expect(await get()).toBe(7);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("tries again after a failed load", async () => {
    const load = vi.fn().mockRejectedValueOnce(chunkLoadError()).mockResolvedValueOnce("code");
    const get = once(load as () => Promise<string>);
    await expect(get()).rejects.toThrow(/Failed to load chunk/);
    expect(await get()).toBe("code");
    expect(load).toHaveBeenCalledTimes(2);
  });
});

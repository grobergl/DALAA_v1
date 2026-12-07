import { describe, expect, it, vi } from "vitest";
import { QueryTimeoutError, withTimeout } from "./client";

describe("query time limit (sign-in hung for 300 s, 2026-12-04 and 12-07)", () => {
  it("passes a query's answer through", async () => {
    expect(await withTimeout(Promise.resolve([1]), 50, () => {})).toEqual([1]);
  });

  it("gives up on a query that never answers, and drops the pool so the next one starts fresh", async () => {
    const reset = vi.fn();
    const never = new Promise<never>(() => {});
    await expect(withTimeout(never, 20, reset)).rejects.toBeInstanceOf(QueryTimeoutError);
    expect(reset).toHaveBeenCalledOnce();
  });

  it("passes a query's own error through without dropping the pool", async () => {
    const reset = vi.fn();
    await expect(withTimeout(Promise.reject(new Error("syntax")), 50, reset)).rejects.toThrow("syntax");
    expect(reset).not.toHaveBeenCalled();
  });
});

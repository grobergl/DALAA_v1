import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "@/db/scope";

/**
 * The guards themselves (D-057): who gets through, and that everyone else
 * gets a 404. `guards.test.ts` checks that every page and action calls one.
 */

let actor: Actor;
vi.mock("./current", () => ({ requireActor: async () => actor }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

const { requireAdminPortal, requireDepartmentAdmin, requireSuperUser } = await import("./guards");

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const person = (over: Partial<Actor>): Actor => ({ userId: "u", institutionId: "i", netId: "n", displayName: "N", isStaff: true, isAdmin: false, ...over });

describe("the portal guards", () => {
  beforeEach(() => {
    actor = person({});
  });

  it("lets a department's admin into that department only", async () => {
    actor = person({ departmentAdminOf: [A] });
    await expect(requireDepartmentAdmin(A)).resolves.toBe(actor);
    await expect(requireDepartmentAdmin(B)).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(requireAdminPortal()).resolves.toBe(actor);
    await expect(requireSuperUser()).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("lets a super user into every department and both portals", async () => {
    actor = person({ isAdmin: true });
    await expect(requireDepartmentAdmin(B)).resolves.toBe(actor);
    await expect(requireAdminPortal()).resolves.toBe(actor);
    await expect(requireSuperUser()).resolves.toBe(actor);
  });

  it("keeps a teacher who administers nothing out of everything", async () => {
    await expect(requireDepartmentAdmin(A)).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(requireAdminPortal()).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(requireSuperUser()).rejects.toThrow("NEXT_NOT_FOUND");
  });
});

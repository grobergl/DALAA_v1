import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { testDb } from "@/test/db";
import type { Db } from "@/db/types";
import { devPasswordMatches } from "./dev";
import { secretsMatch, signInWithPassword, type PasswordProvider } from "./password";

/** A fake Supabase: accounts in a map. */
function fakeProvider(accounts: Record<string, string> = {}) {
  const calls: string[] = [];
  const provider: PasswordProvider = {
    async verify(email, password) {
      calls.push(`verify ${email}`);
      return accounts[email] === password;
    },
  };
  return { provider, calls };
}

afterEach(() => vi.unstubAllEnvs());

describe("secretsMatch", () => {
  it("matches only the same secret", () => {
    expect(secretsMatch("abc", "abc")).toBe(true);
    expect(secretsMatch("abc", "abd")).toBe(false);
    expect(secretsMatch("abc", "abcd")).toBe(false);
    expect(secretsMatch("", "x")).toBe(false);
  });

  it("still guards the dev sign-in password", () => {
    vi.stubEnv("DEV_SIGN_IN_PASSWORD", "dev-pw");
    expect(devPasswordMatches("dev-pw")).toBe(true);
    expect(devPasswordMatches("nope")).toBe(false);
  });
});

describe("admin sign-in outside Canvas (D-047)", () => {
  let db: Db;
  let inst: string;

  beforeEach(async () => {
    db = await testDb();
    [{ id: inst }] = await db.query<{ id: string }>("select id from institutions");
  });

  async function user(externalId: string, email: string | null = null) {
    const [row] = await db.query<{ id: string }>(
      "insert into users (institution_id, external_id, display_name, email) values ($1, $2, $2, $3) returning id",
      [inst, externalId, email],
    );
    return row.id;
  }
  const allow = (externalId: string, isAdmin: boolean) =>
    db.query("insert into staff_allowlist (institution_id, external_id, is_admin) values ($1, $2, $3)", [inst, externalId, isAdmin]);

  it("signs an admin in to their existing account", async () => {
    const id = await user("nathan@dalaa.test");
    await allow("nathan@dalaa.test", true);
    const { provider } = fakeProvider({ "nathan@dalaa.test": "right" });
    expect(await signInWithPassword(db, inst, { email: " Nathan@DALAA.test ", password: "right" }, provider)).toEqual({
      ok: true,
      userId: id,
    });
  });

  it("finds an admin whose login ID isn't their email by the email on the account", async () => {
    const id = await user("nmcc", "nathan@dalaa.test");
    await allow("nmcc", true);
    const { provider } = fakeProvider({ "nathan@dalaa.test": "right" });
    expect(await signInWithPassword(db, inst, { email: "nathan@dalaa.test", password: "right" }, provider)).toEqual({ ok: true, userId: id });
  });

  it("refuses a right password on an account that isn't an admin: teachers and students use Canvas", async () => {
    await user("teacher@dalaa.test");
    await allow("teacher@dalaa.test", false);
    await user("student@dalaa.test");
    const { provider } = fakeProvider({ "teacher@dalaa.test": "right", "student@dalaa.test": "right", "nobody@dalaa.test": "right" });
    for (const email of ["teacher@dalaa.test", "student@dalaa.test", "nobody@dalaa.test"]) {
      expect(await signInWithPassword(db, inst, { email, password: "right" }, provider), email).toEqual({
        ok: false,
        reason: "not-admin",
      });
    }
  });

  it("makes a super admin's account on their first sign-in, and nobody else's", async () => {
    await allow("lucy@dalaa.test", true);
    await allow("teacher@dalaa.test", false);
    const { provider } = fakeProvider({ "lucy@dalaa.test": "right", "teacher@dalaa.test": "right" });
    const first = await signInWithPassword(db, inst, { email: "lucy@dalaa.test", password: "right" }, provider);
    expect(first).toMatchObject({ ok: true });
    // The same account next time.
    expect(await signInWithPassword(db, inst, { email: "lucy@dalaa.test", password: "right" }, provider)).toEqual(first);
    // Wrong password: no account made.
    await allow("late@dalaa.test", true);
    expect(await signInWithPassword(db, inst, { email: "late@dalaa.test", password: "wrong" }, provider)).toMatchObject({ ok: false });
    expect(await signInWithPassword(db, inst, { email: "teacher@dalaa.test", password: "right" }, provider)).toEqual({ ok: false, reason: "not-admin" });
    const made = (await db.query<{ external_id: string }>("select external_id from users order by external_id")).map((r) => r.external_id);
    expect(made).toEqual(["lucy@dalaa.test"]);
  });

  it("lets a department admin in, who is on no allowlist (D-053)", async () => {
    const id = await user("chair@byu.test");
    const [{ id: dept }] = await db.query<{ id: string }>(
      "insert into departments (institution_id, name) values ($1, 'Business') returning id",
      [inst],
    );
    await db.query("insert into department_members (department_id, user_id, role) values ($1, $2, 'admin')", [dept, id]);
    const { provider } = fakeProvider({ "chair@byu.test": "right" });
    expect(await signInWithPassword(db, inst, { email: "chair@byu.test", password: "right" }, provider)).toEqual({ ok: true, userId: id });
  });

  it("prefers the account whose login ID is the email over one that only has it as its email", async () => {
    const owner = await user("nathan@dalaa.test");
    await user("nmcc", "nathan@dalaa.test");
    await allow("nathan@dalaa.test", true);
    await allow("nmcc", true);
    const { provider } = fakeProvider({ "nathan@dalaa.test": "right" });
    expect(await signInWithPassword(db, inst, { email: "nathan@dalaa.test", password: "right" }, provider)).toEqual({
      ok: true,
      userId: owner,
    });
  });

  it("refuses a wrong password, and a bad email before asking Supabase", async () => {
    await user("nathan@dalaa.test");
    await allow("nathan@dalaa.test", true);
    const { provider, calls } = fakeProvider({ "nathan@dalaa.test": "right" });
    expect(await signInWithPassword(db, inst, { email: "nathan@dalaa.test", password: "wrong" }, provider)).toEqual({
      ok: false,
      reason: "password",
    });
    expect(await signInWithPassword(db, inst, { email: "not an email", password: "right" }, provider)).toEqual({
      ok: false,
      reason: "bad-email",
    });
    expect(calls).toEqual(["verify nathan@dalaa.test"]);
  });
});

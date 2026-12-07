import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * D-057's security rule, as a test: every page, layout, route handler and
 * server action in the superuser portal calls `requireSuperUser()` before
 * anything else, and every one under a department's admin pages
 * (`/admin/d/[departmentId]`) calls `requireDepartmentAdmin(` first. A layout
 * checking is never enough on its own (a server action can be called without
 * it rendering), so each file is checked for itself.
 *
 * A static scan of the source, so a new file is covered the day it's added.
 */

const APP = join(process.cwd(), "src", "app");

/** Pages, layouts, route handlers and "use server" files under `dir`. */
function serverEntryFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return serverEntryFiles(path);
    if (/^(page|layout)\.tsx$|^route\.ts$/.test(name)) return [path];
    if (/\.tsx?$/.test(name) && /^\s*["']use server["']/.test(readFileSync(path, "utf8"))) return [path];
    return [];
  });
}

/**
 * Statements allowed before the guard because they only read the request:
 * the route's params, and form fields.
 */
const PRELUDE = [
  /^const\s+(\w+|\{[^}]*\})\s*=\s*await\s+(props\.)?params;/,
  /^const\s+\w+\s*=\s*String\(form\.get\("[\w-]+"\)(\s*\?\?\s*"")?\);/,
];

/** The text from `open` (an opening bracket) to its matching close, exclusive. */
function matched(source: string, open: number, pair: "()" | "{}"): { inner: string; end: number } {
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === pair[0]) depth++;
    else if (source[i] === pair[1] && --depth === 0) return { inner: source.slice(open + 1, i), end: i };
  }
  throw new Error("unbalanced brackets");
}

/**
 * Each exported function in `source`, and whether `guard` is the first thing
 * it does. Anything exported that this can't check (an arrow function, a
 * re-export) counts as unguarded, so a new shape has to be looked at.
 */
function exportsGuarded(source: string, guard: string): { name: string; guarded: boolean }[] {
  const found: { name: string; guarded: boolean }[] = [];
  for (const m of source.matchAll(/export\s+(?:default\s+)?(?:async\s+)?function\s*(\w*)\s*\(/g)) {
    const params = matched(source, m.index + m[0].length - 1, "()");
    // The body opens at the first "{" outside the return type's angle brackets.
    let i = params.end + 1;
    for (let angle = 0; i < source.length && !(source[i] === "{" && angle === 0); i++) {
      if (source[i] === "<") angle++;
      else if (source[i] === ">" && source[i - 1] !== "=") angle--;
    }
    const body = matched(source, i, "{}").inner;
    let rest = body.trimStart();
    for (let more = true; more; ) {
      more = false;
      for (const p of PRELUDE) {
        const hit = rest.match(p);
        if (hit) {
          rest = rest.slice(hit[0].length).trimStart();
          more = true;
        }
      }
    }
    const guarded =
      /^async\b/.test(m[0].replace(/^export\s+(default\s+)?/, "")) &&
      new RegExp(`^(const\\s+(\\w+|\\{[^}]*\\})\\s*=\\s*)?await\\s+${guard.replace(/[()]/g, "\\$&")}`).test(rest);
    found.push({ name: m[1] || "default", guarded });
  }
  for (const m of source.matchAll(/export\s+(?:const|let|var)\s+(\w+)|export\s*\{([^}]*)\}/g)) {
    const name = m[1] ?? m[2].trim();
    // Next's route segment config (`export const dynamic = ...`) isn't a way in.
    if (!/^(metadata|dynamic|revalidate|runtime|maxDuration|fetchCache|preferredRegion)$/.test(name)) found.push({ name, guarded: false });
  }
  return found;
}

function unguarded(dir: string, guard: string): string[] {
  return serverEntryFiles(dir).flatMap((file) =>
    exportsGuarded(readFileSync(file, "utf8"), guard)
      .filter((e) => !e.guarded)
      .map((e) => `${relative(APP, file)}: ${e.name}`),
  );
}

describe("the portals' guards (D-057)", () => {
  it("every superuser page, layout, route and action calls requireSuperUser() first", () => {
    const dir = join(APP, "(superuser)", "superuser");
    expect(serverEntryFiles(dir).length).toBeGreaterThan(3);
    expect(unguarded(dir, "requireSuperUser()")).toEqual([]);
  });

  it("All departments in the admin portal calls requireSuperUser() first", () => {
    const dir = join(APP, "(admin)", "admin", "all");
    expect(serverEntryFiles(dir).length).toBeGreaterThan(0);
    expect(unguarded(dir, "requireSuperUser()")).toEqual([]);
  });

  it("every page, route and action of a department's admin pages calls requireDepartmentAdmin( first", () => {
    const dir = join(APP, "(admin)", "admin", "d");
    expect(serverEntryFiles(dir).length).toBeGreaterThan(6);
    expect(unguarded(dir, "requireDepartmentAdmin(")).toEqual([]);
  });
});

describe("the scan itself", () => {
  const guard = "requireSuperUser()";

  it("passes a guard that comes first, after reading params or form fields", () => {
    const source = `
      export default async function Page({ params }: PageProps<"/x/[id]">) {
        const { id } = await params;
        const actor = await requireSuperUser();
        return <p>{id}</p>;
      }
      export async function act(form: FormData): Promise<{ ok: boolean }> {
        const id = String(form.get("id") ?? "");
        await requireSuperUser();
        return { ok: !!id };
      }`;
    expect(exportsGuarded(source, guard)).toEqual([
      { name: "Page", guarded: true },
      { name: "act", guarded: true },
    ]);
  });

  it("fails a missing guard, a late one, a sync function and an arrow function", () => {
    const source = `
      export async function none() { await db().query("select 1"); }
      export async function late() { const rows = await db().query("x"); await requireSuperUser(); }
      export function sync() { requireSuperUser(); }
      export const arrow = async () => { await requireSuperUser(); };
      export const dynamic = "force-dynamic";`;
    expect(exportsGuarded(source, guard)).toEqual([
      { name: "none", guarded: false },
      { name: "late", guarded: false },
      { name: "sync", guarded: false },
      { name: "arrow", guarded: false },
    ]);
  });
});

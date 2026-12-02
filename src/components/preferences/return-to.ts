/**
 * Where a DALAA-preferences form sends the teacher back to (2026-12-02): the
 * same parts live on a course's Setup → DALAA preferences and on /settings.
 * Only those pages, so a form can't be pointed somewhere else; anything else
 * goes to /settings.
 */

const ALLOWED = /^\/(settings|courses\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\/setup(\/[a-z-]+)?)?)$/i;

export function safeReturn(raw: unknown): string {
  const path = typeof raw === "string" ? raw.split(/[?#]/)[0] : "";
  return ALLOWED.test(path) ? path : "/settings";
}

/** `path` with a query string added. */
export const withQuery = (path: string, q: string) => (q ? `${path}?${q}` : path);

/**
 * Which API requests View as refuses (D-053, R26/R29), by path alone so the
 * proxy can decide without the database. Pages and server actions are
 * refused in src/auth/current.ts; this covers the API routes, which run
 * before any page could say so:
 *
 * - every change (anything but GET/HEAD) to /api, except Canvas's LTI
 *   launches (they sign someone in afresh) and feedback reports (filed as
 *   the real admin, R37);
 * - the Canvas connection, even on GET: it would link the person's Canvas.
 */
export function refusedWhileViewing(method: string, path: string): boolean {
  if (!path.startsWith("/api/")) return false;
  if (path.startsWith("/api/canvas/")) return true;
  if (method === "GET" || method === "HEAD") return false;
  return !(path.startsWith("/api/lti/") || path === "/api/feedback");
}

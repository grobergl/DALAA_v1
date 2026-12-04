/**
 * The Canvas LTI 1.3 JSON configuration for DALAA (served at /api/lti/config).
 * It matches the developer key already installed on gitgrade (ralph/PLAN.md),
 * so an admin can paste this URL to set up another Canvas the same way.
 */

export const LTI_SCOPES = [
  "https://purl.imsglobal.org/spec/lti-ags/scope/lineitem",
  "https://purl.imsglobal.org/spec/lti-ags/scope/lineitem.readonly",
  "https://purl.imsglobal.org/spec/lti-ags/scope/result.readonly",
  "https://purl.imsglobal.org/spec/lti-ags/scope/score",
  "https://purl.imsglobal.org/spec/lti-nrps/scope/contextmembership.readonly",
];

/** DALAA's LTI endpoints under `appUrl`, the public origin, e.g. https://dalaa-v1.vercel.app. */
export function ltiUrls(appUrl: string) {
  const base = appUrl.replace(/\/+$/, "");
  return {
    base,
    login: `${base}/api/lti/login`,
    launch: `${base}/api/lti/launch`,
    jwks: `${base}/api/lti/jwks`,
  };
}

/** The public origin for a request: APP_URL when set, else the request's own. */
export function appUrl(request: Request): string {
  return process.env.APP_URL?.trim() || new URL(request.url).origin;
}

/** The public origin inside a server action or page, which has headers but no Request: APP_URL when set. */
export function appUrlFromHeaders(headers: Headers): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured;
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? "localhost:3000";
  const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(host);
  return `${headers.get("x-forwarded-proto") ?? (local ? "http" : "https")}://${host}`;
}

/** What Canvas shows for DALAA in a course's menu (and as the tool's name). */
export const COURSE_MENU_LABEL = "Study Chat";

export function canvasConfig(appUrl: string) {
  const { base, login, launch, jwks } = ltiUrls(appUrl);
  return {
    title: COURSE_MENU_LABEL,
    description: "AI-assisted learning activities: students study, chat and get feedback; grades go to the Canvas gradebook.",
    oidc_initiation_url: login,
    target_link_uri: launch,
    public_jwk_url: jwks,
    scopes: LTI_SCOPES,
    custom_fields: {
      login_id: "$Canvas.user.loginId",
      canvas_course_id: "$Canvas.course.id",
      canvas_user_id: "$Canvas.user.id",
      // The course's sub-account, so its course joins that department (D-053).
      canvas_account_id: "$Canvas.account.id",
    },
    extensions: [
      {
        domain: new URL(base).host,
        platform: "canvas.instructure.com",
        privacy_level: "public",
        settings: {
          text: COURSE_MENU_LABEL,
          placements: [
            // Teacher-only (Nathan, 2026-12-01, D-020): students reach their
            // work through Canvas assignments, never DALAA's course menu entry.
            // Canvas reads this when the developer key is saved again.
            {
              placement: "course_navigation",
              message_type: "LtiResourceLinkRequest",
              target_link_uri: launch,
              text: COURSE_MENU_LABEL,
              visibility: "admins",
            },
            {
              placement: "assignment_selection",
              message_type: "LtiDeepLinkingRequest",
              target_link_uri: launch,
              text: COURSE_MENU_LABEL,
            },
            // Study Chat in a new Canvas assignment's Submission Type dropdown:
            // the same Deep Linking picker as assignment_selection, one step shorter.
            {
              placement: "submission_type_selection",
              message_type: "LtiDeepLinkingRequest",
              target_link_uri: launch,
              text: COURSE_MENU_LABEL,
            },
          ],
        },
      },
    ],
  };
}

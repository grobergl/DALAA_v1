# Progress

Running log for `ralph/PLAN.md` (admin and superuser portals overhaul, D-057,
2026-12-06). One entry per pass, newest at the bottom:
`## <UTC time> · T<nn> <title> · done|partial|blocked`.

## 2026-12-07 06:58 UTC · T01 The portal shell, OpenRouter-style · done
- New `src/components/portal-shell.tsx` (server: ViewAsBar, skip link, sticky top bar with logo, title, switcher slot, top links, name, Sign out; FeedbackButton) and `portal-sidebar.tsx` (client: grouped links with Phosphor icons, `aria-current`; sidebar from 768px, a sideways-scrolling row under the top bar below, current link scrolled into view).
- Pure part in `src/components/portal-nav.ts`: icons are named (`PortalIcon`), not components, so server layouts can pass them to the client sidebar; `currentPortalLink` marks only the most specific matching link. The admin portal's links live in `src/app/(admin)/admin/nav.ts` (`adminNav`), same links and access rules as before. Tests: `src/components/portal-nav.test.ts`.
- `src/app/(admin)/admin/layout.tsx` now uses `PortalShell`; no routes moved. No release note (admins only, nothing a teacher sees).
- Browser check on the dev server already running on :3001: super user (natetest) on every admin page at 1280 and 390; department admin at both widths (Department only; /admin/team and /admin/models 404). Locally there is no `ralph.t04` user and sample admins can't use the dev sign-in, so I made `sample.ana.torres@example.edu` a temporary admin of "Sample: Economics" and deleted that row afterwards.

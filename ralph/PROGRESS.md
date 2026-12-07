# Progress

Running log for `ralph/PLAN.md` (admin and superuser portals overhaul, D-057,
2026-12-06). One entry per pass, newest at the bottom:
`## <UTC time> · T<nn> <title> · done|partial|blocked`.

## 2026-12-07 06:58 UTC · T01 The portal shell, OpenRouter-style · done
- New `src/components/portal-shell.tsx` (server: ViewAsBar, skip link, sticky top bar with logo, title, switcher slot, top links, name, Sign out; FeedbackButton) and `portal-sidebar.tsx` (client: grouped links with Phosphor icons, `aria-current`; sidebar from 768px, a sideways-scrolling row under the top bar below, current link scrolled into view).
- Pure part in `src/components/portal-nav.ts`: icons are named (`PortalIcon`), not components, so server layouts can pass them to the client sidebar; `currentPortalLink` marks only the most specific matching link. The admin portal's links live in `src/app/(admin)/admin/nav.ts` (`adminNav`), same links and access rules as before. Tests: `src/components/portal-nav.test.ts`.
- `src/app/(admin)/admin/layout.tsx` now uses `PortalShell`; no routes moved. No release note (admins only, nothing a teacher sees).
- Browser check on the dev server already running on :3001: super user (natetest) on every admin page at 1280 and 390; department admin at both widths (Department only; /admin/team and /admin/models 404). Locally there is no `ralph.t04` user and sample admins can't use the dev sign-in, so I made `sample.ana.torres@example.edu` a temporary admin of "Sample: Economics" and deleted that row afterwards.

## 2026-12-07 07:05 UTC · T02 Guards and the superuser portal · done
- `src/auth/guards.ts` replaces `src/app/(admin)/admin/guard.ts`: `requireSuperUser()`, `requireAdminPortal()` (now the admin layout's check), `requireDepartmentAdmin(id)`, and `superUserOrDepartment()` for `/admin`. `back()` and `Notices` moved to `src/components/portal-back.ts` / `portal-notices.tsx` so both portals share them; `back()` revalidates whichever portal the path is in.
- New `src/app/(superuser)/superuser/`: layout on `PortalShell` ("Superuser · DALAA team"), `nav.ts` (People, Settings only for now), `/superuser` redirects to People until T03's Overview. Team → `/superuser/people`, Settings (daily alert) → `/superuser/settings`, actions moved with them, each calling `requireSuperUser()` first. Screen text now says "super user". `/admin/team` and `/admin/settings` redirect in `next.config.ts` (a non-super user lands on the same 404). `PortalSwitch` in both top bars, super users only.
- `src/auth/guards.test.ts`: static scan of every page, layout, route and "use server" file under `(superuser)/superuser` (guard must be first; reading params/form fields may come before it; arrow exports count as unguarded) and the same for `(admin)/admin/d` with `requireDepartmentAdmin(` (vacuous until T06), plus tests of the scanner itself. Verified: removing the guard from `superuser/settings/actions.ts` failed the test naming `dailyAlertAction`; restored, green.
- Browser (dev server :3001): natetest at 1280 and 390, every superuser page, the redirects, Save on the daily alert round-trips. Department admin (`sample.ana.torres@example.edu` made temporary admin of Sample: Economics, row deleted after): 404 on `/superuser`, `/superuser/people`, `/superuser/settings` and both redirects at both widths, no portal switch shown.
- No release note (nothing a teacher sees). Full suite: 121 files, 865 tests green.

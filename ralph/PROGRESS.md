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

## 2026-12-07 07:20 UTC · T03a Feedback and Models move to the superuser portal · done
- T03 was too big for one pass: split in TASKS.md into T03a (Feedback, Models; this pass) and T03b (Overview, Logs, the CSV).
- `git mv` of `src/app/(teacher)/settings/feedback` → `src/app/(superuser)/superuser/feedback` and `src/app/(admin)/admin/models` → `src/app/(superuser)/superuser/models`; pages and actions now call `requireSuperUser()` first (the feedback pages used `actor.isAdmin`, the model actions only `requireActor()` with the check inside `src/ai/model-list.ts`). Guard scan covers them and is green.
- Redirects in `next.config.ts`: `/admin/models` and `/settings/feedback/:rest*` (query kept, so `?from=` back links from Help still work); a non-super user lands on the same 404. `feedbackBack`/`reportHref` (`src/feedback/back.ts`) and `src/feedback/actions.ts` revalidation point at `/superuser/feedback`. Sidebars: superuser gains Feedback and Models; the admin portal loses Models.
- Teacher-side Settings: "See feedback reports" replaced by "Open the superuser portal" (super users only, as before). Help's per-report links for super users now open `/superuser/feedback/<id>`. Also updated `.claude/skills/fix-bug/SKILL.md` to the new address.
- Browser (dev :3001): natetest at 1280 and 390 on both pages and the redirects; `sample.ana.torres@example.edu` (on the allowlist, not super user) gets 404 on `/superuser/feedback`, `/superuser/models`, `/settings/feedback`, `/settings/feedback/<id>`, `/admin/models` at both widths. No local feedback reports exist, so the report detail page was only checked by its 404. Full suite 121 files, 865 tests green. No release note (nothing a teacher sees).

## 2026-12-07 07:16 UTC · T03b Overview and Logs in the superuser portal · done
- `git mv` of today's `/admin` overview to `src/app/(superuser)/superuser/page.tsx` (guard now `requireSuperUser()`, links point at `/superuser`), plus an "Open feedback" tile (open reports, the same count the Feedback page shows, via `listReports`). `/admin` itself now just redirects to `/admin/departments` for everyone (until T06); the unused `superUserOrDepartment` guard is gone, and the admin sidebar lost Overview.
- New `src/ai/logs.ts` (`recentCalls` with department / model / failed-only filters, newest first, max 200, cost NULL kept NULL; `loggedModels`; `errorKindLabel`) with PGlite tests in `src/ai/logs.test.ts`. New `/superuser/logs` page: time, what for (`purposeLabel`), model, department, course, result (answered / by a backup / why it failed), tokens, cost ("teacher's key" under own-key calls).
- CSV route moved to `/superuser/logs/usage.csv` and now calls `requireSuperUser()` first (guard scan covers it); `/admin/usage.csv` redirects in `next.config.ts` with its query. Superuser sidebar: Overview · Logs · Feedback · Models · People · Settings.
- Browser (dev :3001): natetest at 1280 and 390 on Overview and Logs, failed-only filter, `/admin` → Departments, the old CSV address downloads from the new one. `sample.ana.torres@example.edu` gets 404 on `/superuser`, `/superuser/logs`, the CSV and the old CSV address. Full suite 122 files, 869 tests green. No release note (nothing a teacher sees).
- Note: latency isn't in Logs yet; T12 adds the column.

## 2026-12-07 07:40 UTC · T04 CHECKPOINT A · done
- Lint, typecheck, tests green on Node 22 (122 files, 869 tests); branch clean and pushed.
- No migrations in section A (nothing under `db/migrations` differs from `main`), so nothing applied to production.
- PR #235 "Admin and superuser portals, part 1: the shell, guards, and the superuser portal" had already been opened and merged at this branch's HEAD (`e3f2523`, merged 07:28 UTC) before this pass; I found it rather than opening it, so the body wasn't written in this pass.
- Pulled `main` into the branch (merge commit `590cca5`); its production deployment is READY.
- Smoke test: `/api/health` → `{"ok":true,"db":"up"}`, `/api/lti/jwks` returns 1 key, `/` 200, and `/superuser` 404 signed out.

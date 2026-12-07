# Roadmap

*Updated 2026-12-07 (D-057: the admin and superuser portals); D-047: DALAA
is an LTI 1.3 tool inside Canvas only.
Mirrors the GitHub project board. Nothing under "Later" is committed: it gets
built when the pilot shows a need.*

## Done

- **The chassis:** Next.js + Postgres, plain SQL migrations, CI, one scope
  builder for every ownership check, the Canvas-style UI shell (D-032).
- **LTI 1.3 in a real Canvas** (`gitgrade.opencanvaslms.org`, D-020):
  - launch and sign-in
  - class list (NRPS)
  - adding an activity from Canvas (Deep Linking) or from DALAA (Assign,
    D-034)
  - sending grades (AGS) with reconciliation
  - the new-tab fallback when the frame drops cookies
- **Study Chat**, the first tool (D-021):
  - a six-step wizard that drafts from the teacher's materials (D-034, D-037)
  - eleven modes in seven kinds
  - the student's read-then-chat screen (D-036, D-040), with dictation (D-038)
  - AI grading against a rubric, teacher changes with reasons, disputes
    (D-045)
  - a practice run with a simulated student
- **Results:** one Gradebook with Canvas status and disputes (D-046), and
  Insights per assignment, as a dashboard (D-035).
- **Materials:** paste, upload (PDFs shown as pages), web pages, Canvas pages
  and files (OAuth), teacher-only notes (D-043).
- **Feedback** from any page, with a screenshot, and an inbox (D-042).
- **Two portals outside Canvas** (D-057): the admin portal (`/admin`), where
  department admins set budgets and models and see usage, and the superuser
  portal (`/superuser`), where the DALAA team handles feedback, people,
  departments, the model list and logs. Every course is in a department.

## Now — the pilot on gitgrade

A pilot teacher uses it in the test Canvas and files feedback. Fixes ship in
small PRs and overnight batches (`ralph/`).

## Next — BYU

1. **Get DALAA approved at BYU as an LTI tool:** the security and privacy
   review (`SECURITY-AND-DATA.md`), FERPA, who installs the two developer keys.
2. **Choose the AI provider BYU approves** for student work, with
   no-training and no-retention terms.
3. **Retention and deletion:** how long student work is kept after a term,
   and removing a student's data on request.
4. **Move to a BYU server** (Node + Postgres, the standalone build): backups,
   monitoring, then point the Canvas keys at it.
5. **Accessibility review** (WCAG 2.2 AA) of the student screens.

## Later — after the pilot

Parent: #35. Each theme is one issue with a checklist.

| Theme | Includes | Board |
|---|---|---|
| Teams & TeamProof | Canvas group sync, team submissions, membership snapshots, peer evaluation, team grades with individual adjustments | #50 |
| Roles & permissions | TA, course designer, support; section-scoped access; overrides; substitutes; view-as-student; full audit | #51 |
| Authoring & reuse | Import from another course, course copy, archive/restore, draft vs. published versions | #52 |
| AI content builders | Rubrics, objectives, question variants, scenarios, feedback rules, accessibility checker, quality review, convert materials | #53 |
| Material grounding | Linked sources, citations/page refs, versioned source snapshots, AI source allowlist | #54 |
| Student experience | WCAG 2.2 AA audit, mobile polish, hints/retries/timers controls, accommodation overrides | #55 |
| Readiness & pretests | Diagnostic pretests, prerequisites, branching/exemption, pre vs. post | #56 |
| AI & prompt mgmt | Done 2026-12-07 (D-053, D-056, D-057): departments pay for AI with budgets set in the admin portal (warn, or an optional hard stop), the DALAA team's model list and departments' picks, daily messages per student, usage read-only on Setup → AI and usage; a teacher's own OpenRouter key where allowed. Still to come: a school's own key (BYU) above its teachers, card payments, prompt tests, model comparison, rollback | #57 |
| Review & disputes | Review-queue states, annotations, retry/evidence requests, disputes, confidence indicators | #58 |
| Monitoring & alerts | Neutral focus/screen-switch events, thresholds, live dashboard | #59 |
| Analytics & research | By objective/question, misconceptions, cross-section, AI vs. instructor, de-identified export | #60 |
| Notifications | Reminders, review/failure alerts, feedback-ready notices | #61 |
| Reliability at scale | Job queues, concurrency, load testing, ops dashboards, DR | #62 |
| Data portability | Full course export, archival reports, restore testing, retention schedules, student record access | #63 |
| Admin & support | Feature flags, troubleshooting, health dashboards, support queue, config history | #64 |
| Canvas quiz import | After BYU confirms Classic vs. New Quizzes | #28 |
| Convert between tools | Explicit schema mappings (D-009) | #29 |

## Beyond BYU (distant)

Only once the pilot proves the product.

| Theme | Includes | Board |
|---|---|---|
| Other institutions | Several Canvas registrations, per-school settings and approved models | #30, #66, #67 |
| LTI extras | Canvas group sync | #2 |
| Other LMSs | An LMS-neutral layer over LTI | #68 |

---

## Explicitly not planned

- Automatic grade posting or automatic roster deletion — ever.
- AI making misconduct determinations — ever.
- Charging for setup (S-003 / D-006).
- One everything-app (S-001 / D-001).

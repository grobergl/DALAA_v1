# Contributing

Nathan reviews and merges every pull request. Thanks for helping.

## The flow

1. Branch from the latest `main`: `git fetch && git switch -c <short-name> origin/main`.
2. Make a small change: one idea per PR, under about 400 changed lines.
3. Run the checks (Node 22, from `.nvmrc`):
   ```bash
   npm run lint && npm run typecheck && npm test
   ```
   For a UI change, look at it in a browser at desktop width and at 390px.
4. Open a PR to `main`. The template has a short checklist. CI runs the same
   checks, and the `ci-ok` check must pass.
5. **Don't merge it, and don't turn on auto-merge.** Nathan reviews it and
   merges it, and he applies any migration to production first.

Running it locally: `README.md` → *Run it locally*. You don't need any
production secrets; there's a local database and a test sign-in.

## Before you write code

- **`CLAUDE.md`:** the project's rules, and why each one exists. Most were
  learned from a real bug in Quizzer, MakeTheCase or DAALAA.
- **`docs/DECISIONS.md`:** every product decision, dated. If your change
  makes a new decision, add a dated bullet under the closest entry.
- **`docs/CANVAS.md`:** DALAA runs only inside Canvas, as an LTI 1.3 tool
  (D-047). Don't add sign-in, course setup or rosters that work without a
  launch.

The rules that matter most in review:
- **Shared code doesn't branch on a tool's name.** Each tool lives in its
  own folder under `src/tools/`.
- **Every Canvas call goes through `src/lti/` or `src/canvas/`.**
- **Every ownership check goes through the one scope builder**
  (`src/db/scope.ts`).
- **Teacher-only material never reaches a student's browser.**
- **Grades go to Canvas only when a teacher presses Send.** Nothing is
  overwritten, and NULL is not zero.
- **Migrations:**
  - Add a new file under `db/migrations/`; never edit one that's applied.
  - Additive only (a new table or index, or a nullable column).
  - Every new table gets `enable row level security`.
- **Plain language on screen:** no "variant", "schema" or "scope" for
  teachers or students.
- **Don't run Prettier;** the repo isn't formatted with it.

## Using an AI coding agent

Fine, and much of this repo was built that way. Start it in the repo folder
so it reads `CLAUDE.md`. That file tells agents working for anyone but Nathan
to open the PR and stop: no merging and nothing in production.

# Scripts

Run from the repo root with Node 22. None of these run in the app.

| Script | What it does | Run |
|---|---|---|
| `migrate.mts` | Applies `db/migrations/` in order to `DATABASE_URL`; safe to run twice | `npm run migrate` |
| `migrate-prod.sh` | Applies migrations to **production**: pulls production's settings into a temp file, uses the direct connection, deletes the file. Nathan only (`CLAUDE.md` → *How we ship*) | `scripts/migrate-prod.sh` |
| `staff.mts` | The staff allowlist: who's a teacher outside Canvas and who's an admin | `npm run staff -- add <login-id> [--admin]`, `remove`, `list` |
| `feedback.mts` | Reads in-app feedback reports and records fixes, for the bug loop and `/fix-bug`. `--prod` reads production; it can change only a report's status and priority | `npm run feedback -- list`, `show <id>`, … |
| `ai-smoke.mts` | One real call to each AI model: checks the gateway key and model names | `npx tsx --env-file=.env.local scripts/ai-smoke.mts` |
| `draft-smoke.mts` | One real Study Chat draft from a sample case | `npx tsx --env-file=.env.local scripts/draft-smoke.mts [mode]` |
| `chat-smoke.mts` | One real Study Chat conversation with scripted student messages, on a throwaway course | `npx tsx --env-file=.env.local scripts/chat-smoke.mts` |
| `grade-smoke.mts` | Grades a finished smoke chat with the real grader and prints the result | `npx tsx --env-file=.env.local scripts/grade-smoke.mts [attempt-id]` |

The smoke scripts make real AI calls (cents each) and write to the database
in `.env.local`. Use them against a local database.

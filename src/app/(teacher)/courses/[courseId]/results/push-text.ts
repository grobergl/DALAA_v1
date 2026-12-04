/**
 * What "Send grades to Canvas" tells the teacher: the push plan's categories
 * in plain words, the result summary carried back to the Grading tab in the
 * URL, and why Canvas refused.
 */

import type { PushFailure, PushSummary, RefusedStudent, SendResult } from "@/lti/grades";
import type { PushCategory } from "@/results/push-plan";

export const CATEGORY: Record<PushCategory, { title: string; detail: string }> = {
  send: { title: "Will be sent", detail: "New or higher than the grade in Canvas." },
  lowered: {
    title: "Lower than the grade in Canvas",
    detail: "Canvas has a higher grade for these students. They're sent only if you tick the box.",
  },
  changed_in_canvas: {
    title: "Changed in Canvas",
    detail: "Someone changed these grades in Canvas after DALAA sent them. DALAA won't overwrite them.",
  },
  not_in_canvas: {
    title: "Not known to Canvas yet",
    detail: "Press Refresh from Canvas at the top of Results, or have them open DALAA from Canvas once, then send again.",
  },
  points_mismatch: {
    title: "Graded out of different points",
    detail: "These were graded when the assignment was worth different points. DALAA won't rescale them.",
  },
  unchanged: { title: "Already in Canvas", detail: "Canvas already has this grade." },
  not_graded: {
    title: "Not graded yet",
    detail: "Nothing is sent for them. They don't get a zero, and they don't hold back the others.",
  },
};

/** The order the preview lists categories in: what needs a decision first. */
export const PREVIEW_ORDER: PushCategory[] = [
  "lowered",
  "changed_in_canvas",
  "not_in_canvas",
  "points_mismatch",
  "send",
  "unchanged",
  "not_graded",
];

type Refusal = Extract<SendResult, { ok: false }>["reason"];

export const REFUSAL: Record<Refusal, string> = {
  not_found: "That assignment isn't published in a course you teach.",
  not_linked: "This course wasn't opened from Canvas, so DALAA can't send its grades there.",
  no_gradebook: "Canvas didn't tell DALAA where this course's gradebook is. Open DALAA from the course in Canvas once, then try again.",
  refused: "Canvas refused the request. Check that DALAA is still installed in this course.",
  unavailable: "Canvas didn't answer. Nothing was recorded as sent; try again in a minute.",
  points_mismatch: "The Canvas column is out of different points than this assignment, so nothing was sent.",
  in_progress: "These grades are still being sent. Reload in a moment.",
  bad_key: "Something went wrong with that click. Reload the page and try again.",
  needs_preview: "There's something to decide first.",
};

/** Why Canvas didn't take grades, and what to do (feedback 3ad0e5ab, fdec6a2c: "the button does nothing"). */
export const FAILURE: Record<PushFailure, string> = {
  rejected: "Canvas turned them down, so they weren't recorded as sent. Try again; if it happens again, send feedback from this page so we can look.",
  forbidden: "Canvas didn't let DALAA send grades to this course. Check that DALAA is still installed in the course, then try again.",
  not_found: "Canvas couldn't find the assignment's column or these students. Open DALAA from the course in Canvas once, then try again.",
  unavailable: "Canvas didn't answer. Nothing was recorded as sent; try again in a minute.",
};

const FAILURES = Object.keys(FAILURE) as PushFailure[];

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The Grading tab's query for a finished push, and back. */
export function summaryQuery(activityId: string, s: PushSummary): URLSearchParams {
  const q = new URLSearchParams({ pushed: activityId, sent: String(s.sent), failed: String(s.failed) });
  for (const [category, n] of Object.entries(s.skipped)) if (n) q.set(`skip_${category}`, String(n));
  if (s.failed && s.why) q.set("why", s.why);
  return q;
}

export function readSummary(q: Record<string, string | string[] | undefined>): PushSummary {
  const n = (key: string) => {
    const v = Number(q[key]);
    return Number.isInteger(v) && v > 0 ? v : 0;
  };
  const skipped: PushSummary["skipped"] = {};
  for (const category of PREVIEW_ORDER) if (n(`skip_${category}`)) skipped[category] = n(`skip_${category}`);
  const why = FAILURES.find((f) => f === q.why);
  return { sent: n("sent"), failed: n("failed"), skipped, ...(why ? { why } : {}) };
}

/** At most this many names in the banner; the rest are counted. */
const NAMES_SHOWN = 5;

function names(refused: RefusedStudent[]): string {
  const shown = refused.slice(0, NAMES_SHOWN).map((r) => (r.studentView ? `${r.name} (Student View)` : r.name));
  const more = refused.length - shown.length;
  return more > 0 ? `${shown.join(", ")} and ${more} more` : shown.join(", ");
}

/**
 * Canvas makes a new Student View test student each time Student View is
 * reset, and turns down grades for the old one (feedback 1b203924).
 */
export const OLD_TEST_STUDENT =
  "Canvas makes a new Student View test student each time Student View is reset and turns down grades for the old one. Real students aren't affected, and nothing needs fixing.";

/** Canvas refused only Student View test students, all of them named: nothing for the teacher to fix. */
export function onlyTestStudentsRefused(s: PushSummary, refused: RefusedStudent[]): boolean {
  return s.failed > 0 && refused.length === s.failed && refused.every((r) => r.studentView);
}

/**
 * The result, one sentence per kind, for the line under the assignment.
 * `refused` names who Canvas didn't take (src/lti/grades.ts lastPushRefused);
 * when they're all Student View test students, that's said plainly instead
 * of "try again".
 */
export function summaryLines(s: PushSummary, refused: RefusedStudent[] = []): string[] {
  const lines = s.sent ? [`Sent ${plural(s.sent, "grade", "grades")} to Canvas.`] : s.failed ? [] : ["No new grades to send."];
  if (s.failed) {
    const who = refused.length === s.failed ? `: ${names(refused)}` : "";
    const why = onlyTestStudentsRefused(s, refused) ? OLD_TEST_STUDENT : FAILURE[s.why ?? "unavailable"];
    lines.push(`Canvas didn't take ${plural(s.failed, "grade", "grades")}${who}. ${why}`);
  }
  for (const category of PREVIEW_ORDER) {
    const n = s.skipped[category];
    if (n) lines.push(`${CATEGORY[category].title}: ${plural(n, "student", "students")}.`);
  }
  // "Is it not sending because not everyone has submitted?" (feedback 1b203924): no.
  if (s.skipped.not_graded) {
    lines.push("Students not graded yet are skipped. Each graded student is sent on their own, so they don't hold back the others.");
  }
  return lines;
}

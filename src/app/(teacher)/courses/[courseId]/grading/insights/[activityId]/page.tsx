import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LocalTime } from "@/components/local-time";
import { loadTaughtCourse } from "@/courses/load";
import { db } from "@/db/client";
import { finishedCount, getBrief, type BriefItem, type ClassBrief } from "@/results/brief";
import { listCourseGrades, testChats, testChatsNote } from "@/results/grading";
import { classInsights, weakestCriteria, type ClassInsights } from "@/results/insights";
import { activityPace, ENDED_LABEL, minutesLabel, type Pace } from "@/results/pace";
import {
  BarRow,
  Histogram,
  Panel,
  pointsFormat,
  share,
  StackedBar,
  StatTile,
  studentsLabel,
  TakeawayRow,
  TallyRow,
} from "@/results/insights-charts";
import { InsightsButton } from "../../insights-button";
import { AskPanel } from "./ask-panel";
import { CopyList } from "./copy-list";
import { gradesPath } from "../../view";

export const metadata: Metadata = { title: "Insights" };

// "Analyze conversations" reads every finished conversation in one AI call.
export const maxDuration = 300;

const OUTCOME: Record<string, string> = {
  busy: "The conversations are already being read. Wait a minute, then reload this page.",
  failed: "The AI didn't finish reading the conversations. Try again in a minute.",
  nothing_finished: "No one has finished yet, so there's nothing to read.",
  not_found: "We couldn't find that activity.",
};

/**
 * One assignment's Insights, as a dashboard (D-035; 2026-11-28, Nathan): the
 * numbers that matter as tiles, then panels side by side: where students got
 * stuck, what to use in class, and the charts, with Ask below. The tiles,
 * "Didn't get to" and the charts come free from saved data; the rest from
 * Get insights, which reads the finished conversations only when the teacher
 * asks. Quotes are anonymous until the teacher shows names; until then no
 * name is in the page at all.
 */
export default async function AssignmentInsightsPage({ params, searchParams }: PageProps<"/courses/[courseId]/grading/insights/[activityId]">) {
  const { courseId, activityId } = await params;
  const { actor, course } = await loadTaughtCourse(courseId);
  const assignment = (await listCourseGrades(db(), actor, course.id)).find((a) => a.activityId === activityId);
  if (!assignment) notFound();
  const q = await searchParams;
  const names = q.names === "1";
  const [view, saved, finished] = await Promise.all([
    classInsights(db(), actor, activityId),
    getBrief(db(), actor, activityId),
    finishedCount(db(), activityId),
  ]);
  if (!view || !saved) notFound();
  // After the teaching check above: classInsights returns NULL for an activity the actor doesn't teach.
  const pace = await activityPace(db(), activityId);

  const base = `/courses/${course.id}/grading`;
  const here = `${base}/insights/${activityId}`;
  const students = assignment.students.filter((s) => !s.studentView);
  // Who each quote is from, by attempt: only filled once the teacher shows names.
  const nameOf = new Map(names ? assignment.students.flatMap((s) => (s.attemptId ? [[s.attemptId, s.name] as const] : [])) : []);
  const who = (attemptId: string) => nameOf.get(attemptId) ?? null;
  const quoteHref = (attemptId: string) => `${base}/attempts/${attemptId}?from=insights`;
  const outcome = typeof q.brief === "string" ? q.brief : null;

  const brief = saved.brief;
  const read = saved.conversations ?? 0;
  const newer = brief ? finished - read : 0;
  const problem = outcome && outcome !== "made" ? OUTCOME[outcome] : saved.failed ? OUTCOME.failed : null;
  const form = { courseId: course.id, activityId, names };
  const row = { of: read, quoteHref, nameOf: who };
  // Until insights are made, the AI's panels say how to fill them instead of standing empty.
  const later = (what: string) => <p className="text-sm text-muted">{finished > 0 ? `Get insights to see ${what}.` : `Once students finish, Get insights shows ${what}.`}</p>;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <Link href={`${base}?view=insights`} className="self-start text-sm text-accent-text hover:underline">
            ← All assignments
          </Link>
          <h2 className="text-2xl font-normal text-balance break-words">{assignment.title}</h2>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <Link href={gradesPath(course.id, activityId)} className="text-accent-text hover:underline">
              Grades
            </Link>
            <Link href={`${here}${names ? "" : "?names=1"}`} className="text-accent-text hover:underline">
              {names ? "Hide names" : "Show names"}
            </Link>
          </p>
        </div>
        <div id="takeaways" className="flex scroll-mt-4 flex-col items-start gap-1 md:items-end">
          {finished > 0 && (
            <InsightsButton
              form={form}
              label={!brief ? "Get insights" : newer > 0 ? `Refresh with ${newer} more` : "Refresh"}
              variant={!brief || newer > 0 ? "primary" : "secondary"}
            />
          )}
          {brief && (
            <span className="text-sm text-muted">
              From {read} {read === 1 ? "conversation" : "conversations"}
              {saved.generatedAt && (
                <>
                  {" "}
                  · <LocalTime value={saved.generatedAt} />
                </>
              )}
              {newer > 0 && <strong className="font-bold text-warn-text"> · {newer} more finished since</strong>}
            </span>
          )}
        </div>
      </header>

      {testChats(assignment) > 0 && (
        <p role="note" className="max-w-prose rounded-control border border-border bg-subtle px-3 py-2 text-sm">
          {testChatsNote(testChats(assignment))}{" "}
          <Link href={gradesPath(course.id, activityId)} className="font-medium text-accent-text underline">
            Open Grades
          </Link>
        </p>
      )}
      {problem && (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      )}
      {saved.running && !outcome && (
        <p role="status" className="text-sm text-muted">
          The conversations are being read now. Reload in a minute.
        </p>
      )}

      <Tiles view={view} pace={pace} points={assignment.points} finished={finished} students={students.length} brief={brief} read={read} />

      {brief?.summary && <p className="rounded-panel border-l-4 border-accent bg-accent-soft px-5 py-3 leading-relaxed">{brief.summary}</p>}

      <div className="grid items-start gap-4 lg:grid-cols-3">
        <Panel
          title="Where students got stuck"
          note={brief ? `What they misunderstood, out of ${read} ${read === 1 ? "conversation" : "conversations"}.` : undefined}
          className="lg:col-span-2"
        >
          {brief ? (
            brief.confusions.length > 0 ? (
              <ul className="flex flex-col">
                {bySize(brief.confusions).map((item) => (
                  <TakeawayRow key={item.title} item={item} {...row} bar="warn" />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">The AI didn&apos;t find anything the class misunderstood.</p>
            )
          ) : (
            later("where students got stuck")
          )}
          {missed(view).length > 0 && (
            <div className="flex flex-col gap-1 border-t border-border pt-3">
              <h4 className="text-sm font-bold">Didn&apos;t get to</h4>
              <ul className="flex flex-col">
                {missed(view).map((t) => (
                  <li key={t.label} className="flex flex-wrap items-baseline justify-between gap-x-4 py-1">
                    <span className="break-words">{t.label}</span>
                    <span className="text-sm text-muted tabular-nums">{t.students === 0 ? "No one raised it" : `${t.students} of ${view.graded} raised it`}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>

        <div className="flex min-w-0 flex-col gap-4">
        <Panel title="How chats ended" note={pace.finished > 0 ? `${studentsLabel(pace.finished)} finished.` : undefined}>
          {pace.ended.length > 0 ? (
            pace.ended.map((e) => (
              <BarRow key={e.by} label={ENDED_SHORT[e.by]} value={`${e.count} of ${pace.finished}`} percent={share(e.count, pace.finished)} tone={e.by === "time" || e.by === "turns" ? "warn" : "accent"} />
            ))
          ) : (
            <p className="text-sm text-muted">No one has finished yet.</p>
          )}
        </Panel>
        {view.graded > 0 && <Rubric view={view} />}
        </div>

        <Panel title="Strong ideas to share">
          {brief ? (
            brief.strengths.length > 0 ? (
              <ul className="flex flex-col">
                {bySize(brief.strengths).map((item) => (
                  <TakeawayRow key={item.title} item={item} {...row} />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">Nothing stood out yet.</p>
            )
          ) : (
            later("strong ideas to share in class")
          )}
        </Panel>

        <Panel title="What students asked">
          {brief ? (
            brief.questions.length > 0 ? (
              <ul className="flex flex-col">
                {bySize(brief.questions).map((item) => (
                  <TakeawayRow key={item.title} item={item} {...row} />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted">No one asked anything worth raising.</p>
            )
          ) : (
            later("the questions students asked")
          )}
        </Panel>

        <Panel title="Questions to raise in class" note={brief ? "Built on what students said." : undefined}>
          {brief && brief.discussion.length > 0 ? (
            <div className="flex flex-col gap-3">
              <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm">
                {brief.discussion.map((question) => (
                  <li key={question} className="break-words">
                    {question}
                  </li>
                ))}
              </ol>
              <div>
                <CopyList lines={brief.discussion} />
              </div>
            </div>
          ) : brief ? (
            <p className="text-sm text-muted">None this time.</p>
          ) : (
            later("questions to raise in class")
          )}
        </Panel>

        {view.graded > 0 && <Charts view={view} quoteHref={quoteHref} nameOf={who} />}
      </div>

      {finished > 0 && <AskPanel activityId={activityId} attemptsBase={`${base}/attempts`} names={Object.fromEntries(nameOf)} />}
    </div>
  );
}

/** "How chats ended" labels, standing alone. */
const ENDED_SHORT: Record<keyof typeof ENDED_LABEL, string> = {
  question: "Answered the question",
  student: "Finished themselves",
  time: "Ran out of time",
  turns: "Used all their messages",
};

/** Points fewer than half the graded students raised: what the class didn't get to. */
function missed(view: ClassInsights) {
  return view.graded === 0 ? [] : view.touchpoints.filter((t) => t.students / view.graded < 0.5);
}

const bySize = (items: BriefItem[]) => [...items].sort((a, b) => b.students - a.students);

/**
 * The numbers a teacher reads first, as tiles: finished, average, typical time
 * and messages (median, with the range: Lucy's c43af8c7), and the biggest place
 * students got stuck (the weakest criterion until insights are made).
 */
function Tiles({
  view,
  pace,
  points,
  finished,
  students,
  brief,
  read,
}: {
  view: ClassInsights;
  pace: Pace;
  points: number;
  finished: number;
  students: number;
  brief: ClassBrief | null;
  read: number;
}) {
  const stuck = brief ? bySize(brief.confusions)[0] : undefined;
  const lowest = weakestCriteria(view.criteria);
  const weakest = lowest.length === 1 ? lowest[0] : null;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <StatTile label="Finished" value={`${finished} of ${students}`} note={`${share(finished, students)}% of the class`} />
      <StatTile
        label="Average score"
        value={view.average === null ? "—" : `${pointsFormat.format(view.average * points)} / ${pointsFormat.format(points)}`}
        note={view.average === null ? "Once chats are graded" : `${Math.round(view.average * 100)}% across ${studentsLabel(view.graded)}`}
      />
      <StatTile
        label="Typical time"
        value={pace.minutes ? minutesLabel(pace.minutes.typical) : "—"}
        note={pace.minutes && pace.finished > 1 ? `${minutesLabel(pace.minutes.least)} to ${minutesLabel(pace.minutes.most)}` : undefined}
      />
      <StatTile
        label="Typical messages"
        value={pace.messages ? Math.round(pace.messages.typical) : "—"}
        note={pace.messages && pace.finished > 1 ? `${pace.messages.least} to ${pace.messages.most}` : undefined}
      />
      {stuck ? (
        <StatTile
          label="Most got stuck on"
          value={<span className="text-lg leading-snug">{stuck.title}</span>}
          note={`${stuck.students} of ${read} conversations`}
          tone="warn"
        />
      ) : (
        <StatTile
          label="Weakest criterion"
          value={<span className="text-lg leading-snug">{weakest ? weakest.label : lowest.length > 1 ? `${lowest.length} tied` : "—"}</span>}
          note={weakest ? `${pointsFormat.format(weakest.average)} of ${pointsFormat.format(weakest.max)} on average` : undefined}
          tone={lowest.length > 0 && lowest[0].average / lowest[0].max < 0.7 ? "warn" : "plain"}
        />
      )}
    </div>
  );
}

/** The class average on each criterion, weakest first: beside "How chats ended". */
function Rubric({ view }: { view: ClassInsights }) {
  const criteria = [...view.criteria].sort((a, b) => a.average / a.max - b.average / b.max);
  const weakest = new Set(weakestCriteria(view.criteria).map((c) => c.label));
  if (criteria.length === 0) return null;
  return (
        <Panel title="Rubric" note="The class average on each criterion, weakest first.">
          {criteria.map((c) => (
            <BarRow
              key={c.label}
              label={c.label}
              value={`${pointsFormat.format(c.average)} of ${pointsFormat.format(c.max)}`}
              percent={share(c.average, c.max)}
              tone={c.average / c.max < 0.7 ? "warn" : "accent"}
              badge={weakest.has(c.label) ? "Weakest" : undefined}
            />
          ))}
        </Panel>
  );
}

/** The rest of the class's grades as panels in the dashboard's grid: the spread, each point raised, each position. */
function Charts({ view, quoteHref, nameOf }: { view: ClassInsights; quoteHref: (attemptId: string) => string; nameOf: (attemptId: string) => string | null }) {
  const positions = [...view.positions.map((p) => ({ label: p.label, count: p.students })), ...(view.noPosition > 0 ? [{ label: "No position", count: view.noPosition }] : [])];
  return (
    <>
      <Panel title="Score spread" note={`How the ${studentsLabel(view.graded)} graded scored.`} className="lg:col-span-2">
        <Histogram scores={view.scores} />
      </Panel>
      {view.touchpoints.length > 0 && (
        <Panel title="Key points raised" note="How many brought up each point. Open one to see what they said.">
          {view.touchpoints.map((t) => (
            <TallyRow key={t.label} tally={t} of={view.graded} quoteHref={quoteHref} nameOf={nameOf} />
          ))}
        </Panel>
      )}
      {positions.length > 0 && view.positions.length > 0 && (
        <Panel title="Positions taken" note="Where the class landed.">
          <StackedBar parts={positions} of={view.graded} />
        </Panel>
      )}
    </>
  );
}

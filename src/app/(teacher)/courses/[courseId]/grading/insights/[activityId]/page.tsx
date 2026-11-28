import { CaretRight } from "@phosphor-icons/react/dist/ssr";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LocalTime } from "@/components/local-time";
import { loadTaughtCourse } from "@/courses/load";
import { db } from "@/db/client";
import { finishedCount, getBrief, type BriefItem, type ClassBrief, type SavedBrief } from "@/results/brief";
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
  studentsLabel,
  TakeawayCard,
  TakeawayRow,
  TallyRow,
  type TakeawayKind,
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
 * One assignment's Insights (D-035; simplified 2026-11-28, Nathan): a summary
 * line, where students got stuck, what to use in class, and Ask; the charts
 * fold away under "See the numbers". The summary and "Didn't get to" come free
 * from saved data; the rest from Get insights, which reads the finished
 * conversations only when the teacher asks. Quotes are anonymous until the
 * teacher shows names; until then no name is in the page at all.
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

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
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
        {testChats(assignment) > 0 && (
          <p role="note" className="mt-1 max-w-prose rounded-control border border-border bg-subtle px-3 py-2 text-sm">
            {testChatsNote(testChats(assignment))}{" "}
            <Link href={gradesPath(course.id, activityId)} className="font-medium text-accent-text underline">
              Open Grades
            </Link>
          </p>
        )}
      </header>

      <Summary
        view={view}
        pace={pace}
        points={assignment.points}
        finished={finished}
        students={students.length}
        saved={saved}
        outcome={outcome}
        form={{ courseId: course.id, activityId, names }}
      />

      {saved.brief && <Stuck brief={saved.brief} of={saved.conversations ?? 0} view={view} quoteHref={quoteHref} nameOf={who} />}
      {!saved.brief && missed(view).length > 0 && <Stuck brief={null} of={0} view={view} quoteHref={quoteHref} nameOf={who} />}

      {saved.brief && <ForClass brief={saved.brief} of={saved.conversations ?? 0} quoteHref={quoteHref} nameOf={who} />}

      {finished > 0 && <AskPanel activityId={activityId} attemptsBase={`${base}/attempts`} names={Object.fromEntries(nameOf)} />}

      {view.graded > 0 && (
        <details className="group/numbers">
          <summary className="flex cursor-pointer list-none items-center gap-2 font-bold text-accent-text select-none [&::-webkit-details-marker]:hidden">
            <CaretRight size={14} weight="bold" aria-hidden className="transition-transform group-open/numbers:rotate-90" />
            See the numbers
          </summary>
          <div className="mt-4">
            <Numbers view={view} quoteHref={quoteHref} nameOf={who} />
          </div>
        </details>
      )}
    </div>
  );
}

/** Points fewer than half the graded students raised: what the class didn't get to. */
function missed(view: ClassInsights) {
  return view.graded === 0 ? [] : view.touchpoints.filter((t) => t.students / view.graded < 0.5);
}

/**
 * How it went, at a glance (Nathan, 2026-11-28): finished, average, how long
 * it typically took and how chats ended, all free from saved data; the AI's
 * one-sentence read of the class once insights are made; and the button that
 * makes them.
 */
function Summary({
  view,
  pace,
  points,
  finished,
  students,
  saved,
  outcome,
  form,
}: {
  view: ClassInsights;
  pace: Pace;
  points: number;
  finished: number;
  students: number;
  saved: SavedBrief;
  outcome: string | null;
  form: { courseId: string; activityId: string; names: boolean };
}) {
  const brief = saved.brief;
  const read = saved.conversations ?? 0;
  const newer = brief ? finished - read : 0;
  const problem = outcome && outcome !== "made" ? OUTCOME[outcome] : saved.failed ? OUTCOME.failed : null;
  const facts = [
    `${finished} of ${studentsLabel(students)} finished`,
    ...(view.average === null ? [] : [`average ${pointsFormat.format(view.average * points)} of ${pointsFormat.format(points)}`]),
    ...(pace.minutes
      ? [
          `typically ${minutesLabel(pace.minutes.typical)}${pace.messages ? ` and ${Math.round(pace.messages.typical)} messages` : ""}`,
        ]
      : []),
  ];
  return (
    <section id="takeaways" aria-labelledby="summary-title" className="flex scroll-mt-4 flex-col gap-4">
      <h3 id="summary-title" className="sr-only">
        Summary
      </h3>
      <div className="flex flex-col gap-1.5">
        <p className="text-lg">
          {facts.map((f, i) => (
            <span key={f}>
              {i > 0 && <span className="text-muted"> · </span>}
              {i === 0 ? f.charAt(0).toUpperCase() + f.slice(1) : f}
            </span>
          ))}
        </p>
        {(pace.minutes || pace.ended.length > 0) && (
          <p className="text-sm text-muted">
            {pace.minutes && pace.finished > 1 && (
              <>
                Shortest {minutesLabel(pace.minutes.least)}, longest {minutesLabel(pace.minutes.most)}
                {pace.messages && ` · ${pace.messages.least} to ${pace.messages.most} messages`}
                {pace.ended.length > 0 && " · "}
              </>
            )}
            {pace.ended.map((e, i) => `${i > 0 ? ", " : ""}${e.count} ${ENDED_LABEL[e.by]}`).join("")}
          </p>
        )}
      </div>

      {brief?.summary && <p className="max-w-[75ch] rounded-panel border-l-4 border-accent bg-accent-soft px-5 py-4 text-lg leading-relaxed">{brief.summary}</p>}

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

      {brief ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
          <span>
            Insights from {read} {read === 1 ? "conversation" : "conversations"}
            {saved.generatedAt && (
              <>
                {" "}
                · made <LocalTime value={saved.generatedAt} />
              </>
            )}
            {newer > 0 && <strong className="font-bold text-warn-text"> · {newer} more finished since</strong>}
          </span>
          {finished > 0 && <InsightsButton form={form} label={newer > 0 ? `Refresh with ${newer} more` : "Refresh"} variant={newer > 0 ? "primary" : "secondary"} />}
        </div>
      ) : finished > 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-panel border border-accent/30 bg-accent-soft px-5 py-4">
          <p className="max-w-[60ch]">
            DALAA reads the {finished} finished {finished === 1 ? "conversation" : "conversations"} and tells you where students got stuck and what to use
            in class. It takes about a minute.
          </p>
          <InsightsButton form={form} label="Get insights" variant="primary" />
        </div>
      ) : (
        <p className="text-muted">Once students finish, Get insights reads their conversations and tells you where they got stuck and what to use in class.</p>
      )}
    </section>
  );
}

const bySize = (items: BriefItem[]) => [...items].sort((a, b) => b.students - a.students);

/**
 * Where students got stuck: what they misunderstood, from the AI's read, and
 * the points few of them raised, from the grades. "Stuck", never "reteach":
 * it's about what students haven't grasped yet, not how it was taught
 * (Nathan, 2026-11-28).
 */
function Stuck({
  brief,
  of,
  view,
  quoteHref,
  nameOf,
}: {
  brief: ClassBrief | null;
  of: number;
  view: ClassInsights;
  quoteHref: (attemptId: string) => string;
  nameOf: (attemptId: string) => string | null;
}) {
  const confusions = brief ? bySize(brief.confusions) : [];
  const notRaised = missed(view);
  return (
    <section aria-labelledby="stuck-title" className="flex flex-col gap-4">
      <h3 id="stuck-title" className="text-xl font-bold">
        Where students got stuck
      </h3>
      {brief &&
        (confusions.length > 0 ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {confusions.map((item) => (
              <TakeawayCard key={item.title} kind="confusion" item={item} of={of} quoteHref={quoteHref} nameOf={nameOf} />
            ))}
          </div>
        ) : (
          <p className="text-muted">The AI didn&apos;t find anything the class misunderstood.</p>
        ))}
      {notRaised.length > 0 && (
        <div className="flex flex-col gap-2">
          <h4 className="font-bold">Didn&apos;t get to</h4>
          <ul className="flex flex-col gap-1">
            {notRaised.map((t) => (
              <li key={t.label} className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-border py-1.5 last:border-b-0">
                <span className="break-words">{t.label}</span>
                <span className="text-sm text-muted tabular-nums">
                  {t.students === 0 ? "No one raised it" : `${t.students} of ${view.graded} raised it`}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** What to use in class: strong ideas to share, what students asked, and questions to raise. */
function ForClass({
  brief,
  of,
  quoteHref,
  nameOf,
}: {
  brief: ClassBrief;
  of: number;
  quoteHref: (attemptId: string) => string;
  nameOf: (attemptId: string) => string | null;
}) {
  const groups: { kind: TakeawayKind; title: string; items: BriefItem[] }[] = [
    { kind: "strength", title: "Strong ideas to share", items: bySize(brief.strengths) },
    { kind: "question", title: "What students asked", items: bySize(brief.questions) },
  ];
  if (groups.every((g) => g.items.length === 0) && brief.discussion.length === 0) return null;
  return (
    <section aria-labelledby="class-title" className="flex flex-col gap-4">
      <h3 id="class-title" className="text-xl font-bold">
        For class
      </h3>
      {groups
        .filter((g) => g.items.length > 0)
        .map((g) => (
          <Panel key={g.kind} title={g.title} note={`Out of ${of} ${of === 1 ? "conversation" : "conversations"}.`}>
            <ul className="-my-3 flex flex-col">
              {g.items.map((item) => (
                <TakeawayRow key={item.title} item={item} of={of} quoteHref={quoteHref} nameOf={nameOf} />
              ))}
            </ul>
          </Panel>
        ))}
      {brief.discussion.length > 0 && (
        <Panel title="Questions to raise in class" note="Built on what students said.">
          <div className="flex flex-col gap-3">
            <ol className="flex list-decimal flex-col gap-2 pl-6">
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
        </Panel>
      )}
    </section>
  );
}

/** The class's grades as pictures: the spread, each criterion, each point raised, each position. */
function Numbers({ view, quoteHref, nameOf }: { view: ClassInsights; quoteHref: (attemptId: string) => string; nameOf: (attemptId: string) => string | null }) {
  const criteria = [...view.criteria].sort((a, b) => a.average / a.max - b.average / b.max);
  const weakest = new Set(weakestCriteria(view.criteria).map((c) => c.label));
  const positions = [...view.positions.map((p) => ({ label: p.label, count: p.students })), ...(view.noPosition > 0 ? [{ label: "No position", count: view.noPosition }] : [])];
  return (
    <section aria-labelledby="numbers-title" className="flex flex-col gap-4">
      <p id="numbers-title" className="text-sm text-muted">
        From the {studentsLabel(view.graded)} graded so far.
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Score spread" note="How many students scored in each band.">
          <Histogram scores={view.scores} />
        </Panel>
        {criteria.length > 0 && (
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
        )}
        {view.touchpoints.length > 0 && (
          <Panel
            title="Key points raised"
            note="How many students brought up each point. Open one to see what they said."
            className={view.positions.length === 0 ? "lg:col-span-2" : ""}
          >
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
      </div>
    </section>
  );
}

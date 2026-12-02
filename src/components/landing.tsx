/**
 * The public home page, for anyone not signed in (D-051). Teachers and
 * students never need it: they arrive through Canvas (D-047). It says what
 * DALAA is, books a walkthrough, and has the DALAA team's sign-in.
 *
 * Copy comes from docs/strategy/positioning.md. Rules for this page: no
 * statistics we can't cite, no claim of BYU approval, and real product
 * screenshots only (public/landing; retake them when the UI changes).
 */

import Image from "next/image";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { buttonStyles } from "@/components/ui";
import { isLive, TOOLS } from "@/tools/catalog";

const WALKTHROUGH_URL = "https://calendly.com/nathanmccauley10/30min";

function Walkthrough({ className = "" }: { className?: string }) {
  return (
    <a href={WALKTHROUGH_URL} target="_blank" rel="noreferrer" className={`${buttonStyles.primary} ${className}`}>
      Book a walkthrough
    </a>
  );
}

/** A real screenshot of the app (public/landing). */
function Shot({ name, alt, width, height, priority = false }: { name: string; alt: string; width: number; height: number; priority?: boolean }) {
  return (
    <Image
      src={`/landing/${name}.png`}
      alt={alt}
      width={width}
      height={height}
      priority={priority}
      sizes="(min-width: 1024px) 36rem, 100vw"
      className="w-full rounded-panel border border-border shadow-[0_24px_60px_-24px_rgb(13_16_42/0.25)]"
    />
  );
}

const QUADRANTS = [
  { row: "Non-technical classes", col: "Prohibit AI", text: "AI detectors and proctoring. An arms race that treats AI only as cheating." },
  { row: "Non-technical classes", col: "Allow AI", text: "Structured activities where using AI well is the assignment.", dalaa: true },
  { row: "Technical classes", col: "Prohibit AI", text: "Proctoring plus code-recording plugins to prove the work is the student's own." },
  { row: "Technical classes", col: "Allow AI", text: "Students build with AI coding tools. Using them well is the skill." },
];

const STEPS: [string, string][] = [
  [
    "Add DALAA to Canvas",
    "Your Canvas admin installs it once. It appears in each course's menu, and Canvas signs teachers and students in. No new accounts or passwords.",
  ],
  [
    "Make an activity",
    "Open DALAA from your course, pick a tool and give it your reading or case. DALAA drafts the activity for you to edit, then you add it to a module or an assignment.",
  ],
  [
    "Grade with evidence",
    "Every student's grade comes with the parts of their chat that earned it. Grades go to the Canvas gradebook when you say so, and never overwrite one you changed.",
  ],
];

export function Landing() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-10 border-b border-border bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
          <Link href="/" aria-label="DALAA home" className="shrink-0">
            <Logo />
          </Link>
          <nav aria-label="Page" className="hidden items-center gap-6 text-sm text-muted md:flex">
            <a href="#tools" className="hover:text-text">Tools</a>
            <a href="#how" className="hover:text-text">How it works</a>
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <Link href="/sign-in" className="whitespace-nowrap rounded-control px-3 py-2 text-sm font-medium text-muted hover:text-text">
              Team sign-in
            </Link>
            <span className="hidden sm:block">
              <Walkthrough />
            </span>
          </div>
        </div>
      </header>

      <main id="main">
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-16 pb-20 sm:px-6 md:pt-24 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-6">
            <p className="text-sm font-medium text-accent-text">Piloting with BYU instructors, Winter 2027</p>
            <h1 className="font-display text-4xl leading-[1.08] font-semibold tracking-tight text-balance md:text-5xl">
              AI learning activities that show how students think.
            </h1>
            <p className="max-w-[46ch] text-lg text-muted">
              Students talk your material through with an AI that questions them, pushes back and asks them to explain.
              You see what each one understood, right inside your Canvas course.
            </p>
            <div className="flex flex-wrap gap-3">
              <Walkthrough />
              <a href="#how" className={buttonStyles.secondary}>
                See how it works
              </a>
            </div>
          </div>
          <Shot name="chat" alt="A student in a Study Chat, explaining a reading to the AI" width={1200} height={750} priority />
        </section>

        {/* The problem and the gap */}
        <section className="border-y border-border bg-surface">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-5">
              <h2 className="font-display text-3xl font-semibold tracking-tight text-balance md:text-4xl">
                Students adapted to AI. Most assignments haven&apos;t.
              </h2>
              <p className="max-w-[60ch] text-muted">
                Students changed how they work almost overnight. Most assignments still grade a finished product, and a
                polished essay no longer proves understanding.
              </p>
              <p className="max-w-[60ch] text-muted">
                Classes that ban AI have detectors and proctoring. Technical classes that allow it have real tools. But
                a history, business or writing class that allows AI has little more than &ldquo;tell us how you used
                it.&rdquo; That&apos;s the gap DALAA fills.
              </p>
            </div>
            <div role="table" aria-label="Where AI tools exist today" className="grid min-w-0 grid-cols-[auto_1fr_1fr] gap-2 text-sm">
              <span role="columnheader" />
              {["Prohibit AI", "Allow AI"].map((c) => (
                <span key={c} role="columnheader" className="px-3 pb-1 font-medium text-muted">{c}</span>
              ))}
              {["Non-technical classes", "Technical classes"].map((row) => (
                <div key={row} role="row" className="contents">
                  <span role="rowheader" className="flex rotate-180 items-center pr-2 font-medium text-muted [writing-mode:vertical-rl] sm:rotate-0 sm:[writing-mode:horizontal-tb]">
                    {row.replace(" classes", "")}
                  </span>
                  {QUADRANTS.filter((q) => q.row === row).map((q) => (
                    <div
                      key={q.col}
                      role="cell"
                      className={`flex flex-col gap-2 rounded-panel p-4 ${
                        q.dalaa ? "border-2 border-accent bg-accent-soft" : "border border-border bg-bg"
                      }`}
                    >
                      {q.dalaa && <span className="font-display text-base font-semibold text-accent-text">DALAA</span>}
                      <span className={q.dalaa ? "text-text" : "text-muted"}>{q.text}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Tools */}
        <section id="tools" className="mx-auto flex max-w-6xl scroll-mt-20 flex-col gap-10 px-4 py-20 sm:px-6">
          <div className="flex max-w-2xl flex-col gap-4">
            <h2 className="font-display text-3xl font-semibold tracking-tight md:text-4xl">Focused tools, not a prompt box.</h2>
            <p className="text-muted">
              Each activity is built around how that kind of learning works. They share one home inside Canvas, so
              setup takes minutes and grades flow back to your gradebook.
            </p>
          </div>
          <ul className="flex flex-col divide-y divide-border border-y border-border">
            {TOOLS.map((tool) => {
              const Icon = tool.icon;
              return (
                <li key={tool.slug} className="grid gap-4 py-8 md:grid-cols-[14rem_1fr_1fr] md:gap-10">
                  <span className="flex items-center gap-3 self-start">
                    <span style={{ color: tool.accent }}>
                      <Icon size={30} weight="duotone" aria-hidden />
                    </span>
                    <span className="flex flex-col">
                      <span className="font-display text-xl font-semibold">{tool.name}</span>
                      <span className="text-sm text-muted">{isLive(tool) ? "Available now" : "Coming soon"}</span>
                    </span>
                  </span>
                  <p className="text-lg">{tool.students}</p>
                  <p className="text-muted">
                    <span className="block text-sm font-medium text-text">You get</span>
                    {tool.teacher}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Teachers and students */}
        <section className="border-y border-border bg-surface">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-20 sm:px-6 lg:grid-cols-2">
            <Shot name="results" alt="A teacher's results for a Study Chat, with each student's grade" width={1200} height={750} />
            <div className="flex min-w-0 flex-col gap-8">
              <div className="flex flex-col gap-4">
                <h2 className="font-display text-3xl font-semibold tracking-tight md:text-4xl">See how your class thinks.</h2>
                <ul className="flex flex-col gap-3 text-muted">
                  <li><strong className="font-medium text-text">What each student understood</strong>, graded against your rubric, with evidence in their own words.</li>
                  <li><strong className="font-medium text-text">Patterns across the class</strong>: where students got stuck and what they argued.</li>
                  <li><strong className="font-medium text-text">You stay in charge of grades.</strong> Change any score; nothing reaches Canvas until you send it.</li>
                </ul>
              </div>
              <div className="flex flex-col gap-2 border-t border-border pt-6">
                <h3 className="font-display text-xl font-semibold">For students, AI becomes a sparring partner.</h3>
                <p className="text-muted">
                  They question it, defend a position to it and explain ideas to it. They learn the material more deeply,
                  and practice using AI the way they will at work.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="mx-auto grid max-w-6xl scroll-mt-20 gap-12 px-4 py-20 sm:px-6 lg:grid-cols-[5fr_7fr]">
          <div className="flex min-w-0 flex-col gap-4">
            <h2 className="font-display text-3xl font-semibold tracking-tight text-balance md:text-4xl">
              Inside the course you already teach.
            </h2>
            <p className="max-w-[46ch] text-muted">
              DALAA is a Canvas app (LTI 1.3). There&apos;s nothing separate for students to sign up for or for you to
              keep in sync.
            </p>
            <p className="max-w-[46ch] text-muted">
              <strong className="font-medium text-text">AI costs, your way.</strong> Use DALAA credits, or connect your
              own OpenRouter key and choose the models. Set a weekly limit and a daily message limit per student.
            </p>
          </div>
          <ol className="flex min-w-0 flex-col gap-6">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="grid grid-cols-[2.5rem_1fr] gap-4">
                <span className="flex size-10 items-center justify-center rounded-full bg-accent-soft font-display font-semibold text-accent-text">
                  {i + 1}
                </span>
                <span className="flex flex-col gap-1">
                  <h3 className="font-display text-lg font-semibold">{title}</h3>
                  <p className="text-muted">{body}</p>
                </span>
              </li>
            ))}
          </ol>
        </section>

        {/* Call to action */}
        <section className="border-t border-border bg-surface">
          <div className="mx-auto flex max-w-6xl flex-col items-start gap-6 px-4 py-20 sm:px-6">
            <h2 className="font-display text-3xl font-semibold tracking-tight md:text-4xl">Want DALAA in your class?</h2>
            <p className="max-w-[55ch] text-muted">
              We&apos;re working with a small group of instructors for Winter 2027. Book a walkthrough and we&apos;ll set up
              a course with you.
            </p>
            <Walkthrough />
          </div>
        </section>
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-sm text-muted sm:px-6">
          <Logo height={22} />
          <span className="flex flex-wrap items-center gap-4">
            <Link href="/sign-in" className="hover:text-text">DALAA team sign-in</Link>
            <span>&copy; {new Date().getFullYear()} DALAA</span>
          </span>
        </div>
      </footer>
    </div>
  );
}

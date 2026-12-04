import type { ReactNode } from "react";
import { aiAccount, balance, creditGrants, spendBetween, weekWindow } from "@/ai/billing";
import { currentDefaultModels } from "@/ai/models";
import { listModels } from "@/ai/openrouter";
import { usd } from "@/ai/usage";
import { loginIdLabel } from "@/auth/login-id";
import { getConnection } from "@/canvas/connection";
import { LocalTime } from "@/components/local-time";
import { Button, ButtonLink, inputStyles } from "@/components/ui";
import { db } from "@/db/client";
import type { Actor } from "@/db/scope";
import { Bar, share } from "@/results/insights-charts";
import { disconnectCanvasAction } from "@/app/(teacher)/canvas/connect/actions";
import { weeklyCapAction } from "./actions";
import { ModelPicks, PayChoice, PlaceFields, type FormPlace } from "./pay-choice";
import { ownKeyAllowed } from "@/ai/own-key";

/** One card of preferences. */
export function PreferenceSection({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-panel border border-border bg-surface p-5 sm:p-6">
      <div className="flex flex-col gap-0.5">
        <h3 className="text-lg font-bold">{title}</h3>
        {note && <p className="text-sm text-muted">{note}</p>}
      </div>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[10rem_1fr]">
      <dt className="text-sm text-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

const SAVED: Record<string, string> = {
  key: "Your OpenRouter key works. Your courses' AI now runs on it.",
  dalaa: "You're on DALAA credits; your key is forgotten.",
  models: "Models saved.",
  limit: "Weekly limit saved.",
  later: "Your courses use DALAA credits until you choose.",
};

/** The note after a save, or what went wrong, from the page's query. */
export function SavedNote({ saved, error }: { saved?: unknown; error?: unknown }) {
  if (typeof error === "string") return <p role="alert" className="rounded-panel bg-danger-soft px-4 py-2 text-danger">{error}</p>;
  if (typeof saved === "string" && SAVED[saved]) return <p role="status" className="rounded-panel bg-accent-soft px-4 py-2">{SAVED[saved]}</p>;
  return null;
}

/**
 * Everything that applies to all a teacher's courses (D-049, 2026-12-02): how
 * they pay for AI, models (own key only), their weekly limit, credit history,
 * their Canvas connection and account. The same parts on a course's Setup →
 * DALAA preferences (reachable inside Canvas) and on /settings.
 */
export async function DalaaPreferences({ actor, place }: { actor: Actor; place: FormPlace }) {
  const now = new Date();
  const week = weekWindow(now);
  const [account, credit, weekUsd, grants, canvas, ownAllowed] = await Promise.all([
    aiAccount(db(), actor.userId),
    balance(db(), actor.userId),
    spendBetween(db(), actor.userId, week.start, week.end),
    creditGrants(db(), actor.userId),
    getConnection(db(), actor),
    ownKeyAllowed(db(), actor.userId),
  ]);
  // Their own key only when a super admin turned it on (D-053); otherwise DALAA pays.
  const own = account.billing === "own_key" && ownAllowed;
  const cap = account.weeklyCapUsd;
  const capShare = cap === null ? 0 : share(weekUsd, cap);

  return (
    <div className="flex flex-col gap-6">
      <PreferenceSection title="How you pay for AI" note="For all your courses. You can change it any time.">
        {ownAllowed ? (
          <PayChoice place={place} account={account} balance={usd(credit.usd)} />
        ) : (
          <p>Your courses&apos; AI is paid with DALAA credits ({usd(credit.usd)} left). There&apos;s nothing to set up.</p>
        )}
        {own && <ModelPicks place={place} account={account} models={await listModels()} defaults={await currentDefaultModels(db())} />}
      </PreferenceSection>

      <PreferenceSection
        title="Your weekly limit"
        note="All your courses together. Weeks start Monday at midnight, Mountain time. You're warned when you reach it; your students' AI keeps working."
      >
        {cap !== null && (
          <div className="flex flex-col gap-1">
            <div className="flex justify-between text-sm">
              <span>{usd(weekUsd)} spent this week</span>
              <span className="text-muted">limit {usd(cap)}</span>
            </div>
            <Bar percent={Math.min(100, capShare)} tone={capShare >= account.warnPct ? "warn" : "accent"} />
          </div>
        )}
        <form action={weeklyCapAction} className="flex flex-wrap items-end gap-3">
          <PlaceFields place={{ returnTo: place.returnTo }} />
          <label className="flex flex-col gap-1">
            <span className="text-sm font-bold">Limit each week (US dollars)</span>
            <input name="cap" inputMode="decimal" defaultValue={cap ?? ""} placeholder="No limit" className={`${inputStyles} w-40`} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-bold">Warn me at (percent)</span>
            <input name="warnPct" type="number" min={0} max={100} defaultValue={account.warnPct} className={`${inputStyles} w-28`} />
          </label>
          <Button variant="secondary">Save limit</Button>
        </form>
      </PreferenceSection>

      <PreferenceSection title="DALAA credit" note="Added by the DALAA team; each AI call paid by DALAA takes what it cost. To add credit, ask the DALAA team (the Feedback button reaches them).">
        <p>
          Balance: <b className="tabular-nums">{usd(credit.usd)}</b>
        </p>
        {grants.length > 0 && (
          <ul className="flex flex-col divide-y divide-border text-sm">
            {grants.map((g, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-x-4 py-1.5">
                <span>
                  <b className="tabular-nums">{usd(g.amountUsd)}</b> · {g.reason}
                </span>
                <span className="text-muted">
                  <LocalTime value={g.at} style="date" />
                </span>
              </li>
            ))}
          </ul>
        )}
      </PreferenceSection>

      <PreferenceSection title="Canvas" note="Lets DALAA read your course's pages and files as materials, and add activities to Canvas Assignments.">
        {canvas ? (
          <div className="flex flex-col items-start gap-3">
            <dl className="flex flex-col gap-3">
              <Row label="Connected as">{canvas.canvasUserName}</Row>
              <Row label="Connected">
                <LocalTime value={canvas.addedAt} style="date" />
              </Row>
            </dl>
            <div className="flex flex-wrap gap-3">
              <ButtonLink href={`/canvas/connect?next=${encodeURIComponent(place.returnTo)}`} variant="secondary">Connect again</ButtonLink>
              <form action={disconnectCanvasAction}>
                <Button variant="secondary">Disconnect</Button>
              </form>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-start gap-3">
            <p className="text-muted">Not connected. You&apos;ll be asked to connect when you first pick a Canvas page or file as material, or press Assign.</p>
            <ButtonLink href={`/canvas/connect?next=${encodeURIComponent(place.returnTo)}`} variant="secondary">Connect with Canvas</ButtonLink>
          </div>
        )}
      </PreferenceSection>

      <PreferenceSection title="Your account">
        <dl className="flex flex-col gap-3">
          <Row label="Name">{actor.displayName}</Row>
          <Row label={loginIdLabel().title}>
            <span translate="no">{actor.netId}</span>
          </Row>
          <Row label="Access">{actor.isAdmin ? "Instructor and DALAA admin" : "Instructor"}</Row>
        </dl>
      </PreferenceSection>
    </div>
  );
}

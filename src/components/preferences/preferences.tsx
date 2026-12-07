import type { ReactNode } from "react";
import { aiAccount } from "@/ai/billing";
import { currentDefaultModels } from "@/ai/models";
import { listModels } from "@/ai/openrouter";
import { loginIdLabel } from "@/auth/login-id";
import { getConnection } from "@/canvas/connection";
import { LocalTime } from "@/components/local-time";
import { Button, ButtonLink } from "@/components/ui";
import { db } from "@/db/client";
import type { Actor } from "@/db/scope";
import { disconnectCanvasAction } from "@/app/(teacher)/canvas/connect/actions";
import { ModelPicks, PayChoice, type FormPlace } from "./pay-choice";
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
  dalaa: "DALAA pays for your courses' AI again; your key is forgotten.",
  models: "Models saved.",
};

/** The note after a save, or what went wrong, from the page's query. */
export function SavedNote({ saved, error }: { saved?: unknown; error?: unknown }) {
  if (typeof error === "string") return <p role="alert" className="rounded-panel bg-danger-soft px-4 py-2 text-danger">{error}</p>;
  if (typeof saved === "string" && SAVED[saved]) return <p role="status" className="rounded-panel bg-accent-soft px-4 py-2">{SAVED[saved]}</p>;
  return null;
}

/**
 * Everything that applies to all a teacher's courses (2026-12-02): their own
 * OpenRouter key and its models (only when allowed, D-053; budgets are the
 * department's, D-057), their Canvas connection and account. The same parts on a course's Setup →
 * DALAA preferences (reachable inside Canvas) and on /settings.
 */
export async function DalaaPreferences({ actor, place }: { actor: Actor; place: FormPlace }) {
  const [account, canvas, ownAllowed] = await Promise.all([aiAccount(db(), actor.userId), getConnection(db(), actor), ownKeyAllowed(db(), actor.userId)]);
  // Their own key only when a super admin turned it on (D-053); otherwise DALAA pays.
  const own = account.billing === "own_key" && ownAllowed;

  return (
    <div className="flex flex-col gap-6">
      <PreferenceSection title="How you pay for AI" note="For all your courses.">
        {ownAllowed ? (
          <PayChoice place={place} account={account} />
        ) : (
          <p>
            DALAA pays for your courses&apos; AI from each course&apos;s department budget. There&apos;s nothing to set up; each
            course&apos;s Setup → AI and usage shows what it has used.
          </p>
        )}
        {own && <ModelPicks place={place} account={account} models={await listModels()} defaults={await currentDefaultModels(db())} />}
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

import type { Metadata } from "next";
import Link from "next/link";
import { dailyAlertUsd } from "@/admin/accounts";
import { Button, inputStyles, PageHeader } from "@/components/ui";
import { db } from "@/db/client";
import { Panel } from "@/results/insights-charts";
import { dailyAlertAction } from "../actions";
import { requireSuperAdmin } from "../guard";

export const metadata: Metadata = { title: "Settings" };

const model = (name: "CHAT_MODEL" | "GRADER_MODEL") => process.env[name]?.trim() || "Not set";

/** Site-wide settings for DALAA staff. */
export default async function AdminSettingsPage({ searchParams }: PageProps<"/admin/settings">) {
  await requireSuperAdmin();
  const sp = await searchParams;
  const alert = await dailyAlertUsd(db());
  return (
    <>
      <PageHeader title="Settings" />
      {typeof sp.done === "string" && <p role="status" className="rounded-panel bg-accent-soft px-4 py-2">{sp.done}</p>}
      {typeof sp.error === "string" && <p role="alert" className="rounded-panel bg-danger-soft px-4 py-2 text-danger">{sp.error}</p>}
      <div className="flex max-w-2xl flex-col gap-4">
        <Panel title="Daily spend alert" note="The Overview turns red when DALAA pays more than this in 24 hours. Nothing stops; it's a flag for you.">
          <form action={dailyAlertAction} className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-sm font-bold">Alert above (US dollars)</span>
              <input name="amount" inputMode="decimal" defaultValue={alert ?? ""} placeholder="No alert" className={`${inputStyles} w-40`} />
            </label>
            <Button>Save</Button>
          </form>
        </Panel>
        <Panel title="DALAA's AI models" note="Used for every teacher on DALAA credits. Set in the server's environment (CHAT_MODEL, GRADER_MODEL).">
          <dl className="grid gap-2 sm:grid-cols-[10rem_1fr]">
            <dt className="text-sm text-muted">Chats</dt>
            <dd translate="no">{model("CHAT_MODEL")}</dd>
            <dt className="text-sm text-muted">Grading and drafting</dt>
            <dd translate="no">{model("GRADER_MODEL")}</dd>
          </dl>
        </Panel>
        <Panel title="Feedback reports">
          <Link href="/settings/feedback" className="text-accent-text hover:underline">See what people sent with the Feedback button</Link>
        </Panel>
      </div>
    </>
  );
}

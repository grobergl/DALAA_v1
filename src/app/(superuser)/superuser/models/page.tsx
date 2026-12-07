import type { Metadata } from "next";
import Link from "next/link";
import { gatewayCatalog } from "@/ai/gateway-catalog";
import { listModels, type Purpose } from "@/ai/model-list";
import { defaultModels } from "@/ai/models";
import { Button, inputStyles, PageHeader } from "@/components/ui";
import { db } from "@/db/client";
import { Panel } from "@/results/insights-charts";
import { requireSuperUser } from "@/auth/guards";
import { Notices } from "@/components/portal-notices";
import {
  addModelAction,
  refreshPricesAction,
  removeModelAction,
  setCautionAction,
  setEnabledAction,
  setRankAction,
  testModelAction,
  testShownAction,
} from "./actions";
import { price } from "./format";
import { ModelsTable, type ModelRow } from "./models-table";

export const metadata: Metadata = { title: "Models" };

const PURPOSES: { purpose: Purpose; title: string; note: string }[] = [
  { purpose: "chat", title: "Chat", note: "What students talk to. Fast and cheap." },
  { purpose: "grader", title: "Grading and drafting", note: "Grades chats and drafts activities. Careful." },
];

/**
 * Superuser › Models (D-054, moved by D-057), laid out like MakeTheCase's: which models DALAA's
 * own AI uses through the AI Gateway, in order (#1 answers, the rest are
 * backups), with today's prices and a quick test. One list for chat and one
 * for grading, switched at the top. Super admins only.
 */
export default async function ModelsPage({ searchParams }: PageProps<"/superuser/models">) {
  await requireSuperUser();
  const sp = await searchParams;
  const purpose: Purpose = sp.for === "grader" ? "grader" : "chat";
  const { title, note } = PURPOSES.find((p) => p.purpose === purpose)!;
  const [all, catalog] = await Promise.all([listModels(db()), gatewayCatalog()]);
  const env = defaultModels()[purpose === "chat" ? "chat" : "grader"];
  const models: ModelRow[] = all
    .filter((m) => m.purpose === purpose)
    .map((m) => ({ ...m, testAt: m.testAt ? m.testAt.toISOString() : null }));
  const fromEnv = !models.some((m) => m.rank === 1);

  return (
    <>
      <PageHeader
        title="AI models"
        description="The AI models DALAA pays for, through the Vercel AI Gateway. #1 answers; if it fails, the backups are tried in order. Prices are per million tokens, from the Gateway's catalog."
        action={
          <span className="flex flex-wrap gap-2">
            <a href="#add" className="inline-flex items-center rounded-control bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover">
              + Add model
            </a>
            <form action={refreshPricesAction}>
              <input type="hidden" name="purpose" value={purpose} />
              <Button variant="secondary">Refresh prices</Button>
            </form>
          </span>
        }
      />
      <Notices sp={sp} />

      <nav aria-label="Which models" className="flex flex-wrap items-center gap-3">
        <div className="flex items-center rounded-control bg-subtle p-1">
          {PURPOSES.map((p) => (
            <Link
              key={p.purpose}
              href={p.purpose === "grader" ? "/superuser/models?for=grader" : "/superuser/models"}
              aria-current={p.purpose === purpose ? "page" : undefined}
              className={`rounded-control px-3 py-1 text-sm font-medium ${p.purpose === purpose ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text"}`}
            >
              {p.title}
            </Link>
          ))}
        </div>
        <span className="text-sm text-muted">{note}</span>
      </nav>

      {fromEnv && (
        <p className="rounded-control bg-warn-soft px-3 py-2 text-sm text-warn-text">
          No #1 for {title.toLowerCase()} yet, so DALAA uses <b translate="no">{env}</b> from the server&apos;s settings. Pick a model&apos;s
          Default as #1 to take over, and add a #2 as its backup.
        </p>
      )}

      <ModelsTable
        key={purpose}
        models={models}
        purpose={purpose}
        actions={{ rank: setRankAction, enabled: setEnabledAction, test: testModelAction, testShown: testShownAction, remove: removeModelAction, caution: setCautionAction }}
      />

      <div id="add" className="scroll-mt-6">
        <Panel
          title="Add a model"
          note={
            catalog.length > 0
              ? `From the AI Gateway's catalog (${catalog.length} language models). It's added on but out of the order: give it a Default place to use it.`
              : "Couldn't reach the AI Gateway's catalog just now. Reload in a minute."
          }
        >
          <form action={addModelAction} className="flex flex-wrap items-end gap-3">
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-sm font-bold">Model</span>
              <input
                name="modelId"
                required
                list="gateway-catalog"
                placeholder="Type to search, e.g. gpt-4o-mini"
                autoComplete="off"
                className={`${inputStyles} w-96 max-w-full`}
              />
              <datalist id="gateway-catalog">
                {catalog.map((m) => (
                  <option key={m.id} value={m.id}>
                    {`${m.name} · in ${price(m.inPerM)} · out ${price(m.outPerM)} /M`}
                  </option>
                ))}
              </datalist>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-sm font-bold">For</span>
              <select name="purpose" className={inputStyles} defaultValue={purpose}>
                <option value="chat">Chat</option>
                <option value="grader">Grading and drafting</option>
              </select>
            </label>
            <Button>Add model</Button>
          </form>
        </Panel>
      </div>
    </>
  );
}

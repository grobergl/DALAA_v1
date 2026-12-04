import type { Metadata } from "next";
import { gatewayCatalog } from "@/ai/gateway-catalog";
import { listModels, type ListedModel, type Purpose } from "@/ai/model-list";
import { defaultModels } from "@/ai/models";
import { LocalTime } from "@/components/local-time";
import { Button, inputStyles, PageHeader } from "@/components/ui";
import { db } from "@/db/client";
import { Panel } from "@/results/insights-charts";
import { requireSuperAdmin } from "../guard";
import { Notices } from "../notices";
import {
  addModelAction,
  refreshPricesAction,
  removeModelAction,
  setEnabledAction,
  setRankAction,
  testAllAction,
  testModelAction,
} from "./actions";
import { RankSelect } from "./rank-select";

export const metadata: Metadata = { title: "Models" };

const PURPOSES: { purpose: Purpose; title: string; note: string; env: "chat" | "grader" }[] = [
  { purpose: "chat", title: "Chat", note: "What students talk to. Fast and cheap.", env: "chat" },
  { purpose: "grader", title: "Grading and drafting", note: "Grades chats and drafts activities. Careful.", env: "grader" },
];

/** A price per million tokens: $0.15, $2.50, $0.30, $0.075, $0.03. */
function price(n: number | null): string {
  if (n === null) return "—";
  if (n >= 0.1 || n === 0) return `$${n.toFixed(2)}`;
  const three = n.toFixed(3);
  return `$${three.endsWith("0") ? n.toFixed(2) : three}`;
}

function context(n: number | null): string {
  if (n === null) return "—";
  return n >= 1_000_000 ? `${(n / 1_000_000).toFixed(n % 1_000_000 ? 1 : 0)}M` : `${Math.round(n / 1000)}K`;
}

const PRIVACY = { all: "Every provider", some: "Some providers", none: "No" } as const;

function SmallButton({ action, fields, label, tone = "accent" }: { action: (form: FormData) => Promise<void>; fields: Record<string, string>; label: string; tone?: "accent" | "danger" }) {
  return (
    <form action={action}>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <button className={`text-sm whitespace-nowrap hover:underline ${tone === "danger" ? "text-danger" : "text-accent-text"}`}>{label}</button>
    </form>
  );
}

function ModelTable({ models }: { models: ListedModel[] }) {
  const inOrder = models.filter((m) => m.rank > 0).length;
  return (
    // Relative: the rank menus' screen-reader labels are absolutely placed and would otherwise widen the page.
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[60rem] text-left text-sm">
        <thead className="border-b border-border text-xs tracking-wide text-muted uppercase">
          <tr>
            <th className="py-2 pr-3 font-bold">Order</th>
            <th className="py-2 pr-3 font-bold">Model</th>
            <th className="py-2 pr-3 text-right font-bold" title="US dollars per million tokens">In $/M</th>
            <th className="py-2 pr-3 text-right font-bold">Out $/M</th>
            <th className="py-2 pr-3 text-right font-bold">Cached $/M</th>
            <th className="py-2 pr-3 text-right font-bold">Context</th>
            <th className="py-2 pr-3 font-bold" title="Providers that promise not to train on prompts">No training</th>
            <th className="py-2 pr-3 font-bold">Last test</th>
            <th className="py-2 font-bold"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {models.map((m) => (
            <tr key={m.id} className={`border-b border-border last:border-0 ${m.enabled ? "" : "text-muted"}`}>
              <td className="py-2 pr-3">
                {m.enabled ? (
                  <RankSelect id={m.id} rank={m.rank} places={Math.min(inOrder + (m.rank > 0 ? 0 : 1), 9)} action={setRankAction} />
                ) : (
                  <span className="text-sm">Off</span>
                )}
              </td>
              <td className="py-2 pr-3">
                <span className="font-bold">{m.name}</span>
                <span className="block text-xs text-muted" translate="no">
                  {m.modelId}
                  {m.calls30 > 0 && ` · ${m.calls30} ${m.calls30 === 1 ? "call" : "calls"} in 30 days`}
                  {m.pickedBy > 0 && ` · picked by ${m.pickedBy} ${m.pickedBy === 1 ? "department" : "departments"}`}
                </span>
              </td>
              <td className="py-2 pr-3 text-right tabular-nums">{price(m.inPerM)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{price(m.outPerM)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{price(m.cachedPerM)}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{context(m.contextLength)}</td>
              <td className="py-2 pr-3">{m.noTraining ? PRIVACY[m.noTraining] : "—"}</td>
              <td className="py-2 pr-3">
                {m.testStatus ? (
                  <span title={m.testDetail?.error ?? m.testDetail?.reply ?? ""}>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${m.testStatus === "pass" ? "bg-accent-soft text-accent" : "bg-danger-soft text-danger"}`}>
                      {m.testStatus === "pass" ? "Passed" : "Failed"}
                    </span>
                    {m.testAt && (
                      <span className="block text-xs text-muted">
                        <LocalTime value={m.testAt} />
                        {m.testDetail ? ` · ${m.testDetail.seconds.toFixed(1)} s` : null}
                      </span>
                    )}
                  </span>
                ) : (
                  <span className="text-muted">Not tested</span>
                )}
              </td>
              <td className="py-2">
                <span className="flex items-center justify-end gap-3">
                  <SmallButton action={testModelAction} fields={{ id: m.id }} label="Test" />
                  {m.rank !== 1 && (
                    <SmallButton action={setEnabledAction} fields={{ id: m.id, enabled: m.enabled ? "0" : "1" }} label={m.enabled ? "Turn off" : "Turn on"} />
                  )}
                  {m.rank !== 1 && <SmallButton action={removeModelAction} fields={{ id: m.id }} label="Remove" tone="danger" />}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Admin › Models (D-054), like MakeTheCase's: which models DALAA's own AI
 * uses through the AI Gateway, in order (#1 answers, the rest are backups),
 * with today's prices and a quick test. Super admins only.
 */
export default async function ModelsPage({ searchParams }: PageProps<"/admin/models">) {
  await requireSuperAdmin();
  const sp = await searchParams;
  const [models, catalog] = await Promise.all([listModels(db()), gatewayCatalog()]);
  const env = defaultModels();

  return (
    <>
      <PageHeader
        title="Models"
        description="The AI models DALAA pays for, through the Vercel AI Gateway. #1 answers; if it fails, the backups are tried in order. Prices are per million tokens, from the Gateway's catalog."
        action={
          <span className="flex flex-wrap gap-2">
            <form action={refreshPricesAction}>
              <Button variant="secondary">Refresh prices</Button>
            </form>
            <form action={testAllAction}>
              <Button variant="secondary">Test all</Button>
            </form>
          </span>
        }
      />
      <Notices sp={sp} />

      {PURPOSES.map(({ purpose, title, note, env: key }) => {
        const list = models.filter((m) => m.purpose === purpose);
        const fromEnv = !list.some((m) => m.rank === 1);
        return (
          <Panel key={purpose} title={title} note={note}>
            {fromEnv && (
              <p className="rounded-control bg-subtle px-3 py-2 text-sm">
                No default set here yet, so DALAA uses <b translate="no">{env[key]}</b> from the server&apos;s settings. Add a model
                and make it #1 to take over.
              </p>
            )}
            {list.length > 0 && <ModelTable models={list} />}
          </Panel>
        );
      })}

      <Panel
        title="Add a model"
        note={
          catalog.length > 0
            ? `From the AI Gateway's catalog (${catalog.length} language models). It's added on but not in the order: give it a place to use it.`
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
            <select name="purpose" className={inputStyles} defaultValue="chat">
              <option value="chat">Chat</option>
              <option value="grader">Grading and drafting</option>
            </select>
          </label>
          <Button>Add model</Button>
        </form>
      </Panel>
    </>
  );
}

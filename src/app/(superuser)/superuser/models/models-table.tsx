"use client";

import { MagnifyingGlass, Trash, Warning } from "@phosphor-icons/react";
import { Fragment, useMemo, useState, useSyncExternalStore } from "react";
import { inputStyles } from "@/components/ui";
import { context, price } from "./format";
import { RankSelect } from "./rank-select";

/** A row as the page sends it (dates as ISO strings). */
export type ModelRow = {
  id: string;
  modelId: string;
  name: string;
  rank: number;
  enabled: boolean;
  inPerM: number | null;
  outPerM: number | null;
  cachedPerM: number | null;
  contextLength: number | null;
  releasedOn: string | null;
  noTraining: "all" | "some" | "none" | null;
  testStatus: "pass" | "fail" | null;
  testAt: string | null;
  testDetail: { reply?: string; error?: string; seconds: number } | null;
  calls30: number;
  pickedBy: number;
  caution: string | null;
};

type Action = (form: FormData) => Promise<void>;

/** The columns that can be hidden, MakeTheCase's plus context and privacy; Model, Default, On and actions always show. */
const COLUMNS = [
  { key: "provider", label: "Provider", standard: true },
  { key: "released", label: "Released", standard: true },
  { key: "in", label: "In $/M", standard: true },
  { key: "out", label: "Out $/M", standard: true },
  { key: "cached", label: "Cached $/M", standard: true },
  { key: "context", label: "Context", standard: false },
  { key: "privacy", label: "No training", standard: false },
] as const;
type ColumnKey = (typeof COLUMNS)[number]["key"];
const STANDARD = COLUMNS.filter((c) => c.standard).map((c) => c.key) as ColumnKey[];

const SHOW_ALL_KEY = "dalaa.admin.models.showAll";

function readShowAll(): boolean | null {
  try {
    const value = sessionStorage.getItem(SHOW_ALL_KEY);
    return value === null ? null : value === "1";
  } catch {
    return null;
  }
}

function onStorage(changed: () => void): () => void {
  window.addEventListener("storage", changed);
  return () => window.removeEventListener("storage", changed);
}

type SortKey = "name" | "provider" | "released" | "rank" | "enabled" | "in" | "out" | "cached";

/** The company behind a Gateway id ("anthropic/claude-…" → Anthropic). */
const PROVIDERS: Record<string, string> = {
  openai: "OpenAI",
  google: "Google",
  anthropic: "Anthropic",
  meta: "Meta",
  deepseek: "DeepSeek",
  mistral: "Mistral",
  alibaba: "Alibaba",
  moonshotai: "Moonshot",
  zai: "Z.ai",
  xai: "xAI",
};
const providerKey = (modelId: string) => modelId.split("/")[0];
export const providerName = (modelId: string) => PROVIDERS[providerKey(modelId)] ?? providerKey(modelId);

const PRIVACY = { all: "Every provider", some: "Some providers", none: "No" } as const;

function Hidden({ fields }: { fields: Record<string, string> }) {
  return Object.entries(fields).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />);
}

/**
 * Admin › Models' table, laid out like MakeTheCase's (D-054): Enabled / All,
 * a search and display panel (search, provider, columns, Test all), sortable
 * headers, the #1 row highlighted, an on/off switch, a Test button coloured by
 * its last result, and why a failed test failed under its row.
 */
export function ModelsTable({
  models,
  purpose,
  actions,
}: {
  models: ModelRow[];
  purpose: "chat" | "grader";
  actions: { rank: Action; enabled: Action; test: Action; testShown: Action; remove: Action; caution: Action };
}) {
  // On / All models sticks for the session, as on MakeTheCase; with none on yet and no choice made, All.
  const saved = useSyncExternalStore(onStorage, readShowAll, () => null);
  const [picked, setPicked] = useState<boolean | null>(null);
  const showAll = picked ?? saved ?? !models.some((m) => m.enabled);
  const setShowAll = (all: boolean) => {
    setPicked(all);
    try {
      sessionStorage.setItem(SHOW_ALL_KEY, all ? "1" : "0");
    } catch {}
  };
  const [panel, setPanel] = useState(false);
  const [search, setSearch] = useState("");
  const [provider, setProvider] = useState("");
  const [columns, setColumns] = useState<ColumnKey[]>(STANDARD);
  const [sort, setSort] = useState<{ key: SortKey; up: boolean }>({ key: "rank", up: true });

  const providers = useMemo(() => [...new Set(models.map((m) => providerKey(m.modelId)))].sort(), [models]);
  const ranked = models.filter((m) => m.rank > 0).length;
  const off = models.filter((m) => !m.enabled).length;
  const filtersOn = search.trim() !== "" || provider !== "" || columns.join() !== STANDARD.join();

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    const value = (m: ModelRow): string | number => {
      switch (sort.key) {
        case "name":
          return m.name.toLowerCase();
        case "provider":
          return providerName(m.modelId).toLowerCase();
        case "released":
          return m.releasedOn ?? "";
        // Ranked models first in order; the rest after, by name.
        case "rank":
          return m.rank > 0 ? m.rank : 1000;
        case "enabled":
          return m.enabled ? 0 : 1;
        case "in":
          return m.inPerM ?? Infinity;
        case "out":
          return m.outPerM ?? Infinity;
        case "cached":
          return m.cachedPerM ?? Infinity;
      }
    };
    return models
      .filter((m) => showAll || m.enabled)
      .filter((m) => provider === "" || providerKey(m.modelId) === provider)
      .filter((m) => q === "" || m.name.toLowerCase().includes(q) || m.modelId.toLowerCase().includes(q))
      .sort((a, b) => {
        const [x, y] = [value(a), value(b)];
        const by = x < y ? -1 : x > y ? 1 : a.name.localeCompare(b.name);
        return sort.up ? by : -by;
      });
  }, [models, showAll, provider, search, sort]);

  const has = (key: ColumnKey) => columns.includes(key);
  const width = 4 + columns.length;

  const header = (label: string, key: SortKey, title?: string, right = false) => (
    <th className={`py-2 pr-3 font-bold ${right ? "text-right" : ""}`} title={title} aria-sort={sort.key === key ? (sort.up ? "ascending" : "descending") : undefined}>
      <button type="button" className="uppercase hover:text-text" onClick={() => setSort((s) => ({ key, up: s.key === key ? !s.up : true }))}>
        {label}
        {sort.key === key && <span aria-hidden>{sort.up ? " ▲" : " ▼"}</span>}
      </button>
    </th>
  );

  const reset = () => {
    setSearch("");
    setProvider("");
    setColumns(STANDARD);
    setSort({ key: "rank", up: true });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted">
          {models.length} {models.length === 1 ? "model" : "models"} in the list
          {!showAll && off > 0 && ` (${off} off, hidden)`}
          {filtersOn && ` · ${shown.length} shown`}
        </p>
        <div role="group" aria-label="Show models" className="flex items-center rounded-control bg-subtle p-1">
          {[false, true].map((all) => (
            <button
              key={String(all)}
              type="button"
              aria-pressed={showAll === all}
              onClick={() => setShowAll(all)}
              className={`rounded-control px-3 py-1 text-sm font-medium ${showAll === all ? "bg-surface text-text shadow-sm" : "text-muted hover:text-text"}`}
            >
              {all ? "All models" : "On"}
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-expanded={panel}
          aria-controls={`models-panel-${purpose}`}
          onClick={() => setPanel((p) => !p)}
          className={`relative inline-flex items-center gap-1.5 rounded-control border px-3 py-1.5 text-sm font-medium ${
            panel ? "border-border-strong bg-subtle" : "border-border bg-surface text-muted hover:text-text"
          }`}
        >
          <MagnifyingGlass size={16} aria-hidden />
          Search and display
          {filtersOn && <span className="absolute -top-1 -right-1 size-2.5 rounded-full bg-accent ring-2 ring-surface" aria-label="filters on" />}
        </button>
      </div>

      {panel && (
        <div id={`models-panel-${purpose}`} className="flex flex-wrap items-end gap-3 rounded-control border border-border bg-subtle p-3">
          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-sm font-bold">Search</span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Name or ID…"
              className={`${inputStyles} w-64 max-w-full`}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-sm font-bold">Provider</span>
            <select value={provider} onChange={(e) => setProvider(e.target.value)} className={inputStyles}>
              <option value="">All providers</option>
              {providers.map((p) => (
                <option key={p} value={p}>
                  {PROVIDERS[p] ?? p}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="flex flex-col gap-1">
            <legend className="text-sm font-bold">Columns</legend>
            <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1">
              {COLUMNS.map((c) => (
                <label key={c.key} className="flex items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    checked={has(c.key)}
                    onChange={(e) =>
                      setColumns((cols) => (e.target.checked ? COLUMNS.map((x) => x.key).filter((k) => k === c.key || cols.includes(k)) : cols.filter((k) => k !== c.key)))
                    }
                  />
                  {c.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="ml-auto flex items-center gap-3">
            <form action={actions.testShown}>
              {shown.map((m) => (
                <input key={m.id} type="hidden" name="id" value={m.id} />
              ))}
              <button
                disabled={shown.length === 0}
                className="rounded-control border border-border-strong bg-surface px-3 py-1.5 text-sm font-medium hover:bg-subtle disabled:opacity-50"
                title={`Test the ${shown.length} ${shown.length === 1 ? "model" : "models"} shown`}
              >
                Test the {shown.length} shown
              </button>
            </form>
            <button type="button" onClick={reset} className="text-sm font-medium text-accent-text hover:underline">
              Reset
            </button>
          </div>
        </div>
      )}

      {shown.length === 0 ? (
        <p className="text-sm text-muted">
          {models.length === 0 ? "No models yet. Add one below." : "No models match."}{" "}
          {!showAll && models.length > 0 && (
            <button type="button" onClick={() => setShowAll(true)} className="font-medium text-accent-text hover:underline">
              Show all models
            </button>
          )}
        </p>
      ) : (
        // Relative: the rank menus' screen-reader labels are absolutely placed and would otherwise widen the page.
        <div className="relative overflow-x-auto rounded-panel border border-border">
          <table className="w-full min-w-[56rem] text-left text-sm">
            <thead className="border-b border-border bg-subtle text-xs tracking-wide text-muted">
              <tr>
                {header("Model", "name")}
                {has("provider") && header("Provider", "provider")}
                {has("released") && header("Released", "released")}
                {header("Default", "rank", "#1 answers. #2, #3… are backups, tried in order when the one before fails.")}
                {header("On", "enabled")}
                {has("in") && header("In $/M", "in", "US dollars per million input tokens", true)}
                {has("out") && header("Out $/M", "out", "US dollars per million output tokens", true)}
                {has("cached") && header("Cached $/M", "cached", "US dollars per million cached input tokens", true)}
                {has("context") && <th className="py-2 pr-3 text-right font-bold uppercase">Context</th>}
                {has("privacy") && (
                  <th className="py-2 pr-3 font-bold uppercase" title="Providers that promise not to train on prompts">
                    No training
                  </th>
                )}
                <th className="py-2 pr-3 font-bold uppercase">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((m) => {
                const failed = m.testStatus === "fail";
                const passed = m.testStatus === "pass";
                const tested = m.testAt ? new Date(m.testAt).toLocaleString() : null;
                const why = m.rank === 1 ? "That's the default. Make another model #1 first." : null;
                return (
                  <Fragment key={m.id}>
                    <tr className={`border-b border-border last:border-0 ${m.rank === 1 ? "bg-warn-soft" : ""} ${m.enabled ? "" : "text-muted"}`}>
                      <td className="py-2 pr-3 pl-3">
                        <span className="block font-bold text-text">{m.name}</span>
                        <span className="block text-xs text-muted" translate="no">
                          {m.modelId}
                        </span>
                        {(m.calls30 > 0 || m.pickedBy > 0) && (
                          <span className="block text-xs text-muted">
                            {m.calls30 > 0 && `${m.calls30} ${m.calls30 === 1 ? "call" : "calls"} in 30 days`}
                            {m.calls30 > 0 && m.pickedBy > 0 && " · "}
                            {m.pickedBy > 0 && `picked by ${m.pickedBy} ${m.pickedBy === 1 ? "department" : "departments"}`}
                          </span>
                        )}
                        <Caution id={m.id} name={m.name} caution={m.caution} action={actions.caution} />
                      </td>
                      {has("provider") && (
                        <td className="py-2 pr-3">
                          <span className="rounded-full bg-subtle px-2 py-0.5 text-xs font-medium whitespace-nowrap text-text">{providerName(m.modelId)}</span>
                        </td>
                      )}
                      {has("released") && <td className="py-2 pr-3 whitespace-nowrap tabular-nums">{m.releasedOn ?? "—"}</td>}
                      <td className="py-2 pr-3">
                        <RankSelect id={m.id} rank={m.rank} places={Math.min(ranked + (m.rank > 0 ? 0 : 1), 9)} action={actions.rank} />
                      </td>
                      <td className="py-2 pr-3">
                        <form action={actions.enabled}>
                          <Hidden fields={{ id: m.id, enabled: m.enabled ? "0" : "1" }} />
                          <button
                            role="switch"
                            aria-checked={m.enabled}
                            aria-label={`${m.name} on`}
                            disabled={why !== null}
                            title={why ?? (m.enabled ? "On: click to turn off" : "Off: click to turn on")}
                            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed ${
                              m.enabled ? "bg-success" : "bg-border-strong"
                            }`}
                          >
                            <span className={`inline-block size-4 rounded-full bg-surface shadow transition-transform ${m.enabled ? "translate-x-4" : "translate-x-0.5"}`} />
                          </button>
                        </form>
                      </td>
                      {has("in") && <td className="py-2 pr-3 text-right tabular-nums">{price(m.inPerM)}</td>}
                      {has("out") && <td className="py-2 pr-3 text-right tabular-nums">{price(m.outPerM)}</td>}
                      {has("cached") && <td className="py-2 pr-3 text-right tabular-nums">{price(m.cachedPerM)}</td>}
                      {has("context") && <td className="py-2 pr-3 text-right tabular-nums">{context(m.contextLength)}</td>}
                      {has("privacy") && <td className="py-2 pr-3">{m.noTraining ? PRIVACY[m.noTraining] : "—"}</td>}
                      <td className="py-2 pr-3">
                        <span className="flex items-center justify-end gap-2 whitespace-nowrap">
                          <form action={actions.test}>
                            <Hidden fields={{ id: m.id }} />
                            <button
                              title={tested ? `${passed ? "Passed" : "Failed"} ${tested}${m.testDetail ? `, ${m.testDetail.seconds.toFixed(1)} s` : ""}` : "Ask it one short question"}
                              className={`min-w-[4.5rem] rounded-control border px-3 py-1 text-xs font-medium ${
                                failed
                                  ? "border-danger bg-danger-soft text-danger"
                                  : passed
                                    ? "border-success bg-accent-soft text-accent-text"
                                    : "border-border-strong bg-surface text-text hover:bg-subtle"
                              }`}
                            >
                              {failed ? "Retest" : passed ? "Tested" : "Test"}
                            </button>
                          </form>
                          <form action={actions.remove}>
                            <Hidden fields={{ id: m.id }} />
                            <button
                              disabled={why !== null}
                              aria-label={`Remove ${m.name}`}
                              title={why ?? "Remove from the list"}
                              className="rounded-control p-1.5 text-muted hover:bg-danger-soft hover:text-danger disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
                            >
                              <Trash size={16} aria-hidden />
                            </button>
                          </form>
                        </span>
                      </td>
                    </tr>
                    {failed && (
                      <tr className="border-b border-border bg-danger-soft">
                        <FailedTest colSpan={width} text={`↳ Failed its test${tested ? ` on ${tested}` : ""}: ${m.testDetail?.error ?? "no reason given"}`} />
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/**
 * The model's caution (D-057), shown to departments that pick it, under its
 * name; "Add a caution" or "Edit" opens a one-line form, and saving it blank
 * clears it.
 */
function Caution({ id, name, caution, action }: { id: string; name: string; caution: string | null; action: Action }) {
  return (
    <details className="mt-1 text-xs">
      <summary className="cursor-pointer list-none">
        {caution ? (
          <span className="inline-flex items-start gap-1 text-warn-text">
            <Warning size={14} aria-hidden className="mt-px shrink-0" />
            <span>
              {caution} <span className="font-medium text-accent-text hover:underline">Edit</span>
            </span>
          </span>
        ) : (
          <span className="font-medium text-accent-text hover:underline">Add a caution</span>
        )}
      </summary>
      <form action={action} className="mt-1 flex flex-wrap items-center gap-2">
        <Hidden fields={{ id }} />
        <input
          name="caution"
          defaultValue={caution ?? ""}
          maxLength={300}
          aria-label={`Caution for ${name}`}
          placeholder="e.g. Too weak for grading: scores drift"
          className={`${inputStyles} w-72 max-w-full py-1 text-xs`}
        />
        <button className="rounded-control border border-border-strong bg-surface px-2 py-1 font-medium hover:bg-subtle">Save</button>
        <span className="text-muted">Blank clears it.</span>
      </form>
    </details>
  );
}

/** Why a test failed, under its row: the first 200 characters, all of it on hover. */
function FailedTest({ colSpan, text }: { colSpan: number; text: string }) {
  return (
    <td colSpan={colSpan} className="px-3 py-1 text-xs break-words text-text italic" title={text}>
      {text.length > 200 ? `${text.slice(0, 200)}…` : text}
    </td>
  );
}

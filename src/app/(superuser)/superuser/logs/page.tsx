import type { Metadata } from "next";
import Link from "next/link";
import { purposeLabel } from "@/ai/billing";
import { errorKindLabel, latencyLabel, LOG_LIMIT, loggedModels, recentCalls } from "@/ai/logs";
import { usd } from "@/ai/usage";
import { requireSuperUser } from "@/auth/guards";
import { LocalTime } from "@/components/local-time";
import { Button, EmptyState, inputStyles, PageHeader } from "@/components/ui";
import { db } from "@/db/client";
import { listDepartments } from "@/departments/departments";

export const metadata: Metadata = { title: "Logs" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const one = (v: unknown) => (typeof v === "string" && v ? v : undefined);
const count = (n: number | null) => (n === null ? "—" : n.toLocaleString("en-US"));

/**
 * The most recent AI calls, one row each (D-057): when, what for, which
 * model, whose course, whether it answered, how long it took, tokens and cost. Filters for a
 * department, a model, and failures only. Super users only.
 */
export default async function LogsPage({ searchParams }: PageProps<"/superuser/logs">) {
  const actor = await requireSuperUser();
  const sp = await searchParams;
  const departmentId = one(sp.department) && UUID.test(String(sp.department)) ? String(sp.department) : undefined;
  const model = one(sp.model);
  const failedOnly = sp.failed === "1";
  const [calls, models, departments] = await Promise.all([
    recentCalls(db(), { departmentId, model, failedOnly }),
    loggedModels(db()),
    listDepartments(db(), actor),
  ]);
  const filtered = Boolean(departmentId || model || failedOnly);

  return (
    <>
      <PageHeader
        title="Logs"
        description={`The last ${LOG_LIMIT} AI calls, newest first. No prompts, replies or student names are kept.`}
        action={
          <a href="/superuser/logs/usage.csv" className="text-sm whitespace-nowrap text-accent-text hover:underline">
            Download CSV
          </a>
        }
      />

      <form className="flex flex-wrap items-end gap-3" role="search" aria-label="Show calls for">
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-sm font-bold">Department</span>
          <select name="department" defaultValue={departmentId ?? ""} className={`${inputStyles} max-w-full`}>
            <option value="">All</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1">
          <span className="text-sm font-bold">Model</span>
          <select name="model" defaultValue={model ?? ""} className={`${inputStyles} max-w-full`}>
            <option value="">All</option>
            {models.map((m) => (
              <option key={m} value={m} translate="no">{m}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 pb-2">
          <input type="checkbox" name="failed" value="1" defaultChecked={failedOnly} />
          <span className="text-sm">Failed calls only</span>
        </label>
        <Button variant="secondary">Show</Button>
        {filtered && (
          <Link href="/superuser/logs" className="pb-2 text-sm text-accent-text hover:underline">Clear filters</Link>
        )}
      </form>

      {calls.length === 0 ? (
        <EmptyState title={filtered ? "No calls match that" : "No AI calls yet"}>
          {filtered ? "Try fewer filters." : "Every call to a model shows up here, including ones that failed."}
        </EmptyState>
      ) : (
        <div className="relative overflow-x-auto rounded-panel border border-border bg-surface">
          <table className="w-full min-w-[62rem] text-left text-sm">
            <thead className="border-b border-border text-xs tracking-wide text-muted uppercase">
              <tr>
                <th className="px-3 py-2 font-bold">Time</th>
                <th className="px-3 py-2 font-bold">For</th>
                <th className="px-3 py-2 font-bold">Model</th>
                <th className="px-3 py-2 font-bold">Department</th>
                <th className="px-3 py-2 font-bold">Course</th>
                <th className="px-3 py-2 font-bold">Result</th>
                <th className="px-3 py-2 text-right font-bold">Time taken</th>
                <th className="px-3 py-2 text-right font-bold">Tokens in</th>
                <th className="px-3 py-2 text-right font-bold">Tokens out</th>
                <th className="px-3 py-2 text-right font-bold">Cost</th>
              </tr>
            </thead>
            <tbody>
              {calls.map((c) => (
                <tr key={c.id} className="border-b border-border last:border-0">
                  <td className="px-3 py-2 whitespace-nowrap"><LocalTime value={c.createdAt} /></td>
                  <td className="px-3 py-2">{purposeLabel(c.purpose)}</td>
                  <td className="px-3 py-2 whitespace-nowrap" translate="no">{c.model}</td>
                  <td className="px-3 py-2">{c.department ?? <span className="text-muted">None</span>}</td>
                  <td className="px-3 py-2" title={c.courseTitle ?? undefined}>{c.courseCode ?? <span className="text-muted">No course</span>}</td>
                  <td className="px-3 py-2">
                    {c.ok ? (
                      c.fellBackFrom ? (
                        <span>Answered by a backup <span className="text-muted" translate="no">({c.fellBackFrom} failed)</span></span>
                      ) : (
                        "Answered"
                      )
                    ) : (
                      <span className="font-bold text-danger">{errorKindLabel(c.errorKind)}</span>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{latencyLabel(c.latencyMs)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{count(c.inputTokens)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{count(c.outputTokens)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {c.costUsd === null ? <span className="text-muted">Unknown</span> : usd(c.costUsd)}
                    {c.billedTo === "own_key" && <span className="block text-xs text-muted">teacher&apos;s key</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

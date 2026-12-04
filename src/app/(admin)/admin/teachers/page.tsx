import type { Metadata } from "next";
import Link from "next/link";
import { weekWindow } from "@/ai/billing";
import { usd } from "@/ai/usage";
import { listTeachers, type TeacherRow } from "@/admin/accounts";
import { LocalTime } from "@/components/local-time";
import { EmptyState, inputStyles, PageHeader } from "@/components/ui";
import { db } from "@/db/client";
import { requireSuperAdmin } from "../guard";
import { ViewAsButton } from "@/components/view-as-button";
import { Notices } from "../notices";

export const metadata: Metadata = { title: "Teachers" };

function Status({ t }: { t: TeacherRow }) {
  const chips: { text: string; tone: "warn" | "danger" | "plain" }[] = [];
  if (t.paused) chips.push({ text: "Paused", tone: "danger" });
  if (t.billing === "own_key") chips.push(t.keyStatus === "failed" ? { text: "Key failed", tone: "danger" } : { text: "Own key", tone: "plain" });
  if (t.balanceUsd < 0) chips.push({ text: "Owing", tone: "warn" });
  if (t.weeklyCapUsd !== null && t.weekUsd >= t.weeklyCapUsd) chips.push({ text: "Over cap", tone: "warn" });
  const tone = { warn: "bg-warn-soft text-warn-text", danger: "bg-danger-soft text-danger", plain: "bg-subtle text-muted" };
  return (
    <span className="flex flex-wrap gap-1">
      {chips.map((c) => (
        <span key={c.text} className={`rounded-full px-2 py-0.5 text-xs font-bold ${tone[c.tone]}`}>{c.text}</span>
      ))}
    </span>
  );
}

/** Every teacher, with how they pay, what's left, and this week's spend. */
export default async function AdminTeachersPage({ searchParams }: PageProps<"/admin/teachers">) {
  const actor = await requireSuperAdmin();
  const sp = await searchParams;
  const q = String(sp.q ?? "").trim().toLowerCase();
  const all = await listTeachers(db(), actor, weekWindow(new Date()));
  const teachers = q ? all.filter((t) => `${t.name} ${t.loginId}`.toLowerCase().includes(q)) : all;

  return (
    <>
      <PageHeader title="Teachers" description="Everyone teaching a DALAA course. Balance is DALAA credit: what staff granted minus what DALAA paid." />
      <Notices sp={sp} />
      <form className="flex max-w-md gap-2" role="search">
        <label htmlFor="q" className="sr-only">Find a teacher</label>
        <input id="q" name="q" defaultValue={q} placeholder="Find by name or login ID" className={inputStyles} />
      </form>
      {teachers.length === 0 ? (
        <EmptyState title={q ? "No teacher matches that" : "No teachers yet"}>
          {q ? "Try part of their name or login ID." : "A teacher appears here once they open DALAA from Canvas."}
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-panel border border-border bg-surface">
          <table className="w-full min-w-[46rem] text-left">
            <thead className="border-b border-border text-xs tracking-wide text-muted uppercase">
              <tr>
                <th className="px-4 py-2 font-bold">Teacher</th>
                <th className="px-4 py-2 font-bold">Pays with</th>
                <th className="px-4 py-2 text-right font-bold">Balance</th>
                <th className="px-4 py-2 text-right font-bold">This week</th>
                <th className="px-4 py-2 text-right font-bold">Courses</th>
                <th className="px-4 py-2 font-bold">Last AI use</th>
              </tr>
            </thead>
            <tbody>
              {teachers.map((t) => (
                <tr key={t.userId} className="border-b border-border last:border-0">
                  <td className="px-4 py-3">
                    <Link href={`/admin/teachers/${t.userId}`} className="font-bold text-accent-text hover:underline">{t.name}</Link>
                    <div className="text-sm text-muted" translate="no">{t.loginId}</div>
                    {t.userId !== actor.userId && (
                      <div className="mt-1">
                        <ViewAsButton subjectId={t.userId} door="teachers" returnTo="/admin/teachers" />
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col gap-1">
                      <span>{t.billing === "own_key" ? "Their OpenRouter key" : "DALAA credits"}</span>
                      <Status t={t} />
                    </div>
                  </td>
                  <td className={`px-4 py-3 text-right tabular-nums ${t.balanceUsd < 0 ? "font-bold text-warn-text" : ""}`}>{usd(t.balanceUsd)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {usd(t.weekUsd)}
                    {t.weeklyCapUsd !== null && <div className="text-sm text-muted">of {usd(t.weeklyCapUsd)}</div>}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{t.courses}</td>
                  <td className="px-4 py-3 text-sm text-muted">{t.lastCallAt ? <LocalTime value={t.lastCallAt} /> : "Never"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

import Link from "next/link";
import { usd } from "@/ai/usage";
import type { TeacherRow } from "@/admin/accounts";
import { LocalTime } from "@/components/local-time";
import { ViewAsButton } from "@/components/view-as-button";
import { isSampleLogin } from "@/departments/samples";
import { ownKeyAction } from "../actions";

/** "Sample" beside a sample department or person (samples.ts). */
export function SampleChip() {
  return <span className="rounded-full bg-subtle px-2 py-0.5 text-xs font-bold text-muted">Sample</span>;
}

function Status({ t }: { t: TeacherRow }) {
  const chips: { text: string; tone: "warn" | "danger" | "plain" }[] = [];
  if (t.paused) chips.push({ text: "Paused", tone: "danger" });
  if (t.billing === "own_key") chips.push(t.keyStatus === "failed" ? { text: "Key failed", tone: "danger" } : { text: "Own key", tone: "plain" });
  if (t.balanceUsd < 0) chips.push({ text: "Owing", tone: "warn" });
  if (t.weeklyCapUsd !== null && t.weekUsd >= t.weeklyCapUsd) chips.push({ text: "Over cap", tone: "warn" });
  if (t.failures7 > 0) chips.push({ text: `${t.failures7} failed this week`, tone: "warn" });
  const tone = { warn: "bg-warn-soft text-warn-text", danger: "bg-danger-soft text-danger", plain: "bg-subtle text-muted" };
  return (
    <span className="flex flex-wrap gap-1">
      {chips.map((c) => (
        <span key={c.text} className={`rounded-full px-2 py-0.5 text-xs font-bold ${tone[c.tone]}`}>{c.text}</span>
      ))}
    </span>
  );
}

/**
 * Teachers with how they pay, what's left, and this week's spend (super
 * admins), as the old Teachers tab showed them: inside each department on
 * "Departments & teachers", and under "No department".
 */
export function TeacherTable({ teachers, actorId }: { teachers: TeacherRow[]; actorId: string }) {
  return (
    <div className="relative overflow-x-auto rounded-panel border border-border bg-surface">
      <table className="w-full min-w-[50rem] text-left">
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
                <span className="flex flex-wrap items-center gap-2">
                  <Link href={`/admin/teachers/${t.userId}`} className="font-bold text-accent-text hover:underline">{t.name}</Link>
                  {isSampleLogin(t.loginId) && <SampleChip />}
                </span>
                <div className="text-sm text-muted" translate="no">{t.loginId}</div>
                {t.userId !== actorId && (
                  <div className="mt-1">
                    <ViewAsButton subjectId={t.userId} door="teachers" returnTo="/admin/departments" />
                  </div>
                )}
              </td>
              <td className="px-4 py-3">
                <div className="flex flex-col gap-1">
                  <span>{t.billing === "own_key" && t.ownKeyAllowed ? "Their OpenRouter key" : "DALAA credits"}</span>
                  <Status t={t} />
                  <form action={ownKeyAction}>
                    <input type="hidden" name="userId" value={t.userId} />
                    <input type="hidden" name="allowed" value={t.ownKeyAllowed ? "0" : "1"} />
                    <input type="hidden" name="from" value="list" />
                    <button className="text-xs text-accent-text hover:underline">
                      {t.ownKeyAllowed ? "Own key allowed · turn off" : "Allow own key"}
                    </button>
                  </form>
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
  );
}

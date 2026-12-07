import type { Metadata } from "next";
import { requireDepartmentAdmin } from "@/auth/guards";
import { PageHeader } from "@/components/ui";
import { Notices } from "@/components/portal-notices";
import { db } from "@/db/client";
import { currentDefaultModels, dictationModelId } from "@/ai/models";
import { lastDays, spendSummary, usd } from "@/ai/usage";
import { pickableModels } from "@/departments/models";
import type { PickableModel } from "@/departments/model-warning";
import { toolModelRows, type ToolModel } from "@/departments/tool-models";
import { Panel } from "@/results/insights-charts";
import { ModelPicker } from "../model-picker";
import { departmentFor } from "../panels";

export const metadata: Metadata = { title: "Models" };

const price = (n: number | null) => (n === null ? "—" : `$${n.toLocaleString("en-US", { maximumFractionDigits: 3 })}`);

/** The model a pick runs on: the department's while it's still on (`dalaaModelIds`), else DALAA's default. */
function inUse(pick: string | null, dflt: string, on: PickableModel[]): ToolModel {
  const m = on.find((o) => o.model_id === pick) ?? on.find((o) => o.model_id === dflt);
  if (!m) return { id: dflt, name: dflt, inPerM: null, outPerM: null };
  const num = (v: string | null) => (v === null ? null : Number(v));
  return { id: m.model_id, name: m.name, inPerM: num(m.in_per_m), outPerM: num(m.out_per_m) };
}

/** Which of DALAA's models the department's courses use (D-056). */
export default async function DepartmentModels({ params, searchParams }: PageProps<"/admin/d/[departmentId]/models">) {
  const { departmentId } = await params;
  const actor = await requireDepartmentAdmin(departmentId);
  const sp = await searchParams;
  const dept = await departmentFor(actor, departmentId);
  const month = lastDays(30);
  const [chatModels, graderModels, defaults, spend] = await Promise.all([
    pickableModels(db(), "chat"),
    pickableModels(db(), "grader"),
    currentDefaultModels(db()),
    spendSummary(db(), { departmentId: dept.id }, month.from, month.to),
  ]);
  const dictation = dictationModelId();
  const rows = toolModelRows(
    {
      chat: inUse(dept.chatModel, defaults.chat, chatModels),
      grader: inUse(dept.graderModel, defaults.grader, graderModels),
      dictation: { id: dictation, name: dictation, inPerM: null, outPerM: null },
    },
    spend.byPurpose,
  );

  return (
    <>
      <PageHeader title="Models" description={`Which of DALAA's models ${dept.name}'s courses use.`} />
      <Notices sp={sp} />
      <Panel
        title="What each part of DALAA uses"
        note="The model each part runs on now, its price per million tokens (in / out), and what it cost this department in the last 30 days. A teacher who uses their own OpenRouter key runs on their own picks."
      >
        <div className="overflow-x-auto rounded-panel border border-border">
          <table className="w-full min-w-[38rem] text-left text-sm">
            <thead className="border-b border-border bg-subtle text-xs tracking-wide text-muted">
              <tr>
                <th className="w-56 py-2 pr-3 pl-3 font-bold uppercase">Part</th>
                <th className="py-2 pr-3 font-bold uppercase">Model</th>
                <th className="py-2 pr-3 text-right font-bold uppercase" title="US dollars per million input / output tokens">
                  In / out $/M
                </th>
                <th className="py-2 pr-3 text-right font-bold uppercase">Last 30 days</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.label} className="align-top">
                  <td className="py-2 pr-3 pl-3">
                    <span className="font-bold">{r.label}</span>
                    {r.note && <span className="block text-xs text-muted">{r.note}</span>}
                  </td>
                  <td className="py-2 pr-3">
                    {r.models.map(({ use, model }) => (
                      <span key={use} className="block">
                        {r.models.length > 1 && <span className="text-muted">{use === "chat" ? "Chat: " : "Grading: "}</span>}
                        {model.name}
                      </span>
                    ))}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {r.models.map(({ use, model }) => (
                      <span key={use} className="block">
                        {model.inPerM === null && model.outPerM === null ? "—" : `${price(model.inPerM)} / ${price(model.outPerM)}`}
                      </span>
                    ))}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {usd(r.usd)}
                    <span className="block text-xs text-muted">
                      {r.calls.toLocaleString("en-US")} {r.calls === 1 ? "call" : "calls"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {spend.unknownCostCalls > 0 && (
          <p className="text-sm text-muted">{spend.unknownCostCalls} AI calls didn&apos;t report a cost yet and aren&apos;t in these totals.</p>
        )}
      </Panel>
      <Panel title="AI models" note="Prices are per million tokens, set by the AI providers. ⚠ marks a model the DALAA team warns about, or one cheaper than DALAA's default.">
        <ModelPicker
          departmentId={dept.id}
          picks={{ chat: dept.chatModel, grader: dept.graderModel }}
          options={{ chat: chatModels, grader: graderModels }}
          defaults={defaults}
        />
      </Panel>
    </>
  );
}

import type { Metadata } from "next";
import { requireDepartmentAdmin } from "@/auth/guards";
import { PageHeader } from "@/components/ui";
import { Notices } from "@/components/portal-notices";
import { db } from "@/db/client";
import { currentDefaultModels } from "@/ai/models";
import { pickableModels } from "@/departments/models";
import { Panel } from "@/results/insights-charts";
import { ModelPicker } from "../model-picker";
import { departmentFor } from "../panels";

export const metadata: Metadata = { title: "Models" };

/** Which of DALAA's models the department's courses use (D-056). */
export default async function DepartmentModels({ params, searchParams }: PageProps<"/admin/d/[departmentId]/models">) {
  const { departmentId } = await params;
  const actor = await requireDepartmentAdmin(departmentId);
  const sp = await searchParams;
  const dept = await departmentFor(actor, departmentId);
  const [chatModels, graderModels, defaults] = await Promise.all([pickableModels(db(), "chat"), pickableModels(db(), "grader"), currentDefaultModels(db())]);

  return (
    <>
      <PageHeader title="Models" description={`Which of DALAA's models ${dept.name}'s courses use.`} />
      <Notices sp={sp} />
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

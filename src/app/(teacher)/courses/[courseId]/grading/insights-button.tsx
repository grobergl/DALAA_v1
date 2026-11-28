import { runBriefAction } from "./actions";
import { BriefButton } from "./brief-button";

/**
 * Get insights / Refresh: reads the finished conversations with the AI (about
 * a minute), then opens the assignment's Insights. On the Insights list and on
 * the assignment's own page.
 */
export function InsightsButton({
  form,
  label,
  variant,
}: {
  form: { courseId: string; activityId: string; names?: boolean };
  label: string;
  variant: "primary" | "secondary";
}) {
  return (
    <form action={runBriefAction}>
      <input type="hidden" name="courseId" value={form.courseId} />
      <input type="hidden" name="activityId" value={form.activityId} />
      {form.names && <input type="hidden" name="names" value="1" />}
      <BriefButton label={label} variant={variant} />
    </form>
  );
}

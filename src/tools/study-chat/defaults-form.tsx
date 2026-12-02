import type { ReactNode } from "react";
import { inputStyles } from "@/components/ui";
import { readDefaults } from "./defaults";
import { ANSWER_WITH, ANSWER_WITH_LABELS, HELPFULNESS_LABELS, settingTitle, STRICTNESS, STRICTNESS_LABELS } from "./schema";
import { DEFAULT_MINUTES, MINUTES } from "./wizard/query";

const USUAL = "DALAA's usual";

function Field({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-sm font-bold">{label}</span>
      {children}
      {help && <span className="text-sm text-muted">{help}</span>}
    </label>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-3 border-t border-border pt-4 first:border-t-0 first:pt-0">
      <legend className="mb-1 font-bold">{title}</legend>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

/**
 * Study Chat's Activity defaults fields (D-050). Every choice starts with
 * "DALAA's usual"; the wording and options are the chat editor's own
 * (schema titles, MINUTES, the label maps), so there's one copy of them.
 */
export function StudyChatDefaultsFields({ stored }: { stored: unknown }) {
  const d = readDefaults(stored);
  const yesNo = (value: boolean | undefined) => (value === undefined ? "" : value ? "yes" : "no");
  const usualMinutes = MINUTES.find((m) => m.value === DEFAULT_MINUTES)!.label;
  return (
    <div className="flex flex-col gap-5">
      <Group title="How a chat ends">
        <Field label="About how long?" help="Sets the most student messages. You can still pick another length for each chat.">
          <select name="minutes" defaultValue={d.minutes ?? ""} className={inputStyles}>
            <option value="">{`${USUAL} (${usualMinutes})`}</option>
            {MINUTES.map((m) => (
              <option key={m.value} value={m.value}>{`${m.label} (${m.turns} messages)`}</option>
            ))}
          </select>
        </Field>
        <Field label={settingTitle(["completion", "timeLimitMinutes"])}>
          <select
            name="timeLimitMinutes"
            defaultValue={d.timeLimitMinutes === undefined ? "" : d.timeLimitMinutes === null ? "none" : String(d.timeLimitMinutes)}
            className={inputStyles}
          >
            <option value="">{`${USUAL} (none)`}</option>
            <option value="none">No time limit</option>
            {[10, 15, 20, 30, 45, 60].map((n) => (
              <option key={n} value={n}>{`${n} minutes`}</option>
            ))}
          </select>
        </Field>
        <Field label={settingTitle(["completion", "studentCanFinish"])}>
          <select name="studentCanFinish" defaultValue={yesNo(d.studentCanFinish)} className={inputStyles}>
            <option value="">{`${USUAL} (yes)`}</option>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </Field>
      </Group>

      <Group title="How students answer">
        <Field label={settingTitle(["answerWith"])}>
          <select name="answerWith" defaultValue={d.answerWith ?? ""} className={inputStyles}>
            <option value="">{`${USUAL} (${ANSWER_WITH_LABELS.either.toLowerCase()})`}</option>
            {ANSWER_WITH.map((a) => (
              <option key={a} value={a}>{ANSWER_WITH_LABELS[a]}</option>
            ))}
          </select>
        </Field>
        <Field label={settingTitle(["showProgress"])}>
          <select name="showProgress" defaultValue={yesNo(d.showProgress)} className={inputStyles}>
            <option value="">{`${USUAL} (yes)`}</option>
            <option value="yes">Yes</option>
            <option value="no">No</option>
          </select>
        </Field>
      </Group>

      <Group title="The AI's tone and grading">
        <Field label={settingTitle(["persona", "helpfulness"])} help="Challenging pushes back and gives little away; supportive offers hints.">
          <select name="helpfulness" defaultValue={d.helpfulness ?? ""} className={inputStyles}>
            <option value="">{`${USUAL} (balanced)`}</option>
            {Object.entries(HELPFULNESS_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </Field>
        <Field label={settingTitle(["rubric", "strictness"])}>
          <select name="strictness" defaultValue={d.strictness ?? ""} className={inputStyles}>
            <option value="">{`${USUAL} (balanced)`}</option>
            {STRICTNESS.map((s) => (
              <option key={s} value={s}>{STRICTNESS_LABELS[s]}</option>
            ))}
          </select>
        </Field>
      </Group>
    </div>
  );
}

/**
 * Study Chat's course defaults (Setup → Activity defaults, D-050): what every
 * new chat in the course starts with. Each is optional; one that isn't set
 * leaves DALAA's usual. They apply only when a chat is created; existing
 * chats never change, and the teacher can still change any of it on the chat.
 */

import { z } from "zod";
import { ANSWER_WITH, HELPFULNESS_LABELS, STRICTNESS, StudyChatSetupSettings, type StudyChatSettings } from "./schema";
import { MINUTES, type Minutes } from "./wizard/query";

const MINUTE_VALUES = MINUTES.map((m) => m.value) as [Minutes, ...Minutes[]];
const HELPFULNESS = Object.keys(HELPFULNESS_LABELS) as [keyof typeof HELPFULNESS_LABELS, ...(keyof typeof HELPFULNESS_LABELS)[]];

export const StudyChatDefaults = z.strictObject({
  /** "About how long?": sets the most student messages. */
  minutes: z.enum(MINUTE_VALUES).optional(),
  /** A time limit in minutes; null = none, unset = DALAA's usual (none). */
  timeLimitMinutes: z.int().min(1).max(240).nullable().optional(),
  studentCanFinish: z.boolean().optional(),
  answerWith: z.enum(ANSWER_WITH).optional(),
  showProgress: z.boolean().optional(),
  helpfulness: z.enum(HELPFULNESS).optional(),
  strictness: z.enum(STRICTNESS).optional(),
});
export type StudyChatDefaults = z.infer<typeof StudyChatDefaults>;

/** The stored part, or no defaults when it's missing or no longer valid. */
export function readDefaults(stored: unknown): StudyChatDefaults {
  const parsed = StudyChatDefaults.safeParse(stored ?? {});
  return parsed.success ? parsed.data : {};
}

/**
 * `settings` with each set default applied. `keepMinutes`: the teacher chose
 * a length for this chat (wizard step 2), so the course's length doesn't
 * replace it.
 */
export function applyDefaults(settings: StudyChatSettings, d: StudyChatDefaults, options: { keepMinutes?: boolean } = {}): StudyChatSettings {
  const turns = d.minutes && !options.keepMinutes ? MINUTES.find((m) => m.value === d.minutes)!.turns : undefined;
  const next = {
    ...settings,
    ...(d.answerWith !== undefined && { answerWith: d.answerWith }),
    ...(d.showProgress !== undefined && { showProgress: d.showProgress }),
    persona: { ...settings.persona, ...(d.helpfulness !== undefined && { helpfulness: d.helpfulness }) },
    rubric: { ...settings.rubric, ...(d.strictness !== undefined && { strictness: d.strictness }) },
    completion: {
      ...settings.completion,
      ...(turns !== undefined && { maxTurns: turns }),
      ...(d.timeLimitMinutes !== undefined && { timeLimitMinutes: d.timeLimitMinutes }),
      ...(d.studentCanFinish !== undefined && { studentCanFinish: d.studentCanFinish }),
    },
  };
  // A chat being set up may be incomplete; the setup schema still checks every value.
  return StudyChatSetupSettings.parse(next) as StudyChatSettings;
}

/** Which defaults are set, in plain words, for the wizard's note. */
export function describeDefaults(d: StudyChatDefaults): string[] {
  return [
    d.minutes && `about ${MINUTES.find((m) => m.value === d.minutes)!.label}`,
    d.timeLimitMinutes !== undefined && (d.timeLimitMinutes === null ? "no time limit" : `a ${d.timeLimitMinutes}-minute time limit`),
    d.studentCanFinish !== undefined && (d.studentCanFinish ? "students can finish early" : "students can't finish early"),
    d.answerWith && `answering by ${d.answerWith === "either" ? "typing or speaking" : d.answerWith}`,
    d.showProgress !== undefined && (d.showProgress ? "progress shown" : "progress hidden"),
    d.helpfulness && `a ${d.helpfulness} AI`,
    d.strictness && `${d.strictness} grading`,
  ].filter((s): s is string => typeof s === "string");
}

/** The Activity defaults form, as stored defaults. "" (DALAA's usual) leaves a setting unset. Throws on a bad value. */
export function defaultsFromForm(form: FormData): StudyChatDefaults {
  const get = (name: string) => String(form.get(name) ?? "").trim();
  const yesNo = (name: string) => (get(name) === "" ? undefined : get(name) === "yes");
  const time = get("timeLimitMinutes");
  return StudyChatDefaults.parse({
    minutes: get("minutes") || undefined,
    timeLimitMinutes: time === "" ? undefined : time === "none" ? null : Number(time),
    studentCanFinish: yesNo("studentCanFinish"),
    answerWith: get("answerWith") || undefined,
    showProgress: yesNo("showProgress"),
    helpfulness: get("helpfulness") || undefined,
    strictness: get("strictness") || undefined,
  });
}

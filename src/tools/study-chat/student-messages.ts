/** What a Study Chat tells the student when it ends or a reply fails. No server imports: the chat page shows these too. */

import type { AiBlock } from "@/ai/billing";
import type { EndedBy } from "@/attempts/store";

export const ENDED: Readonly<Record<EndedBy, string>> = {
  turns: "This chat has ended: you've used all your messages.",
  time: "This chat has ended: time's up.",
  question: "This chat has ended: you've answered the question.",
  student: "You've finished this chat.",
};

export const REPLY_FAILED = "The reply didn't come through. Send your message again; it won't count against you.";

export const AI_PAUSED = "The AI is paused for this course right now, so the chat can't reply. Your teacher can see this; try again later.";

export const AI_BUDGET_SPENT =
  "This course has used its AI budget for now, so the chat can't reply. Your teacher can see this; your message didn't count, so try again later.";

/** What the student is told for each reason AI is stopped (`aiBlocked`). */
export const aiStopped = (reason: AiBlock) => (reason === "budget-spent" ? AI_BUDGET_SPENT : AI_PAUSED);

export const ADD_WORK_FIRST = "Add your work before you start the chat.";

export const dailyLimitReached = (limit: number) =>
  `You've sent ${limit} messages in this course in the last 24 hours, the most your teacher allows. You can send more tomorrow.`;

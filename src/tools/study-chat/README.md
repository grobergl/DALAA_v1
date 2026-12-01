# Study Chat

The first activity tool (D-021). A student reads the teacher's material, then
talks it through with an AI in a role the teacher chose. An AI grader scores
the conversation against the teacher's rubric. How a tool plugs into the rest
of DALAA: `docs/ARCHITECTURE.md`.

The files, grouped by job:

## What an activity is
| File | What it does |
|---|---|
| `schema.ts` | The settings JSON stored in `activities.settings`, validated with zod |
| `modes.ts` | The eleven modes (Explain, Debate, Liken to Me, …) and what each seeds |
| `wizard/types.ts` | The seven kinds teachers pick from, grouping the modes |
| `kind.ts` | The kind's label and icon, for lists outside the tool |
| `parts.ts`, `fields.ts` | The parts of a chat DALAA can write, and the editor's fields |
| `material.ts` | How each kind of material is fenced in a prompt |

## The teacher builds it (the wizard)
| File | What it does |
|---|---|
| `wizard/steps.ts` | The six steps, in order, and moving between them |
| `wizard/shell.tsx`, `wizard/setup-step.tsx` | The step frame, and routing a saved activity's steps |
| `wizard/materials-step.tsx`, `materials-form.tsx`, `picks.ts`, `query.ts` | Step 1: ticking materials |
| `wizard/goal-step.tsx`, `goal-type-form.tsx`, `type-request.ts` | Step 2: the kind and the learning goal |
| `wizard/setup-cards.ts`, `option-table.tsx` | Steps 3–5 as cards and options |
| `editor.tsx`, `forms.tsx` | The fields themselves |
| `create.ts`, `create-screen.tsx`, `review-screen.tsx`, `actions.ts` | Creating, saving, publishing; the review step |
| `suggest.ts` | Step 2's suggestions (kind and goal) from the materials |
| `draft.ts` | Drafting the whole chat from the materials |
| `assist.ts`, `assist-button.tsx` | "Draft" and "Tweak" on a single box |
| `guide-panel.tsx` | The AI-only notes line |

## The teacher tries it
| File | What it does |
|---|---|
| `trial.ts`, `trial-stream.ts`, `trial-panel.tsx` | "Try it as a student": a simulated student chats, then it's graded |

## The student does it
| File | What it does |
|---|---|
| `take-screen.tsx`, `student-steps.tsx` | The three steps: your task, read, chat |
| `student-view.ts` | Exactly what the student's browser may know, built field by field (teacher-only material never included) |
| `chat-room.tsx`, `turn-stream.ts` | The chat UI and how a reply streams to it |
| `chat.ts` | Sending a message: limits, one turn per key, the reply, ending the chat |
| `prompt.ts` | What the chat model is told each turn |
| `progress.ts` | The live check after each reply: key points made, the question answered |
| `dictation.tsx` | Speaking a message |
| `work-form.tsx` | Adding their own work, for chats that ask for it |
| `finished-chat.tsx` | A chat that had already ended |
| `student-actions.ts`, `student-messages.ts` | The student's server actions and refusal wording |

## Grading and Results
| File | What it does |
|---|---|
| `grade.ts` | The grader: reads the transcript against the rubric, writes the shared result |
| `transcript.tsx` | A finished chat for the teacher |
| `conversation.ts` | The text Insights reads (the AI's replies clipped) |

`test-fixtures.ts` holds shared test data; tests sit beside the files they test.

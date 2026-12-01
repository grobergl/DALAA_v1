"use client";

import Link from "next/link";
import { useActionState, useId, useRef, useState } from "react";
import { blockAtLine } from "@/components/reading-blocks";
import { ReadingText } from "@/components/reading-text";
import { Button, buttonStyles, inputStyles } from "@/components/ui";
import { editMaterialAction, type EditMaterialState } from "../actions";

/**
 * Editing a material's name and text, with the text as students will read it
 * beside it on a wide screen (feedback 8697eb90, after MakeTheCase's and
 * Quizzer's side-by-side editors). Save keeps it; Cancel leaves it as it was.
 * "Show in preview" scrolls the preview to the part the cursor is in, so a
 * long text's edit can be checked (feedback a7fa855b).
 */
export function MaterialEditor({
  courseId,
  id,
  name: initialName,
  body: initialBody,
  cancel,
  notes,
  nameMax,
  previewLabel,
  added,
}: {
  courseId: string;
  id: string;
  name: string;
  body: string;
  cancel: string;
  notes: string[];
  nameMax: number;
  previewLabel: string;
  /** Checking it right after adding it: Save comes back to that, with `next` kept. */
  added?: { next: string | null };
}) {
  const [name, setName] = useState(initialName);
  const [body, setBody] = useState(initialBody);
  const [state, action, pending] = useActionState<EditMaterialState, FormData>(editMaterialAction, {});
  const changed = name !== initialName || body !== initialBody;
  const textId = useId();
  const textRef = useRef<HTMLTextAreaElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  function showInPreview() {
    const textarea = textRef.current;
    const box = previewRef.current;
    if (!textarea || !box) return;
    const line = body.slice(0, textarea.selectionStart).split("\n").length - 1;
    const block = box.querySelector<HTMLElement>(`[data-block="${blockAtLine(body, line)}"]`);
    if (!block) return;
    const top = block.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    box.scrollTo({ top: Math.max(0, top - 16), behavior: "smooth" });
    // On a phone the preview sits below the text, not beside it: bring it up too.
    if (box.getBoundingClientRect().top >= textarea.getBoundingClientRect().bottom) box.scrollIntoView({ behavior: "smooth", block: "start" });
    const mark = ["rounded-sm", "ring-2", "ring-accent", "ring-offset-4", "ring-offset-surface"];
    block.classList.add(...mark);
    setTimeout(() => block.classList.remove(...mark), 1500);
  }

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="id" value={id} />
      {added && <input type="hidden" name="added" value="1" />}
      {added?.next && <input type="hidden" name="next" value={added.next} />}
      {notes.map((n) => (
        <p key={n} className="rounded-control border border-border bg-subtle px-3 py-2 text-sm">
          {n}
        </p>
      ))}
      <label className="flex flex-col gap-1 text-sm font-medium">
        Name
        <input name="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={nameMax} required className={`${inputStyles} font-normal`} />
      </label>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <label htmlFor={textId} className="text-sm font-medium">
              Text
            </label>
            <button type="button" onClick={showInPreview} className="rounded-full border border-border-strong bg-surface px-2.5 py-0.5 text-[13px] font-medium text-accent-text hover:bg-accent-soft">
              Show in preview
            </button>
          </div>
          <textarea
            id={textId}
            ref={textRef}
            name="body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            required
            rows={24}
            className={`${inputStyles} min-h-80 font-mono text-[13px] leading-relaxed`}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-sm font-medium">{previewLabel}</span>
          <div ref={previewRef} className="max-h-[38rem] min-h-80 scroll-mt-20 overflow-y-auto rounded-panel border border-border bg-surface px-5 py-4">
            <h3 className="mb-3 font-display text-lg font-semibold break-words">{name || "Untitled"}</h3>
            <ReadingText text={body} />
          </div>
        </div>
      </div>
      {state.error && (
        <p role="alert" className="text-danger">
          {state.error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || !changed}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <Link href={cancel} className={buttonStyles.secondary}>
          Cancel
        </Link>
        <span className="text-sm text-muted tabular-nums">{body.length.toLocaleString("en-US")} characters</span>
      </div>
    </form>
  );
}

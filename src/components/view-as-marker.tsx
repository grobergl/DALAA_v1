"use client";

import { Eye } from "@phosphor-icons/react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { exitViewAsAction } from "@/app/view-as/actions";

type Props = { subjectName: string; subjectRole: string; expiresAt: string };

const minutesLeft = (expiresAt: string) => Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 60_000));

/**
 * The one sign that an admin is viewing as someone (R34): who, read-only,
 * the time left (ticking, R33), and Exit. Never dismissable. It sits above
 * the shell (not pinned, so it never covers the phone header); the tab title
 * says so too, on every page. When the time runs out the page reloads and says it ended.
 */
export function ViewAsMarker({ subjectName, subjectRole, expiresAt }: Props) {
  const router = useRouter();
  const refused = useSearchParams().get("viewas") === "readonly";
  const [left, setLeft] = useState(() => minutesLeft(expiresAt));
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const tick = setInterval(() => {
      const m = minutesLeft(expiresAt);
      setLeft(m);
      if (new Date(expiresAt).getTime() <= Date.now()) {
        clearInterval(tick);
        router.refresh();
      }
    }, 15_000);
    return () => clearInterval(tick);
  }, [expiresAt, router]);

  useEffect(() => {
    const tag = `[${subjectName}] `;
    if (!document.title.startsWith(tag)) document.title = tag + document.title;
  });

  const soon = left <= 5;
  return (
    <div
      role="region"
      aria-label="Viewing as someone else"
      className={`border-b-2 px-4 py-2 text-sm ${soon ? "border-warn-text bg-warn-soft text-warn-text" : "border-accent bg-accent-soft text-accent"}`}
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1">
        <span className="flex min-w-0 items-start gap-2">
          <Eye size={18} weight="bold" aria-hidden className="mt-0.5 shrink-0" />
          <span>
            <b>Viewing as {subjectName}</b> ({subjectRole}) · read-only · {left} min left
          </span>
        </span>
        {refused && <span className="font-bold">Nothing was changed: changes are off while viewing as someone.</span>}
        <form action={exitViewAsAction} onSubmit={() => setExiting(true)} className="ml-auto">
          <button disabled={exiting} className="rounded-control bg-accent px-3 py-1 font-bold text-white disabled:opacity-70">
            {exiting ? "Exiting…" : "Exit"}
          </button>
        </form>
      </div>
    </div>
  );
}

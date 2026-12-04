import { Suspense } from "react";
import { dismissViewAsAction } from "@/app/view-as/actions";
import type { Actor } from "@/db/scope";
import { ViewAsMarker } from "./view-as-marker";

/**
 * Drawn by every signed-in shell (teacher and admin), not by pages, so no
 * page can forget it (R34): the marker while viewing as someone, or a note
 * that a view ended on its own (R32), never a silent switch back.
 */
export function ViewAsBar({ actor }: { actor: Actor }) {
  if (actor.viewing) {
    return (
      <Suspense>
        <ViewAsMarker
          subjectName={actor.viewing.subjectName}
          subjectRole={actor.viewing.subjectRole}
          expiresAt={actor.viewing.expiresAt.toISOString()}
        />
      </Suspense>
    );
  }
  if (actor.viewEnded) {
    return (
      <div role="status" className="border-b-2 border-warn-text bg-warn-soft px-4 py-2 text-sm text-warn-text">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3">
          <span>
            Your view as <b>{actor.viewEnded.subjectName}</b> ended{" "}
            {actor.viewEnded.cause === "expired" ? "when the hour ran out" : "because you can no longer view as them"}. You&apos;re
            back as yourself.
          </span>
          <form action={dismissViewAsAction} className="ml-auto">
            <button className="font-bold underline">OK</button>
          </form>
        </div>
      </div>
    );
  }
  return null;
}

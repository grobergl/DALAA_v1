"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";

/** `href`: where the teacher fixes it (DALAA preferences, or the course's AI and usage); none for a budget, which they don't set (D-056). */
export type AiNotice = { id: string; text: string; tone: "warn" | "danger"; dismissible: boolean; href: string | null };

const KEY = (id: string, week: string) => `dalaa-ai-notice:${id}:${week}`;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const hidden = (id: string, week: string) => {
  try {
    return sessionStorage.getItem(KEY(id, week)) === "1";
  } catch {
    return false;
  }
};

/**
 * The AI-cost notices across a course's pages (D-049), for the teacher who
 * pays. Nothing is stopped by them; most can be hidden until next week (or a
 * new browser session). A pause or a broken key can't be hidden.
 */
export function AiBanner({ notices, week }: { notices: readonly AiNotice[]; week: string }) {
  const shown = useSyncExternalStore(
    subscribe,
    () => notices.filter((n) => !n.dismissible || !hidden(n.id, week)).map((n) => n.id).join(","),
    () => notices.map((n) => n.id).join(","),
  ).split(",");
  const visible = notices.filter((n) => shown.includes(n.id));
  if (visible.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {visible.map((n) => (
        <div
          key={n.id}
          role={n.tone === "danger" ? "alert" : "status"}
          className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-panel border px-4 py-2.5 text-sm ${
            n.tone === "danger" ? "border-danger bg-danger-soft text-danger" : "border-warn-text/30 bg-warn-soft text-warn-text"
          }`}
        >
          <span className="min-w-0 flex-1">{n.text}</span>
          {n.href && (
            <Link href={n.href} className="font-bold whitespace-nowrap underline">
              {n.href.endsWith("/preferences") ? "DALAA preferences" : "AI and usage"}
            </Link>
          )}
          {n.dismissible && (
            <button
              type="button"
              className="whitespace-nowrap underline"
              onClick={() => {
                try {
                  sessionStorage.setItem(KEY(n.id, week), "1");
                } catch {
                  // not kept; it goes for this page only
                }
                listeners.forEach((fn) => fn());
              }}
            >
              Hide for this week
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

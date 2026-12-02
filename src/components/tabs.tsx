"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { isCurrentTab, type Tab } from "./tab-match";

export type { Tab };

/**
 * Links that show which one you're on. Used for the main areas, inside a
 * course, and (`variant="sub"`) for a tab's own sub-tabs. On a phone the row scrolls sideways, so the current tab is scrolled
 * into view.
 */
export function Tabs({ tabs, label, variant = "main" }: { tabs: readonly Tab[]; label: string; variant?: "main" | "sub" }) {
  const path = usePathname();
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    nav.current?.querySelector("[aria-current=page]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [path]);
  return (
    <nav
      ref={nav}
      aria-label={label}
      className={variant === "sub" ? "flex items-center gap-1 overflow-x-auto py-1" : "-mb-px flex items-end gap-1 overflow-x-auto"}
    >
      {tabs.map((tab) => {
        const { href, label: text } = tab;
        const current = isCurrentTab(tab, path);
        // "sub": a row of smaller pills under a tab, like MakeTheCase's (the Setup tab's sub-tabs).
        const style =
          variant === "sub"
            ? `shrink-0 rounded-control px-3 py-1.5 text-sm transition-colors ${
                current ? "bg-accent-soft font-bold text-accent" : "text-accent-text hover:bg-subtle hover:text-accent"
              }`
            : `shrink-0 border-b-[3px] px-3 py-2.5 sm:px-4 text-base transition-colors ${
                current
                  ? "border-accent font-bold text-text"
                  : "border-transparent text-accent-text hover:border-border-strong hover:text-accent"
              }`;
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className={style}
          >
            {text}
          </Link>
        );
      })}
    </nav>
  );
}

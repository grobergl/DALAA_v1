"use client";

import {
  Buildings,
  ChalkboardTeacher,
  ChartBar,
  ChatCircleText,
  ClockCounterClockwise,
  Cpu,
  GearSix,
  ListMagnifyingGlass,
  ShieldCheck,
  UsersThree,
  Wallet,
} from "@phosphor-icons/react/dist/ssr";
import type { Icon } from "@phosphor-icons/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { currentPortalLink, type PortalGroup, type PortalIcon } from "./portal-nav";

const ICONS: Record<PortalIcon, Icon> = {
  overview: ChartBar,
  departments: Buildings,
  models: Cpu,
  people: UsersThree,
  settings: GearSix,
  feedback: ChatCircleText,
  logs: ListMagnifyingGlass,
  budget: Wallet,
  changes: ClockCounterClockwise,
  teachers: ChalkboardTeacher,
  admins: ShieldCheck,
};

/**
 * A portal's links: a sidebar of labelled groups on wide screens, a row that
 * scrolls sideways under the top bar on phones, with the current link
 * scrolled into view (like `tabs.tsx`).
 */
export function PortalSidebar({ groups, label }: { groups: readonly PortalGroup[]; label: string }) {
  const path = usePathname();
  const current = currentPortalLink(groups, path);
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    nav.current?.querySelector("[aria-current=page]")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [path]);
  return (
    <nav
      ref={nav}
      aria-label={label}
      className="flex gap-1 overflow-x-auto border-b border-border bg-surface px-4 py-2 md:sticky md:top-14 md:h-[calc(100dvh-3.5rem)] md:w-56 md:shrink-0 md:flex-col md:gap-5 md:overflow-y-auto md:border-r md:border-b-0 md:px-3 md:py-5"
    >
      {groups.map((group) => (
        <div key={group.label} role="group" aria-label={group.label} className="flex shrink-0 gap-1 md:flex-col md:gap-0.5">
          <p aria-hidden className="hidden px-2.5 pb-1 text-xs font-bold tracking-wide text-muted uppercase md:block">
            {group.label}
          </p>
          {group.links.map(({ href, label: text, icon }) => {
            const Icon = ICONS[icon];
            const on = href === current;
            return (
              <Link
                key={href}
                href={href}
                aria-current={on ? "page" : undefined}
                className={`flex shrink-0 items-center gap-2 rounded-control px-2.5 py-1.5 text-sm whitespace-nowrap transition-colors ${
                  on ? "bg-accent-soft font-bold text-accent" : "text-text hover:bg-subtle hover:text-accent"
                }`}
              >
                <Icon size={18} weight={on ? "fill" : "regular"} aria-hidden />
                {text}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

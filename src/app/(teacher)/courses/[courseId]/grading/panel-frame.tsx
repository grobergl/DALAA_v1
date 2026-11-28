"use client";

import { DotsSixVertical } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { PANEL_DEFAULT, PANEL_WIDTH_COOKIE, panelWidth } from "./panel-width";

const STEP = 40;

/**
 * The side panel's frame: a handle on its left edge drags it wider or
 * narrower (arrow keys too; double-click resets), the width is remembered,
 * and Esc closes it like ✕ and clicking outside do.
 */
export function PanelFrame({
  initialWidth,
  closeHref,
  labelledBy,
  children,
}: {
  initialWidth: number;
  closeHref: string;
  labelledBy: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [width, setWidth] = useState(initialWidth);
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);

  const keep = (w: number) => {
    document.cookie = `${PANEL_WIDTH_COOKIE}=${w}; path=/; max-age=31536000; samesite=lax`;
  };
  const resize = (w: number, save = true) => {
    const next = panelWidth(Math.min(w, window.innerWidth));
    setWidth(next);
    if (save) keep(next);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      // Esc inside a box the teacher is typing in shouldn't throw their words away.
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "TEXTAREA" || t.tagName === "INPUT")) return;
      router.push(closeHref, { scroll: false });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router, closeHref]);

  return (
    <aside
      aria-labelledby={labelledBy}
      style={{ width: `min(${width}px, 100vw)` }}
      className="fixed inset-y-0 right-0 z-50 flex flex-col overflow-y-auto border-l border-border bg-bg shadow-2xl"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Drag to make the panel wider or narrower"
        aria-valuenow={width}
        tabIndex={0}
        title="Drag to resize · double-click to reset"
        onPointerDown={(e) => {
          drag.current = { startX: e.clientX, startWidth: width };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (drag.current) resize(drag.current.startWidth + (drag.current.startX - e.clientX), false);
        }}
        onPointerUp={() => {
          if (drag.current) keep(width);
          drag.current = null;
        }}
        onDoubleClick={() => resize(PANEL_DEFAULT)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") resize(width + STEP);
          else if (e.key === "ArrowRight") resize(width - STEP);
          else return;
          e.preventDefault();
        }}
        className="group fixed inset-y-0 z-20 hidden w-6 cursor-col-resize touch-none items-center justify-center focus-visible:outline-none sm:flex"
        style={{ right: `min(${width}px, 100vw)`, transform: "translateX(50%)" }}
      >
        {/* The edge lights up on hover, so it's clear the whole edge drags; the tab says it can be grabbed (Nathan, 2026-11-28). */}
        <span aria-hidden className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-transparent transition-colors group-hover:bg-accent group-focus-visible:bg-accent group-active:bg-accent" />
        <span
          aria-hidden
          className="relative flex h-16 w-5 items-center justify-center rounded-full border border-border-strong bg-surface text-muted shadow-md transition-colors group-hover:border-accent group-hover:bg-accent group-hover:text-white group-focus-visible:border-accent group-focus-visible:bg-accent group-focus-visible:text-white group-active:bg-accent group-active:text-white"
        >
          <DotsSixVertical size={16} weight="bold" />
        </span>
      </div>
      {children}
    </aside>
  );
}

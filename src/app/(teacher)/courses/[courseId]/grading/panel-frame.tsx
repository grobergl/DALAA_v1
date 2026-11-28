"use client";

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
        className="group fixed inset-y-0 z-20 hidden w-3 cursor-col-resize touch-none items-center justify-center focus-visible:outline-none sm:flex"
        style={{ right: `min(${width}px, 100vw)`, transform: "translateX(50%)" }}
      >
        <span className="h-12 w-1.5 rounded-full bg-border-strong transition-colors group-hover:bg-accent group-focus-visible:bg-accent" aria-hidden />
      </div>
      {children}
    </aside>
  );
}

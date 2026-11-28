import { CaretRight } from "@phosphor-icons/react/dist/ssr";
import type { GradedResult } from "./store";

export const points = (n: number) => `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${n === 1 ? "point" : "points"}`;

/**
 * What each criterion earned and why, then the points raised, for every tool.
 * `raised` names the touchpoint meter ("Points you raised") for whoever reads it.
 */
export function ResultBreakdown({ result, raised, folded = false }: { result: GradedResult; raised: string; folded?: boolean }) {
  const score = (c: GradedResult["criteria"][number]) => `${c.score.toLocaleString("en-US", { maximumFractionDigits: 2 })} of ${points(c.max)}`;
  return (
    <>
      {folded ? (
        // The Gradebook panel (Nathan, 2026-11-28): one line per criterion with its points; open one for the why.
        <ul className="flex flex-col divide-y divide-border rounded-control border border-border">
          {result.criteria.map((c, i) => (
            <li key={i}>
              <details className="group/crit">
                <summary className="flex cursor-pointer list-none items-baseline justify-between gap-3 px-3 py-2 hover:bg-subtle [&::-webkit-details-marker]:hidden">
                  <span className="flex min-w-0 items-baseline gap-2">
                    <CaretRight size={12} weight="bold" aria-hidden className="shrink-0 self-center text-muted transition-transform group-open/crit:rotate-90" />
                    <span className="font-medium break-words">{c.label}</span>
                  </span>
                  <span className="shrink-0 text-sm text-muted tabular-nums">{score(c)}</span>
                </summary>
                <div className="flex flex-col gap-2 px-3 pt-1 pb-3 pl-7">
                  <p className="max-w-[65ch]">{c.feedback}</p>
                  {c.evidence && <blockquote className="max-w-[65ch] border-l-2 border-border-strong pl-3 text-sm text-muted">“{c.evidence}”</blockquote>}
                </div>
              </details>
            </li>
          ))}
        </ul>
      ) : (
      <ul className="flex flex-col gap-3">
        {result.criteria.map((c, i) => (
          <li key={i} className="flex flex-col gap-1 border-t border-border pt-3">
            <p className="font-medium">
              {c.label} <span className="font-normal text-muted">— {c.score.toLocaleString("en-US", { maximumFractionDigits: 2 })} of {points(c.max)}</span>
            </p>
            <p className="max-w-[65ch]">{c.feedback}</p>
            {c.evidence && <blockquote className="max-w-[65ch] border-l-2 border-border-strong pl-3 text-sm text-muted">“{c.evidence}”</blockquote>}
          </li>
        ))}
      </ul>
      )}
      {result.touchpoints.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <h3 className="font-medium">{raised} — {result.touchpoints.filter((t) => t.hit).length} of {result.touchpoints.length}</h3>
          <ul className="flex flex-col gap-1">
            {result.touchpoints.map((t, i) => (
              <li key={i} className="flex gap-2">
                <span aria-hidden className={t.hit ? "text-accent-text" : "text-muted"}>
                  {t.hit ? "✓" : "○"}
                </span>
                <span>
                  {t.label}
                  <span className="sr-only">{t.hit ? ": raised" : ": not raised"}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

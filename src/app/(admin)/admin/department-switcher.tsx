"use client";

import { CaretDown } from "@phosphor-icons/react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useRef } from "react";
import { isCurrentTab } from "@/components/tab-match";
import { useDismiss } from "@/components/use-dismiss";

/**
 * The department switcher top left of the admin portal (D-057), like
 * OpenRouter's workspace switcher: the department you're in, and a menu of
 * the others you may open. A super user also gets "All departments". The
 * list comes from the layout, already scoped to the person; each department's
 * pages check again on the server.
 */
export function DepartmentSwitcher({ departments, all }: { departments: readonly { id: string; name: string }[]; all: boolean }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useDismiss(ref);
  const close = () => ref.current?.removeAttribute("open");
  const { departmentId } = useParams<{ departmentId?: string }>();
  const path = usePathname();
  const onAll = isCurrentTab({ href: "/admin/all", label: "" }, path);
  const current = departments.find((d) => d.id === departmentId);
  const label = current?.name ?? (onAll ? "All departments" : "Choose a department");

  // One department and nothing else to go to: just its name.
  if (!all && departments.length === 1) {
    return <span className="max-w-48 truncate text-sm font-bold sm:max-w-64">{departments[0].name}</span>;
  }
  const item = "block truncate px-4 py-2 text-text hover:bg-subtle aria-[current=page]:font-bold aria-[current=page]:text-accent-text";
  return (
    <details ref={ref} className="relative min-w-0">
      <summary
        aria-label={`Department: ${label}`}
        className="flex min-h-9 cursor-pointer list-none items-center gap-1.5 rounded-control border border-border-strong px-2.5 text-sm font-bold hover:bg-subtle [&::-webkit-details-marker]:hidden"
      >
        <span className="max-w-36 truncate sm:max-w-64">{label}</span>
        <CaretDown size={12} weight="bold" aria-hidden className="shrink-0" />
      </summary>
      <div className="absolute left-0 z-20 mt-1 max-h-[70vh] w-[min(20rem,calc(100vw-2rem))] overflow-y-auto rounded-panel border border-border-strong bg-surface py-1 text-sm shadow-lg">
        {all && (
          <>
            <Link href="/admin/all" onClick={close} aria-current={onAll ? "page" : undefined} className={item}>
              All departments
            </Link>
            {departments.length > 0 && <div className="my-1 border-t border-border" />}
          </>
        )}
        {departments.map((d) => (
          <Link key={d.id} href={`/admin/d/${d.id}`} onClick={close} aria-current={d.id === departmentId ? "page" : undefined} className={item}>
            {d.name}
          </Link>
        ))}
      </div>
    </details>
  );
}

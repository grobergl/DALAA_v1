import Link from "next/link";
import { isLive, TOOLS } from "@/tools/catalog";
import { screensFor } from "@/tools/screens";

/**
 * The Help tab's "Kinds of activities" (feedback e4a2f33b): every tool, live
 * and coming soon, and each kind and style a tool has, so a teacher can see
 * them before creating one, with an example of each style and a link that
 * creates one in this course (D-055). All wording comes from the tools themselves.
 */
export function KindsOfActivities({ courseId }: { courseId: string }) {
  return (
    <ul className="flex flex-col gap-4">
      {TOOLS.map((tool) => {
        const Icon = tool.icon;
        const kinds = screensFor(tool.slug)?.kinds?.(courseId) ?? [];
        return (
          <li key={tool.slug} className="flex flex-col gap-3 rounded-panel border border-border bg-surface p-4">
            <div className="flex items-start gap-3">
              <span style={{ color: tool.accent }} className="mt-0.5 shrink-0">
                <Icon size={24} weight="duotone" aria-hidden />
              </span>
              <div className="flex min-w-0 flex-col gap-0.5">
                <h4 className="flex flex-wrap items-center gap-2 font-bold">
                  {tool.name}
                  {!isLive(tool) && (
                    <span className="rounded-control bg-bg px-2 py-0.5 text-xs font-medium text-muted">Coming soon</span>
                  )}
                </h4>
                <p className="text-muted">{tool.students}</p>
              </div>
            </div>
            {kinds.length > 0 && (
              <ul className="flex flex-col divide-y divide-border border-t border-border">
                {kinds.map((kind) => {
                  const KindIcon = kind.icon;
                  return (
                    <li key={kind.label} className="flex items-start gap-3 py-3 last:pb-0">
                      <span style={{ color: tool.accent }} className="mt-0.5 shrink-0">
                        <KindIcon size={20} weight="duotone" aria-hidden />
                      </span>
                      <div className="flex min-w-0 flex-col gap-2">
                        <h5 className="font-bold">{kind.label}</h5>
                        <p className="text-sm text-muted">{kind.ai}</p>
                        <ul className="flex flex-col gap-3">
                          {kind.styles.map((s) => (
                            <li key={s.label} className="flex flex-col gap-0.5">
                              <p>
                                {kind.styles.length > 1 && <span className="font-bold">{s.label}: </span>}
                                {s.description}
                                {/[.?!]["”]?$/.test(s.description) ? "" : "."}
                              </p>
                              <p className="text-sm text-muted">For example: {s.example}</p>
                              <Link href={s.create} className="self-start text-sm text-accent-text hover:underline">
                                Create a chat like this
                              </Link>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

import { isLive, TOOLS } from "@/tools/catalog";
import { screensFor } from "@/tools/screens";

/**
 * The Help tab's "Kinds of activities" (feedback e4a2f33b): every tool, live
 * and coming soon, and each kind and style a tool has, so a teacher can see
 * them before creating one. All wording comes from the tools themselves.
 */
export function KindsOfActivities() {
  return (
    <ul className="flex flex-col gap-4">
      {TOOLS.map((tool) => {
        const Icon = tool.icon;
        const kinds = screensFor(tool.slug)?.kinds?.() ?? [];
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
                      <div className="flex min-w-0 flex-col gap-1">
                        <h5 className="font-bold">{kind.label}</h5>
                        <ul className="flex flex-col gap-0.5">
                          {kind.styles.map((s) => (
                            <li key={s.label}>
                              <span className="font-bold">{s.label}:</span> {s.description}
                            </li>
                          ))}
                        </ul>
                        <p className="text-sm text-muted">{kind.ai}</p>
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

import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, buttonStyles } from "@/components/ui";
import { connectReturnPath } from "@/canvas/connection";
import { canvasBaseUrl } from "@/canvas/institution";
import { oauthApp } from "@/canvas/oauth";

export const metadata: Metadata = { title: "Connect Canvas" };

/** Why "Connect with Canvas" came back without connecting (/api/canvas/oauth/callback). */
const OAUTH_ERRORS: Record<string, string> = {
  expired: "That took too long, or it was started in another window. Try again.",
  denied: "Canvas didn't connect because the request wasn't approved. Try again and click Authorize.",
  rejected: "Canvas didn't accept the connection. Try again.",
  unavailable: "We couldn't reach Canvas just now. Try again in a minute.",
};

/**
 * "Connect with Canvas" (OAuth, D-047): lets DALAA read this teacher's course
 * pages and files and create assignments for them. Sign-in, the class list and
 * grades don't need it; they come through the LTI launch.
 */
export default async function ConnectCanvasPage({ searchParams }: PageProps<"/canvas/connect">) {
  const { next, error } = await searchParams;
  const back = connectReturnPath(next);
  const oauth = oauthApp(canvasBaseUrl()) !== null;
  const oauthError = typeof error === "string" ? OAUTH_ERRORS[error] : undefined;

  return (
    <>
      <Link href={back} className="-mb-4 text-sm text-muted hover:text-text">
        ← Back
      </Link>
      <PageHeader
        title="Connect Canvas"
        description="DALAA uses your Canvas access to read the course pages and files you pick as materials, and to create a Canvas assignment when you press Assign. Nothing changes in Canvas until you ask, and you can remove the connection in Canvas any time."
      />
      <section className="flex max-w-2xl flex-col items-start gap-3 rounded-panel border border-border bg-surface p-6">
        {oauth ? (
          <>
            <p>Canvas asks you to approve DALAA, then brings you back here.</p>
            {oauthError && (
              <p role="alert" className="text-sm text-danger">
                {oauthError}
              </p>
            )}
            {/* A plain link, not <Link>: prefetching would start an OAuth state on every render. */}
            <a href={`/api/canvas/oauth/start?next=${encodeURIComponent(back)}`} className={buttonStyles.primary}>
              Connect with Canvas
            </a>
          </>
        ) : (
          <p className="text-muted">
            Connecting to Canvas isn&apos;t set up on this site yet: it needs a Canvas API key (docs/CANVAS.md). Ask the DALAA
            team.
          </p>
        )}
      </section>
    </>
  );
}

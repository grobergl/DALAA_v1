"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { adminPortalLinkAction } from "./actions";

/**
 * Opens the admin portal in a new tab. The tab opens on the click itself (so
 * popup blockers allow it), then goes to the one-time link once it's made.
 */
export function OpenAdminPortal({ courseId }: { courseId: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // When the browser blocked the new tab: a link to click instead.
  const [href, setHref] = useState<string | null>(null);

  async function open() {
    setError(null);
    setHref(null);
    setBusy(true);
    const tab = window.open("", "_blank");
    try {
      const result = await adminPortalLinkAction(courseId);
      if ("error" in result) throw new Error(result.error);
      if (tab) {
        tab.opener = null;
        tab.location.href = result.href;
      } else {
        setHref(result.href);
      }
    } catch (e) {
      tab?.close();
      setError(e instanceof Error ? e.message : "The admin portal didn't open. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button type="button" onClick={open} disabled={busy}>
        {busy ? "Opening…" : "Open admin portal"}
      </Button>
      {href && (
        <a href={href} target="_blank" rel="noopener" className="text-sm text-accent-text underline">
          Your browser stopped the new tab. Open the admin portal here.
        </a>
      )}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

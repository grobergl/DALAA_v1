import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

/**
 * Run a portal change, then back to the page with a note, or with what went
 * wrong in words. Not a server action itself: the actions call it, after
 * their guard (src/auth/guards.ts).
 */
export function back(path: string, run: () => Promise<void>, done: string): Promise<never> {
  // The portal the page is in (/admin or /superuser): its sidebar may show what changed.
  const portal = `/${path.split(/[/?]/)[1]}`;
  return run().then(
    () => {
      revalidatePath(portal, "layout");
      redirect(`${path}${path.includes("?") ? "&" : "?"}done=${encodeURIComponent(done)}`);
    },
    (error: unknown) => {
      redirect(`${path}${path.includes("?") ? "&" : "?"}error=${encodeURIComponent(error instanceof Error ? error.message : "That didn't work")}`);
    },
  );
}

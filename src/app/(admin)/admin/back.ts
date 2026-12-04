import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

/**
 * Run an admin change, then back to the page with a note, or with what went
 * wrong in words. Not a server action itself: the actions call it.
 */
export function back(path: string, run: () => Promise<void>, done: string): Promise<never> {
  return run().then(
    () => {
      revalidatePath("/admin", "layout");
      redirect(`${path}?done=${encodeURIComponent(done)}`);
    },
    (error: unknown) => {
      redirect(`${path}?error=${encodeURIComponent(error instanceof Error ? error.message : "That didn't work")}`);
    },
  );
}

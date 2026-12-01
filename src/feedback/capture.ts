/**
 * The pure parts of the Feedback panel's picture (src/components/feedback.tsx):
 * loading the screenshot code ahead of time, and what to say when it can't load.
 */

/**
 * What the panel says when the screenshot code can't be fetched because a
 * deploy replaced it since the page opened (feedback 31dee5c9: a silent
 * "No picture"). The report itself still sends.
 */
export const PICTURE_CODE_GONE =
  "DALAA was updated since this page opened. Reload the page to include a picture; your report can still be sent without one.";

/**
 * True when `error` is the browser or bundler failing to fetch a piece of the
 * app's own code (Next's `ChunkLoadError`, or a dynamic import that couldn't
 * be fetched), rather than the picture itself failing.
 */
export function isCodeGone(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === "ChunkLoadError") return true;
  return /loading chunk|failed to load chunk|failed to fetch dynamically imported module|importing a module script failed|error loading dynamically imported module/i.test(
    error.message,
  );
}

/** The panel's note for a picture that couldn't be taken: the plain message for missing code, else none. */
export const pictureProblem = (error: unknown): string | null => (isCodeGone(error) ? PICTURE_CODE_GONE : null);

/**
 * Loads `load` at most once and shares the result, so the page can fetch the
 * screenshot code soon after it opens (before a later deploy can replace it)
 * and the panel reuses it. A failed load is forgotten, so the next call tries again.
 */
export function once<T>(load: () => Promise<T>): () => Promise<T> {
  let loading: Promise<T> | null = null;
  return () =>
    (loading ??= load().catch((error: unknown) => {
      loading = null;
      throw error;
    }));
}

/** What an admin change did (`?done=`) or why it didn't (`?error=`), from `back()`. */
export function Notices({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  return (
    <>
      {typeof sp.done === "string" && <p role="status" className="rounded-panel bg-accent-soft px-4 py-2">{sp.done}</p>}
      {typeof sp.error === "string" && <p role="alert" className="rounded-panel bg-danger-soft px-4 py-2 text-danger">{sp.error}</p>}
    </>
  );
}

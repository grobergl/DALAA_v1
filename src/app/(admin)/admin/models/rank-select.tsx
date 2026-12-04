"use client";

/**
 * A model's place in its list (D-054): #1 the default, #2... backups, or not
 * in the order. Changing it saves at once through `action`.
 */
export function RankSelect({ id, rank, places, action }: { id: string; rank: number; places: number; action: (form: FormData) => Promise<void> }) {
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <label className="sr-only" htmlFor={`rank-${id}`}>
        Place in the order
      </label>
      {/* Keyed by the saved value: React resets a form after its action. */}
      <select
        key={rank}
        id={`rank-${id}`}
        name="rank"
        defaultValue={rank}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className={`rounded-control border px-2 py-1 text-sm font-bold ${
          rank === 1 ? "border-accent bg-accent-soft text-accent" : rank > 0 ? "border-border-strong bg-surface" : "border-border bg-subtle text-muted"
        }`}
      >
        <option value={0}>Not used</option>
        {Array.from({ length: places }, (_, i) => (
          <option key={i + 1} value={i + 1}>
            {i === 0 ? "#1 Default" : `#${i + 1} Backup`}
          </option>
        ))}
      </select>
    </form>
  );
}

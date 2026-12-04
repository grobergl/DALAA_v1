import { Eye } from "@phosphor-icons/react/dist/ssr";
import { startViewAsAction } from "@/app/view-as/actions";

/** "View as" on a person, wherever an admin who may view as them sees them (R10). */
export function ViewAsButton({ subjectId, door, returnTo }: { subjectId: string; door: "teachers" | "department"; returnTo: string }) {
  return (
    <form action={startViewAsAction}>
      <input type="hidden" name="subjectId" value={subjectId} />
      <input type="hidden" name="door" value={door} />
      <input type="hidden" name="returnTo" value={returnTo} />
      <button className="inline-flex items-center gap-1 text-sm whitespace-nowrap text-accent-text hover:underline">
        <Eye size={16} aria-hidden />
        View as
      </button>
    </form>
  );
}

import { requireSuperUser } from "@/auth/guards";
import { weekWindow } from "@/ai/billing";
import { periodWindow, readPeriod } from "@/ai/usage";
import { toCsv, usageRows } from "@/ai/usage-csv";
import { db } from "@/db/client";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pick = (v: string | null) => (v && UUID.test(v) ? v : undefined);

/** The Overview's CSV: DALAA-paid AI calls for the same period and filters (super users, D-057). */
export async function GET(request: Request) {
  await requireSuperUser();
  const q = new URL(request.url).searchParams;
  const period = readPeriod(q.get("period"));
  const now = new Date();
  const { from, to } = periodWindow(period, now, (d) => weekWindow(d));
  const rows = await usageRows(db(), { billedTo: "dalaa", departmentId: pick(q.get("department")), payerId: pick(q.get("teacher")) }, from, to);
  const day = now.toISOString().slice(0, 10);
  return new Response(toCsv(rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="dalaa-ai-usage-${period}-${day}.csv"`,
      "cache-control": "no-store",
    },
  });
}

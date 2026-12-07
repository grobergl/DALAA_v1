import { redirect } from "next/navigation";
import { requireSuperUser } from "@/auth/guards";

/** The superuser portal's home. Until its Overview moves here, People. */
export default async function SuperuserHome() {
  await requireSuperUser();
  redirect("/superuser/people");
}

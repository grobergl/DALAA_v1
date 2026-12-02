"use server";

import { revalidatePath } from "next/cache";
import { requireActor } from "@/auth/current";
import { disconnect } from "@/canvas/connection";
import { db } from "@/db/client";

export async function disconnectCanvasAction(): Promise<void> {
  await disconnect(db(), await requireActor());
  // Settings and every course's DALAA preferences show the connection.
  revalidatePath("/", "layout");
}

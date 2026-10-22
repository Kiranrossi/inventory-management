"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/lib/auth/member";
import { type DigestResult, runLowStockDigest } from "@/lib/notifications/low-stock";

/** The owner's "send now" button: sends the current low-stock list right away. */
export async function sendDigestNow(): Promise<DigestResult> {
  await requireOwner();
  const result = await runLowStockDigest({ force: true });
  revalidatePath("/settings/notifications");
  return result;
}

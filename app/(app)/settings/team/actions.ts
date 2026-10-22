"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOwner } from "@/lib/auth/member";
import { friendlyDbError } from "@/lib/db/errors";
import { createClient } from "@/lib/supabase/server";

const accessSchema = z.object({
  userId: z.uuid(),
  role: z.enum(["owner", "staff"]),
  isActive: z.boolean(),
});

export type ActionResult = { ok: true } | { ok: false; error: string };

export async function setMemberAccess(input: z.input<typeof accessSchema>): Promise<ActionResult> {
  await requireOwner();
  const parsed = accessSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That change isn't valid." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("set_member_access", {
    p_user_id: parsed.data.userId,
    p_role: parsed.data.role,
    p_is_active: parsed.data.isActive,
  });
  if (error) return { ok: false, error: friendlyDbError(error) };

  revalidatePath("/settings/team");
  return { ok: true };
}

import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export type Role = "owner" | "staff";

export type Member = {
  id: string;
  fullName: string;
  email: string;
  role: Role;
  isActive: boolean;
};

/** The signed-in person, or null when signed out. Read once per request. */
export const getMember = cache(async (): Promise<Member | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, full_name, email, role, is_active")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw new Error(`Could not load your profile: ${error.message}`);
  if (!profile) return null;

  return {
    id: profile.id,
    fullName: profile.full_name,
    email: profile.email,
    role: profile.role as Role,
    isActive: profile.is_active,
  };
});

/** For every app page and action: signed in and approved, or sent away. */
export async function requireMember(): Promise<Member> {
  const member = await getMember();
  if (!member) redirect("/login");
  if (!member.isActive) redirect("/pending");
  return member;
}

export async function requireOwner(): Promise<Member> {
  const member = await requireMember();
  if (member.role !== "owner") redirect("/");
  return member;
}

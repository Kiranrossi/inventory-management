import type { Metadata } from "next";
import { PageHeader } from "@/components/app-shell/page-header";
import { Card } from "@/components/ui/card";
import { requireOwner } from "@/lib/auth/member";
import { createClient } from "@/lib/supabase/server";
import { type TeamMember, TeamTable } from "./team-table";

export const metadata: Metadata = { title: "Team" };

export default async function TeamPage() {
  const me = await requireOwner();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, email, role, is_active, created_at")
    .order("is_active", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw new Error(`Could not load the team: ${error.message}`);

  const members: TeamMember[] = (data ?? []).map((row) => ({
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    role: row.role,
    isActive: row.is_active,
    joinedAt: row.created_at,
  }));

  return (
    <>
      <PageHeader
        title="Team"
        description="People sign up from the login page, then wait here until you approve them. Owners can change stock figures, reverse work orders and manage the team; staff handle day-to-day work."
      />
      <Card className="py-0">
        <TeamTable members={members} currentUserId={me.id} />
      </Card>
    </>
  );
}

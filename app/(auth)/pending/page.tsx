import { Hourglass } from "lucide-react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getMember } from "@/lib/auth/member";
import { signOut } from "../actions";

export const metadata: Metadata = { title: "Waiting for approval" };

export default async function PendingPage() {
  const member = await getMember();
  if (!member) redirect("/login");
  if (member.isActive) redirect("/");

  return (
    <Card>
      <CardHeader>
        <div className="mb-2 flex size-10 items-center justify-center rounded-full bg-warning/15 text-warning">
          <Hourglass className="size-5" aria-hidden />
        </div>
        <CardTitle className="text-lg">Waiting for approval</CardTitle>
        <CardDescription>
          Thanks, {member.fullName}. Your account ({member.email}) has been created. The owner needs to approve it before
          you can see stock and work orders. Once they have, refresh this page.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form action={signOut}>
          <Button type="submit" variant="outline" className="w-full">
            Sign out
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

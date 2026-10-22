"use client";

import { EllipsisVertical } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { ROLE_LABEL } from "@/components/app-shell/user-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { setMemberAccess } from "./actions";

export type TeamMember = {
  id: string;
  fullName: string;
  email: string;
  role: "owner" | "staff";
  isActive: boolean;
  joinedAt: string;
};

const dateFormat = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });

export function TeamTable({ members, currentUserId }: { members: TeamMember[]; currentUserId: string }) {
  const [pending, startTransition] = useTransition();

  function change(member: TeamMember, role: TeamMember["role"], isActive: boolean, success: string) {
    startTransition(async () => {
      const result = await setMemberAccess({ userId: member.id, role, isActive });
      if (result.ok) toast.success(success);
      else toast.error(result.error);
    });
  }

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="pl-4">Name</TableHead>
          <TableHead className="hidden sm:table-cell">Joined</TableHead>
          <TableHead>Role</TableHead>
          <TableHead>Status</TableHead>
          <TableHead className="w-12 pr-4">
            <span className="sr-only">Actions</span>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {members.map((member) => {
          const isMe = member.id === currentUserId;
          return (
            <TableRow key={member.id}>
              <TableCell className="pl-4">
                <p className="font-medium">
                  {member.fullName}
                  {isMe && <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span>}
                </p>
                <p className="text-xs text-muted-foreground">{member.email}</p>
              </TableCell>
              <TableCell className="hidden text-muted-foreground sm:table-cell">
                {dateFormat.format(new Date(member.joinedAt))}
              </TableCell>
              <TableCell>{ROLE_LABEL[member.role]}</TableCell>
              <TableCell>
                {member.isActive ? (
                  <Badge variant="secondary" className="bg-success/15 text-success">
                    Active
                  </Badge>
                ) : (
                  <Badge variant="secondary" className="bg-warning/15 text-warning">
                    Waiting for approval
                  </Badge>
                )}
              </TableCell>
              <TableCell className="pr-4 text-right">
                {!member.isActive ? (
                  <Button
                    size="sm"
                    disabled={pending}
                    onClick={() => change(member, "staff", true, `${member.fullName} can now sign in.`)}
                  >
                    Approve
                  </Button>
                ) : (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={<Button variant="ghost" size="icon-sm" disabled={pending} aria-label={`Options for ${member.fullName}`} />}
                    >
                      <EllipsisVertical />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-48">
                      {member.role === "staff" ? (
                        <DropdownMenuItem
                          onClick={() => change(member, "owner", true, `${member.fullName} is now an owner.`)}
                        >
                          Make owner
                        </DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem
                          onClick={() => change(member, "staff", true, `${member.fullName} is now staff.`)}
                        >
                          Change to staff
                        </DropdownMenuItem>
                      )}
                      {!isMe && (
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => change(member, member.role, false, `${member.fullName} can no longer sign in.`)}
                        >
                          Remove access
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { createManualWorkOrder } from "../actions";

/** Start a work order without a PDF; items are added on the review screen. */
export function ManualWorkOrderDialog({ trigger }: { trigger: React.ReactElement }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(formData: FormData) {
    startTransition(async () => {
      setError(null);
      const result = await createManualWorkOrder({
        name: String(formData.get("name") ?? ""),
        woNumber: String(formData.get("woNumber") ?? ""),
        clientName: String(formData.get("clientName") ?? ""),
      });
      if (!result.ok) return setError(result.error);
      router.push(`/work-orders/${result.data.id}`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Enter a work order by hand</DialogTitle>
          <DialogDescription>For jobs without a PDF. You&apos;ll add the items on the next screen.</DialogDescription>
        </DialogHeader>
        <form action={submit} id="manual-wo" className="grid gap-4">
          {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
          <Field label="Name" htmlFor="name">
            <Input id="name" name="name" placeholder="e.g. Mehta Villa wardrobe" required autoFocus />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Work order number" htmlFor="woNumber" hint="Optional">
              <Input id="woNumber" name="woNumber" />
            </Field>
            <Field label="Client" htmlFor="clientName" hint="Optional">
              <Input id="clientName" name="clientName" />
            </Field>
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form="manual-wo" disabled={pending}>
            {pending ? "Creating…" : "Continue"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

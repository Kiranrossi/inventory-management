"use client";

import { Send } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { sendDigestNow } from "./actions";

export function SendNowButton({ disabled }: { disabled: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      disabled={disabled || pending}
      onClick={() =>
        startTransition(async () => {
          const result = await sendDigestNow();
          if (result.status === "sent") {
            toast.success(`Sent to ${result.recipients.join(", ")} (${result.count} items).`);
            if (result.notDelivered.length) toast.warning(`Not delivered to ${result.notDelivered.join("; ")}`);
          }
          else if (result.status === "skipped") toast.info(result.reason);
          else toast.error(result.reason);
        })
      }
    >
      <Send aria-hidden /> {pending ? "Sending…" : "Send the low-stock email now"}
    </Button>
  );
}

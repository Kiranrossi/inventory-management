"use client";

import { CircleAlert, CircleCheck, HardDrive, LoaderCircle, Monitor } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { driveConfigured, pickPdfFromDrive, preloadDrivePicker } from "@/lib/google/drive-picker";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { findUploadedFile, processUpload } from "../actions";
import { ManualWorkOrderDialog } from "./manual-dialog";

const MAX_BYTES = 15 * 1024 * 1024;
const STEPS = ["Checking the file", "Uploading", "Reading the materials", "Matching to your products"] as const;

type State =
  | { kind: "idle" }
  | { kind: "working"; step: number; fileName: string }
  | { kind: "error"; message: string; existing?: { id: number; name?: string } };

async function sha256(file: File): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function UploadPanel() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ kind: "idle" });
  const busy = state.kind === "working";

  useEffect(() => {
    if (driveConfigured) preloadDrivePicker().catch(() => {});
  }, []);

  async function upload(file: File) {
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      return setState({ kind: "error", message: "Choose a PDF file." });
    }
    if (file.size > MAX_BYTES) return setState({ kind: "error", message: "That PDF is larger than 15 MB." });

    try {
      setState({ kind: "working", step: 0, fileName: file.name });
      const hash = await sha256(file);
      const existing = await findUploadedFile(hash);
      if (existing) {
        return setState({
          kind: "error",
          message: `This exact file was already uploaded as ${existing.name}.`,
          existing: { id: existing.workOrderId },
        });
      }

      setState({ kind: "working", step: 1, fileName: file.name });
      const now = new Date();
      const path = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}/${crypto.randomUUID()}.pdf`;
      const { error } = await createClient().storage.from("work-orders").upload(path, file, { contentType: "application/pdf" });
      if (error) throw new Error("The upload failed. Check the internet connection and try again.");

      setState({ kind: "working", step: 2, fileName: file.name });
      const timer = setTimeout(() => setState((s) => (s.kind === "working" ? { ...s, step: 3 } : s)), 900);
      const result = await processUpload({ storagePath: path, fileName: file.name, sha256: hash });
      clearTimeout(timer);

      if (result.ok) {
        router.push(`/work-orders/${result.data.id}`);
        return;
      }
      setState({
        kind: "error",
        message: result.error,
        existing: "existingId" in result ? { id: result.existingId } : undefined,
      });
    } catch (err) {
      setState({ kind: "error", message: err instanceof Error ? err.message : "Something went wrong. Please try again." });
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  async function fromDrive() {
    try {
      const file = await pickPdfFromDrive();
      if (file) await upload(file);
    } catch (err) {
      setState({ kind: "error", message: err instanceof Error ? err.message : "Google Drive didn't respond." });
    }
  }

  if (state.kind === "working") {
    return (
      <Card className="gap-5 px-6 py-8">
        <div>
          <p className="font-medium">{state.fileName}</p>
          <p className="text-sm text-muted-foreground">This takes a few seconds. Nothing is deducted until you confirm.</p>
        </div>
        <ol className="space-y-3">
          {STEPS.map((label, index) => (
            <li key={label} className="flex items-center gap-3 text-sm">
              {index < state.step ? (
                <CircleCheck className="size-5 text-success" aria-hidden />
              ) : index === state.step ? (
                <LoaderCircle className="size-5 animate-spin text-primary" aria-hidden />
              ) : (
                <span className="size-5 rounded-full border-2 border-muted" aria-hidden />
              )}
              <span className={cn(index > state.step && "text-muted-foreground")}>{label}</span>
            </li>
          ))}
        </ol>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="sr-only"
        aria-label="Choose a work order PDF"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
        }}
      />

      {state.kind === "error" && (
        <div className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
          <div className="space-y-1">
            <p className="text-destructive">{state.message}</p>
            {state.existing && (
              <Link href={`/work-orders/${state.existing.id}`} className="font-medium text-primary hover:underline">
                Open that work order
              </Link>
            )}
          </div>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <SourceCard
          icon={HardDrive}
          title="From Google Drive"
          description={driveConfigured ? "Pick the PDF from Drive or a shared drive." : "Not set up yet. Ask whoever runs the app."}
          onClick={() => void fromDrive()}
          disabled={busy || !driveConfigured}
          primary
        />
        <SourceCard
          icon={Monitor}
          title="From this computer"
          description="Choose or drag in the PDF."
          onClick={() => input.current?.click()}
          onDropFile={(file) => void upload(file)}
          disabled={busy}
        />
      </div>

      <p className="text-center text-sm text-muted-foreground">
        No PDF?{" "}
        <ManualWorkOrderDialog
          trigger={
            <button type="button" className="font-medium text-primary hover:underline">
              Enter a work order by hand
            </button>
          }
        />
      </p>
    </div>
  );
}

function SourceCard({
  icon: Icon,
  title,
  description,
  onClick,
  onDropFile,
  disabled,
  primary,
}: {
  icon: typeof Monitor;
  title: string;
  description: string;
  onClick: () => void;
  onDropFile?: (file: File) => void;
  disabled?: boolean;
  primary?: boolean;
}) {
  const [over, setOver] = useState(false);
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      onDragOver={(event) => {
        if (!onDropFile) return;
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        if (!onDropFile) return;
        event.preventDefault();
        setOver(false);
        const file = event.dataTransfer.files[0];
        if (file) onDropFile(file);
      }}
      className={cn(
        "flex flex-col items-center gap-3 rounded-xl border-2 border-dashed bg-card px-6 py-10 text-center transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60",
        over ? "border-primary bg-primary/5" : "hover:border-primary/50 hover:bg-muted/40",
      )}
    >
      <div
        className={cn(
          "flex size-12 items-center justify-center rounded-full",
          primary ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary",
        )}
      >
        <Icon className="size-6" aria-hidden />
      </div>
      <div>
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
    </button>
  );
}

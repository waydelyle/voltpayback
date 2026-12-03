"use client";

import { RotateCcw, X } from "lucide-react";

interface ProvenanceChipProps {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  onDismiss: () => void;
  tone?: "amber" | "emerald";
}

export function ProvenanceChip({
  message,
  actionLabel = "Reset",
  onAction,
  onDismiss,
  tone = "emerald",
}: ProvenanceChipProps) {
  const palette =
    tone === "amber"
      ? "border-[#f3d199] bg-[#fffbeb] text-[#78350f]"
      : "border-[#b8ddd8] bg-[#f0fdfa] text-[#115e59]";

  return (
    <div
      role="status"
      aria-live="polite"
      className={`no-print flex items-start justify-between gap-2 rounded-lg border px-3 py-2 text-xs leading-snug ${palette}`}
    >
      <div className="min-w-0 flex-1 py-0.5">
        <span className="font-medium">{message}</span>
        {onAction && (
          <button
            type="button"
            onClick={onAction}
            className="ml-2 inline-flex items-center gap-1 font-mono text-[11px] font-semibold underline underline-offset-2 hover:opacity-80"
          >
            <RotateCcw className="h-3 w-3" />
            {actionLabel}
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notice"
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md opacity-70 transition-opacity hover:opacity-100"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

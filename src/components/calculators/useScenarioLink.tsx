"use client";

import { useEffect, useRef, useState } from "react";

export function useScenarioLink() {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState("");
  const request = useRef(0);
  const field = useRef<HTMLInputElement>(null);
  const reset = useRef<number | undefined>(undefined);

  useEffect(() => () => {
    request.current += 1;
    window.clearTimeout(reset.current);
  }, []);

  useEffect(() => {
    const dialog = field.current?.closest("dialog");
    if (!manual || !dialog) return;
    dialog.showModal();
    field.current?.select();
    return () => dialog.close();
  }, [manual]);

  async function copyScenario(url: string) {
    const token = ++request.current;
    window.clearTimeout(reset.current);
    setCopied(false);
    try {
      window.history.replaceState(window.history.state, "", url);
    } catch {
      // The clipboard can still work in a restricted frame.
    }
    try {
      await navigator.clipboard.writeText(url);
      if (request.current !== token) return;
      setCopied(true);
      reset.current = window.setTimeout(() => setCopied(false), 2400);
    } catch {
      if (request.current === token) setManual(url);
    }
  }

  const manualCopy = manual ? (
    <dialog
      className="m-auto w-[min(92vw,30rem)] rounded-xl bg-white p-5 text-[#14181f] shadow-xl backdrop:bg-black/50"
      aria-label="Copy scenario link"
      onClose={() => setManual("")}
    >
      <label className="block text-sm font-medium">
        Copy this scenario link manually
        <input ref={field} value={manual} readOnly onFocus={(e) => e.currentTarget.select()}
          className="mt-3 block w-full rounded border border-slate-500 p-2 text-base" />
      </label>
      <button type="button" className="mt-4 min-h-11 rounded bg-[#14181f] px-5 text-sm text-white"
        onClick={() => setManual("")}>Done</button>
    </dialog>
  ) : null;

  return { copied, copyScenario, manualCopy };
}

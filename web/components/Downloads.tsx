"use client";

import { useState } from "react";
import type { Report } from "@/lib/logs";

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Downloads({ report }: { report: Report }) {
  const [state, setState] = useState<"ready" | "working" | "failed">("ready");

  async function pdf() {
    setState("working");
    try {
      // The PDF library is large, so load it only when someone wants a PDF.
      const { createPdf } = await import("@/lib/pdf");
      save((await createPdf(report)).output("blob"), "loglens-report.pdf");
      setState("ready");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <button
        type="button"
        onClick={pdf}
        disabled={state === "working"}
        className="press cursor-pointer rounded-lg bg-calm px-4 py-2 font-semibold text-page hover:bg-calm/85 disabled:cursor-default disabled:opacity-60"
      >
        {state === "working" ? "Making the PDF…" : "Download PDF"}
      </button>
      <button
        type="button"
        onClick={() => save(new Blob([report.markdown], { type: "text/markdown" }), "loglens-report.md")}
        className="press cursor-pointer rounded-lg border border-rule px-4 py-2 font-medium hover:border-muted hover:bg-raise"
      >
        Markdown
      </button>
      {state === "failed" && (
        <p role="alert" className="w-full text-sm text-alarm">
          The PDF could not be made. Try again, or download the Markdown file.
        </p>
      )}
    </div>
  );
}

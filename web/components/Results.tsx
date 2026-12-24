"use client";

import { useEffect, useRef } from "react";
import { GROUP_COLORS, type Group, type Report } from "@/lib/logs";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function Strip({ group, total }: { group: Group; total: number }) {
  const shown = group.lines.slice(0, 12).join(", ") + (group.lines.length > 12 ? ", …" : "");
  return (
    <div className="mt-4">
      <div aria-hidden="true" className="relative h-4">
        <div className="absolute inset-x-0 top-1/2 h-px bg-rule" />
        {group.lines.map((line) => (
          <span
            key={line}
            className="absolute inset-y-0 w-[3px] -translate-x-1/2 rounded-full bg-(--group)"
            style={{ left: `${1 + (98 * (line - 1)) / Math.max(1, total - 1)}%` }}
          />
        ))}
      </div>
      <p className="mt-1 text-sm text-muted">
        {group.count === 1 ? "Line" : "Lines"} {shown} of {total}
      </p>
    </div>
  );
}

function Item({ group, index, total }: { group: Group; index: number; total: number }) {
  const color = GROUP_COLORS[Math.min(index, GROUP_COLORS.length - 1)];
  return (
    <li
      className="grid animate-rise gap-x-10 gap-y-5 border-t border-rule py-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
      style={{ "--group": color, animationDelay: `${Math.min(index, 6) * 70}ms` } as React.CSSProperties}
    >
      <div className="min-w-0">
        <p className="text-5xl font-bold tracking-tight text-(--group) tabular-nums">
          {group.count}
          <span className="ml-0.5 text-2xl">×</span>
        </p>
        <h3 className="mt-3 font-mono text-[0.95rem] leading-relaxed font-medium wrap-anywhere">
          {group.title}
        </h3>
        <Strip group={group} total={total} />
      </div>
      <div className="min-w-0">
        {group.ai ? (
          <dl className="max-w-[62ch] space-y-4 leading-relaxed wrap-anywhere">
            <div>
              <dt className="font-semibold">What happened</dt>
              <dd className="text-ink/85">{group.ai.explanation}</dd>
            </div>
            <div>
              <dt className="font-semibold">Likely cause</dt>
              <dd className="text-ink/85">{group.ai.likely_cause}</dd>
            </div>
            <div className="rounded-lg bg-panel px-4 py-3">
              <dt className="font-semibold text-calm">Suggested fix</dt>
              <dd>{group.ai.suggested_fix}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-muted">No AI explanation for this error.</p>
        )}
        <details className="mt-4">
          <summary className="w-fit cursor-pointer text-sm text-muted hover:text-ink">
            Show log excerpt
          </summary>
          <pre className="mt-3 overflow-x-auto rounded-lg border border-rule bg-panel p-4 font-mono text-[0.8rem] leading-relaxed">
            {group.sample}
          </pre>
        </details>
      </div>
    </li>
  );
}

export default function Results({ report }: { report: Report }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const total = report.groups.reduce((sum, group) => sum + group.count, 0);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({
      block: "start",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [report]);

  function download() {
    const url = URL.createObjectURL(new Blob([report.markdown], { type: "text/markdown" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "loglens-report.md";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <section aria-labelledby="results" className="pb-10">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6">
        <h2
          id="results"
          ref={heading}
          tabIndex={-1}
          className="scroll-mt-8 text-3xl font-bold tracking-tight outline-none"
        >
          {plural(total, "error")}, {report.groups.length} distinct
        </h2>
        <button
          type="button"
          onClick={download}
          className="cursor-pointer rounded-lg border border-rule px-4 py-2 font-medium hover:bg-raise"
        >
          Download Markdown report
        </button>
      </div>
      <ol>
        {report.groups.map((group, index) => (
          <Item key={group.lines[0]} group={group} index={index} total={report.line_count} />
        ))}
      </ol>
      {report.remaining !== null && (
        <p className="border-t border-rule pt-5 text-sm text-muted">
          {report.remaining === 0
            ? "That was your last free analysis today."
            : `${report.remaining} free ${report.remaining === 1 ? "analysis" : "analyses"} left today.`}
        </p>
      )}
    </section>
  );
}

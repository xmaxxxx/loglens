"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef } from "react";
import { GROUP_COLORS, type Group, type Report } from "@/lib/logs";
import Downloads from "./Downloads";

gsap.registerPlugin(useGSAP, ScrollTrigger);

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
            data-tick
            className="absolute inset-y-0 -ml-[1.5px] w-[3px] rounded-full bg-(--group) transition-[inset] duration-300 group-hover/item:-inset-y-1"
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
      id={`error-${index}`}
      className="group/item relative grid scroll-mt-4 gap-x-10 gap-y-5 border-t border-rule py-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
      style={{ "--group": color } as React.CSSProperties}
    >
      {/* On hover, the row lights up in its error's color. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-4 inset-y-2 rounded-xl bg-linear-to-r from-(--group)/10 to-transparent to-60% opacity-0 transition-opacity duration-300 group-hover/item:opacity-100"
      />
      <div className="relative min-w-0">
        <p className="text-5xl font-bold tracking-tight text-(--group) tabular-nums">
          <span data-count>{group.count}</span>
          <span className="ml-0.5 text-2xl">×</span>
        </p>
        <h3 className="mt-3 font-mono text-[0.95rem] leading-relaxed font-medium wrap-anywhere">
          {group.title}
        </h3>
        <Strip group={group} total={total} />
      </div>
      <div className="relative min-w-0">
        {group.ai ? (
          <dl className="max-w-[62ch] space-y-4 leading-relaxed wrap-anywhere">
            <div data-part>
              <dt className="font-semibold">What happened</dt>
              <dd className="text-ink/85">{group.ai.explanation}</dd>
            </div>
            <div data-part>
              <dt className="font-semibold">Likely cause</dt>
              <dd className="text-ink/85">{group.ai.likely_cause}</dd>
            </div>
            <div data-part className="rounded-lg bg-panel px-4 py-3 ring-calm/40 transition-shadow duration-300 hover:ring-1">
              <dt className="font-semibold text-calm">Suggested fix</dt>
              <dd>{group.ai.suggested_fix}</dd>
            </div>
          </dl>
        ) : (
          <p className="text-muted">No AI explanation for this error.</p>
        )}
        <details className="mt-4">
          <summary className="w-fit cursor-pointer text-sm text-muted transition-colors hover:text-calm">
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
  const list = useRef<HTMLOListElement>(null);
  const total = report.groups.reduce((sum, group) => sum + group.count, 0);

  // Each error plays once as it scrolls into view: count up, mark the lines, then explain.
  useGSAP(
    () => {
      gsap.matchMedia().add("(prefers-reduced-motion: no-preference)", () => {
        gsap.utils.toArray<HTMLElement>("li").forEach((item) => {
          const find = gsap.utils.selector(item);
          gsap
            .timeline({
              scrollTrigger: { trigger: item, start: "top 88%", once: true },
              defaults: { ease: "power3.out" },
            })
            .from(item, { autoAlpha: 0, y: 24, duration: 0.5 })
            .from(find("[data-count]"), { textContent: 0, snap: { textContent: 1 }, duration: 0.7 }, 0)
            .from(find("[data-tick]"), { scaleY: 0, duration: 0.35, stagger: { amount: 0.4 } }, 0.15)
            .from(find("[data-part]"), { autoAlpha: 0, y: 12, duration: 0.45, stagger: 0.1 }, 0.15);
        });
      });
    },
    { scope: list, dependencies: [report] },
  );

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({
      block: "start",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [report]);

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
        <Downloads report={report} />
      </div>
      <ol ref={list}>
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

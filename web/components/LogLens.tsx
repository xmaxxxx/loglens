"use client";

import { useMemo, useState } from "react";
import { countLines, EXAMPLE, MAX_LINES, readLog, REPO_URL, type Report } from "@/lib/logs";
import type { SceneState } from "@/lib/scene";
import LogWall from "./LogWall";
import Results from "./Results";

type Notice = { text: string; error: boolean; limit?: boolean };

const secondary =
  "cursor-pointer rounded-lg border border-rule px-4 py-2 font-medium hover:bg-raise";

export default function LogLens({ dailyLimit }: { dailyLimit: number | null }) {
  const [log, setLog] = useState("");
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [report, setReport] = useState<Report | null>(null);

  const lines = countLines(log);
  const scene = useMemo<SceneState>(
    () => (busy ? "busy" : report ? report.groups.map((group) => group.count) : "idle"),
    [busy, report],
  );

  function fill(text: string) {
    setLog(text);
    setNotice(null);
  }

  async function open(file?: File) {
    if (!file) return;
    if (file.size > 1_000_000) {
      setNotice({ text: `That file is too big. LogLens takes up to ${MAX_LINES} lines here.`, error: true });
      return;
    }
    fill(await readLog(file));
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setReport(null);
    setNotice(null);
    setBusy(true);
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ log }),
      });
      const data = await response
        .json()
        .catch(() => ({ error: "Something went wrong. Please try again." }));
      if (!response.ok || data.error) {
        setNotice({ text: data.error, error: true, limit: data.limit_reached });
      } else if (!data.groups.length) {
        setNotice({
          text: `No errors found in this log.${dailyLimit ? " This did not use up a free analysis." : ""}`,
          error: false,
        });
      } else {
        setReport(data);
      }
    } catch {
      setNotice({ text: "Could not reach the server. Check your connection and try again.", error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <div className="grid gap-x-10 pb-14 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:pt-6">
        <div className="lg:col-start-1">
          <h1 className="text-[clamp(2.1rem,8.4vw,3.6rem)] leading-[1.05] lg:text-[clamp(2.6rem,4.6vw,3.6rem)] font-bold tracking-[-0.035em] text-balance">
            <span className="block">Paste the wall of red.</span>{" "}
            <span className="block">Read what broke.</span>
          </h1>
          <p className="mt-5 max-w-[52ch] text-lg leading-relaxed text-muted">
            LogLens groups repeated errors, counts them, and explains each one in plain English with a
            likely cause and a fix to try.
          </p>
        </div>

        <div className="relative my-3 h-48 sm:h-72 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:-mx-8 lg:my-0 lg:h-auto">
          <LogWall state={scene} />
        </div>

        <div className="min-w-0 lg:col-start-1 lg:mt-8">
          <form
            onSubmit={submit}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              setDragging(false);
              if (!event.dataTransfer.files.length) return;
              event.preventDefault();
              open(event.dataTransfer.files[0]);
            }}
            className={`rounded-xl border bg-panel ${dragging ? "border-calm" : "border-rule"}`}
          >
            <textarea
              value={log}
              onChange={(event) => setLog(event.target.value)}
              aria-label="Error log"
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              wrap="off"
              placeholder="Paste your error log here"
              className="block h-60 w-full resize-y rounded-t-xl bg-transparent p-4 font-mono text-base leading-relaxed placeholder:text-muted sm:text-[0.8rem]"
            />
            <div className="flex flex-wrap items-center gap-2.5 border-t border-rule p-3">
              <button
                disabled={busy}
                className="cursor-pointer rounded-lg bg-calm px-5 py-2 font-semibold text-page hover:bg-calm/85 disabled:cursor-default disabled:opacity-60"
              >
                {busy ? "Reading the log…" : "Explain errors"}
              </button>
              <label className={`${secondary} focus-within:outline-2 focus-within:outline-calm`}>
                Open file
                <input
                  type="file"
                  accept=".log,.txt,.out,.err,.json,text/*"
                  className="sr-only"
                  onChange={(event) => {
                    open(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />
              </label>
              <button type="button" onClick={() => fill(EXAMPLE)} className={secondary}>
                Try an example
              </button>
              <span
                className={`px-1 text-sm tabular-nums sm:ml-auto ${lines > MAX_LINES ? "font-semibold text-alarm" : "text-muted"}`}
              >
                {lines} of {MAX_LINES} lines
              </span>
            </div>
          </form>

          <div role="status">
            {notice && (
              <p
                className={`mt-4 rounded-lg px-4 py-3 ${notice.error ? "bg-alarm/15" : "bg-calm/15"}`}
              >
                {notice.text}{" "}
                {notice.limit && (
                  <a href={REPO_URL} className="font-medium text-calm underline underline-offset-4">
                    Open the GitHub repo
                  </a>
                )}
              </p>
            )}
          </div>
          <p className="mt-4 max-w-[64ch] text-sm leading-relaxed text-muted">
            {dailyLimit && `${dailyLimit} free analyses a day. `}
            Errors are sent to OpenAI to be explained. Common password and key formats are masked first,
            but remove anything private yourself.
          </p>
        </div>
      </div>

      {report && <Results report={report} />}
    </main>
  );
}

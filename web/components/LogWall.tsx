"use client";

import { useEffect, useRef, useState } from "react";
import { GROUP_COLORS, type Group } from "@/lib/logs";
import type { createScene, Hover, SceneState } from "@/lib/scene";

function goToError(index: number) {
  document.getElementById(`error-${index}`)?.scrollIntoView({
    block: "start",
    behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
  });
}

/**
 * 3D wall of log lines. After an analysis, each stack is an error: hover to see which, click to
 * read it. The results list holds the same information, so the canvas is hidden from screen readers.
 */
export default function LogWall({ state, groups }: { state: SceneState; groups: Group[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof createScene> | null>(null);
  const latest = useRef(state);
  const [hover, setHover] = useState<Hover>(null);

  useEffect(() => {
    let gone = false;
    // three.js loads after the page, so it never delays the form.
    import("@/lib/scene")
      .then((module) => {
        if (gone || !canvas.current) return;
        scene.current = module.createScene(canvas.current, { hover: setHover, pick: goToError });
        scene.current.set(latest.current);
      })
      .catch(() => {}); // no WebGL: leave the space empty
    return () => {
      gone = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  useEffect(() => {
    latest.current = state;
    scene.current?.set(state);
  }, [state]);

  const group = hover && groups[hover.stack];
  return (
    <div aria-hidden="true" className="absolute inset-0">
      <canvas ref={canvas} className={`absolute inset-0 size-full ${group ? "cursor-pointer" : ""}`} />
      {group && (
        <div
          className="pointer-events-none absolute w-56 -translate-x-1/2 -translate-y-full rounded-lg border border-rule bg-raise px-3 py-2 text-sm shadow-xl shadow-black/40"
          style={{
            left: `clamp(7rem, ${hover.x}px, calc(100% - 7rem))`,
            top: Math.max(hover.y - 12, 84),
          }}
        >
          <p className="font-bold" style={{ color: GROUP_COLORS[hover.stack] }}>
            Seen {group.count === 1 ? "once" : `${group.count} times`}
          </p>
          <p className="truncate font-mono text-xs leading-relaxed">{group.title}</p>
          <p className="text-xs text-muted">Click to read the fix</p>
        </div>
      )}
    </div>
  );
}

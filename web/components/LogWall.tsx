"use client";

import { useEffect, useRef } from "react";
import type { createScene, SceneState } from "@/lib/scene";

/** Decorative 3D wall of log lines. The page works the same without it. */
export default function LogWall({ state }: { state: SceneState }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof createScene> | null>(null);
  const latest = useRef(state);

  useEffect(() => {
    let gone = false;
    // three.js loads after the page, so it never delays the form.
    import("@/lib/scene")
      .then((module) => {
        if (gone || !canvas.current) return;
        scene.current = module.createScene(canvas.current);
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

  return <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />;
}

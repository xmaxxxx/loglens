import {
  AmbientLight,
  BoxGeometry,
  Color,
  DirectionalLight,
  Group,
  InstancedMesh,
  MathUtils,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";
import { GROUP_COLORS } from "./logs";

/** idle: the wall sorts itself on a loop. busy: the wall ripples. A list: stacks with these counts. */
export type SceneState = "idle" | "busy" | number[];

const ROWS = 18;
const PER_ROW = 3;
const BARS = ROWS * PER_ROW;
const TALLEST = 15;
const DEMO_COUNTS = [15, 9, 5, 2];
const PHASE_SECONDS = 4.5;

type Bar = { x: number; y: number; z: number; w: number; h: number; color: Color };

/** Rows of uneven bars, like log lines seen from far away. */
function wallLayout(): Bar[] {
  const bars: Bar[] = [];
  for (let row = 0; row < ROWS; row++) {
    let x = -3.6 + MathUtils.seededRandom(row + 7) * 0.8;
    for (let i = 0; i < PER_ROW; i++) {
      const w = i === 0 ? 0.9 : 1.1 + MathUtils.seededRandom() * 1.7;
      const color = new Color(GROUP_COLORS[0]);
      color.offsetHSL(0, -0.25 * MathUtils.seededRandom(), -0.05 - 0.22 * MathUtils.seededRandom());
      bars.push({ x: x + w / 2, y: 3.4 - row * 0.4, z: MathUtils.seededRandom() * 0.9, w, h: 1, color });
      x += w + 0.16;
    }
  }
  return bars;
}

/** One stack per error. Unused bars shrink away. */
function stackLayout(counts: number[]): Bar[] {
  const shown = counts.slice(0, GROUP_COLORS.length);
  const scale = Math.min(1, TALLEST / Math.max(...shown, 1));
  let heights = shown.map((count) => Math.max(1, Math.round(count * scale)));
  while (heights.reduce((a, b) => a + b, 0) > BARS) heights = heights.map((h) => Math.max(1, h - 1));

  const gap = Math.min(1.9, 7.2 / heights.length);
  // Thicken short stacks so a log with three errors still fills the space.
  const h = MathUtils.clamp(TALLEST / Math.max(...heights), 1, 2.6);
  const step = 0.42 * h;
  const floor = (-step * (Math.max(...heights) - 1)) / 2;
  const bars: Bar[] = [];
  heights.forEach((height, stack) => {
    for (let level = 0; level < height; level++) {
      bars.push({
        x: (stack - (heights.length - 1) / 2) * gap,
        y: floor + level * step,
        z: 0,
        w: gap * 0.74,
        h,
        color: new Color(GROUP_COLORS[stack]),
      });
    }
  });
  while (bars.length < BARS) {
    bars.push({ x: 0, y: floor, z: -1.5, w: 0, h: 1, color: new Color("#10161b") });
  }
  return bars;
}

export function createScene(canvas: HTMLCanvasElement) {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));

  const scene = new Scene();
  const camera = new PerspectiveCamera(32, 1, 0.1, 60);
  scene.add(new AmbientLight("#ffffff", 1.5));
  const key = new DirectionalLight("#ffffff", 2.6);
  key.position.set(-4, 7, 8);
  scene.add(key);

  const geometry = new BoxGeometry(1, 0.26, 0.62);
  const material = new MeshStandardMaterial({ roughness: 0.45, metalness: 0.05 });
  const mesh = new InstancedMesh(geometry, material, BARS);
  mesh.frustumCulled = false;
  const holder = new Group();
  holder.add(mesh);
  scene.add(holder);

  const wall = wallLayout();
  let stacks = stackLayout(DEMO_COUNTS);
  let state: SceneState = "idle";
  let since = 0; // when the current state began
  const now: Bar[] = (still ? stacks : wall).map((bar) => ({ ...bar, color: bar.color.clone() }));
  const pointer = { x: 0, y: 0 };
  const dummy = new Object3D();

  function draw(time: number, delta: number) {
    const sorted =
      Array.isArray(state) ||
      (state === "idle" && (still || Math.floor((time - since) / PHASE_SECONDS) % 2 === 1));
    const target = sorted ? stacks : wall;

    now.forEach((bar, i) => {
      const to = target[i];
      // Bars move at slightly different speeds, so the wall breaks up instead of sliding.
      const ease = still ? 1 : 1 - Math.exp(-delta * (2.2 + (i % 7) * 0.45));
      bar.x += (to.x - bar.x) * ease;
      bar.y += (to.y - bar.y) * ease;
      bar.z += (to.z - bar.z) * ease;
      bar.w += (to.w - bar.w) * ease;
      bar.h += (to.h - bar.h) * ease;
      bar.color.lerp(to.color, ease);

      const ripple = state === "busy" && !still ? Math.sin(time * 6 - bar.y * 1.4) * 0.55 : 0;
      dummy.position.set(bar.x, bar.y, bar.z + ripple);
      dummy.scale.set(Math.max(bar.w, 0.0001), bar.w < 0.02 ? 0.0001 : bar.h, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, bar.color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

    const turn = still ? 1 : 1 - Math.exp(-delta * 3);
    holder.rotation.y += (-0.42 + pointer.x * 0.22 - holder.rotation.y) * turn;
    holder.rotation.x += (0.16 + pointer.y * 0.12 - holder.rotation.x) * turn;
    renderer.render(scene, camera);
  }

  let last = 0;
  let time = 0;
  function frame(ms: number) {
    const delta = Math.min((ms - last) / 1000, 0.05);
    last = ms;
    time += delta;
    draw(time, delta);
  }

  // Only animate while the canvas can be seen.
  let visible = true;
  function schedule() {
    const run = visible && !document.hidden && !still;
    renderer.setAnimationLoop(run ? frame : null);
  }

  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Step back until both the height and the width of the wall fit.
    camera.position.z = Math.max(14.5, 14.6 / camera.aspect);
    camera.updateProjectionMatrix();
    draw(time, 0);
  }

  function move(event: PointerEvent) {
    pointer.x = (event.clientX / innerWidth) * 2 - 1;
    pointer.y = (event.clientY / innerHeight) * 2 - 1;
  }

  const sizes = new ResizeObserver(resize);
  sizes.observe(canvas);
  const sight = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  });
  sight.observe(canvas);
  document.addEventListener("visibilitychange", schedule);
  if (!still) addEventListener("pointermove", move, { passive: true });
  resize();
  schedule();

  return {
    set(next: SceneState) {
      state = next;
      since = time;
      stacks = stackLayout(Array.isArray(next) ? next : DEMO_COUNTS);
      if (still) draw(time, 0);
    },
    dispose() {
      renderer.setAnimationLoop(null);
      sizes.disconnect();
      sight.disconnect();
      document.removeEventListener("visibilitychange", schedule);
      removeEventListener("pointermove", move);
      geometry.dispose();
      material.dispose();
      mesh.dispose();
      renderer.dispose();
    },
  };
}

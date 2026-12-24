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
  Plane,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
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
const PAGE = "#10161b";

type Bar = { x: number; y: number; z: number; w: number; h: number; color: Color; stack: number };

/** The stack under the cursor, and where its top is in canvas pixels. */
export type Hover = { stack: number; x: number; y: number } | null;

/** Rows of uneven bars, like log lines seen from far away. */
function wallLayout(): Bar[] {
  const bars: Bar[] = [];
  for (let row = 0; row < ROWS; row++) {
    let x = -3.6 + MathUtils.seededRandom(row + 7) * 0.8;
    for (let i = 0; i < PER_ROW; i++) {
      const w = i === 0 ? 0.9 : 1.1 + MathUtils.seededRandom() * 1.7;
      const color = new Color(GROUP_COLORS[0]);
      color.offsetHSL(0, -0.25 * MathUtils.seededRandom(), -0.05 - 0.22 * MathUtils.seededRandom());
      bars.push({ x: x + w / 2, y: 3.4 - row * 0.4, z: MathUtils.seededRandom() * 0.9, w, h: 1, color, stack: -1 });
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
        stack,
      });
    }
  });
  while (bars.length < BARS) {
    bars.push({ x: 0, y: floor, z: -1.5, w: 0, h: 1, color: new Color(PAGE), stack: -1 });
  }
  return bars;
}

export function createScene(
  canvas: HTMLCanvasElement,
  on: { hover: (hover: Hover) => void; pick: (stack: number) => void },
) {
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

  // Where the cursor meets the wall, in the wall's own coordinates.
  const cursor = new Vector2();
  let inside = false;
  let touched: Vector3 | null = null;
  let hovered = -1;
  const lifts = new Float32Array(BARS);
  const raycaster = new Raycaster();
  const front = new Plane(new Vector3(0, 0, 1), 0);
  const dimmed = new Color(PAGE);
  const tint = new Color();

  function findHover() {
    touched = null;
    let stack = -1;
    if (inside) {
      holder.updateMatrixWorld();
      raycaster.setFromCamera(cursor, camera);
      raycaster.ray.applyMatrix4(holder.matrixWorld.clone().invert());
      touched = raycaster.ray.intersectPlane(front, new Vector3());
    }
    if (touched && Array.isArray(state)) {
      const { x, y } = touched;
      const bar = stacks.find(
        (b) => b.w > 0 && Math.abs(b.x - x) < b.w / 2 + 0.1 && Math.abs(b.y - y) < 0.3 * b.h,
      );
      stack = bar?.stack ?? -1;
    }
    if (stack === hovered) return;
    hovered = stack;
    if (stack < 0) return on.hover(null);
    const bars = stacks.filter((b) => b.stack === stack);
    const top = bars[bars.length - 1];
    const point = new Vector3(top.x, top.y + 0.2 * top.h, 0).applyMatrix4(holder.matrixWorld);
    point.project(camera);
    on.hover({
      stack,
      x: ((point.x + 1) / 2) * canvas.clientWidth,
      y: ((1 - point.y) / 2) * canvas.clientHeight,
    });
  }

  function draw(time: number, delta: number) {
    const sorted =
      Array.isArray(state) ||
      (state === "idle" && (still || Math.floor((time - since) / PHASE_SECONDS) % 2 === 1));
    const target = sorted ? stacks : wall;
    findHover();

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

      // Bars near the cursor rise towards it. In the results, the whole stack does.
      let lift = 0;
      if (hovered >= 0) lift = to.stack === hovered ? 0.7 : 0;
      else if (touched && !Array.isArray(state) && !still) {
        const dx = Math.max(0, Math.abs(bar.x - touched.x) - bar.w / 2);
        const dy = bar.y - touched.y;
        lift = 1.5 * Math.exp(-(dx * dx + dy * dy) / 0.9);
      }
      lifts[i] += (lift - lifts[i]) * (still ? 1 : 1 - Math.exp(-delta * 9));
      tint.copy(bar.color);
      if (hovered >= 0 && to.stack !== hovered) tint.lerp(dimmed, 0.6);
      else if (hovered < 0) tint.offsetHSL(0, 0, 0.07 * lifts[i]);

      const ripple = state === "busy" && !still ? Math.sin(time * 6 - bar.y * 1.4) * 0.55 : 0;
      dummy.position.set(bar.x, bar.y, bar.z + ripple + lifts[i]);
      dummy.scale.set(Math.max(bar.w, 0.0001), bar.w < 0.02 ? 0.0001 : bar.h, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, tint);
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

  function aim(event: MouseEvent) {
    const box = canvas.getBoundingClientRect();
    cursor.set(
      ((event.clientX - box.left) / box.width) * 2 - 1,
      1 - ((event.clientY - box.top) / box.height) * 2,
    );
    inside = event.type !== "pointerleave";
    if (still) draw(time, 0);
  }

  function pick(event: MouseEvent) {
    // A finger has already left the canvas when its click arrives, so aim again.
    const wasInside = inside;
    aim(event);
    findHover();
    if (hovered >= 0) on.pick(hovered);
    inside = wasInside;
    if (still) draw(time, 0);
  }

  canvas.addEventListener("pointermove", aim);
  canvas.addEventListener("pointerdown", aim);
  canvas.addEventListener("pointerleave", aim);
  canvas.addEventListener("click", pick);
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
      if (hovered >= 0) on.hover(null);
      hovered = -1;
      stacks = stackLayout(Array.isArray(next) ? next : DEMO_COUNTS);
      if (still) draw(time, 0);
    },
    dispose() {
      renderer.setAnimationLoop(null);
      sizes.disconnect();
      sight.disconnect();
      document.removeEventListener("visibilitychange", schedule);
      removeEventListener("pointermove", move);
      canvas.removeEventListener("pointermove", aim);
      canvas.removeEventListener("pointerdown", aim);
      canvas.removeEventListener("pointerleave", aim);
      canvas.removeEventListener("click", pick);
      geometry.dispose();
      material.dispose();
      mesh.dispose();
      renderer.dispose();
    },
  };
}

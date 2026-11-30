// Top-down version of the Build Day lecture hall: curved, tiered rows of white desks
// facing the front wall (chalkboards + projector screens) with two aisles and a podium.
import { CONFIG as C } from "./config";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: "wall" | "desk" | "podium" | "station";
}

export interface Arc {
  r: number; // radius (desk centre line)
  a0: number; // start angle (rad)
  a1: number; // end angle (rad)
}

export const MAP_W = 1600;
export const MAP_H = 1000;
export const WALL = 40;
export const FRONT = 80; // front wall is deeper (boards + screens)

/** Centre of the amphitheatre curve — just behind the front wall. */
export const HALL = { x: 800, y: 70 };
export const ROW_RADII = [300, 430, 560, 690, 820];
export const DESK_DEPTH = 30;
const AISLE_DEG = [69, 111];
const AISLE_HALF = 58; // px clearance either side of the aisle centre line

export const PODIUM: Rect = { x: 690, y: 150, w: 220, h: 46, kind: "podium" };

const deg = Math.PI / 180;
const polar = (r: number, a: number): [number, number] => [HALL.x + r * Math.cos(a), HALL.y + r * Math.sin(a)];

function deskOk(r: number, aDeg: number) {
  if (AISLE_DEG.some((ad) => Math.abs(aDeg - ad) * deg * r < AISLE_HALF)) return false;
  const [x, y] = polar(r, aDeg * deg);
  return x > 125 && x < MAP_W - 125 && y < MAP_H - 90;
}

/** Desk arcs, split by aisles and clipped so there's a walkway along the walls. */
export const DESK_ARCS: Arc[] = (() => {
  const arcs: Arc[] = [];
  for (const r of ROW_RADII) {
    let start: number | null = null;
    for (let a = 5; a <= 175.01; a += 0.5) {
      const ok = a <= 175 && deskOk(r, a);
      if (ok && start === null) start = a;
      if ((!ok || a >= 175) && start !== null) {
        const end = ok ? a : a - 0.5;
        if (end - start > 2) arcs.push({ r, a0: start * deg, a1: end * deg });
        start = null;
      }
    }
  }
  return arcs;
})();

/** Collision boxes approximating each desk arc. */
const deskBoxes: Rect[] = DESK_ARCS.flatMap(({ r, a0, a1 }) => {
  const out: Rect[] = [];
  const step = 20 / r;
  const half = DESK_DEPTH / 2 + 2;
  for (let a = a0; a <= a1 + 1e-6; a += step) {
    const [x, y] = polar(r, Math.min(a, a1));
    out.push({ x: x - half, y: y - half, w: half * 2, h: half * 2, kind: "desk" });
  }
  return out;
});

const walls: Rect[] = [
  { x: 0, y: 0, w: MAP_W, h: FRONT, kind: "wall" },
  { x: 0, y: MAP_H - WALL, w: MAP_W, h: WALL, kind: "wall" },
  { x: 0, y: 0, w: WALL, h: MAP_H, kind: "wall" },
  { x: MAP_W - WALL, y: 0, w: WALL, h: MAP_H, kind: "wall" },
];

// "FABLE CREDITS" laptops: presenter's laptop, aisle crossings, back corners.
const aisleSpot = (r: number, aDeg: number) => polar(r, aDeg * deg).map(Math.round) as [number, number];
export const STATION_POS: [number, number][] = [
  [800, 240],
  aisleSpot(495, 69),
  aisleSpot(495, 111),
  aisleSpot(755, 69),
  aisleSpot(755, 111),
  [100, 920],
  [MAP_W - 100, 920],
];
const STATION_HALF_W = 26;
const STATION_HALF_H = 16;
const stations: Rect[] = STATION_POS.map(([x, y]) => ({
  x: x - STATION_HALF_W,
  y: y - STATION_HALF_H,
  w: STATION_HALF_W * 2,
  h: STATION_HALF_H * 2,
  kind: "station",
}));

export const OBSTACLES: Rect[] = [...walls, PODIUM, ...deskBoxes, ...stations];

export function collides(x: number, y: number, r: number = C.PLAYER_R): boolean {
  for (const o of OBSTACLES) {
    if (x + r > o.x && x - r < o.x + o.w && y + r > o.y && y - r < o.y + o.h) return true;
  }
  return false;
}

/** Axis-separated movement so players slide along desks and walls. */
export function moveWithCollision(x: number, y: number, mx: number, my: number): [number, number] {
  let nx = x + mx;
  if (collides(nx, y)) nx = x;
  let ny = y + my;
  if (collides(nx, ny)) ny = y;
  return [nx, ny];
}

export function dist(ax: number, ay: number, bx: number, by: number) {
  return Math.hypot(ax - bx, ay - by);
}

export function randomSpawn(): [number, number] {
  for (let i = 0; i < 300; i++) {
    const x = WALL + 40 + Math.random() * (MAP_W - 2 * WALL - 80);
    const y = FRONT + 40 + Math.random() * (MAP_H - FRONT - WALL - 80);
    if (collides(x, y, C.PLAYER_R + 6)) continue;
    if (STATION_POS.some(([sx, sy]) => dist(x, y, sx, sy) < 110)) continue;
    return [x, y];
  }
  return [800, 300];
}

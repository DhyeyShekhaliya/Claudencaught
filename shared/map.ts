// Classroom layout (top-down). Rough copy of the Build Day room — tweak positions
// once the real classroom photos are in so desks/stations sit where they really are.
import { CONFIG as C } from "./config";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: "wall" | "desk" | "teacher" | "snack" | "station";
}

export const MAP_W = 1600;
export const MAP_H = 1000;
export const WALL = 40;

const walls: Rect[] = [
  { x: 0, y: 0, w: MAP_W, h: WALL, kind: "wall" },
  { x: 0, y: MAP_H - WALL, w: MAP_W, h: WALL, kind: "wall" },
  { x: 0, y: 0, w: WALL, h: MAP_H, kind: "wall" },
  { x: MAP_W - WALL, y: 0, w: WALL, h: MAP_H, kind: "wall" },
];

const desks: Rect[] = [];
for (const y of [300, 490, 680]) {
  for (const x of [230, 500, 960, 1230]) desks.push({ x, y, w: 140, h: 60, kind: "desk" });
}

export const TEACHER_DESK: Rect = { x: 700, y: 110, w: 200, h: 60, kind: "teacher" };
export const SNACK_TABLE: Rect = { x: 1470, y: 400, w: 70, h: 220, kind: "snack" };

export const STATION_POS: [number, number][] = [
  [130, 150],
  [1470, 150],
  [130, 870],
  [1470, 870],
  [800, 420],
  [800, 830],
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

export const DESKS = desks;
export const OBSTACLES: Rect[] = [...walls, ...desks, TEACHER_DESK, SNACK_TABLE, ...stations];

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
  for (let i = 0; i < 200; i++) {
    const x = WALL + 40 + Math.random() * (MAP_W - 2 * WALL - 80);
    const y = WALL + 40 + Math.random() * (MAP_H - 2 * WALL - 80);
    if (collides(x, y, C.PLAYER_R + 6)) continue;
    if (STATION_POS.some(([sx, sy]) => dist(x, y, sx, sy) < 110)) continue;
    return [x, y];
  }
  return [800, 600];
}

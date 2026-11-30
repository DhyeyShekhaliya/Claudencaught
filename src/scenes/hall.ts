import Phaser from "phaser";
import { DESK_ARCS, DESK_DEPTH, FRONT, HALL, MAP_H, MAP_W, PODIUM, ROW_RADII, WALL } from "../../shared/map";

/** Deterministic RNG so every player sees the same laptops/bags on the desks. */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Filled quad rotated by `a` around (cx, cy). */
function quad(g: Phaser.GameObjects.Graphics, cx: number, cy: number, w: number, h: number, a: number, color: number, alpha = 1) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const pts = [
    [-w / 2, -h / 2],
    [w / 2, -h / 2],
    [w / 2, h / 2],
    [-w / 2, h / 2],
  ].map(([x, y]) => new Phaser.Math.Vector2(cx + x * c - y * s, cy + x * s + y * c));
  g.fillStyle(color, alpha).fillPoints(pts, true);
}

function arcStroke(g: Phaser.GameObjects.Graphics, cx: number, cy: number, r: number, a0: number, a1: number, width: number, color: number, alpha = 1) {
  g.lineStyle(width, color, alpha);
  g.beginPath();
  g.arc(cx, cy, r, a0, a1, false, 0.01);
  g.strokePath();
}

/**
 * The Build Day lecture hall, top-down: grey tiered carpet, curved white desks with
 * wooden trim, swivel seats, chalkboards + projector screens on the front wall.
 */
export function drawHall(scene: Phaser.Scene) {
  const rand = rng(2026);
  const floor = scene.add.graphics().setDepth(0);

  // --- tiered carpet: concentric bands, each step a touch darker toward the back ---
  const bands = [2000, 885, 755, 625, 495, 365, 235];
  const shades = [0x7b7e83, 0x80838a, 0x868990, 0x8c8f95, 0x92959b, 0x989ba0, 0xa3a5a9];
  bands.forEach((r, i) => {
    floor.fillStyle(shades[i], 1).fillCircle(HALL.x, HALL.y, r);
    if (i > 0) arcStroke(floor, HALL.x, HALL.y, r, 0, Math.PI, 3, 0x5f6166, 0.55); // step edge
  });
  // carpet speckle
  for (let i = 0; i < 2600; i++) {
    floor.fillStyle(rand() > 0.5 ? 0xffffff : 0x000000, 0.05).fillRect(rand() * MAP_W, rand() * MAP_H, 2, 2);
  }
  // aisle runners (slightly lighter strips down the two aisles)
  for (const ad of [69, 111]) {
    const a = (ad * Math.PI) / 180;
    for (let r = 250; r < 950; r += 14) {
      floor.fillStyle(0xffffff, 0.035).fillCircle(HALL.x + r * Math.cos(a), HALL.y + r * Math.sin(a), 30);
    }
  }

  // --- seats behind each desk row ---
  const seats = scene.add.graphics().setDepth(1);
  for (const { r, a0, a1 } of DESK_ARCS) {
    const sr = r + 36;
    const step = 56 / sr;
    for (let a = a0 + step / 2; a < a1; a += step) {
      const x = HALL.x + sr * Math.cos(a);
      const y = HALL.y + sr * Math.sin(a);
      seats.fillStyle(0x000000, 0.18).fillCircle(x + 2, y + 4, 13);
      quad(seats, x, y, 30, 18, a + Math.PI / 2, 0x8a5a35);
      quad(seats, x, y - 1, 26, 12, a + Math.PI / 2, 0xa8754a);
      seats.fillStyle(0x2b2b2b, 1).fillCircle(x, y, 3);
    }
  }

  // --- curved desks: shadow, wooden trim, white top ---
  const desks = scene.add.graphics().setDepth(2);
  for (const { r, a0, a1 } of DESK_ARCS) {
    arcStroke(desks, HALL.x + 3, HALL.y + 6, r, a0, a1, DESK_DEPTH + 4, 0x000000, 0.2);
    arcStroke(desks, HALL.x, HALL.y, r, a0, a1, DESK_DEPTH + 4, 0x7a4b2a);
    arcStroke(desks, HALL.x, HALL.y, r - 3, a0, a1, DESK_DEPTH - 8, 0xeef0f1);
    arcStroke(desks, HALL.x, HALL.y, r + 13, a0, a1, 3, 0xa8754a); // front lip highlight
    // end caps
    for (const a of [a0, a1]) {
      desks.fillStyle(0x7a4b2a, 1).fillCircle(HALL.x + r * Math.cos(a), HALL.y + r * Math.sin(a), (DESK_DEPTH + 4) / 2);
      desks.fillStyle(0xeef0f1, 1).fillCircle(HALL.x + (r - 3) * Math.cos(a), HALL.y + (r - 3) * Math.sin(a), (DESK_DEPTH - 8) / 2);
    }
  }

  // --- stuff on desks: laptops, notebooks, bottles ---
  const props = scene.add.graphics().setDepth(3);
  for (const { r, a0, a1 } of DESK_ARCS) {
    const step = 64 / r;
    for (let a = a0 + step * 0.6; a < a1 - step * 0.3; a += step) {
      const roll = rand();
      const x = HALL.x + (r - 2) * Math.cos(a);
      const y = HALL.y + (r - 2) * Math.sin(a);
      const rot = a + Math.PI / 2;
      if (roll < 0.55) {
        // laptop: base + screen (screen faces the front, i.e. toward the hall centre)
        const lid = [0x2d2f33, 0xc9c9cc, 0xd9b8a3][Math.floor(rand() * 3)];
        quad(props, x, y + 2, 24, 15, rot, lid);
        const sx = HALL.x + (r - 11) * Math.cos(a);
        const sy = HALL.y + (r - 11) * Math.sin(a);
        quad(props, sx, sy, 24, 4, rot, rand() > 0.5 ? 0x4a6fa5 : 0xd97757);
      } else if (roll < 0.7) {
        quad(props, x, y, 18, 13, rot + (rand() - 0.5) * 0.5, rand() > 0.5 ? 0x1f1e1d : 0xfafafa);
      } else if (roll < 0.8) {
        props.fillStyle(0x47c1b5, 1).fillCircle(x + 6, y, 4);
        props.fillStyle(0xffffff, 0.6).fillCircle(x + 5, y - 1, 1.5);
      }
    }
  }
  // backpacks on the floor here and there
  for (const r of ROW_RADII) {
    for (let k = 0; k < 3; k++) {
      const a = (20 + rand() * 140) * (Math.PI / 180);
      const x = HALL.x + (r + 52) * Math.cos(a);
      const y = HALL.y + (r + 52) * Math.sin(a);
      if (x < 80 || x > MAP_W - 80 || y > MAP_H - 70) continue;
      const col = [0x3d6fb6, 0x6b3d8c, 0x2b2b2b, 0x8c5a3d][Math.floor(rand() * 4)];
      props.fillStyle(0x000000, 0.2).fillEllipse(x + 2, y + 3, 20, 14);
      props.fillStyle(col, 1).fillRoundedRect(x - 9, y - 7, 18, 14, 4);
      props.fillStyle(0xffffff, 0.15).fillRect(x - 6, y - 4, 12, 3);
    }
  }

  // --- podium ---
  const p = PODIUM;
  props.fillStyle(0x000000, 0.25).fillRect(p.x + 4, p.y + 6, p.w, p.h);
  props.fillStyle(0x5c3d24, 1).fillRect(p.x, p.y, p.w, p.h);
  props.fillStyle(0x7a5236, 1).fillRect(p.x + 4, p.y + 4, p.w - 8, p.h - 14);
  props.fillStyle(0x1f1e1d, 1).fillRect(p.x + 150, p.y + 8, 40, 20); // monitor
  props.fillStyle(0x4a6fa5, 1).fillRect(p.x + 153, p.y + 11, 34, 14);
  props.fillStyle(0x2b2b2b, 1).fillCircle(p.x + 30, p.y + 20, 5); // mic
  props.lineStyle(2, 0x2b2b2b).lineBetween(p.x + 30, p.y + 20, p.x + 46, p.y + 30);

  // --- walls ---
  const walls = scene.add.graphics().setDepth(4);
  // side + back walls: warm wood slats
  for (const [x, y, w, h] of [
    [0, 0, WALL, MAP_H],
    [MAP_W - WALL, 0, WALL, MAP_H],
    [0, MAP_H - WALL, MAP_W, WALL],
  ]) {
    walls.fillStyle(0x9a6b45, 1).fillRect(x, y, w, h);
    walls.fillStyle(0xb07d52, 1);
    if (w < h) for (let yy = y; yy < y + h; yy += 10) walls.fillRect(x + 3, yy, w - 6, 5);
    else for (let xx = x; xx < x + w; xx += 10) walls.fillRect(xx, y + 3, 5, h - 6);
  }
  // doors at the back corners
  walls.fillStyle(0x4b3324, 1).fillRect(170, MAP_H - WALL, 90, WALL);
  walls.fillStyle(0x4b3324, 1).fillRect(MAP_W - 260, MAP_H - WALL, 90, WALL);
  walls.fillStyle(0xd9b44a, 1).fillCircle(250, MAP_H - 20, 3).fillCircle(MAP_W - 180, MAP_H - 20, 3);

  // front wall: dark wood with chalkboards and projector screens
  walls.fillStyle(0x5c3d24, 1).fillRect(0, 0, MAP_W, FRONT);
  walls.fillStyle(0x6e4a2d, 1);
  for (let x = 0; x < MAP_W; x += 80) walls.fillRect(x + 2, 4, 76, FRONT - 8);
  // chalkboards (3 green panels, centre)
  for (const bx of [470, 700, 930]) {
    walls.fillStyle(0x3b2a1c, 1).fillRect(bx - 4, 8, 228, 56);
    walls.fillStyle(0x2f4a3a, 1).fillRect(bx, 12, 220, 48);
    walls.fillStyle(0xffffff, 0.06).fillRect(bx + 10, 18, 120, 3);
  }
  // chalk doodles
  walls.lineStyle(2, 0xe8efe8, 0.55);
  walls.strokeRect(720, 22, 50, 28);
  walls.lineBetween(780, 30, 860, 30).lineBetween(780, 40, 840, 40);
  walls.strokeCircle(990, 36, 12);
  walls.lineBetween(1010, 36, 1060, 36);
  // projector screens (left + right)
  for (const sx of [140, 1200]) {
    walls.fillStyle(0x1f1e1d, 1).fillRect(sx - 4, 6, 268, 64);
    walls.fillStyle(0xf7f7f5, 1).fillRect(sx, 10, 260, 56);
    // three little "slide" cards like the deck in the photo
    for (let k = 0; k < 3; k++) {
      walls.fillStyle(0xe7e4dc, 1).fillRect(sx + 18 + k * 80, 30, 64, 28);
      walls.fillStyle(0xd97757, 1).fillRect(sx + 44 + k * 80, 36, 12, 8);
    }
  }
  scene.add
    .text(140 + 130, 20, "CLAUDE BUILD DAY", { fontFamily: "'Press Start 2P'", fontSize: "9px", color: "#1f1e1d" })
    .setOrigin(0.5)
    .setDepth(5);
  scene.add
    .text(1200 + 130, 20, "FABLE CREDITS 🎟️", { fontFamily: "'Press Start 2P'", fontSize: "9px", color: "#b4532f" })
    .setOrigin(0.5)
    .setDepth(5);

  // projector glow cone on the floor toward the front
  const cone = scene.add.graphics().setDepth(0.5);
  cone.fillStyle(0xffffff, 0.04);
  cone.fillTriangle(800, 600, 1150, FRONT, 1460, FRONT);
  cone.fillTriangle(800, 600, 130, FRONT, 420, FRONT);
}

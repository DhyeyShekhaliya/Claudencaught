import Phaser from "phaser";

// Drop real art into public/assets/ with these names and it is used automatically.
// Anything missing falls back to the generated pixel-art placeholder below.
const ASSETS = {
  avatar: "/assets/avatar.png", // Claude Code avatar, white so it can be tinted per player
  "avatar-outline": "/assets/avatar-outline.png", // white sticker border drawn behind the avatar (not tinted)
  "avatar-squint": "/assets/avatar-squint.png", // > < face for frozen / stunned / busted
  classroom: "/assets/classroom.png", // top-down classroom, 1600x1000
  jensen: "/assets/jensen.png", // cartoon leather-jacket CEO (kicker)
  station: "/assets/station.png", // credit laptop
  dhokla: "/assets/dhokla.png", // dhokla trap
};

async function exists(url: string) {
  try {
    const r = await fetch(url, { method: "HEAD" });
    return r.ok && (r.headers.get("content-type") ?? "").startsWith("image");
  } catch {
    return false;
  }
}

/** Draw a sprite from a grid of chars → colors. */
function pixelTexture(scene: Phaser.Scene, key: string, rows: string[], palette: Record<string, number>, px = 3) {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      const c = palette[ch];
      if (c === undefined) return;
      g.fillStyle(c, 1);
      g.fillRect(x * px, y * px, px, px);
    }),
  );
  g.generateTexture(key, rows[0].length * px, rows.length * px);
  g.destroy();
}

export class Boot extends Phaser.Scene {
  constructor() {
    super("Boot");
  }

  async create() {
    const found = await Promise.all(Object.entries(ASSETS).map(async ([k, u]) => [k, await exists(u)] as const));
    for (const [k, ok] of found) if (ok) this.load.image(k, ASSETS[k as keyof typeof ASSETS]);
    this.registry.set("realClassroom", found.some(([k, ok]) => k === "classroom" && ok));

    this.load.once("complete", () => {
      this.makeFallbacks();
      this.scene.start("World");
    });
    this.load.start();
  }

  makeFallbacks() {
    const has = (k: string) => this.textures.exists(k);

    // Claude Code-style critter — white so it tints to each player's colour
    if (!has("avatar"))
      pixelTexture(
        this,
        "avatar",
        [
          "..............",
          ".WWWWWWWWWWWW.",
          ".WWWWWWWWWWWW.",
          "WWWKKWWWWKKWWW",
          "WWWKKWWWWKKWWW",
          ".WWWWWWWWWWWW.",
          ".WWWWWWWWWWWW.",
          ".WWWWWWWWWWWW.",
          "..W.W....W.W..",
          "..W.W....W.W..",
          "..W.W....W.W..",
        ],
        { W: 0xffffff, K: 0x1f1e1d },
        3,
      );

    if (!has("avatar-outline")) {
      const g = this.make.graphics({}, false);
      g.generateTexture("avatar-outline", 2, 2);
      g.destroy();
    }
    if (!has("avatar-squint")) this.textures.addImage("avatar-squint", this.textures.get("avatar").getSourceImage() as HTMLImageElement);

    if (!has("jensen"))
      pixelTexture(
        this,
        "jensen",
        [
          "....HHHHHHHH....",
          "...HHHHHHHHHH...",
          "...HSSSSSSSSH...",
          "...SSSSSSSSSS...",
          "...GGGGSSGGGG...",
          "...SGGSSSSGGS...",
          "...SSSSSSSSSS...",
          "....SSSMMSSS....",
          ".....SSSSSS.....",
          "...JJJJTTJJJJ...",
          "..JJJJJTTJJJJJ..",
          ".JJLJJJTTJJJLJJ.",
          ".JJJJJJZJJJJJJJ.",
          ".JJ.JJJZJJJJ.JJ.",
          ".SS.JJJZJJJJ.SS.",
          "....JJJZJJJJ....",
          "....PPPPPPPP....",
          "....PPP..PPP....",
          "....PPP..PPP....",
          "....PPP..PPP....",
          "...BBBB..BBBB...",
        ],
        {
          H: 0x2b2b2b, // hair
          S: 0xe6b48c, // skin
          G: 0x111111, // glasses
          M: 0xa0524a, // smile
          J: 0x141414, // leather jacket
          L: 0x4a4a4a, // jacket shine
          T: 0x2d2d2d, // black tee
          Z: 0x777777, // zipper
          P: 0x3a3f4a, // jeans
          B: 0x0a0a0a, // shoes
        },
        4,
      );

    if (!has("station"))
      pixelTexture(
        this,
        "station",
        [
          "..GGGGGGGGGGGG..",
          "..GOOOOOOOOOOG..",
          "..GOYYOOOOYYOG..",
          "..GOOOOOOOOOOG..",
          "..GOYYYYYYYYOG..",
          "..GOOOOOOOOOOG..",
          "..GGGGGGGGGGGG..",
          ".LLLLLLLLLLLLLL.",
          "LLDLDLDLDLDLDLLL",
          "LLLLLLLLLLLLLLLL",
        ],
        { G: 0x3a3a3a, O: 0xd97757, Y: 0xffe2b8, L: 0xb9b9b9, D: 0x7a7a7a },
        3.5,
      );

    if (!has("dhokla"))
      pixelTexture(
        this,
        "dhokla",
        [
          "..YYYYYYYY..",
          ".YYKYYYYKYY.",
          "YYYYYYGYYYYY",
          "YYYYYGGYYKYY",
          "YKYYYYYYYYYY",
          "YYYYYYKYYYYY",
          ".YYYYYYYYYY.",
          "..yyyyyyyy..",
        ],
        { Y: 0xf5d547, y: 0xc9a82a, K: 0x3b2f12, G: 0x3fa34d },
        3,
      );

    if (!has("crumb")) {
      const g = this.make.graphics({}, false);
      g.fillStyle(0xe2a33b, 1).fillRect(0, 0, 5, 5);
      g.fillStyle(0xb57a20, 1).fillRect(5, 2, 3, 3);
      g.generateTexture("crumb", 8, 5);
      g.destroy();
    }
    if (!has("star")) {
      const g = this.make.graphics({}, false);
      g.fillStyle(0xffe066, 1);
      g.fillRect(4, 0, 4, 12);
      g.fillRect(0, 4, 12, 4);
      g.fillStyle(0xffffff, 1).fillRect(5, 5, 2, 2);
      g.generateTexture("star", 12, 12);
      g.destroy();
    }
  }
}

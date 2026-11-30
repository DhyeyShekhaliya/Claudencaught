import Phaser from "phaser";
import { MAP_W } from "../../shared/map";
import { audio } from "../audio";
import { pickLine } from "../content/lines";
import { store } from "../state";

/**
 * The money shot: camera pans to the busted thief, cartoon Jensen struts in,
 * delivers a line, winds up, and punts the thief off the map with a star trail.
 */
export function playKick(
  scene: Phaser.Scene,
  thief: { id: string; name: string; color: string; x: number; y: number },
  by: string,
  done: () => void,
) {
  const cam = scene.cameras.main;
  cam.stopFollow();
  cam.pan(thief.x, thief.y, 450, "Sine.easeInOut");

  // stand-in for the thief (their live avatar is already gone from the snapshot)
  const vBody = scene.add.image(0, 0, "avatar-squint").setTint(Phaser.Display.Color.HexStringToColor(thief.color).color);
  const victim = scene.add
    .container(thief.x, thief.y, [scene.add.image(0, 0, "avatar-outline"), vBody])
    .setScale(56 / vBody.width)
    .setDepth(9000);
  const vName = scene.add
    .text(thief.x, thief.y - 30, thief.name, { fontFamily: "Rubik", fontStyle: "600", fontSize: "12px", color: "#c2311a", stroke: "#fff", strokeThickness: 3 })
    .setOrigin(0.5, 1)
    .setDepth(9001);
  const shock = scene.add.text(thief.x + 18, thief.y - 50, "❗", { fontSize: "24px" }).setDepth(9001);

  const fromLeft = thief.x > 260;
  const dir = fromLeft ? 1 : -1;
  const jensen = scene.add.image(thief.x - dir * 420, thief.y - 10, "jensen").setDepth(9002).setOrigin(0.5, 0.75);
  jensen.setScale(96 / jensen.height);
  jensen.setFlipX(!fromLeft);
  const standX = thief.x - dir * 46;

  const line = pickLine("jensen");
  const bubble = scene.add
    .text(standX, thief.y - 100, line.text, {
      fontFamily: "Rubik",
      fontStyle: "800",
      fontSize: "14px",
      color: "#1f1e1d",
      backgroundColor: "#ffffff",
      padding: { x: 10, y: 6 },
      wordWrap: { width: 220 },
      align: "center",
    })
    .setOrigin(0.5, 1)
    .setDepth(9003)
    .setAlpha(0);

  audio.sfx("whoosh");

  // 1) strut in
  scene.tweens.add({
    targets: jensen,
    x: standX,
    duration: 650,
    ease: "Quad.easeOut",
    onUpdate: () => (jensen.angle = Math.sin(scene.time.now / 50) * 5),
    onComplete: () => {
      jensen.angle = 0;
      // 2) one-liner
      scene.tweens.add({ targets: bubble, alpha: 1, y: bubble.y - 6, duration: 180 });
      scene.time.delayedCall(1100, () => {
        bubble.destroy();
        // 3) wind-up
        scene.tweens.add({
          targets: jensen,
          angle: -dir * 22,
          x: standX - dir * 14,
          duration: 260,
          ease: "Back.easeIn",
          onComplete: () => {
            // 4) KICK
            audio.sfx("kick");
            cam.shake(350, 0.02);
            cam.flash(120, 255, 255, 255);
            scene.tweens.add({ targets: jensen, angle: dir * 30, x: standX + dir * 10, duration: 90, yoyo: true });
            shock.destroy();
            vName.destroy();
            const trail = scene.add.particles(0, 0, "star", {
              follow: victim as unknown as Phaser.GameObjects.Image,
              lifespan: 700,
              speed: { min: 20, max: 80 },
              scale: { start: 1.4, end: 0 },
              alpha: { start: 1, end: 0 },
              rotate: { min: 0, max: 360 },
              frequency: 25,
            }).setDepth(8999);
            const outX = Phaser.Math.Clamp(thief.x + dir * 900, -400, MAP_W + 400);
            scene.tweens.add({
              targets: victim,
              x: outX,
              y: thief.y - 700,
              angle: dir * 1440,
              scale: victim.scale * 0.4,
              duration: 1100,
              ease: "Quad.easeIn",
              onComplete: () => {
                victim.destroy();
                scene.time.delayedCall(700, () => trail.destroy());
              },
            });
            caughtBanner(scene, thief.name, by, thief.id === store.myId);
            // 5) Jensen walks off
            scene.time.delayedCall(900, () => {
              scene.tweens.add({
                targets: jensen,
                x: standX - dir * 520,
                alpha: 0,
                duration: 700,
                onStart: () => jensen.setFlipX(fromLeft),
                onComplete: () => {
                  jensen.destroy();
                  done();
                },
              });
            });
          },
        });
      });
    },
  });
}

function caughtBanner(scene: Phaser.Scene, thiefName: string, by: string, isMe: boolean) {
  audio.sfx("caught");
  const { width, height } = scene.scale;
  const cam = scene.cameras.main;
  const z = cam.zoom;
  // screen-space text (scrollFactor 0 + undo zoom)
  const big = scene.add
    .text(width / 2, height * 0.32, isMe ? "YOU GOT KICKED!" : "CAUGHT!", {
      fontFamily: "'Press Start 2P'",
      fontSize: "44px",
      color: "#ffd400",
      stroke: "#1f1e1d",
      strokeThickness: 10,
    })
    .setOrigin(0.5)
    .setScrollFactor(0)
    .setDepth(10000)
    .setScale(0.2 / z);
  const sub = scene.add
    .text(width / 2, height * 0.32 + 48, `${thiefName} was a THIEF 🥷  •  busted by ${by}`, {
      fontFamily: "Rubik",
      fontStyle: "800",
      fontSize: "18px",
      color: "#ffffff",
      stroke: "#1f1e1d",
      strokeThickness: 5,
    })
    .setOrigin(0.5)
    .setScrollFactor(0)
    .setDepth(10000)
    .setAlpha(0)
    .setScale(1 / z);
  // undo camera zoom so the banner sits in screen space
  for (const t of [big, sub]) {
    t.x = cam.width / 2 + (t.x - cam.width / 2) / z;
    t.y = cam.height / 2 + (t.y - cam.height / 2) / z;
  }
  scene.tweens.add({ targets: big, scale: 1 / z, duration: 380, ease: "Back.easeOut" });
  scene.tweens.add({ targets: sub, alpha: 1, duration: 300, delay: 200 });
  scene.time.delayedCall(2200, () => {
    scene.tweens.add({ targets: [big, sub], alpha: 0, duration: 400, onComplete: () => (big.destroy(), sub.destroy()) });
  });
}

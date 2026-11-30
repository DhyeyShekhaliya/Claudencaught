import Phaser from "phaser";
import "./style.css";
import { audio } from "./audio";
import { Boot } from "./scenes/Boot";
import { World } from "./scenes/World";
import { initHud } from "./ui/hud";
import { initScreens } from "./ui/screens";

new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game",
  backgroundColor: "#0b1020",
  pixelArt: true,
  scale: { mode: Phaser.Scale.RESIZE, width: window.innerWidth, height: window.innerHeight },
  scene: [Boot, World],
});

initScreens();
initHud();

// Browsers block audio until the first interaction.
window.addEventListener("pointerdown", () => audio.unlock(), { once: true });
window.addEventListener("keydown", () => audio.unlock(), { once: true });

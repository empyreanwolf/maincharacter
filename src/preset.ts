import type { Character } from "./types.js";

/** The ranger: the numbers the game used before characters were data. */
export function ranger(): Character {
  return {
    schema: 1, id: "ranger", name: "Ranger",
    sprites: { dir: "all/player", size: 64 },
    movement: { walk: 140, run: 240, crawl: 70, accel: 2600, brake: 3800 },
    health: { half_hearts: 10 },
    dodge: { charges: 2, recharge: 3.0, speed: 600, time: 0.15, invincible: 0.3 },
    hitbox: { radius: 14 },
    rig: { shoulder: [0, 3], arm: 12 },
    guns: [
      { id: "pistol", grip: [10, 21], muzzle: [30, 10] },
      { id: "rifle", grip: [13, 18], muzzle: [31, 14] },
      { id: "shotgun", grip: [11, 17], muzzle: [31, 12] },
      { id: "smg", grip: [10, 21], muzzle: [31, 15] },
      { id: "heavy_cannon", grip: [11, 16], muzzle: [30, 16] },
    ],
    default_gun: "pistol",
    noise: { walk: 150, run: 400, crawl: 0 },
    pickup: { magnet_range: 100, collect_range: 26, magnet_speed: 340 },
  };
}

/** A fast, fragile scout: a worked example of a second character. */
export function scout(): Character {
  const c = ranger();
  c.id = "scout"; c.name = "Scout";
  c.movement = { walk: 165, run: 290, crawl: 80, accel: 3200, brake: 4200 };
  c.health.half_hearts = 6;
  c.dodge = { charges: 3, recharge: 2.2, speed: 680, time: 0.17, invincible: 0.35 };
  c.hitbox.radius = 11;
  c.noise = { walk: 110, run: 320, crawl: 0 };
  return c;
}
export const PRESETS: Record<string, () => Character> = { ranger, scout };
export const allPresets = () => Object.values(PRESETS).map((f) => f());

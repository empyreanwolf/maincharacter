/** A playable main character. All numbers are game units (px, seconds). Version 1. */
export type Vec = [number, number];
export interface GunMount {
  id: string;           // e.g. "pistol"; the gun's held sprite is gun_<id>_held.png (32 x 32)
  grip: Vec;            // where the hand holds it, in that 32 x 32 sprite (pixels from the top-left)
  muzzle?: Vec;         // guns: where bullets leave, same coordinates
  kind?: "gun" | "melee"; // missing means "gun"
  tip?: Vec;            // melee: the blade tip, same coordinates
  arc?: number;         // melee: swing arc in degrees (default 120)
}
export interface Character {
  schema: 1;
  id: string;
  name: string;
  sprites: { dir: string; size: number }; // folder under assets/ (e.g. "all/player") and the drawn size in px
  movement: { walk: number; run: number; crawl: number; accel: number; brake: number };
  health: { half_hearts: number };
  dodge: { charges: number; recharge: number; speed: number; time: number; invincible: number };
  hitbox: { radius: number };            // body collision circle, centred on the feet point
  rig: { shoulder: Vec; arm: number };   // hand pivot (relative to the feet point) and hand distance from it
  guns: GunMount[];
  default_gun: string;
  noise: { walk: number; run: number; crawl: number };
  pickup: { magnet_range: number; collect_range: number; magnet_speed: number };
}

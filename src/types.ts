/** A playable main character. All numbers are game units (px, seconds). Version 1. */
export type Vec = [number, number];
export interface GunMount {
  id: string;           // e.g. "pistol"; the gun's held sprite is gun_<id>_held.png (32 x 32)
  grip: Vec;            // where the hand holds it, in that 32 x 32 sprite (pixels from the top-left)
  muzzle: Vec;          // where bullets leave, same coordinates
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
  /** What this class is good at, on top of its numbers. All optional; 0 means no effect.
   *  armor_pct: share of incoming damage shrugged off. cover_bonus: extra hiding in tall grass.
   *  reload_pct / fire_rate_pct / damage_pct: weapon handling, whatever gun is carried.
   *  blurb: one line for the character screen. */
  skills?: { armor_pct?: number; cover_bonus?: number; reload_pct?: number;
             fire_rate_pct?: number; damage_pct?: number; blurb?: string };
}

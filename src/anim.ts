/** Pose engine: a few numbers per animation become keyframe tracks for every body part. Pure maths, no files.
 *  rot is radians about the part's pivot; pos is a pixel offset. Mirroring for west-facing directions is done at draw time. */
import { ANIM_NAMES, PART_NAMES, type AnimName, type AnimParams, type Dir, type PartName } from "./cutout.js";
import type { Character, Vec } from "./types.js";
export type { AnimName, AnimParams } from "./cutout.js";

export interface Key { t: number; rot: number; pos: Vec }
export interface Track { part: PartName; keys: Key[] }
export interface Animation { name: AnimName; dir: Dir; duration: number; loop: boolean; tracks: Track[] }
type Pose = Record<PartName, { rot: number; pos: Vec }>;

const LOOPING: AnimName[] = ["idle", "walk", "run", "crawl"];
const BACK: Dir[] = ["n", "ne", "nw"];
const TAU = Math.PI * 2;

/** Cycle times follow the character's speeds (a bigger stride per cycle at the same speed means a slower cycle). */
export function presetParams(c: Character): Record<AnimName, AnimParams> {
  const r = (n: number) => Math.round(n * 1000) / 1000;
  return {
    idle: { cycle: 2, swing: 0.05, bob: 1, lean: 0 },
    walk: { cycle: r(130 / c.movement.walk), swing: 0.6, bob: 1.5, lean: 0.05 },
    run: { cycle: r(130 / c.movement.run), swing: 0.9, bob: 2.5, lean: 0.15 },
    crawl: { cycle: r(100 / c.movement.crawl), swing: 0.4, bob: 1, lean: 0.5 },
    dodge: { cycle: c.dodge.time, swing: 0.8, bob: 0, lean: 0.4 },
    hurt: { cycle: 0.3, swing: 0.2, bob: 0, lean: 0.35 },
    death: { cycle: 1, swing: 0.5, bob: 8, lean: 1 },
    attack_melee: { cycle: 0.4, swing: 1.2, bob: 0, lean: 0.3 },
  };
}

const rest = (): Pose => Object.fromEntries(PART_NAMES.map((n) => [n, { rot: 0, pos: [0, 0] as Vec }])) as Pose;
const smooth = (u: number) => u * u * (3 - 2 * u);

/** The pose at progress u (0..1 across the animation). */
function pose(name: AnimName, p: AnimParams, u: number): Pose {
  const o = rest(), phi = TAU * u;
  switch (name) {
    case "idle": o.torso.pos[1] = -p.bob * (1 - Math.cos(phi)) / 2; o.arm_free_up.rot = p.swing * Math.sin(phi); o.arm_weapon_up.rot = -p.swing * Math.sin(phi); break;
    case "walk": case "run": case "crawl": {
      const s = Math.sin(phi), knee = (a: number) => p.swing * 0.7 * Math.max(0, Math.sin(phi + a));
      o.leg_a_up.rot = p.swing * s; o.leg_b_up.rot = -p.swing * s; o.leg_a_lo.rot = knee(Math.PI / 2 + Math.PI); o.leg_b_lo.rot = knee(Math.PI / 2);
      o.arm_free_up.rot = p.swing * 0.8 * s; o.arm_weapon_up.rot = -p.swing * 0.3 * s;
      o.torso.pos[1] = -p.bob * (1 - Math.cos(2 * phi)) / 2; o.torso.rot = p.lean; break;
    }
    case "dodge": o.torso.rot = p.lean + TAU * u; o.leg_a_up.rot = o.leg_b_up.rot = p.swing * Math.sin(Math.PI * u); o.leg_a_lo.rot = o.leg_b_lo.rot = -p.swing * Math.sin(Math.PI * u); o.arm_free_up.rot = o.arm_weapon_up.rot = -p.swing * Math.sin(Math.PI * u); break;
    case "hurt": o.torso.rot = -p.lean * Math.sin(Math.PI * u); o.head.rot = -p.swing * Math.sin(Math.PI * u); o.arm_free_up.rot = p.swing * Math.sin(Math.PI * u); break;
    case "death": { const d = smooth(u); o.torso.rot = (Math.PI / 2) * Math.min(1, p.lean) * d; o.torso.pos[1] = p.bob * d; o.head.rot = 0.3 * d; o.arm_free_up.rot = p.swing * d; o.leg_a_up.rot = 0.3 * d; break; }
    case "attack_melee": {
      const a = u < 0.3 ? -(u / 0.3) : u < 0.6 ? -1 + 2 * ((u - 0.3) / 0.3) : 1 - (u - 0.6) / 0.4;
      o.arm_weapon_up.rot = p.swing * a; o.torso.rot = p.lean * a * 0.5; break;
    }
  }
  return o;
}

export function generateAnimation(name: AnimName, p: AnimParams, dir: Dir): Animation {
  const loop = LOOPING.includes(name), n = loop ? 8 : 10;
  const tracks: Track[] = PART_NAMES.map((part) => ({ part, keys: [] }));
  for (let k = 0; k <= n; k++) {
    const u = k / n, o = pose(name, p, u);
    // seen from behind the arms swing the other way round the body
    if (BACK.includes(dir)) for (const a of ["arm_free_up", "arm_free_lo", "arm_weapon_up", "arm_weapon_lo"] as const) o[a].rot = -o[a].rot;
    tracks.forEach((t, i) => t.keys.push({ t: u * p.cycle, rot: o[PART_NAMES[i]].rot, pos: [o[PART_NAMES[i]].pos[0], o[PART_NAMES[i]].pos[1]] }));
  }
  return { name, dir, duration: p.cycle, loop, tracks };
}

export function sampleAnimation(a: Animation, t: number): Pose {
  const tt = a.loop ? ((t % a.duration) + a.duration) % a.duration : Math.min(Math.max(t, 0), a.duration);
  const out = rest();
  for (const tr of a.tracks) {
    const ks = tr.keys; let i = 1; while (i < ks.length - 1 && ks[i].t < tt) i++;
    const k0 = ks[i - 1], k1 = ks[i], f = k1.t === k0.t ? 0 : Math.min(1, Math.max(0, (tt - k0.t) / (k1.t - k0.t)));
    out[tr.part] = { rot: k0.rot + (k1.rot - k0.rot) * f, pos: [k0.pos[0] + (k1.pos[0] - k0.pos[0]) * f, k0.pos[1] + (k1.pos[1] - k0.pos[1]) * f] };
  }
  return out;
}
export { ANIM_NAMES };

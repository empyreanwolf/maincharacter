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
/** How much of the side-view swing shows from this direction: all of it from the side, none from straight on (the legs lift instead). */
const SIDE: Record<Dir, number> = { e: 1, w: 1, se: Math.SQRT1_2, sw: Math.SQRT1_2, ne: Math.SQRT1_2, nw: Math.SQRT1_2, s: 0, n: 0 };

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
function pose(name: AnimName, p: AnimParams, u: number, f: number): Pose {
  const o = rest(), phi = TAU * u, L = 1 - f, af = Math.max(f, 0.3);
  switch (name) {
    case "idle": o.torso.pos[1] = -p.bob * (1 - Math.cos(phi)) / 2; o.arm_free_up.rot = p.swing * Math.sin(phi); o.arm_weapon_up.rot = -p.swing * Math.sin(phi); break;
    case "walk": case "run": case "crawl": {
      const s = Math.sin(phi), knee = (a: number) => p.swing * 0.7 * f * Math.max(0, Math.sin(phi + a)), lift = p.swing * 6 * L;
      o.leg_a_up.rot = p.swing * s * f; o.leg_b_up.rot = -p.swing * s * f; o.leg_a_lo.rot = knee(Math.PI / 2 + Math.PI); o.leg_b_lo.rot = knee(Math.PI / 2);
      o.leg_a_up.pos[1] = -lift * Math.max(0, s); o.leg_b_up.pos[1] = -lift * Math.max(0, -s);
      o.arm_free_up.rot = p.swing * 0.8 * s * af; o.arm_weapon_up.rot = -p.swing * 0.3 * s * af;
      o.torso.pos[1] = -p.bob * (1 - Math.cos(2 * phi)) / 2; o.torso.rot = p.lean * f; break;
    }
    case "dodge": { const sn = Math.sin(Math.PI * u); o.torso.rot = f * (p.lean * sn + TAU * u); o.torso.pos[1] = -6 * L * sn; o.leg_a_up.rot = o.leg_b_up.rot = p.swing * sn * f; o.leg_a_lo.rot = o.leg_b_lo.rot = -p.swing * sn * f; o.arm_free_up.rot = o.arm_weapon_up.rot = -p.swing * sn * af; break; }
    case "hurt": o.torso.rot = -p.lean * Math.sin(Math.PI * u) * af; o.head.rot = -p.swing * Math.sin(Math.PI * u); o.arm_free_up.rot = p.swing * Math.sin(Math.PI * u); break;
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
    const u = k / n, o = pose(name, p, u, SIDE[dir]);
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

/** Two-bone reach for the weapon arm (the art hangs down at rotation 0). Returns the upper arm's rotation (in its parent's frame) and the lower arm's rotation
 *  (relative to the upper), so the end of the arm lands on the target, or as near as the arm can stretch. The Godot player does the same maths. */
export function twoBoneReach(l1: number, l2: number, shoulder: Vec, target: Vec, parentRot = 0): { up: number; lo: number } {
  const dx = target[0] - shoulder[0], dy = target[1] - shoulder[1];
  const d = Math.min(Math.max(Math.hypot(dx, dy), Math.abs(l1 - l2) + 0.01), l1 + l2 - 0.01), cl = (v: number) => Math.min(1, Math.max(-1, v));
  const a = Math.acos(cl((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))), inner = Math.acos(cl((l1 * l1 + l2 * l2 - d * d) / (2 * l1 * l2)));
  return { up: Math.atan2(dy, dx) + a - Math.PI / 2 - parentRot, lo: -(Math.PI - inner) };
}

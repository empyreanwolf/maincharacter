import type { Character, GunMount, Vec } from "./types.js";

const rot = (v: Vec, a: number): Vec => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];

/** Where things are for one gun at one aim angle (radians, 0 = right). Same maths as the game's player.gd. */
export function gunPose(c: Character, g: GunMount, aim: number) {
  const left = Math.cos(aim) < 0;
  const hand: Vec = [c.rig.shoulder[0] + Math.cos(aim) * c.rig.arm, c.rig.shoulder[1] + Math.sin(aim) * c.rig.arm];
  const angle = left ? aim - Math.PI : aim;
  const sx = left ? -1 : 1;
  const mz = g.muzzle ?? g.grip;
  const local: Vec = [(mz[0] - g.grip[0]) * sx, mz[1] - g.grip[1]];
  const r = rot(local, angle);
  const muzzle: Vec = [hand[0] + r[0], hand[1] + r[1]];
  const tail = rot([(0 - g.grip[0]) * sx, 0], angle); // back of the sprite along the barrel
  const back: Vec = [hand[0] + tail[0], hand[1] + tail[1]];
  return { hand, angle, flip: left, muzzle, back };
}

/** Melee weapon: the hand stays at the shoulder orbit, the blade sweeps `arc` degrees centred on the aim as swing goes 0..1. */
export function meleePose(c: Character, g: GunMount, aim: number, swing: number) {
  const arc = ((g.arc ?? 120) * Math.PI) / 180;
  const a = aim + (swing - 0.5) * arc;
  const hand: Vec = [c.rig.shoulder[0] + Math.cos(aim) * c.rig.arm, c.rig.shoulder[1] + Math.sin(aim) * c.rig.arm];
  const left = Math.cos(aim) < 0, angle = left ? a - Math.PI : a, sx = left ? -1 : 1;
  const tipV = g.tip ?? g.grip;
  const r = rot([(tipV[0] - g.grip[0]) * sx, tipV[1] - g.grip[1]], angle);
  const t = rot([(0 - g.grip[0]) * sx, 0], angle);
  return { hand, angle: a, flip: left, tip: [hand[0] + r[0], hand[1] + r[1]] as Vec, back: [hand[0] + t[0], hand[1] + t[1]] as Vec };
}

export interface RigIssue { gun: string; level: "error" | "warn"; msg: string }
export interface RigReport { ok: boolean; issues: RigIssue[]; reach: Record<string, { min: number; max: number }> }

/** Sweeps the aim through 360 degrees and checks the gun stays on the hand and near the body. */
export function rigCheck(c: Character, step = 5): RigReport {
  const issues: RigIssue[] = []; const reach: RigReport["reach"] = {};
  const half = c.sprites.size / 2;
  const [sx, sy] = c.rig.shoulder;
  if (Math.abs(sx) > half || sy < -half * 1.2 || sy > half) issues.push({ gun: "", level: "error", msg: `shoulder ${sx},${sy} is outside the body sprite (${c.sprites.size} px)` });
  if (c.rig.arm > c.sprites.size * 0.4) issues.push({ gun: "", level: "warn", msg: `arm ${c.rig.arm} is long for a ${c.sprites.size} px body: the gun will float away from it` });
  if (c.hitbox.radius > half) issues.push({ gun: "", level: "warn", msg: `hitbox radius ${c.hitbox.radius} is bigger than the sprite` });
  for (const g of c.guns) {
    const melee = g.kind === "melee"; const end = (melee ? g.tip : g.muzzle) ?? g.grip; const endName = melee ? "tip" : "muzzle";
    for (const [name, v] of [["grip", g.grip], [endName, end]] as const)
      if (v[0] < 0 || v[1] < 0 || v[0] > 32 || v[1] > 32) issues.push({ gun: g.id, level: "error", msg: `${name} ${v[0]},${v[1]} is outside the 32 x 32 gun sprite` });
    if (end[0] <= g.grip[0]) issues.push({ gun: g.id, level: "error", msg: `${endName} must be in front of the grip (greater x)` });
    let mn = Infinity, mx = 0;
    for (let d = 0; d < 360; d += step) for (const sw of melee ? [0, 0.5, 1] : [0]) {
      const p = melee ? meleePose(c, g, (d * Math.PI) / 180, sw) : gunPose(c, g, (d * Math.PI) / 180); const e = "tip" in p ? p.tip : p.muzzle;
      const dist = Math.hypot(e[0] - sx, e[1] - sy);
      mn = Math.min(mn, dist); mx = Math.max(mx, dist);
    }
    reach[g.id] = { min: Math.round(mn * 10) / 10, max: Math.round(mx * 10) / 10 };
    if (mx > c.sprites.size) issues.push({ gun: g.id, level: "warn", msg: `muzzle reaches ${mx.toFixed(0)} px from the shoulder, further than the body is wide` });
  }
  return { ok: !issues.some((i) => i.level === "error"), issues, reach };
}

/** Handy numbers for a designer, from the data. */
export function derive(c: Character) {
  const r = (n: number) => Math.round(n * 100) / 100;
  return {
    seconds_to_cross_1000px: { walk: r(1000 / c.movement.walk), run: r(1000 / c.movement.run), crawl: r(1000 / c.movement.crawl) },
    dodge_distance: r(c.dodge.speed * c.dodge.time),
    dodge_charges_per_minute: r(60 / c.dodge.recharge),
    dodge_uptime_invincible_pct: r((c.dodge.invincible * c.dodge.charges) / (c.dodge.recharge * c.dodge.charges) * 100),
    time_to_full_speed_run: r(c.movement.run / c.movement.accel),
    stopping_distance_run: r((c.movement.run ** 2) / (2 * c.movement.brake)),
    hearts: c.health.half_hearts / 2,
    heard_from: c.noise,
  };
}

import { describe, expect, it } from "vitest";
import { ANIM_NAMES, DIRS, PART_NAMES } from "../src/cutout.js";
import { generateAnimation, presetParams, sampleAnimation, twoBoneReach } from "../src/anim.js";
import { ranger, scout } from "../src/index.js";

const P = presetParams(ranger());
describe("pose engine", () => {
  it("makes every animation in every direction with a track for all 10 parts and sorted keys", () => {
    for (const n of ANIM_NAMES) for (const d of DIRS) {
      const a = generateAnimation(n, P[n], d);
      expect(a.tracks.map((t) => t.part).sort(), `${n} ${d}`).toEqual([...PART_NAMES].sort());
      for (const t of a.tracks) { expect(t.keys.length).toBeGreaterThan(1); for (let i = 1; i < t.keys.length; i++) expect(t.keys[i].t).toBeGreaterThan(t.keys[i - 1].t); expect(t.keys[t.keys.length - 1].t).toBeCloseTo(a.duration, 9); }
    }
  });
  it("loops idle, walk, run and crawl, and closes the loop", () => {
    for (const n of ANIM_NAMES) expect(generateAnimation(n, P[n], "e").loop).toBe(["idle", "walk", "run", "crawl"].includes(n));
    for (const n of ["idle", "walk", "run", "crawl"] as const) for (const t of generateAnimation(n, P[n], "s").tracks) { const f = t.keys[0], l = t.keys[t.keys.length - 1]; expect(l.rot).toBeCloseTo(f.rot, 9); expect(l.pos[0]).toBeCloseTo(f.pos[0], 9); expect(l.pos[1]).toBeCloseTo(f.pos[1], 9); }
    const w = generateAnimation("walk", P.walk, "e"); const a = sampleAnimation(w, 0), b = sampleAnimation(w, w.duration);
    for (const n of PART_NAMES) expect(b[n].rot).toBeCloseTo(a[n].rot, 9);
  });
  it("runs faster than it walks, and ties dodge to the dodge stats", () => {
    expect(P.run.cycle).toBeLessThan(P.walk.cycle); expect(presetParams(scout()).run.cycle).toBeLessThan(P.run.cycle);
    expect(generateAnimation("dodge", P.dodge, "e").duration).toBe(ranger().dodge.time);
  });
  it("swings the legs in opposition", () => {
    const w = generateAnimation("walk", P.walk, "e"), s = sampleAnimation(w, w.duration / 4);
    expect(s.leg_a_up.rot * s.leg_b_up.rot).toBeLessThan(0); expect(Math.abs(s.leg_a_up.rot)).toBeGreaterThan(0.1);
  });
  it("mirrored directions share the same keys and the back view flips the arm swing", () => {
    expect(generateAnimation("walk", P.walk, "w").tracks).toEqual(generateAnimation("walk", P.walk, "e").tracks);
    const f = sampleAnimation(generateAnimation("walk", P.walk, "s"), P.walk.cycle / 4), b = sampleAnimation(generateAnimation("walk", P.walk, "n"), P.walk.cycle / 4);
    expect(f.arm_free_up.rot * b.arm_free_up.rot).toBeLessThan(0); expect(f.leg_a_up.rot).toBeCloseTo(b.leg_a_up.rot, 9);
  });
  it("seen from the front the legs lift instead of swinging sideways, and the dodge does not cartwheel", () => {
    const w = generateAnimation("walk", P.walk, "s"); let rot = 0, lift = 0;
    for (let k = 0; k < 16; k++) { const s = sampleAnimation(w, (w.duration * k) / 16); rot = Math.max(rot, Math.abs(s.leg_a_up.rot), Math.abs(s.leg_b_up.rot)); lift = Math.min(lift, s.leg_a_up.pos[1], s.leg_b_up.pos[1]); }
    expect(rot).toBeLessThan(1e-9); expect(lift).toBeLessThan(-1);
    const d = generateAnimation("dodge", P.dodge, "n"); for (let k = 0; k <= 10; k++) expect(Math.abs(sampleAnimation(d, (d.duration * k) / 10).torso.rot)).toBeLessThan(1e-9);
  });
  it("diagonal views swing less than side views, and the dodge starts upright", () => {
    const peak = (dir: any) => { const w = generateAnimation("walk", P.walk, dir); return Math.abs(sampleAnimation(w, w.duration / 4).leg_a_up.rot); };
    expect(peak("se")).toBeLessThan(peak("e")); expect(peak("se")).toBeGreaterThan(0.1);
    const d = generateAnimation("dodge", P.dodge, "e"); expect(sampleAnimation(d, 0).torso.rot).toBeCloseTo(0, 9); expect(Math.abs(sampleAnimation(d, d.duration / 2).torso.rot)).toBeGreaterThan(1);
  });
  it("two-bone reach puts the end of the arm on the target, or as near as it can get", () => {
    const l1 = 10, l2 = 8, sh: [number, number] = [3, 4];
    for (let a = 0; a < 360; a += 45) for (const parent of [0, 0.7]) for (const dist of [6, 12, 17]) {
      const t: [number, number] = [sh[0] + Math.cos((a * Math.PI) / 180) * dist, sh[1] + Math.sin((a * Math.PI) / 180) * dist];
      const r = twoBoneReach(l1, l2, sh, t, parent), a1 = r.up + parent + Math.PI / 2, a2 = a1 + r.lo;
      const end = [sh[0] + Math.cos(a1) * l1 + Math.cos(a2) * l2, sh[1] + Math.sin(a1) * l1 + Math.sin(a2) * l2];
      expect(Math.hypot(end[0] - t[0], end[1] - t[1]), `${a} ${dist}`).toBeLessThan(1e-6);
    }
    const far = twoBoneReach(l1, l2, sh, [sh[0] + 100, sh[1]], 0), b1 = far.up + Math.PI / 2, b2 = b1 + far.lo;
    expect(Math.hypot(Math.cos(b1) * l1 + Math.cos(b2) * l2, Math.sin(b1) * l1 + Math.sin(b2) * l2)).toBeGreaterThan(l1 + l2 - 0.1);
  });
  it("one-shot animations clamp at the end, and death ends lying down", () => {
    const d = generateAnimation("death", P.death, "e"), s = sampleAnimation(d, d.duration * 5);
    expect(s.torso.rot).toBeCloseTo(sampleAnimation(d, d.duration).torso.rot, 9); expect(Math.abs(s.torso.rot)).toBeGreaterThan(1.2);
    const at = generateAnimation("attack_melee", P.attack_melee, "e");
    expect(sampleAnimation(at, at.duration * 0.3).arm_weapon_up.rot * sampleAnimation(at, at.duration * 0.6).arm_weapon_up.rot).toBeLessThan(0);
  });
});

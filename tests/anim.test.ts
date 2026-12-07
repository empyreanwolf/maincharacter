import { describe, expect, it } from "vitest";
import { ANIM_NAMES, DIRS, PART_NAMES } from "../src/cutout.js";
import { generateAnimation, presetParams, sampleAnimation } from "../src/anim.js";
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
  it("one-shot animations clamp at the end, and death ends lying down", () => {
    const d = generateAnimation("death", P.death, "e"), s = sampleAnimation(d, d.duration * 5);
    expect(s.torso.rot).toBeCloseTo(sampleAnimation(d, d.duration).torso.rot, 9); expect(Math.abs(s.torso.rot)).toBeGreaterThan(1.2);
    const at = generateAnimation("attack_melee", P.attack_melee, "e");
    expect(sampleAnimation(at, at.duration * 0.3).arm_weapon_up.rot * sampleAnimation(at, at.duration * 0.6).arm_weapon_up.rot).toBeLessThan(0);
  });
});

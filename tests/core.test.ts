import { describe, expect, it } from "vitest";
import Ajv from "ajv/dist/2020.js";
import schema from "../schema/character.schema.json" with { type: "json" };
import { allPresets, derive, gunPose, ranger, rigCheck, scout, validate } from "../src/index.js";

describe("characters", () => {
  it("presets are valid in code and in the JSON schema", () => {
    const ajv = new Ajv({ allErrors: true, strict: false }); const ok = ajv.compile(schema);
    for (const c of allPresets()) { expect(validate(c), c.id).toEqual([]); expect(ok(c), JSON.stringify(ok.errors)).toBe(true); }
  });
  it("catches bad data", () => {
    const c: any = ranger(); c.movement.run = 100; c.hitbox.radius = 0; c.default_gun = "bazooka"; c.guns.push({ ...c.guns[0] }); c.rig.shoulder = [1];
    const e = validate(c).join("\n");
    for (const w of ["run must be at least walk", "hitbox/radius", "default_gun", "listed twice", "shoulder"]) expect(e).toContain(w);
    expect(validate({})).not.toEqual([]); expect(validate(null)).toEqual(["not an object"]);
  });
  it("rig check passes the presets and sweeps every angle", () => {
    for (const c of allPresets()) { const r = rigCheck(c); expect(r.ok, JSON.stringify(r.issues)).toBe(true); expect(Object.keys(r.reach)).toHaveLength(c.guns.length); }
  });
  it("rig check flags a gun grip outside the sprite and a shoulder outside the body", () => {
    const c = ranger(); c.guns[0].grip = [40, 5]; c.guns[1].muzzle = [5, 18]; c.rig.shoulder = [90, 0];
    const r = rigCheck(c); const m = r.issues.map((i) => i.msg).join("\n");
    expect(r.ok).toBe(false); expect(m).toContain("outside the 32 x 32"); expect(m).toContain("muzzle must be in front"); expect(m).toContain("outside the body sprite");
  });
  it("gun pose: hand orbits the shoulder, the gun flips to the left, and aiming right puts the muzzle ahead", () => {
    const c = ranger(), g = c.guns[0];
    const r = gunPose(c, g, 0), l = gunPose(c, g, Math.PI);
    expect(r.hand[0]).toBeCloseTo(12); expect(r.hand[1]).toBeCloseTo(3); expect(r.flip).toBe(false);
    expect(l.hand[0]).toBeCloseTo(-12); expect(l.flip).toBe(true);
    expect(r.muzzle[0]).toBeGreaterThan(r.hand[0]); expect(l.muzzle[0]).toBeLessThan(l.hand[0]);
    for (let d = 0; d < 360; d += 15) { const p = gunPose(c, g, (d * Math.PI) / 180); expect(Math.hypot(p.hand[0] - c.rig.shoulder[0], p.hand[1] - c.rig.shoulder[1])).toBeCloseTo(c.rig.arm); }
  });
  it("derived numbers", () => {
    const d = derive(ranger()); expect(d.dodge_distance).toBe(90); expect(d.seconds_to_cross_1000px.walk).toBeCloseTo(7.14, 1);
    expect(derive(scout()).seconds_to_cross_1000px.run).toBeLessThan(d.seconds_to_cross_1000px.run);
  });
});

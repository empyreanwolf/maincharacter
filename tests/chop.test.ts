import { describe, expect, it } from "vitest";
import { PART_NAMES, type Part } from "../src/cutout.js";
import { autoChop } from "../src/chop.js";
import { figure } from "./helpers.js";

const by = (ps: Part[]) => Object.fromEntries(ps.map((p) => [p.name, p])) as Record<string, Part>;
const inside = (p: Part, q: Part, tol: number) => p.pivot[0] >= q.rect.x - tol && p.pivot[0] <= q.rect.x + q.rect.w + tol && p.pivot[1] >= q.rect.y - tol && p.pivot[1] <= q.rect.y + q.rect.h + tol;

describe("auto-chop", () => {
  it("returns every body part once, inside the figure", () => {
    const { parts } = autoChop(figure(), "front");
    expect(parts.map((p) => p.name).sort()).toEqual([...PART_NAMES].sort());
    for (const p of parts) { expect(p.rect.x).toBeGreaterThanOrEqual(16); expect(p.rect.y).toBeGreaterThanOrEqual(4); expect(p.rect.x + p.rect.w).toBeLessThanOrEqual(48); expect(p.rect.y + p.rect.h).toBeLessThanOrEqual(60); expect(p.rect.w).toBeGreaterThan(0); expect(p.rect.h).toBeGreaterThan(0); }
  });
  it("puts the head above the torso and the torso above the legs, with the right parents", () => {
    const m = by(autoChop(figure(), "front").parts);
    expect(m.head.rect.y + m.head.rect.h).toBeLessThanOrEqual(m.torso.rect.y + 1); expect(m.torso.rect.y + m.torso.rect.h).toBeLessThanOrEqual(m.leg_a_up.rect.y + 1);
    expect(m.torso.parent).toBeNull(); expect(m.head.parent).toBe("torso"); expect(m.leg_a_up.parent).toBe("torso"); expect(m.leg_a_lo.parent).toBe("leg_a_up"); expect(m.arm_weapon_lo.parent).toBe("arm_weapon_up");
  });
  it("every pivot sits on its parent", () => {
    for (const v of ["front", "side", "front_diag", "back_diag", "back"] as const) {
      const m = by(autoChop(figure(), v).parts);
      for (const p of Object.values(m)) if (p.parent) expect(inside(p, m[p.parent], 2), `${v} ${p.name}`).toBe(true);
    }
  });
  it("covers the arms in the front view", () => {
    const m = by(autoChop(figure(), "front").parts);
    expect(m.arm_free_up.rect.x + m.arm_free_up.rect.w).toBeLessThanOrEqual(m.torso.rect.x + 1); expect(m.arm_weapon_up.rect.x).toBeGreaterThanOrEqual(m.torso.rect.x + m.torso.rect.w - 1);
  });
  it("keeps every visible pixel in some part, in every view", () => {
    const img = figure();
    for (const v of ["front", "side", "front_diag", "back_diag", "back"] as const) {
      const { parts } = autoChop(img, v); let lost = 0;
      for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) if (img.data[(y * img.w + x) * 4 + 3] >= 10 && !parts.some((p) => x >= p.rect.x && x < p.rect.x + p.rect.w && y >= p.rect.y && y < p.rect.y + p.rect.h)) lost++;
      expect(lost, v).toBe(0);
    }
  });
  it("in a side view the two legs and the arms are not copies of the torso", () => {
    const m = by(autoChop(figure(), "side").parts);
    expect(m.leg_a_up.rect).not.toEqual(m.leg_b_up.rect); expect(m.arm_weapon_up.rect.w).toBeLessThan(m.torso.rect.w); expect(m.arm_weapon_up.rect).toEqual(m.arm_free_up.rect);
  });
  it("moves with the figure", () => {
    const a = by(autoChop(figure(), "front").parts), b = by(autoChop(figure(10, 5), "front").parts);
    for (const n of PART_NAMES) { expect(b[n].rect.x - a[n].rect.x).toBe(10); expect(b[n].rect.y - a[n].rect.y).toBe(5); expect(b[n].pivot[0] - a[n].pivot[0]).toBe(10); }
  });
  it("warns about a part with almost no pixels", () => {
    const img = figure(0, 0, false); for (const x of [10, 55]) img.data.set([200, 80, 60, 255], (20 * img.w + x) * 4); // two stray pixels widen the box, leaving the arm boxes empty
    const { warnings } = autoChop(img, "front");
    expect(warnings.join("\n")).toContain("arm_free_up"); expect(warnings.join("\n")).toContain("arm_weapon_lo");
  });
  it("refuses an empty or tiny image with a clear error", () => {
    expect(() => autoChop({ w: 32, h: 32, data: new Uint8Array(32 * 32 * 4) }, "front")).toThrow("image has no visible pixels");
    expect(() => autoChop({ w: 1, h: 1, data: new Uint8Array([9, 9, 9, 255]) }, "front")).toThrow("figure is too small to chop (needs at least 12 px tall)");
    const faint = new Uint8Array(32 * 32 * 4); faint[3] = 5; expect(() => autoChop({ w: 32, h: 32, data: faint }, "front")).toThrow("no visible pixels");
  });
});

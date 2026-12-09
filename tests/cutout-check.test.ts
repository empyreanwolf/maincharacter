import { describe, expect, it } from "vitest";
import { VIEWS, type Cutout, type View } from "../src/cutout.js";
import { autoChop } from "../src/chop.js";
import { checkCutout } from "../src/cutout-check.js";
import { ranger } from "../src/index.js";
import { figure } from "./helpers.js";

const cutFrom = (views: View[]): Cutout => ({ schema: 1, character: "ranger", params: {}, views: Object.fromEntries(views.map((v) => [v, { image: `${v}.png`, parts: autoChop(figure(), v).parts }])) });

describe("cutout checks", () => {
  it("passes a chopped figure with all five views", () => {
    const r = checkCutout(cutFrom(VIEWS), ranger()); expect(r.issues.filter((i) => i.level === "error")).toEqual([]); expect(r.ok).toBe(true);
  });
  it("flags a joint that is far from its parent and names the part", () => {
    const c = cutFrom(VIEWS); c.views.front!.parts.find((p) => p.name === "leg_a_up")!.pivot = [60, 60];
    const r = checkCutout(c, ranger()); expect(r.ok).toBe(false);
    expect(r.issues.some((i) => i.level === "error" && i.msg.includes("gap at joint") && i.msg.includes("leg_a_up"))).toBe(true);
  });
  it("warns about every direction that uses a stand-in view, but does not fail", () => {
    const r = checkCutout(cutFrom(["side"]), ranger()); expect(r.ok).toBe(true);
    const w = r.issues.filter((i) => i.msg.includes("missing view")); expect(w.map((i) => i.dir).sort()).toEqual(["n", "ne", "nw", "s", "se", "sw"]); expect(w.every((i) => i.level === "warn")).toBe(true);
  });
  it("flags a weapon arm too short to reach the hand position", () => {
    const c = cutFrom(VIEWS); for (const n of ["arm_weapon_up", "arm_weapon_lo"]) { const p = c.views.side!.parts.find((q) => q.name === n)!; p.rect = { ...p.rect, h: 1 }; }
    const r = checkCutout(c, ranger()); expect(r.ok).toBe(false); expect(r.issues.some((i) => i.dir === "e" && i.msg.includes("weapon arm cannot reach"))).toBe(true);
  });
  it("measures the weapon arm in game units, not picture pixels", () => {
    const c = cutFrom(VIEWS); for (const v of VIEWS) c.views[v]!.size = [640, 640];
    const r = checkCutout(c, ranger()); expect(r.ok).toBe(false); expect(r.issues.some((i) => i.msg.includes("weapon arm cannot reach"))).toBe(true);
    const ok = cutFrom(VIEWS); for (const v of VIEWS) ok.views[v]!.size = [80, 80]; expect(checkCutout(ok, ranger()).ok).toBe(true);
  });
  it("reports a cutout with no views as an error, not a crash", () => {
    const r = checkCutout(cutFrom([]), ranger()); expect(r.ok).toBe(false); expect(r.issues[0].msg).toContain("no views");
  });
});

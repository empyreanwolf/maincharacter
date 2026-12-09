import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DIRS, VIEWS, nearestView, validateCutout, viewOf, type Cutout } from "../src/cutout.js";
import { CutoutStore } from "../server/cutout-store.js";

const cut = (views: string[]): Cutout => ({ schema: 1, character: "ranger", views: Object.fromEntries(views.map((v) => [v, { image: `${v}.png`, parts: [] }])), params: {} });

describe("cutout directions", () => {
  it("maps all 8 directions onto 5 views, mirroring the west side", () => {
    expect(DIRS).toHaveLength(8); expect(VIEWS).toHaveLength(5);
    expect(viewOf("e")).toEqual({ view: "side", mirror: false }); expect(viewOf("w")).toEqual({ view: "side", mirror: true });
    expect(viewOf("sw")).toEqual({ view: "front_diag", mirror: true }); expect(viewOf("nw")).toEqual({ view: "back_diag", mirror: true });
    expect(viewOf("s")).toEqual({ view: "front", mirror: false }); expect(viewOf("n")).toEqual({ view: "back", mirror: false });
    for (const d of DIRS) expect(VIEWS).toContain(viewOf(d).view);
  });
  it("falls back to the nearest imported view and says so", () => {
    const c = cut(["side", "front"]);
    expect(nearestView(c, "ne")).toEqual({ view: "side", mirror: false, fallback: true });
    expect(nearestView(c, "nw")).toEqual({ view: "side", mirror: true, fallback: true });
    expect(nearestView(c, "e")).toEqual({ view: "side", mirror: false, fallback: false });
    expect(() => nearestView(cut([]), "e")).toThrow("no views");
  });
});

describe("cutout store", () => {
  it("round-trips a cutout and a view PNG", () => {
    const s = new CutoutStore(mkdtempSync(join(tmpdir(), "cut-")));
    expect(s.get("ranger")).toBeNull();
    s.save(cut(["side"])); expect(s.get("ranger")?.views.side?.image).toBe("side.png");
    s.putView("ranger", "side", Buffer.from([1, 2, 3])); expect([...s.getView("ranger", "side")!]).toEqual([1, 2, 3]);
    expect(s.getView("ranger", "front")).toBeNull(); expect(s.list()).toEqual(["ranger"]);
  });
  it("rejects ids and views that could leave the folder", () => {
    const dir = mkdtempSync(join(tmpdir(), "cut-")); const s = new CutoutStore(dir);
    expect(() => s.get("../x")).toThrow("invalid id"); expect(() => s.putView("a", "../x" as any, Buffer.from([1]))).toThrow("invalid view");
    expect(() => s.save({ ...cut([]), character: "../evil" })).toThrow("invalid id");
    expect(existsSync(join(dir, "..", "x"))).toBe(false);
  });
});

describe("cutout validation", () => {
  const part = (o: any = {}) => ({ name: "head", rect: { x: 1, y: 2, w: 3, h: 4 }, pivot: [2, 3], parent: null, z: 1, ...o });
  const make = (parts: any[], params: any = {}): any => ({ schema: 1, character: "ranger", params, views: { front: { image: "front.png", parts } } });
  it("accepts a sane cutout", () => { expect(validateCutout(make([part()]))).toEqual([]); });
  it("rejects part names that are not body parts (they become file names), repeats and bad parents", () => {
    expect(validateCutout(make([part({ name: "../../x" })])).join()).toContain("is not a body part");
    expect(validateCutout(make([part(), part()])).join()).toContain("listed twice");
    expect(validateCutout(make([part({ parent: "../y" })])).join()).toContain("parent");
  });
  it("rejects bad boxes, pivots, animation numbers and unknown views", () => {
    for (const r of [{ x: 1.5, y: 0, w: 3, h: 3 }, { x: 0, y: 0, w: 0, h: 3 }, { x: -1, y: 0, w: 3, h: 3 }, { x: NaN, y: 0, w: 3, h: 3 }]) expect(validateCutout(make([part({ rect: r })])).join(), JSON.stringify(r)).toContain("rect");
    expect(validateCutout(make([part({ pivot: [1] })])).join()).toContain("pivot");
    expect(validateCutout(make([part()], { walk: { cycle: 0, swing: 1, bob: 1, lean: 0 } })).join()).toContain("cycle");
    expect(validateCutout(make([part()], { walk: { cycle: 1, swing: "x", bob: 1, lean: 0 } })).join()).toContain("swing");
    expect(validateCutout(make([part()], { moonwalk: { cycle: 1, swing: 1, bob: 1, lean: 0 } })).join()).toContain("moonwalk");
    expect(validateCutout({ ...make([part()]), views: { top: { image: "x", parts: [] } } }).join()).toContain("not a view");
    expect(validateCutout(null)).toEqual(["not an object"]);
  });
});

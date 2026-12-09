/** Cutout animation data: one character drawn as separate body parts, in 5 views (the other 3 directions are mirrors). */
import type { Vec } from "./types.js";

export type View = "side" | "front_diag" | "front" | "back_diag" | "back";
export type Dir = "e" | "se" | "s" | "sw" | "w" | "nw" | "n" | "ne";
/** Front to back; the order used to find the nearest view when one is missing. */
export const VIEWS: View[] = ["front", "front_diag", "side", "back_diag", "back"];
export const DIRS: Dir[] = ["e", "se", "s", "sw", "w", "nw", "n", "ne"];
const MAP: Record<Dir, { view: View; mirror: boolean }> = {
  e: { view: "side", mirror: false }, w: { view: "side", mirror: true },
  se: { view: "front_diag", mirror: false }, sw: { view: "front_diag", mirror: true },
  s: { view: "front", mirror: false }, n: { view: "back", mirror: false },
  ne: { view: "back_diag", mirror: false }, nw: { view: "back_diag", mirror: true },
};
export const viewOf = (d: Dir): { view: View; mirror: boolean } => ({ ...MAP[d] });

export type PartName = "head" | "torso" | "arm_free_up" | "arm_free_lo" | "arm_weapon_up" | "arm_weapon_lo" | "leg_a_up" | "leg_a_lo" | "leg_b_up" | "leg_b_lo";
export const PART_NAMES: PartName[] = ["head", "torso", "arm_free_up", "arm_free_lo", "arm_weapon_up", "arm_weapon_lo", "leg_a_up", "leg_a_lo", "leg_b_up", "leg_b_lo"];
export type AnimName = "idle" | "walk" | "run" | "crawl" | "dodge" | "hurt" | "death" | "attack_melee";
export const ANIM_NAMES: AnimName[] = ["idle", "walk", "run", "crawl", "dodge", "hurt", "death", "attack_melee"];
/** cycle in seconds, swing and lean in radians, bob in px. */
export interface AnimParams { cycle: number; swing: number; bob: number; lean: number }

export interface Part { name: PartName; rect: { x: number; y: number; w: number; h: number }; pivot: Vec; parent: PartName | null; z: number }
export interface CutoutView { image: string; parts: Part[]; size?: Vec }  // size = the picture's width and height in px
export interface Cutout { schema: 1; character: string; views: Partial<Record<View, CutoutView>>; params: Partial<Record<AnimName, AnimParams>> }

/** The view to draw for a direction. If that view was not imported, the closest imported one (towards the front on a tie), with fallback: true. */
export function nearestView(c: Cutout, d: Dir): { view: View; mirror: boolean; fallback: boolean } {
  const { view, mirror } = MAP[d];
  const have = VIEWS.filter((v) => c.views[v]);
  if (!have.length) throw new Error("cutout has no views");
  if (c.views[view]) return { view, mirror, fallback: false };
  const i = VIEWS.indexOf(view);
  const best = have.reduce((a, b) => (Math.abs(VIEWS.indexOf(b) - i) < Math.abs(VIEWS.indexOf(a) - i) ? b : a));
  return { view: best, mirror, fallback: true };
}

const isInt = (n: unknown, lo: number, hi: number) => Number.isInteger(n) && (n as number) >= lo && (n as number) <= hi;
const isNum = (n: unknown) => typeof n === "number" && Number.isFinite(n);
/** Returns error strings; empty means valid. Part names become file names on export, so only the 10 known names are allowed. */
export function validateCutout(c: unknown): string[] {
  const e: string[] = []; const x = c as Cutout;
  if (!x || typeof x !== "object") return ["not an object"];
  if (x.schema !== 1) e.push("/schema must be 1");
  if (typeof x.character !== "string") e.push("/character is required");
  if (!x.views || typeof x.views !== "object") e.push("/views missing");
  else for (const [v, view] of Object.entries(x.views)) {
    if (!VIEWS.includes(v as View)) { e.push(`/views/${v} is not a view`); continue; }
    if (!Array.isArray(view?.parts)) { e.push(`/views/${v}/parts must be a list`); continue; }
    if (view.size !== undefined && !(Array.isArray(view.size) && view.size.length === 2 && view.size.every((n) => isInt(n, 1, 16384)))) e.push(`/views/${v}/size must be [width, height]`);
    const seen = new Set<string>();
    view.parts.forEach((p, i) => {
      const at = `/views/${v}/parts/${i}`;
      if (!PART_NAMES.includes(p?.name)) e.push(`${at}/name "${p?.name}" is not a body part`); else if (seen.has(p.name)) e.push(`${at}/name "${p.name}" is listed twice`); else seen.add(p.name);
      if (p?.parent !== null && !PART_NAMES.includes(p?.parent as PartName)) e.push(`${at}/parent must be null or a body part`);
      const r = p?.rect; if (!(r && isInt(r.x, 0, 16384) && isInt(r.y, 0, 16384) && isInt(r.w, 1, 16384) && isInt(r.h, 1, 16384))) e.push(`${at}/rect must be whole numbers (x and y from 0, w and h from 1)`);
      if (!(Array.isArray(p?.pivot) && p.pivot.length === 2 && p.pivot.every(isNum))) e.push(`${at}/pivot must be [x, y]`);
      if (!isNum(p?.z)) e.push(`${at}/z must be a number`);
    });
  }
  for (const [n, p] of Object.entries(x.params ?? {})) {
    if (!ANIM_NAMES.includes(n as AnimName)) { e.push(`/params/${n} is not an animation`); continue; }
    if (!(isNum(p?.cycle) && p.cycle > 0 && p.cycle <= 60)) e.push(`/params/${n}/cycle must be a number above 0`);
    for (const k of ["swing", "bob", "lean"] as const) if (!isNum(p?.[k])) e.push(`/params/${n}/${k} must be a number`);
  }
  return e;
}

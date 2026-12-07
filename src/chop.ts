/** Auto-chop: splits one sprite into the 10 cutout parts by body proportions. A first guess for the editor, where the user drags any wrong joint. */
import type { Part, PartName, View } from "./cutout.js";
import type { Rgba } from "./sprites.js";

const MIN_ALPHA = 10;
type R = { x: number; y: number; w: number; h: number };
const Z: Record<PartName, number> = { arm_free_up: 1, arm_free_lo: 1, leg_b_up: 2, leg_b_lo: 2, leg_a_up: 3, leg_a_lo: 3, torso: 4, head: 5, arm_weapon_up: 6, arm_weapon_lo: 6 };

export function autoChop(img: Rgba, view: View): { parts: Part[]; warnings: string[] } {
  const { w, h, data } = img;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (data[(y * w + x) * 4 + 3] >= MIN_ALPHA) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < 0) throw new Error("image has no visible pixels");
  const bx = x0, by = y0, bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  if (bh < 12) throw new Error("figure is too small to chop (needs at least 12 px tall)");

  const yHead = by + Math.floor(bh * 0.18), yTorso = by + Math.round(bh * 0.57), yEnd = by + bh;
  const bandL = bx + Math.round(bw * 0.25), bandR = bx + Math.round(bw * 0.75), bandM = Math.round((bandL + bandR) / 2);
  const split = (r: R): [R, R] => { const hh = Math.max(1, Math.round(r.h / 2)); return [{ ...r, h: hh }, { ...r, y: r.y + hh, h: Math.max(1, r.h - hh) }]; };
  const sideBySide = view === "front" || view === "back";
  // from behind the character's right arm is on the viewer's left
  const weaponRight = view !== "back";
  // Front and back: arms hang out at the sides. Other views: the limbs overlap the body, so head and torso take the full width (no pixel is lost)
  // and the arms are a slice down the middle of the torso, drawn on top; the user drags the corners to fit.
  const wide = sideBySide ? { x: bandL, w: bandR - bandL } : { x: bx, w: bw };
  const rects: Record<string, R> = {
    head: { x: wide.x, y: by, w: wide.w, h: yHead - by },
    torso: { x: wide.x, y: yHead, w: wide.w, h: yTorso - yHead },
  };
  const slice: R = { x: bx + Math.round(bw * 0.3), y: yHead, w: Math.max(1, Math.round(bw * 0.4)), h: yTorso - yHead };
  const armL: R = sideBySide ? { x: bx, y: yHead, w: bandL - bx, h: yTorso - yHead } : slice;
  const armR: R = sideBySide ? { x: bandR, y: yHead, w: bx + bw - bandR, h: yTorso - yHead } : slice;
  const [wArm, fArm] = weaponRight ? [armR, armL] : [armL, armR];
  const half = Math.round(bw / 2), legL: R = sideBySide ? { x: bandL, y: yTorso, w: bandM - bandL, h: yEnd - yTorso } : { x: bx, y: yTorso, w: half, h: yEnd - yTorso };
  const legR: R = sideBySide ? { x: bandM, y: yTorso, w: bandR - bandM, h: yEnd - yTorso } : { x: bx + half, y: yTorso, w: bw - half, h: yEnd - yTorso };
  [rects.arm_weapon_up, rects.arm_weapon_lo] = split(wArm); [rects.arm_free_up, rects.arm_free_lo] = split(fArm);
  [rects.leg_a_up, rects.leg_a_lo] = split(legL); [rects.leg_b_up, rects.leg_b_lo] = split(legR);

  const parentOf: Record<PartName, PartName | null> = { torso: null, head: "torso", arm_free_up: "torso", arm_free_lo: "arm_free_up", arm_weapon_up: "torso", arm_weapon_lo: "arm_weapon_up", leg_a_up: "torso", leg_a_lo: "leg_a_up", leg_b_up: "torso", leg_b_lo: "leg_b_up" };
  const topCentre = (r: R): [number, number] => [r.x + Math.floor(r.w / 2), r.y];
  const pivotOf = (n: PartName, r: R): [number, number] => {
    if (n === "torso") return [r.x + Math.floor(r.w / 2), r.y + Math.floor(r.h / 2)];
    if (n === "head") return [r.x + Math.floor(r.w / 2), r.y + r.h];
    if ((n === "arm_free_up" || n === "arm_weapon_up") && sideBySide) { const inner = (n === "arm_weapon_up") === weaponRight; return [inner ? r.x : r.x + r.w, r.y + 1]; }
    const [cx, cy] = topCentre(r); return [cx, n.endsWith("_up") ? cy + 1 : cy];
  };
  const opaque = (r: R) => { let n = 0; for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (data[(y * w + x) * 4 + 3] >= MIN_ALPHA) n++; return n; };

  const warnings: string[] = []; const parts: Part[] = [];
  for (const n of Object.keys(Z) as PartName[]) {
    const rect = rects[n]; if (opaque(rect) < 4) warnings.push(`${n} has almost no pixels in the ${view} view: check its box`);
    parts.push({ name: n, rect, pivot: pivotOf(n, rect), parent: parentOf[n], z: Z[n] });
  }
  return { parts, warnings };
}

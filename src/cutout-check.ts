/** Checks a cutout against its character: joints stay attached, every direction has a view, and the weapon arm can reach the hand position the rig asks for. */
import { DIRS, nearestView, type AnimName, type Cutout, type Dir, type Part } from "./cutout.js";
import { presetParams } from "./anim.js";
import type { Character } from "./types.js";

export interface CutoutIssue { level: "error" | "warn"; dir?: Dir; anim?: AnimName; msg: string }
const GAP = 3;
/** Animations in which the character holds a weapon. Death and hurt are excluded: the weapon hand is not held to the rig there. */
const HELD: AnimName[] = ["idle", "walk", "run", "crawl", "dodge", "attack_melee"];

const distToRect = (p: [number, number], r: Part["rect"]) => Math.hypot(Math.max(r.x - p[0], 0, p[0] - (r.x + r.w)), Math.max(r.y - p[1], 0, p[1] - (r.y + r.h)));

export function checkCutout(cut: Cutout, c: Character): { ok: boolean; issues: CutoutIssue[] } {
  const issues: CutoutIssue[] = [];
  if (!Object.keys(cut.views).length) return { ok: false, issues: [{ level: "error", msg: "cutout has no views: import at least one" }] };
  // Joints are rigid, so a joint that is attached at rest stays attached in every pose; one check per view covers every animation.
  for (const [v, view] of Object.entries(cut.views)) {
    const by = new Map(view!.parts.map((p) => [p.name, p]));
    for (const p of view!.parts) {
      const parent = p.parent && by.get(p.parent); if (!parent) continue;
      const d = distToRect(p.pivot, parent.rect); if (d > GAP) issues.push({ level: "error", msg: `gap at joint ${p.name} in the ${v} view: its pivot is ${d.toFixed(0)} px from ${p.parent}` });
    }
  }
  // The game moves the weapon arm to the rig's hand point (two-bone reach), while the body bobs by up to `bob` px.
  const params = { ...presetParams(c), ...cut.params }; const bob = Math.max(...HELD.map((a) => params[a]?.bob ?? 0)), anim = HELD.find((a) => (params[a]?.bob ?? 0) === bob);
  for (const d of DIRS) {
    const { view, fallback } = nearestView(cut, d);
    if (fallback) issues.push({ level: "warn", dir: d, msg: `missing view for ${d}: using the ${view} view as a stand-in` });
    const parts = cut.views[view]!.parts, up = parts.find((p) => p.name === "arm_weapon_up"), lo = parts.find((p) => p.name === "arm_weapon_lo"); if (!up || !lo) continue;
    // arm boxes are in picture pixels; the rig is in game units: bring the rig into picture pixels
    const k = (cut.views[view]!.size?.[1] ?? c.sprites.size) / c.sprites.size, need = [(c.rig.arm - bob) * k, (c.rig.arm + bob) * k];
    const l1 = up.rect.h, l2 = lo.rect.h, min = Math.abs(l1 - l2), max = l1 + l2;
    if (need[0] < min - 0.5 || need[1] > max + 0.5) {
      issues.push({ level: "error", dir: d, anim, msg: `weapon arm cannot reach the hand position in the ${view} view: arm ${l1}+${l2} px reaches ${min}..${max}, the rig needs ${need[0].toFixed(1)}..${need[1].toFixed(1)}` });
    }
  }
  return { ok: !issues.some((i) => i.level === "error"), issues };
}

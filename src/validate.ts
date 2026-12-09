import type { Character } from "./types.js";

const num = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;
const vec = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === "number" && Number.isFinite(x));

/** Returns error strings; empty means valid. */
export function validate(x: unknown): string[] {
  const e: string[] = []; const c = x as Character;
  if (!c || typeof c !== "object") return ["not an object"];
  if (c.schema !== 1) e.push("/schema must be 1");
  if (typeof c.id !== "string" || !/^[a-z][a-z0-9_]*$/.test(c.id)) e.push("/id must be lowercase letters, digits and _, starting with a letter");
  if (typeof c.name !== "string" || !c.name.trim()) e.push("/name is required");
  const g = (path: string, o: any, spec: Record<string, [number, number]>) => {
    if (!o || typeof o !== "object") { e.push(`${path} missing`); return; }
    for (const [k, [lo, hi]] of Object.entries(spec)) if (!num(o[k], lo, hi)) e.push(`${path}/${k} must be a number from ${lo} to ${hi}`);
  };
  g("/sprites", c.sprites, { size: [16, 256] });
  if (typeof c.sprites?.dir !== "string" || !c.sprites.dir) e.push("/sprites/dir is required");
  g("/movement", c.movement, { walk: [20, 800], run: [20, 1200], crawl: [10, 400], accel: [100, 20000], brake: [100, 20000] });
  if (num(c.movement?.walk, 0, 1e9) && num(c.movement?.run, 0, 1e9) && c.movement.run < c.movement.walk) e.push("/movement/run must be at least walk");
  if (num(c.movement?.crawl, 0, 1e9) && num(c.movement?.walk, 0, 1e9) && c.movement.crawl > c.movement.walk) e.push("/movement/crawl must be at most walk");
  g("/health", c.health, { half_hearts: [1, 40] });
  g("/dodge", c.dodge, { charges: [0, 6], recharge: [0.2, 30], speed: [100, 2000], time: [0.03, 1], invincible: [0, 2] });
  g("/hitbox", c.hitbox, { radius: [2, 64] });
  g("/rig", c.rig, { arm: [0, 64] });
  if (!vec(c.rig?.shoulder)) e.push("/rig/shoulder must be [x, y]");
  g("/noise", c.noise, { walk: [0, 3000], run: [0, 3000], crawl: [0, 3000] });
  g("/pickup", c.pickup, { magnet_range: [0, 600], collect_range: [4, 200], magnet_speed: [10, 2000] });
  if (!Array.isArray(c.guns) || c.guns.length === 0) e.push("/guns needs at least one gun");
  else {
    const seen = new Set<string>();
    c.guns.forEach((gm, i) => {
      if (typeof gm?.id !== "string" || !/^[a-z][a-z0-9_]*$/.test(gm.id)) e.push(`/guns/${i}/id invalid`);
      else if (seen.has(gm.id)) e.push(`/guns/${i}/id "${gm.id}" is listed twice`); else seen.add(gm.id);
      if (!vec(gm?.grip)) e.push(`/guns/${i}/grip must be [x, y]`);
      if (gm?.kind !== undefined && gm.kind !== "gun" && gm.kind !== "melee") e.push(`/guns/${i}/kind must be "gun" or "melee"`);
      if (gm?.kind === "melee") {
        if (!vec(gm.tip)) e.push(`/guns/${i}/tip must be [x, y]`);
        if (gm.arc !== undefined && !num(gm.arc, 10, 270)) e.push(`/guns/${i}/arc must be a number from 10 to 270`);
      } else if (!vec(gm?.muzzle)) e.push(`/guns/${i}/muzzle must be [x, y]`);
    });
    if (!c.guns.some((gm) => gm.id === c.default_gun)) e.push(`/default_gun "${c.default_gun}" is not in guns`);
  }
  return e;
}

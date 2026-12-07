import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { allPresets, validate, type Character } from "../src/index.js";

export interface Proposal { id: string; character: Character; note: string; created: number; baseline: Character | null }

export class Store {
  proposals = new Map<string, Proposal>();
  private n = 0;
  constructor(public dir: string) {
    mkdirSync(dir, { recursive: true });
    if (readdirSync(dir).filter((f) => f.endsWith(".json")).length === 0) for (const c of allPresets()) this.save(c);
  }
  private path(id: string) { return join(this.dir, `${id}.json`); }
  list(): Character[] { return readdirSync(this.dir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(join(this.dir, f), "utf8"))); }
  get(id: string): Character | null { return /^[a-z][a-z0-9_]*$/.test(id) && existsSync(this.path(id)) ? JSON.parse(readFileSync(this.path(id), "utf8")) : null; }
  save(c: Character) { const errs = validate(c); if (errs.length) throw new Error(errs.join("; ")); writeFileSync(this.path(c.id), JSON.stringify(c, null, 2) + "\n"); }
  remove(id: string) { if (this.get(id)) { rmSync(this.path(id)); return true; } return false; }
  propose(c: Character, note = ""): Proposal {
    const errs = validate(c); if (errs.length) throw new Error(errs.join("; "));
    const p: Proposal = { id: `p${++this.n}`, character: c, note, created: Date.now(), baseline: this.get(c.id) };
    this.proposals.set(p.id, p); return p;
  }
  accept(pid: string) { const p = this.proposals.get(pid); if (!p) return null; this.save(p.character); this.proposals.delete(pid); return p.character; }
  reject(pid: string) { return this.proposals.delete(pid); }
}

export function diff(a: unknown, b: unknown, path = ""): { path: string; from: unknown; to: unknown }[] {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  const obj = (v: unknown) => v && typeof v === "object" && !Array.isArray(v);
  if (obj(a) && obj(b)) {
    const out: { path: string; from: unknown; to: unknown }[] = [];
    for (const k of new Set([...Object.keys(a as object), ...Object.keys(b as object)])) out.push(...diff((a as any)[k], (b as any)[k], `${path}/${k}`));
    return out;
  }
  return [{ path: path || "/", from: a, to: b }];
}

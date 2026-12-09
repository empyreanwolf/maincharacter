import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { VIEWS, type Cutout, type View } from "../src/cutout.js";

export interface CutoutProposal { id: string; character: string; note: string; created: number; changes: string[]; cutout: Cutout }

const ID = /^[a-z][a-z0-9_]*$/;
const okId = (id: string) => { if (typeof id !== "string" || !ID.test(id)) throw new Error(`invalid id "${id}"`); return id; };
const okView = (v: string) => { if (!VIEWS.includes(v as View)) throw new Error(`invalid view "${v}"`); return v as View; };

/** Cutouts live in <dir>/<id>/cutout.json with the view images next to it as <view>.png. Ids and views are checked before any disk access. */
export class CutoutStore {
  /** Changes an MCP client proposes; nothing is saved until a person accepts them in the editor. */
  proposals = new Map<string, CutoutProposal>();
  private n = 0;
  nextProposalId() { return `c${++this.n}`; }
  constructor(public dir: string) { mkdirSync(dir, { recursive: true }); }
  private folder(id: string) { return join(this.dir, okId(id)); }
  list(): string[] { return readdirSync(this.dir).filter((d) => ID.test(d) && existsSync(join(this.dir, d, "cutout.json"))).sort(); }
  get(id: string): Cutout | null { const f = join(this.folder(id), "cutout.json"); return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null; }
  save(c: Cutout) { const d = this.folder(c.character); mkdirSync(d, { recursive: true }); writeFileSync(join(d, "cutout.json"), JSON.stringify(c, null, 2) + "\n"); }
  putView(id: string, view: View, png: Buffer): string { const v = okView(view), d = this.folder(id); mkdirSync(d, { recursive: true }); const f = join(d, `${v}.png`); writeFileSync(f, png); return `${v}.png`; }
  getView(id: string, view: View): Buffer | null { const f = join(this.folder(id), `${okView(view)}.png`); return existsSync(f) ? readFileSync(f) : null; }
}

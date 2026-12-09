import { ANIM_NAMES, DIRS, VIEWS, validateCutout, type AnimName, type Cutout, type Dir, type View } from "../src/cutout.js";
import { autoChop } from "../src/chop.js";
import { generateAnimation, presetParams } from "../src/anim.js";
import { checkCutout } from "../src/cutout-check.js";
import type { CutoutStore } from "./cutout-store.js";
import type { Store } from "./store.js";
import { normalizeView, type ViewGenerator } from "./viewgen.js";
import { decodePng, encodePng } from "./png.js";
import { exportCutout } from "../tools/export-cutout.js";
import { isAbsolute, join, normalize } from "node:path";

export interface CutoutDeps { store: CutoutStore; gen: ViewGenerator | null; exportDir?: string }
type Out = { status: number; json?: unknown; png?: Buffer };
const bad = (error: string, status = 400): Out => ({ status, json: { error } });
const ok = (json: unknown): Out => ({ status: 200, json });

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** A short list of what a cutout change touches, for the person who has to accept it. */
export function describeChanges(a: Cutout | null, b: Cutout): string[] {
  const out: string[] = [];
  for (const [v, view] of Object.entries(b.views)) {
    const was = a?.views[v as View]; if (!was) { out.push(`${v} view added`); continue; }
    const old = new Map(was.parts.map((p) => [p.name, p]));
    for (const p of view!.parts) { const o = old.get(p.name); if (!o) out.push(`${v}/${p.name} added`); else { if (!same(o.pivot, p.pivot)) out.push(`${v}/${p.name} pivot`); if (!same(o.rect, p.rect)) out.push(`${v}/${p.name} box`); if (o.z !== p.z || o.parent !== p.parent) out.push(`${v}/${p.name} order`); } old.delete(p.name); }
    for (const n of old.keys()) out.push(`${v}/${n} removed`);
  }
  for (const v of Object.keys(a?.views ?? {})) if (!b.views[v as View]) out.push(`${v} view removed`);
  for (const [n, p] of Object.entries(b.params ?? {})) if (!same(a?.params?.[n as AnimName], p)) out.push(`${n} numbers`);
  return out;
}

/** REST routes under /cutouts/:id. Returns null when the path is not one of them. Thrown errors become 400 in the caller. */
export async function handleCutout(d: CutoutDeps, chars: Store, url: URL, method: string, body: () => Promise<Buffer>): Promise<Out | null> {
  if (url.pathname === "/cutouts" && method === "GET") return ok(d.store.list());
  if (url.pathname === "/cutout-proposals" && method === "GET") return ok([...d.store.proposals.values()].map(({ cutout: _c, ...rest }) => rest));
  const pm = url.pathname.match(/^\/cutout-proposals\/(c\d+)\/(accept|reject)$/);
  if (pm && method === "POST") {
    const p = d.store.proposals.get(pm[1]); if (!p) return bad("no such proposal", 404);
    if (pm[2] === "accept") d.store.save(p.cutout); d.store.proposals.delete(pm[1]); return ok({ id: pm[1], [pm[2]]: true });
  }
  const m = url.pathname.match(/^\/cutouts\/([^/]+)(?:\/(views|chop|animation|check|generate-views|export|propose)(?:\/([^/]+))?)?$/); if (!m) return null;
  const [, id, sub, viewArg] = m; const q = url.searchParams;
  const view = (v: string | null | undefined): View => { if (!VIEWS.includes(v as View)) throw new Error(`invalid view "${v}": use one of ${VIEWS.join(", ")}`); return v as View; };
  if (!/^[a-z][a-z0-9_]*$/.test(id)) return bad(`invalid id "${id}"`);
  const character = chars.get(id); if (!character) return bad(`no such character "${id}"`, 404);
  const cut = d.store.get(id) ?? { schema: 1, character: id, views: {}, params: {} } as Cutout;
  const withView = (v: View, parts = cut.views[v]?.parts ?? [], size = cut.views[v]?.size) => { cut.views[v] = { image: `${v}.png`, parts, ...(size ? { size } : {}) }; d.store.save(cut); };

  if (!sub) {
    if (method === "GET") return d.store.get(id) ? ok(cut) : bad("no cutout yet", 404);
    if (method === "PUT") {
      const b = JSON.parse((await body()).toString("utf8")) as Cutout;
      const errs = validateCutout(b); if (errs.length) return bad(errs.join("; "));
      if (b.character !== id) return bad(`body must be a cutout for "${id}"`);
      d.store.save(b); return ok(b);
    }
  }
  if (sub === "views" && method === "PUT") { const v = view(viewArg), buf = await body(), im = decodePng(buf); d.store.putView(id, v, buf); withView(v, undefined, [im.w, im.h]); return ok({ view: v }); }
  if (sub === "views" && method === "GET") { const png = d.store.getView(id, view(viewArg)); return png ? { status: 200, png } : bad("no such view", 404); }
  if (sub === "propose" && method === "POST") {
    const b = JSON.parse((await body()).toString("utf8")), errs = validateCutout(b?.cutout); if (errs.length) return bad(errs.join("; "));
    if (b.cutout.character !== id) return bad(`body must be a cutout for "${id}"`);
    const p = { id: d.store.nextProposalId(), character: id, note: String(b.note ?? ""), created: Date.now(), changes: describeChanges(d.store.get(id), b.cutout), cutout: b.cutout as Cutout };
    d.store.proposals.set(p.id, p); const { cutout: _c, ...rest } = p; return { status: 201, json: rest };
  }
  if (sub === "chop" && method === "POST") {
    const v = view(q.get("view")), png = d.store.getView(id, v); if (!png) return bad(`no ${v} view yet: upload it first`);
    if (q.get("keep") && cut.views[v]?.parts.length) return bad(`the ${v} view already has parts: propose changes with set_cutout, or chop again in the editor`);
    const im = decodePng(png), r = autoChop(im, v); withView(v, r.parts, [im.w, im.h]); return ok(r);
  }
  if (sub === "animation" && method === "GET") {
    const name = q.get("name") as AnimName, dir = q.get("dir") as Dir;
    if (!ANIM_NAMES.includes(name)) return bad(`invalid name "${name}": use one of ${ANIM_NAMES.join(", ")}`);
    if (!DIRS.includes(dir)) return bad(`invalid dir "${dir}": use one of ${DIRS.join(", ")}`);
    return ok(generateAnimation(name, { ...presetParams(character), ...cut.params }[name]!, dir));
  }
  if (sub === "check" && method === "GET") return d.store.get(id) ? ok(checkCutout(cut, character)) : bad("no cutout yet", 404);
  if (sub === "export" && method === "POST") {
    if (!d.exportDir) return bad("export folder not configured: set CUTOUT_EXPORT_DIR");
    const b = (await body()).toString("utf8"), out = String((b ? JSON.parse(b) : {}).out ?? "");
    if (isAbsolute(out) || normalize(out).split(/[\\/]/).includes("..")) return bad("out must be a folder inside the export folder");
    return ok(exportCutout(d.store, chars, id, join(d.exportDir, out)));
  }
  if (sub === "generate-views" && method === "POST") {
    if (!d.gen) return bad("set GEMINI_API_KEY to generate views");
    const v = view(q.get("view")), from = d.store.getView(id, "front"); if (!from) return bad("save the front view first");
    const ref = decodePng(from), made = normalizeView(await d.gen.generate(ref, v), ref); d.store.putView(id, v, encodePng(made)); withView(v, undefined, [made.w, made.h]); return ok({ view: v });
  }
  return null;
}

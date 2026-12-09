// Exports a character's cutout for the game: part PNGs + cutout_export.json + the Godot player script.
//   npm run export:cutout -- ranger ../digitalsafari/data/cutouts
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ANIM_NAMES, DIRS, VIEWS, nearestView, presetParams, generateAnimation, checkCutout, validateCutout } from "../src/index.js";
import { CutoutStore } from "../server/cutout-store.js";
import { Store } from "../server/store.js";
import { decodePng, encodePng } from "../server/png.js";

const here = dirname(fileURLToPath(import.meta.url));

export function exportCutout(store: CutoutStore, chars: Store, id: string, outDir: string): { files: string[]; warnings: string[] } {
  const c = chars.get(id); if (!c) throw new Error(`no such character "${id}"`);
  const cut = store.get(id); if (!cut) throw new Error(`no cutout for "${id}"`);
  const bad = validateCutout(cut); if (bad.length) throw new Error(`cutout is invalid: ${bad.join("; ")}`);
  const check = checkCutout(cut, c); const errors = check.issues.filter((i) => i.level === "error");
  if (errors.length) throw new Error(`cutout has errors: ${errors.map((e) => e.msg).join("; ")}`);
  const warnings = check.issues.filter((i) => i.level === "warn").map((i) => i.msg);

  const dirs = Object.fromEntries(DIRS.map((d) => { const n = nearestView(cut, d); return [d, { view: n.view, mirror: n.mirror }]; }));
  const params = { ...presetParams(c), ...cut.params };
  const animations = Object.fromEntries(ANIM_NAMES.map((a) => [a, Object.fromEntries(DIRS.map((d) => [d, generateAnimation(a, params[a]!, d)]))]));
  const base = join(outDir, id), files: string[] = [];
  mkdirSync(join(base, "parts"), { recursive: true });
  for (const v of VIEWS) {
    const view = cut.views[v]; if (!view) continue;
    const png = store.getView(id, v); if (!png) throw new Error(`the ${v} view image is missing`);
    const img = decodePng(png);
    for (const p of view.parts) {
      const { x, y, w, h } = p.rect, out = { w: Math.max(1, w), h: Math.max(1, h), data: new Uint8Array(Math.max(1, w) * Math.max(1, h) * 4) };
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const sx = x + i, sy = y + j; if (sx < 0 || sy < 0 || sx >= img.w || sy >= img.h) continue; out.data.set(img.data.subarray((sy * img.w + sx) * 4, (sy * img.w + sx) * 4 + 4), (j * out.w + i) * 4); }
      const f = join(base, "parts", `${v}_${p.name}.png`); writeFileSync(f, encodePng(out)); files.push(f);
    }
  }
  const json = join(base, "cutout_export.json");
  writeFileSync(json, JSON.stringify({ schema: 1, character: id, size: c.sprites.size, rig: c.rig, weapons: c.guns, views: Object.fromEntries(VIEWS.filter((v) => cut.views[v]).map((v) => [v, { pixel_scale: cut.views[v]!.size ? c.sprites.size / cut.views[v]!.size![1] : 1, parts: cut.views[v]!.parts }])), dirs, animations }) + "\n"); files.push(json);
  const gd = join(base, "cutout_player.gd"); copyFileSync(resolve(here, "../game/cutout_player.gd"), gd); files.push(gd);
  return { files, warnings };
}

if (process.argv[1] && /export-cutout\.(ts|js)$/.test(process.argv[1])) {
  const [id, out] = process.argv.slice(2); if (!id || !out) { console.error("usage: npm run export:cutout -- <character id> <out folder>"); process.exit(1); }
  const r = exportCutout(new CutoutStore(process.env.CUTOUTS_DIR ?? "cutouts"), new Store(process.env.CHARACTERS_DIR ?? "characters"), id, out);
  for (const w of r.warnings) console.warn("warning:", w); console.log(`wrote ${r.files.length} files to ${join(out, id)}`);
}

// Writes the preset characters to a folder (default characters/) or to the game: npm run export -- ../digitalsafari/data/characters
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { allPresets } from "../src/index.js";
const dir = process.argv[2] ?? "characters"; mkdirSync(dir, { recursive: true });
for (const c of allPresets()) writeFileSync(join(dir, `${c.id}.json`), JSON.stringify(c, null, 2) + "\n");
console.log(`wrote ${allPresets().length} characters to ${dir}`);

// Cutouts (if any) go next to the characters folder: <dir>/../cutouts/<id>/
if (existsSync("cutouts") && resolve(dir, "..", "cutouts") === resolve("cutouts")) console.warn("cutouts not exported: that folder is the source cutouts/ folder; give a game folder such as ../game/data/characters");
else if (existsSync("cutouts")) {
  const { CutoutStore } = await import("../server/cutout-store.js"); const { Store } = await import("../server/store.js"); const { exportCutout } = await import("./export-cutout.js");
  const cs = new CutoutStore("cutouts"), chars = new Store(dir);
  for (const id of readdirSync("cutouts")) { try { const r = exportCutout(cs, chars, id, join(dir, "..", "cutouts")); console.log(`cutout ${id}: ${r.files.length} files`); for (const w of r.warnings) console.warn("warning:", w); } catch (e) { console.warn(`cutout ${id} not exported: ${(e as Error).message}`); } }
}

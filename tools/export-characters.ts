// Writes the preset characters to a folder (default characters/) or to the game: npm run export -- ../digitalsafari/data/characters
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { allPresets } from "../src/index.js";
const dir = process.argv[2] ?? "characters"; mkdirSync(dir, { recursive: true });
for (const c of allPresets()) writeFileSync(join(dir, `${c.id}.json`), JSON.stringify(c, null, 2) + "\n");
console.log(`wrote ${allPresets().length} characters to ${dir}`);

// npx tsx tools/clean-sprites.ts <file-or-folder>... [--frames N] [--speck N] [--gap N] [--defringe N] [--out DIR]
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { basename, join } from "node:path";
import { cleanSheet } from "../src/sprites.js";
import { decodePng, encodePng } from "../server/png.js";

const args = process.argv.slice(2); const files: string[] = []; const opt: Record<string, number> = {}; let outDir = "";
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--out") outDir = args[++i];
  else if (args[i].startsWith("--")) opt[args[i].slice(2)] = Number(args[++i]);
  else { const p = args[i]; if (statSync(p).isDirectory()) for (const f of readdirSync(p)) { if (f.endsWith(".png")) files.push(join(p, f)); } else files.push(p); }
}
if (!files.length) { console.error("usage: clean-sprites <png|folder>... [--frames N] [--speck N] [--gap N] [--defringe N] [--out DIR]"); process.exit(1); }
if (outDir) mkdirSync(outDir, { recursive: true });
let total = 0;
for (const f of files) {
  const r = cleanSheet(decodePng(readFileSync(f)), opt);
  const o = outDir ? join(outDir, basename(f)) : f; writeFileSync(o, encodePng(r.image));
  const n = r.report.speckPixels + r.report.fringe; total += n;
  if (n) console.log(`${f}: ${r.report.specks} specks (${r.report.speckPixels} px), ${r.report.fringe} fringe px, ${r.report.faint} faint px`);
}
console.log(`${files.length} sheet(s), ${total} pixels removed`);

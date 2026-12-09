import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

/** MCP front-end for the maincharacter API. Character edits are PROPOSALS: nothing is saved until a human accepts in the editor.
 *  Cutout edits are proposals too (set_cutout); import_view, chop_character (first chop only) and generate_views only add pictures and first guesses. With `remote: true` (the HTTP server) no tool reads or writes a path on this machine. */
export function buildMcp(api: string, opts: { remote?: boolean } = {}): McpServer {
  const call = async (path: string, method = "GET", body?: unknown) => {
    const r = await fetch(api + path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
    const t = await r.text(); let j: any; try { j = JSON.parse(t); } catch { j = t; }
    if (!r.ok) throw new Error(typeof j === "string" ? j : JSON.stringify(j));
    return j;
  };
  const out = (v: unknown) => ({ content: [{ type: "text" as const, text: typeof v === "string" ? v : JSON.stringify(v, null, 2) }] });
  const s = new McpServer({ name: "maincharacter", version: "0.1.0" });
  const ch = z.record(z.string(), z.any());
  s.tool("list_characters", "List all main characters (id, name, speeds, hearts).", {}, async () => out((await call("/characters")).map((c: any) => ({ id: c.id, name: c.name, walk: c.movement.walk, run: c.movement.run, hearts: c.health.half_hearts / 2, hitbox: c.hitbox.radius, guns: c.guns.map((g: any) => g.id) }))));
  s.tool("get_character", "Get one character's full JSON.", { id: z.string() }, async ({ id }) => out(await call(`/characters/${id}`)));
  s.tool("get_schema", "JSON schema for a character. Read this before writing one.", {}, async () => out(await call("/schema")));
  s.tool("validate_character", "Validate a character and run the rig check (gun/hand sweep over 360 degrees). Returns errors and rig issues.", { character: ch }, async ({ character }) => out(await call("/validate", "POST", character)));
  s.tool("derive_stats", "Plain numbers for a designer: seconds to cross 1000 px, dodge distance, stopping distance, charges per minute.", { character: ch }, async ({ character }) => out(await call("/derive", "POST", character)));
  s.tool("propose_character", "Propose a NEW character or an EDIT to an existing one (same id). Validated, then shown in the editor as a pending diff. Never saved until the user accepts.", { character: ch, note: z.string().optional() }, async ({ character, note }) => out(await call("/proposals", "POST", { character, note })));
  s.tool("list_proposals", "List pending proposals and their diffs.", {}, async () => out(await call("/proposals")));
  if (!opts.remote) {
    s.tool("clean_sprite", "Clean a sprite sheet PNG on disk: removes floating specks and pale fringe pixels. Frames are side by side (default width/height). Writes to `out` (default: overwrite `path`).",
      { path: z.string(), out: z.string().optional(), frames: z.number().int().min(1).optional(), speck: z.number().int().min(1).optional(), gap: z.number().int().min(0).optional(), defringe: z.number().int().min(0).max(3).optional() },
      async ({ path, out: o, frames, speck, gap, defringe }) => {
        const { readFileSync, writeFileSync } = await import("node:fs"); const { cleanSheet } = await import("../src/sprites.js"); const { decodePng, encodePng } = await import("./png.js");
        const r = cleanSheet(decodePng(readFileSync(path)), { frames, speck, gap, defringe });
        writeFileSync(o ?? path, encodePng(r.image)); return out({ written: o ?? path, ...r.report });
      });
  }
  const raw = async (path: string, method: string, body: Buffer) => {
    const r = await fetch(api + path, { method, headers: { "content-type": "image/png" }, body: new Uint8Array(body) });
    const j: any = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`); return j;
  };
  const view = z.enum(["side", "front_diag", "front", "back_diag", "back"]), id = z.string(), dir = z.enum(["e", "se", "s", "sw", "w", "nw", "n", "ne"]);
  const importDesc = "Add one view of a character's cutout. Views: side, front_diag, front, back_diag, back (west directions are mirrors).";
  if (opts.remote) s.tool("import_view", importDesc + " Send the PNG as base64.", { id, view, png_b64: z.string() }, async ({ id, view, png_b64 }) => out(await raw(`/cutouts/${id}/views/${view}`, "PUT", Buffer.from(png_b64, "base64"))));
  else s.tool("import_view", importDesc + " Reads a PNG from disk.", { id, view, path: z.string() },
    async ({ id, view, path }) => { const { readFileSync } = await import("node:fs"); return out(await raw(`/cutouts/${id}/views/${view}`, "PUT", readFileSync(path))); });
  s.tool("chop_character", "Auto-chop an imported view into 10 body parts with joints. Returns the parts and warnings. Refuses a view that already has parts (it could hold the user's hand edits): use set_cutout to propose changes.", { id, view }, async ({ id, view }) => out(await call(`/cutouts/${id}/chop?view=${view}&keep=1`, "POST")));
  s.tool("generate_views", "Generate another view from the front view with the image AI (needs GEMINI_API_KEY on the server).", { id, view }, async ({ id, view }) => out(await call(`/cutouts/${id}/generate-views?view=${view}`, "POST")));
  s.tool("set_cutout", "PROPOSE a new cutout JSON (parts, joints, animation numbers). Validated, then shown in the editor with what changes; nothing is saved until the user accepts.", { id, cutout: ch, note: z.string().optional() }, async ({ id, cutout, note }) => out(await call(`/cutouts/${id}/propose`, "POST", { cutout, note })));
  s.tool("get_cutout", "Get a character's cutout JSON (views, parts, pivots, animation numbers).", { id }, async ({ id }) => out(await call(`/cutouts/${id}`)));
  s.tool("get_animation", "Get the generated keyframes for one animation and direction. Names: idle, walk, run, crawl, dodge, hurt, death, attack_melee.", { id, name: z.enum(["idle", "walk", "run", "crawl", "dodge", "hurt", "death", "attack_melee"]), dir }, async ({ id, name, dir }) => out(await call(`/cutouts/${id}/animation?name=${name}&dir=${dir}`)));
  s.tool("check_cutout", "Check a cutout: joint gaps, missing views, weapon arm reach.", { id }, async ({ id }) => out(await call(`/cutouts/${id}/check`)));
  s.tool("export_cutout", "Export parts and keyframes for the game into the server's export folder (CUTOUT_EXPORT_DIR). `out` is an optional sub-folder name inside it.", { id, out: z.string().optional() }, async ({ id, out: o }) => out(await call(`/cutouts/${id}/export`, "POST", { out: o ?? "" })));
  return s;
}

if (process.argv[1] && /mcp\.(ts|js)$/.test(process.argv[1])) {
  await buildMcp(process.env.MAINCHARACTER_API ?? "http://127.0.0.1:8788").connect(new StdioServerTransport());
}

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

/** MCP front-end for the maincharacter API. Edits are PROPOSALS: nothing is saved until a human accepts in the editor. */
export function buildMcp(api: string): McpServer {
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
  s.tool("clean_sprite", "Clean a sprite sheet PNG on disk: removes floating specks and pale fringe pixels. Frames are side by side (default width/height). Writes to `out` (default: overwrite `path`).",
    { path: z.string(), out: z.string().optional(), frames: z.number().int().min(1).optional(), speck: z.number().int().min(1).optional(), gap: z.number().int().min(0).optional(), defringe: z.number().int().min(0).max(3).optional() },
    async ({ path, out: o, frames, speck, gap, defringe }) => {
      const { readFileSync, writeFileSync } = await import("node:fs"); const { cleanSheet } = await import("../src/sprites.js"); const { decodePng, encodePng } = await import("./png.js");
      const r = cleanSheet(decodePng(readFileSync(path)), { frames, speck, gap, defringe });
      writeFileSync(o ?? path, encodePng(r.image)); return out({ written: o ?? path, ...r.report });
    });
  return s;
}

if (process.argv[1] && /mcp\.(ts|js)$/.test(process.argv[1])) {
  await buildMcp(process.env.MAINCHARACTER_API ?? "http://127.0.0.1:8788").connect(new StdioServerTransport());
}

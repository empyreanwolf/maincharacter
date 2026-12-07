import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { cleanSheet, derive, rigCheck, validate, type Character } from "../src/index.js";
import { decodePng, encodePng } from "./png.js";
import { diff, Store } from "./store.js";
import { handleCutout, type CutoutDeps } from "./cutout-routes.js";

const MIME: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".map": "application/json", ".png": "image/png" };
const send = (res: ServerResponse, code: number, body: unknown) => { res.writeHead(code, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-methods": "GET,POST,PUT,DELETE,OPTIONS", "access-control-allow-headers": "content-type" }); res.end(JSON.stringify(body)); };
const readBody = (req: IncomingMessage) => new Promise<any>((ok, bad) => { let s = ""; req.on("data", (d) => (s += d)); req.on("end", () => { try { ok(s ? JSON.parse(s) : {}); } catch (e) { bad(e); } }); });
const rawBody = (req: IncomingMessage) => new Promise<Buffer>((ok, bad) => { const c: Buffer[] = []; req.on("data", (d) => c.push(d)); req.on("end", () => ok(Buffer.concat(c))); req.on("error", bad); });
const file = (res: ServerResponse, root: string, rel: string) => {
  const f = join(root, normalize(rel).replace(/^(\.\.[/\\])+/, ""));
  if (f.startsWith(root) && existsSync(f) && !f.endsWith("/")) { res.writeHead(200, { "content-type": MIME[extname(f)] ?? "application/octet-stream" }); res.end(readFileSync(f)); return true; }
  return false;
};

/** `assetsDir` is the game's assets folder (the editor draws the real sprites from it). */
export function makeServer(store: Store, webDir: string, assetsDir = "", schema: unknown = {}, cutouts?: CutoutDeps): Server {
  return createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://x"); const p = url.pathname; const m = req.method ?? "GET";
    try {
      if (m === "OPTIONS") return send(res, 204, {});
      if (p === "/schema" && m === "GET") return send(res, 200, schema);
      if (p === "/characters" && m === "GET") return send(res, 200, store.list());
      if (p === "/validate" && m === "POST") { const b = await readBody(req); const e = validate(b); return send(res, 200, { errors: e, rig: e.length ? null : rigCheck(b) }); }
      if (p === "/rigcheck" && m === "POST") { const b = await readBody(req); const e = validate(b); return e.length ? send(res, 400, { errors: e }) : send(res, 200, rigCheck(b)); }
      if (p === "/derive" && m === "POST") { const b = await readBody(req); const e = validate(b); return e.length ? send(res, 400, { errors: e }) : send(res, 200, derive(b)); }
      if (p === "/sprites/clean" && m === "POST") {
        const b = await readBody(req); const r = cleanSheet(decodePng(Buffer.from(String(b.png_b64 ?? ""), "base64")), { frames: b.frames, speck: b.speck, gap: b.gap, defringe: b.defringe });
        return send(res, 200, { png_b64: encodePng(r.image).toString("base64"), report: r.report });
      }
      if (p === "/proposals" && m === "GET") return send(res, 200, [...store.proposals.values()].map((x) => ({ ...x, changes: diff(x.baseline, x.character) })));
      if (p === "/proposals" && m === "POST") { const b = await readBody(req); const pr = store.propose(b.character, b.note); return send(res, 201, { ...pr, changes: diff(pr.baseline, pr.character) }); }
      let mm = p.match(/^\/proposals\/(p\d+)\/(accept|reject)$/);
      if (mm && m === "POST") { if (mm[2] === "accept") { const c = store.accept(mm[1]); return c ? send(res, 200, c) : send(res, 404, { error: "no such proposal" }); } return send(res, store.reject(mm[1]) ? 200 : 404, {}); }
      mm = p.match(/^\/characters\/([a-z][a-z0-9_]*)$/);
      if (mm) {
        if (m === "GET") { const c = store.get(mm[1]); return c ? send(res, 200, c) : send(res, 404, { error: "not found" }); }
        if (m === "PUT") { const b = await readBody(req); if (b.id !== mm[1]) return send(res, 400, { error: "id mismatch" }); const e = validate(b); if (e.length) return send(res, 400, { errors: e }); store.save(b as Character); return send(res, 200, b); }
        if (m === "DELETE") return send(res, store.remove(mm[1]) ? 200 : 404, {});
      }
      if (p === "/characters" && m === "POST") { const b = await readBody(req); const e = validate(b); if (e.length) return send(res, 400, { errors: e }); if (store.get(b.id)) return send(res, 409, { error: "id exists" }); store.save(b); return send(res, 201, b); }
      if (cutouts && (p === "/cutouts" || p.startsWith("/cutouts/"))) {
        const r = await handleCutout(cutouts, store, url, m, () => rawBody(req));
        if (r?.png) { res.writeHead(200, { "content-type": "image/png", "access-control-allow-origin": "*" }); return void res.end(r.png); }
        if (r) return send(res, r.status, r.json);
      }
      if (m === "GET" && p.startsWith("/assets/") && assetsDir.split(":").filter(Boolean).some((d) => file(res, d, p.slice(8)))) return;
      if (m === "GET" && file(res, webDir, p === "/" ? "/index.html" : p)) return;
      send(res, 404, { error: "not found" });
    } catch (e) { send(res, 400, { error: String((e as Error).message) }); }
  });
}

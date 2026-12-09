import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { request } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { makeServer } from "../server/api.js";
import { Store } from "../server/store.js";
import { CutoutStore } from "../server/cutout-store.js";
import { buildMcp } from "../server/mcp.js";
import { startHttp } from "../server/mcp-http.js";
import { encodePng } from "../server/png.js";
import { figure } from "./helpers.js";

let api = "", srv: ReturnType<typeof makeServer>, cl: Client, png = "";
const call = async (name: string, args: Record<string, unknown>) => { const r: any = await cl.callTool({ name, arguments: args }); return { err: !!r.isError, text: r.content[0].text as string }; };
beforeAll(async () => {
  srv = makeServer(new Store(mkdtempSync(join(tmpdir(), "mc-"))), "web", "", {}, { store: new CutoutStore(mkdtempSync(join(tmpdir(), "cu-"))), gen: null });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok)); api = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  png = join(mkdtempSync(join(tmpdir(), "img-")), "front.png"); writeFileSync(png, encodePng(figure()));
  const [a, b] = InMemoryTransport.createLinkedPair(); await buildMcp(api).connect(a); cl = new Client({ name: "t", version: "1" }); await cl.connect(b);
});
afterAll(() => srv.close());

describe("cutout mcp tools", () => {
  it("lists the new tools", async () => {
    const names = (await cl.listTools()).tools.map((t) => t.name);
    for (const n of ["import_view", "chop_character", "generate_views", "set_cutout", "get_cutout", "get_animation", "check_cutout", "export_cutout"]) expect(names).toContain(n);
  });
  it("imports a view from disk, chops it, and reads animations and checks back", async () => {
    expect((await call("import_view", { id: "ranger", view: "front", path: png })).err).toBe(false);
    expect(JSON.parse((await call("chop_character", { id: "ranger", view: "front" })).text).parts).toHaveLength(10);
    expect(JSON.parse((await call("get_cutout", { id: "ranger" })).text).views.front.parts).toHaveLength(10);
    expect(JSON.parse((await call("get_animation", { id: "ranger", name: "run", dir: "ne" })).text).tracks).toHaveLength(10);
    expect(JSON.parse((await call("check_cutout", { id: "ranger" })).text).ok).toBe(true);
  });
  it("proposes cutout changes instead of saving them, and never re-chops over existing parts", async () => {
    const cur = JSON.parse((await call("get_cutout", { id: "ranger" })).text); const next = JSON.parse(JSON.stringify(cur)); next.views.front.parts[0].pivot = [9, 9];
    const pr = await call("set_cutout", { id: "ranger", cutout: next, note: "try this" }); expect(pr.err).toBe(false); expect(JSON.parse(pr.text).id).toMatch(/^c\d+$/);
    expect(JSON.parse((await call("get_cutout", { id: "ranger" })).text).views.front.parts[0].pivot).toEqual(cur.views.front.parts[0].pivot);
    const again = await call("chop_character", { id: "ranger", view: "front" }); expect(again.err).toBe(true); expect(again.text).toContain("already has parts");
  });
  it("reports errors as tool errors", async () => {
    const r = await call("chop_character", { id: "ranger", view: "back" }); expect(r.err).toBe(true); expect(r.text).toContain("upload it first");
    expect((await call("import_view", { id: "ranger", view: "front", path: "/no/such/file.png" })).err).toBe(true);
  });
});

describe("remote mcp tools", () => {
  it("does not read or write files on the server's disk", async () => {
    const [a, b] = InMemoryTransport.createLinkedPair(); await buildMcp(api, { remote: true }).connect(a); const r = new Client({ name: "t", version: "1" }); await r.connect(b);
    const names = (await r.listTools()).tools.map((t) => t.name); expect(names).not.toContain("clean_sprite"); expect(names).toContain("import_view");
    const imp: any = (await r.listTools()).tools.find((t) => t.name === "import_view"); expect(Object.keys(imp.inputSchema.properties)).toEqual(expect.arrayContaining(["png_b64"])); expect(Object.keys(imp.inputSchema.properties)).not.toContain("path");
    const ok: any = await r.callTool({ name: "import_view", arguments: { id: "scout", view: "side", png_b64: encodePng(figure()).toString("base64") } }); expect(ok.isError).toBeFalsy();
    const bad: any = await r.callTool({ name: "import_view", arguments: { id: "scout", view: "side", png_b64: "bm90IGEgcG5n" } }); expect(bad.isError).toBe(true);
  });
});

describe("mcp over http", () => {
  const init = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "1" } } };
  const post = (u: string, token?: string) => fetch(u + "/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(init) });
  it("needs the token when one is set", async () => {
    const s = startHttp(api, 0, "secret"); await new Promise((ok) => s.once("listening", ok)); const u = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
    expect((await post(u)).status).toBe(401); expect((await post(u, "wrong")).status).toBe(401);
    const r = await post(u, "secret"); expect(r.status).toBe(200); expect(JSON.stringify(await r.json())).toContain("maincharacter");
    s.close();
  });
  it("without a token it only answers requests addressed to localhost", async () => {
    const s = startHttp(api, 0); await new Promise((ok) => s.once("listening", ok)); const port = (s.address() as AddressInfo).port;
    const status = (host: string) => new Promise<number>((ok) => { const r = request({ host: "127.0.0.1", port, path: "/mcp", method: "POST", headers: { host, "content-type": "application/json", accept: "application/json, text/event-stream" } }, (res) => { res.resume(); ok(res.statusCode ?? 0); }); r.end(JSON.stringify(init)); });
    expect(await status("evil.example.com")).toBe(403); expect(await status(`localhost:${port}`)).toBe(200); s.close();
  });
  it("serves without a token only when none is set", async () => {
    const s = startHttp(api, 0); await new Promise((ok) => s.once("listening", ok)); const u = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
    expect((await post(u)).status).toBe(200); expect((await fetch(u + "/other")).status).toBe(404); s.close();
  });
});

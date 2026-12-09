import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { PNG } from "pngjs";
import { makeServer } from "../server/api.js";
import { Store } from "../server/store.js";
import { buildMcp } from "../server/mcp.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ranger } from "../src/index.js";
import { CutoutStore } from "../server/cutout-store.js";
import { encodePng, decodePng } from "../server/png.js";
import { figure } from "./helpers.js";
import { geminiGenerator } from "../server/viewgen.js";

let base = ""; let srv: ReturnType<typeof makeServer>;
const j = async (path: string, method = "GET", body?: unknown) => { const r = await fetch(base + path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) as any }; };
beforeAll(async () => { srv = makeServer(new Store(mkdtempSync(join(tmpdir(), "mc-"))), "web"); await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok)); base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`; });
afterAll(() => srv.close());

describe("api", () => {
  it("seeds presets and does CRUD with validation", async () => {
    expect((await j("/characters")).body.map((c: any) => c.id)).toEqual(["ranger", "scout"]);
    const c = { ...ranger(), id: "tank", name: "Tank" }; c.movement.walk = 90;
    expect((await j("/characters", "POST", c)).status).toBe(201);
    expect((await j("/characters", "POST", c)).status).toBe(409);
    c.movement.walk = 5; const bad = await j("/characters/tank", "PUT", c); expect(bad.status).toBe(400); expect(bad.body.errors[0]).toContain("walk");
    expect((await j("/characters/tank", "DELETE")).status).toBe(200); expect((await j("/characters/tank")).status).toBe(404);
  });
  it("validate returns the rig report; derive and rigcheck work", async () => {
    const v = await j("/validate", "POST", ranger()); expect(v.body.errors).toEqual([]); expect(v.body.rig.ok).toBe(true);
    expect((await j("/derive", "POST", ranger())).body.dodge_distance).toBe(90);
    const c = ranger(); c.guns[0].grip = [99, 0]; expect((await j("/rigcheck", "POST", c)).body.ok).toBe(false);
    expect((await j("/derive", "POST", { id: "x" })).status).toBe(400);
  });
  it("proposals are only saved when accepted", async () => {
    const c = ranger(); c.hitbox.radius = 20;
    const p = (await j("/proposals", "POST", { character: c, note: "bigger" })).body;
    expect(p.changes).toEqual([{ path: "/hitbox/radius", from: 14, to: 20 }]);
    expect((await j("/characters/ranger")).body.hitbox.radius).toBe(14);
    await j(`/proposals/${p.id}/accept`, "POST"); expect((await j("/characters/ranger")).body.hitbox.radius).toBe(20);
    const c2 = ranger(); const p2 = (await j("/proposals", "POST", { character: c2 })).body; await j(`/proposals/${p2.id}/accept`, "POST");
  });
  it("cleans a sprite sheet", async () => {
    const png = new PNG({ width: 80, height: 40 }); for (let y = 10; y < 30; y++) for (let x = 10; x < 30; x++) png.data.set([200, 100, 40, 255], (y * 80 + x) * 4); png.data.set([255, 255, 255, 255], (5 * 80 + 60) * 4);
    const r = await j("/sprites/clean", "POST", { png_b64: PNG.sync.write(png).toString("base64"), frames: 2 });
    expect(r.body.report.specks).toBe(1);
  });
  it("mcp tools talk to the api", async () => {
    const [a, b] = InMemoryTransport.createLinkedPair(); await buildMcp(base).connect(a);
    const cl = new Client({ name: "t", version: "1" }); await cl.connect(b);
    const names = (await cl.listTools()).tools.map((t) => t.name);
    for (const n of ["list_characters", "propose_character", "validate_character", "derive_stats", "clean_sprite"]) expect(names).toContain(n);
    const r: any = await cl.callTool({ name: "validate_character", arguments: { character: ranger() } });
    expect(JSON.parse(r.content[0].text).errors).toEqual([]);
    const p: any = await cl.callTool({ name: "propose_character", arguments: { character: { ...ranger(), name: "Ranger 2" } } });
    expect(JSON.parse(p.content[0].text).changes[0].to).toBe("Ranger 2");
  });
});

describe("cutout api", () => {
  const SECRET = "sk-test-secret"; const stand = figure(0, 0, false);
  let cs: ReturnType<typeof makeServer>, cb = "", ns: ReturnType<typeof makeServer>, nb = "";
  const start = async (gen: any) => { const s = makeServer(new Store(mkdtempSync(join(tmpdir(), "mc-"))), "web", "", {}, { store: new CutoutStore(mkdtempSync(join(tmpdir(), "cu-"))), gen }); await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok)); return [s, `http://127.0.0.1:${(s.address() as AddressInfo).port}`] as const; };
  beforeAll(async () => { [cs, cb] = await start({ generate: async () => stand }); [ns, nb] = await start(null); });
  afterAll(() => { cs.close(); ns.close(); });
  const put = (b: string, path: string, body: Buffer | string, type = "image/png") => fetch(b + path, { method: "PUT", headers: { "content-type": type }, body: body as any });
  const png = encodePng(figure());

  it("uploads a view, chops it, and returns it with its parts", async () => {
    expect((await put(cb, "/cutouts/ranger/views/front", png)).status).toBe(200);
    const g = await fetch(cb + "/cutouts/ranger/views/front"); expect(g.headers.get("content-type")).toBe("image/png"); expect(Buffer.from(await g.arrayBuffer()).equals(png)).toBe(true);
    const c = await (await fetch(cb + "/cutouts/ranger/chop?view=front", { method: "POST" })).json() as any; expect(c.parts).toHaveLength(10);
    const got = await (await fetch(cb + "/cutouts/ranger")).json() as any; expect(got.views.front.parts).toHaveLength(10);
  });
  it("lists which characters have a cutout", async () => {
    expect(await (await fetch(nb + "/cutouts")).json()).toEqual([]); expect(await (await fetch(cb + "/cutouts")).json()).toContain("ranger");
  });
  it("makes animations and checks", async () => {
    const a = await (await fetch(cb + "/cutouts/ranger/animation?name=walk&dir=w")).json() as any; expect(a.tracks).toHaveLength(10); expect(a.dir).toBe("w");
    expect((await fetch(cb + "/cutouts/ranger/animation?name=moonwalk&dir=w")).status).toBe(400);
    expect((await fetch(cb + "/cutouts/ranger/animation?name=walk&dir=up")).status).toBe(400);
    const k = await (await fetch(cb + "/cutouts/ranger/check")).json() as any; expect(k.ok).toBe(true); expect(k.issues.some((i: any) => i.msg.includes("missing view"))).toBe(true);
    expect((await fetch(nb + "/cutouts/ranger/check")).status).toBe(404);
  });
  it("saves a edited cutout and refuses one for another character", async () => {
    const c = await (await fetch(cb + "/cutouts/ranger")).json() as any; c.views.front.parts[0].pivot = [1, 2];
    expect((await put(cb, "/cutouts/ranger", JSON.stringify(c), "application/json")).status).toBe(200);
    expect(((await (await fetch(cb + "/cutouts/ranger")).json()) as any).views.front.parts[0].pivot).toEqual([1, 2]);
    expect((await put(cb, "/cutouts/scout", JSON.stringify(c), "application/json")).status).toBe(400);
  });
  it("refuses a cutout whose parts could write outside the export folder", async () => {
    const c = await (await fetch(cb + "/cutouts/ranger")).json() as any;
    c.views.front.parts[0].name = "../../../../tmp/pwned"; const r = await put(cb, "/cutouts/ranger", JSON.stringify(c), "application/json");
    expect(r.status).toBe(400); expect(((await r.json()) as any).error).toContain("is not a body part");
    c.views.front.parts[0].name = "head"; c.params = { walk: { cycle: 0, swing: 1, bob: 1, lean: 0 } }; expect((await put(cb, "/cutouts/ranger", JSON.stringify(c), "application/json")).status).toBe(400);
  });
  it("remembers how big each view image is", async () => {
    expect(((await (await fetch(cb + "/cutouts/ranger")).json()) as any).views.front.size).toEqual([80, 80]);
  });
  it("keeps a proposed cutout aside until it is accepted, and says what changes", async () => {
    const before = await (await fetch(cb + "/cutouts/ranger")).json() as any, next = JSON.parse(JSON.stringify(before)); next.views.front.parts.find((p: any) => p.name === "head").pivot = [30, 14]; next.params = { walk: { cycle: 0.9, swing: 0.5, bob: 1, lean: 0 } };
    const post = (b: unknown, id = "ranger") => fetch(cb + `/cutouts/${id}/propose`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
    const r = await post({ cutout: next, note: "wider walk" }); expect(r.status).toBe(201); const p = await r.json() as any;
    expect(p.changes).toEqual(expect.arrayContaining(["front/head pivot", "walk numbers"]));
    expect(((await (await fetch(cb + "/cutouts/ranger")).json()) as any).views.front.parts.find((q: any) => q.name === "head").pivot).toEqual(before.views.front.parts.find((q: any) => q.name === "head").pivot);
    const list = await (await fetch(cb + "/cutout-proposals")).json() as any[]; expect(list.map((x) => x.id)).toContain(p.id);
    expect((await fetch(cb + `/cutout-proposals/${p.id}/accept`, { method: "POST" })).status).toBe(200);
    expect(((await (await fetch(cb + "/cutouts/ranger")).json()) as any).views.front.parts.find((q: any) => q.name === "head").pivot).toEqual([30, 14]);
    const p2 = await (await post({ cutout: before })).json() as any; expect((await fetch(cb + `/cutout-proposals/${p2.id}/reject`, { method: "POST" })).status).toBe(200);
    expect(((await (await fetch(cb + "/cutouts/ranger")).json()) as any).views.front.parts.find((q: any) => q.name === "head").pivot).toEqual([30, 14]);
    expect((await post({ cutout: { ...next, character: "scout" } })).status).toBe(400); next.views.front.parts[0].name = "../x"; expect((await post({ cutout: next })).status).toBe(400);
    expect((await fetch(cb + "/cutout-proposals/p99/accept", { method: "POST" })).status).toBe(404);
  });
  it("chop with keep=1 never overwrites parts that are already there", async () => {
    const r = await fetch(cb + "/cutouts/ranger/chop?view=front&keep=1", { method: "POST" }); expect(r.status).toBe(400); expect(((await r.json()) as any).error).toContain("already has parts");
  });
  it("hides the image-AI key even when the service echoes it back", async () => {
    const key = "sk-echo-me"; const g = geminiGenerator({ GEMINI_API_KEY: key }, (async () => ({ ok: false, status: 403, text: async () => `bad key ${key}`, json: async () => ({}) })) as any)!;
    const [s, b] = await start(g); await put(b, "/cutouts/ranger/views/front", png);
    const r = await fetch(b + "/cutouts/ranger/generate-views?view=side", { method: "POST" }); const text = await r.text(); s.close();
    expect(r.status).toBe(400); expect(text).toContain("403"); expect(text).not.toContain(key);
  });
  it("answers bad input with 400/404 and clear text", async () => {
    await put(cb, "/cutouts/scout/views/side", encodePng({ w: 32, h: 32, data: new Uint8Array(32 * 32 * 4) }));
    const r = await fetch(cb + "/cutouts/scout/chop?view=side", { method: "POST" }); expect(r.status).toBe(400); expect(((await r.json()) as any).error).toContain("no visible pixels");
    expect((await put(cb, "/cutouts/..%2Fx/views/side", png)).status).toBe(400);
    expect((await put(cb, "/cutouts/ranger/views/top", png)).status).toBe(400);
    expect((await put(cb, "/cutouts/ranger/views/side", "not a png")).status).toBe(400);
    expect((await put(cb, "/cutouts/nobody/views/side", png)).status).toBe(404);
    expect((await fetch(cb + "/cutouts/ranger/chop?view=back", { method: "POST" })).status).toBe(400);
  });
  it("generates views only when a generator is set, and never shows a key", async () => {
    const no = await fetch(nb + "/cutouts/ranger/generate-views?view=side", { method: "POST" }); expect(no.status).toBe(400); expect(((await no.json()) as any).error).toBe("set GEMINI_API_KEY to generate views");
    const r = await fetch(cb + "/cutouts/ranger/generate-views?view=back", { method: "POST" }); expect(r.status).toBe(200);
    const back = decodePng(Buffer.from(await (await fetch(cb + "/cutouts/ranger/views/back")).arrayBuffer())); expect([back.w, back.h]).toEqual([80, 80]); let top = 80, bottom = -1; for (let y = 0; y < 80; y++) for (let x = 0; x < 80; x++) if (back.data[(y * 80 + x) * 4 + 3] >= 10) { top = Math.min(top, y); bottom = Math.max(bottom, y); } expect([top, bottom]).toEqual([4, 59]); // sized and placed like the front view
    for (const path of ["/cutouts/ranger", "/cutouts/ranger/check"]) expect(await (await fetch(cb + path)).text()).not.toContain(SECRET);
  });
});

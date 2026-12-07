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

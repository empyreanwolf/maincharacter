import { describe, expect, it } from "vitest";
import { geminiGenerator, makeViewGenerator, normalizeView } from "../server/viewgen.js";
import { figure } from "./helpers.js";
import { decodePng, encodePng } from "../server/png.js";

const KEY = "sk-secret-123";
const base = { w: 2, h: 2, data: new Uint8Array(16).fill(255) };
const reply = (png: Buffer) => ({ ok: true, status: 200, text: async () => "", json: async () => ({ candidates: [{ content: { parts: [{ text: "ok" }, { inlineData: { mimeType: "image/png", data: png.toString("base64") } }] } }] }) });

describe("view generator", () => {
  it("is off without a key", () => { expect(geminiGenerator({})).toBeNull(); expect(makeViewGenerator({})).toBeNull(); expect(makeViewGenerator({ GEMINI_API_KEY: KEY })).not.toBeNull(); });
  it("sends the base image and the view, keeps the key in a header, and decodes the PNG it gets back", async () => {
    let seen: any;
    const f: any = async (url: string, init: any) => { seen = { url, init }; return reply(encodePng({ w: 3, h: 1, data: new Uint8Array(12).fill(7) })); };
    const out = await geminiGenerator({ GEMINI_API_KEY: KEY }, f)!.generate(base, "back");
    expect([out.w, out.h]).toEqual([3, 1]);
    expect(seen.url).not.toContain(KEY); expect(seen.init.headers["x-goog-api-key"]).toBe(KEY);
    const body = JSON.parse(seen.init.body); const parts = body.contents[0].parts;
    expect(parts[0].text).toContain("back view"); expect(parts[0].text).toContain("transparent");
    expect(decodePng(Buffer.from(parts[1].inline_data.data, "base64")).w).toBe(2);
  });
  it("fails clearly, without echoing the key, when the service refuses or returns no image", async () => {
    const bad: any = async () => ({ ok: false, status: 403, text: async () => `denied for key ${KEY}`, json: async () => ({}) });
    let msg = ""; try { await geminiGenerator({ GEMINI_API_KEY: KEY }, bad)!.generate(base, "side"); } catch (x) { msg = (x as Error).message; }
    expect(msg).toContain("403"); expect(msg).not.toContain(KEY);
    const none: any = async () => ({ ok: true, status: 200, text: async () => "", json: async () => ({ candidates: [{ content: { parts: [{ text: "sorry" }] } }] }) });
    await expect(geminiGenerator({ GEMINI_API_KEY: KEY }, none)!.generate(base, "side")).rejects.toThrow("no image");
  });
});

describe("normalise a generated view", () => {
  const px = (i: { w: number; data: Uint8Array | Uint8ClampedArray }, x: number, y: number) => i.data[(y * i.w + x) * 4 + 3];
  const bounds = (i: any) => { let x0 = i.w, y0 = i.h, x1 = -1, y1 = -1; for (let y = 0; y < i.h; y++) for (let x = 0; x < i.w; x++) if (px(i, x, y) >= 10) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { x0, y0, x1, y1 }; };
  it("removes a plain background, and scales and places the figure like the reference", () => {
    const w = 200, g = { w, h: w, data: new Uint8Array(w * w * 4).fill(255) };
    for (let y = 50; y < 150; y++) for (let x = 80; x < 120; x++) g.data.set([200, 30, 30, 255], (y * w + x) * 4);
    const out = normalizeView(g, figure()), b = bounds(out);
    expect([out.w, out.h]).toEqual([80, 80]); expect(px(out, 0, 0)).toBe(0); expect(px(out, 79, 79)).toBe(0);
    expect(b.y1 - b.y0 + 1).toBe(56); expect(b.y1).toBe(59); expect(Math.abs((b.x0 + b.x1) / 2 - 39.5)).toBeLessThan(1.5);
  });
  it("keeps a figure that already has a transparent background and refuses an empty picture", () => {
    const t = { w: 100, h: 100, data: new Uint8Array(100 * 100 * 4) }; for (let y = 10; y < 90; y++) for (let x = 40; x < 60; x++) t.data.set([1, 2, 3, 255], (y * 100 + x) * 4);
    const out = normalizeView(t, figure()); expect(bounds(out).y1 - bounds(out).y0 + 1).toBe(56);
    expect(() => normalizeView({ w: 10, h: 10, data: new Uint8Array(400) }, figure())).toThrow("no figure");
  });
});

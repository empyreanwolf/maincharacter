import { describe, expect, it } from "vitest";
import { geminiGenerator, makeViewGenerator } from "../server/viewgen.js";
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

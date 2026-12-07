import type { View } from "../src/cutout.js";
import type { Rgba } from "../src/sprites.js";
import { decodePng, encodePng } from "./png.js";

/** Makes another view of a character from one image. The key lives in the environment of the server and is never sent to a browser or an MCP client. */
export interface ViewGenerator { generate(base: Rgba, view: View): Promise<Rgba> }

const NAMES: Record<View, string> = { side: "side (profile) view facing right", front_diag: "front three-quarter view facing front-right", front: "front view facing the camera", back_diag: "back three-quarter view facing away to the right", back: "back view facing away from the camera" };

export function geminiGenerator(env: Record<string, string | undefined>, fetchImpl: typeof fetch = fetch): ViewGenerator | null {
  const key = env.GEMINI_API_KEY; if (!key) return null;
  const model = env.GEMINI_IMAGE_MODEL ?? "gemini-2.5-flash-image";
  return {
    async generate(base, view) {
      const text = `Redraw this same pixel-art character, same style, size, colours and outfit, as a ${NAMES[view]} and ${view} view only. One character, full body, on a fully transparent background, no shadow, no text.`;
      const r = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({ contents: [{ parts: [{ text }, { inline_data: { mime_type: "image/png", data: encodePng(base).toString("base64") } }] }] }),
      });
      if (!r.ok) throw new Error(`image service error ${r.status}: ${(await r.text()).split(key).join("***").slice(0, 200)}`);
      const j: any = await r.json();
      const img = j?.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data || p.inline_data?.data);
      const data = img?.inlineData?.data ?? img?.inline_data?.data;
      if (!data) throw new Error("the image service returned no image");
      return decodePng(Buffer.from(data, "base64"));
    },
  };
}

/** Picks a provider from the environment. A second provider is one more function here. */
export const makeViewGenerator = (env: Record<string, string | undefined>): ViewGenerator | null => geminiGenerator(env);

const clearBackground = (img: Rgba): Rgba => {
  const { w, h } = img, d = new Uint8Array(img.data), a = (x: number, y: number) => (y * w + x) * 4;
  const corners = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]].map(([x, y]) => a(x, y));
  if (!corners.every((i) => d[i + 3] >= 250)) return { w, h, data: d };
  const bg = [d[corners[0]], d[corners[0] + 1], d[corners[0] + 2]], near = (i: number) => Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) <= 60;
  if (!corners.every(near)) return { w, h, data: d };
  const stack: number[] = []; const seen = new Uint8Array(w * h);
  const push = (x: number, y: number) => { if (x < 0 || y < 0 || x >= w || y >= h || seen[y * w + x] || !near(a(x, y))) return; seen[y * w + x] = 1; stack.push(y * w + x); };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); } for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (stack.length) { const c = stack.pop()!, x = c % w, y = (c / w) | 0; d[a(x, y) + 3] = 0; push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1); }
  return { w, h, data: d };
};
const bounds = (i: Rgba) => { let x0 = i.w, y0 = i.h, x1 = -1, y1 = -1; for (let y = 0; y < i.h; y++) for (let x = 0; x < i.w; x++) if (i.data[(y * i.w + x) * 4 + 3] >= 10) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return x1 < 0 ? null : { x0, y0, x1, y1 }; };

/** Makes a generated view usable: removes a plain background, then scales the figure to the reference figure's height (nearest neighbour, so pixels stay crisp)
 *  and puts it on a canvas the size of the reference, centred, with its feet where the reference's feet are. */
export function normalizeView(img: Rgba, ref: Rgba): Rgba {
  const keyed = clearBackground(img), b = bounds(keyed); if (!b) throw new Error("the generated image has no figure in it");
  const rb = bounds(ref); if (!rb) return keyed;
  const fw = b.x1 - b.x0 + 1, fh = b.y1 - b.y0 + 1, rh = rb.y1 - rb.y0 + 1, tw = Math.max(1, Math.round((fw * rh) / fh));
  const out = { w: ref.w, h: ref.h, data: new Uint8Array(ref.w * ref.h * 4) }, ox = Math.round((ref.w - tw) / 2), oy = rb.y1 + 1 - rh;
  for (let y = 0; y < rh; y++) for (let x = 0; x < tw; x++) {
    const sx = b.x0 + Math.min(fw - 1, Math.floor((x * fw) / tw)), sy = b.y0 + Math.min(fh - 1, Math.floor((y * fh) / rh)), dx = ox + x, dy = oy + y;
    if (dx < 0 || dy < 0 || dx >= out.w || dy >= out.h) continue; out.data.set(keyed.data.subarray((sy * keyed.w + sx) * 4, (sy * keyed.w + sx) * 4 + 4), (dy * out.w + dx) * 4);
  }
  return out;
}

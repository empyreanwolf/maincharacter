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

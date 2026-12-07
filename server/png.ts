import { PNG } from "pngjs";
import type { Rgba } from "../src/sprites.js";
export const decodePng = (buf: Buffer): Rgba => { const p = PNG.sync.read(buf); return { w: p.width, h: p.height, data: p.data }; };
export const encodePng = (i: Rgba): Buffer => { const p = new PNG({ width: i.w, height: i.h }); p.data = Buffer.from(i.data); return PNG.sync.write(p); };

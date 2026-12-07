import type { Rgba } from "../src/sprites.js";

/** A 80 x 80 test figure: head, torso, two legs and (optionally) two arms. */
export function figure(dx = 0, dy = 0, arms = true): Rgba {
  const w = 80, h = 80, data = new Uint8Array(w * h * 4);
  const box = (x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = ((y + dy) * w + x + dx) * 4; data.set([200, 80, 60, 255], i); } };
  box(27, 4, 36, 13); box(24, 14, 39, 33); box(26, 34, 31, 59); box(32, 34, 37, 59);
  if (arms) { box(16, 14, 23, 33); box(40, 14, 47, 33); }
  return { w, h, data };
}

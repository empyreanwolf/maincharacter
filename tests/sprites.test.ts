import { describe, expect, it } from "vitest";
import { cleanSheet } from "../src/sprites.js";

const sheet = (w: number, h: number) => ({ w, h, data: new Uint8Array(w * h * 4) });
const put = (s: { w: number; data: Uint8Array }, x: number, y: number, rgba: number[]) => s.data.set(rgba, (y * s.w + x) * 4);
const alpha = (s: { w: number; data: Uint8Array | Uint8ClampedArray }, x: number, y: number) => s.data[(y * s.w + x) * 4 + 3];
const blob = (s: ReturnType<typeof sheet>, x0: number, y0: number, n: number, rgba = [200, 120, 40, 255]) => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) put(s, x0 + x, y0 + y, rgba); };

describe("cleanSheet", () => {
  it("removes a floating speck but keeps the body", () => {
    const s = sheet(80, 40); blob(s, 10, 10, 20); put(s, 60, 5, [255, 255, 255, 255]);
    const r = cleanSheet(s, { frames: 2 });
    expect(alpha(r.image, 60, 5)).toBe(0); expect(alpha(r.image, 15, 15)).toBe(255);
    expect(r.report.specks).toBe(1);
  });
  it("keeps a small detail that touches or sits next to the body", () => {
    const s = sheet(80, 40); blob(s, 10, 10, 20); put(s, 30, 15, [200, 90, 40, 255]); put(s, 31, 15, [200, 90, 40, 255]);
    const r = cleanSheet(s, { frames: 2 });
    expect(alpha(r.image, 30, 15)).toBe(255); expect(alpha(r.image, 31, 15)).toBe(255);
  });
  it("keeps a big detached piece such as a slash arc", () => {
    const s = sheet(80, 40); blob(s, 5, 5, 10); blob(s, 40, 20, 8);
    expect(cleanSheet(s, { frames: 2 }).report.specks).toBe(0);
  });
  it("works frame by frame", () => {
    const s = sheet(80, 40); blob(s, 5, 5, 12); put(s, 38, 20, [255, 255, 255, 255]); // frame 1 edge speck
    put(s, 41, 20, [255, 255, 255, 255]); blob(s, 50, 5, 12);                         // frame 2 speck next to frame 1's
    expect(cleanSheet(s, { frames: 2 }).report.specks).toBe(2);
  });
  it("removes faint noise and pale outline pixels", () => {
    const s = sheet(40, 40); blob(s, 10, 10, 20); put(s, 3, 3, [10, 10, 10, 4]);
    for (let x = 10; x < 30; x++) put(s, x, 10, [250, 250, 250, 255]); // white top outline
    const r = cleanSheet(s, { frames: 1, defringe: 1 });
    expect(alpha(r.image, 3, 3)).toBe(0); expect(alpha(r.image, 15, 10)).toBe(0); expect(alpha(r.image, 15, 11)).toBe(255);
    expect(cleanSheet(s, { frames: 1, defringe: 0 }).report.fringe).toBe(0);
  });
});

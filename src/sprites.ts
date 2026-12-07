/** Sprite-sheet clean-up: removes floating specks and pale fringe pixels around a creature.
 *  Pure functions on RGBA buffers (no file or PNG code here). A sheet is `frames` equal frames side by side. */
export interface Rgba { w: number; h: number; data: Uint8Array | Uint8ClampedArray }
export interface CleanOptions {
  frames?: number;      // frames side by side (default: width / height, rounded)
  speck?: number;       // detached pieces smaller than this many pixels are removed (default 24)
  gap?: number;         // a small piece within this many pixels of a bigger one is kept, it is detail (default 2)
  minAlpha?: number;    // alpha below this becomes fully transparent (default 10)
  defringe?: number;    // passes that remove pale pixels on the outline (default 1, 0 = off)
}
export interface CleanReport { frames: number; specks: number; speckPixels: number; fringe: number; faint: number; perFrame: { speck: number; fringe: number }[] }

const N8: [number, number][] = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

export function cleanSheet(img: Rgba, opt: CleanOptions = {}): { image: Rgba; report: CleanReport } {
  const { w, h } = img;
  const frames = Math.max(1, opt.frames ?? Math.round(w / h));
  const speck = opt.speck ?? 24, gap = opt.gap ?? 2, minAlpha = opt.minAlpha ?? 10, passes = opt.defringe ?? 1;
  const d = new Uint8ClampedArray(img.data);
  const fw = Math.floor(w / frames);
  const rep: CleanReport = { frames, specks: 0, speckPixels: 0, fringe: 0, faint: 0, perFrame: [] };
  for (let f = 0; f < frames; f++) {
    const x0 = f * fw;
    const idx = (x: number, y: number) => ((y * w) + x0 + x) * 4 + 3;
    let sp = 0, fr = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < fw; x++) { const i = idx(x, y); if (d[i] > 0 && d[i] < minAlpha) { d[i] = 0; rep.faint++; } }
    // connected pieces
    const lab = new Int32Array(fw * h).fill(-1); const sizes: number[] = []; const cells: number[][] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < fw; x++) {
      if (d[idx(x, y)] === 0 || lab[y * fw + x] >= 0) continue;
      const id = sizes.length, stack = [y * fw + x], mine: number[] = []; lab[y * fw + x] = id;
      while (stack.length) {
        const c = stack.pop()!; mine.push(c); const cx = c % fw, cy = (c / fw) | 0;
        for (const [dx, dy] of N8) { const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= fw || ny >= h) continue; if (d[idx(nx, ny)] === 0 || lab[ny * fw + nx] >= 0) continue; lab[ny * fw + nx] = id; stack.push(ny * fw + nx); }
      }
      sizes.push(mine.length); cells.push(mine);
    }
    // keep every piece that is big, or small but near a big one
    const big = new Uint8Array(fw * h);
    sizes.forEach((s, id) => { if (s >= speck) for (const c of cells[id]) big[c] = 1; });
    const near = (c: number) => { const cx = c % fw, cy = (c / fw) | 0; for (let dy = -gap; dy <= gap; dy++) for (let dx = -gap; dx <= gap; dx++) { const nx = cx + dx, ny = cy + dy; if (nx >= 0 && ny >= 0 && nx < fw && ny < h && big[ny * fw + nx]) return true; } return false; };
    sizes.forEach((s, id) => {
      if (s >= speck) return;
      if (cells[id].some(near)) return;
      for (const c of cells[id]) d[idx(c % fw, (c / fw) | 0)] = 0;
      sp++; rep.specks++; rep.speckPixels += s;
    });
    // pale pixels on the outline
    for (let p = 0; p < passes; p++) {
      const kill: number[] = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < fw; x++) {
        const i = idx(x, y); if (d[i] === 0) continue;
        const r = d[i - 3], g = d[i - 2], b = d[i - 1]; const mn = Math.min(r, g, b), spread = Math.max(r, g, b) - mn;
        if (!(mn > 150 && spread < 45)) continue;
        let edge = false;
        for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) { const nx = x + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= fw || ny >= h || d[idx(nx, ny)] < 40) { edge = true; break; } }
        if (edge) kill.push(i);
      }
      for (const i of kill) d[i] = 0; fr += kill.length; rep.fringe += kill.length;
    }
    rep.perFrame.push({ speck: sp, fringe: fr });
  }
  return { image: { w, h, data: d }, report: rep };
}

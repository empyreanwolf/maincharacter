import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { ANIM_NAMES, DIRS, VIEWS, type View } from "../src/cutout.js";
import { autoChop } from "../src/chop.js";
import { decodePng, encodePng } from "../server/png.js";
import { CutoutStore } from "../server/cutout-store.js";
import { Store } from "../server/store.js";
import { makeServer } from "../server/api.js";
import { exportCutout } from "../tools/export-cutout.js";
import { figure } from "./helpers.js";

const tmp = (p: string) => mkdtempSync(join(tmpdir(), p));
function setup(views: readonly View[] = VIEWS) {
  const cs = new CutoutStore(tmp("cu-")), chars = new Store(tmp("ch-")); const img = figure();
  cs.save({ schema: 1, character: "ranger", params: {}, views: Object.fromEntries(views.map((v) => [v, { image: `${v}.png`, parts: autoChop(img, v).parts }])) });
  for (const v of views) cs.putView("ranger", v, encodePng(img));
  return { cs, chars };
}

describe("export", () => {
  it("writes part PNGs at full size and one JSON with 8 directions x 8 animations", () => {
    const { cs, chars } = setup(); const out = tmp("out-");
    const r = exportCutout(cs, chars, "ranger", out); const j = JSON.parse(readFileSync(join(out, "ranger", "cutout_export.json"), "utf8"));
    expect(Object.keys(j.dirs).sort()).toEqual([...DIRS].sort()); expect(j.dirs.w).toEqual({ view: "side", mirror: true });
    expect(Object.keys(j.animations).sort()).toEqual([...ANIM_NAMES].sort()); for (const a of ANIM_NAMES) expect(Object.keys(j.animations[a]).sort()).toEqual([...DIRS].sort());
    const head = j.views.front.parts.find((p: any) => p.name === "head"); const png = decodePng(readFileSync(join(out, "ranger", "parts", "front_head.png")));
    expect([png.w, png.h]).toEqual([head.rect.w, head.rect.h]);
    expect(j.rig.arm).toBe(12); expect(r.files).toContain(join(out, "ranger", "cutout_player.gd")); expect(existsSync(join(out, "ranger", "cutout_player.gd"))).toBe(true);
  });
  it("refuses a cutout with a broken joint and writes nothing", () => {
    const { cs, chars } = setup(); const c = cs.get("ranger")!; c.views.front!.parts.find((p) => p.name === "leg_a_up")!.pivot = [70, 70]; cs.save(c);
    const out = tmp("out-"); expect(() => exportCutout(cs, chars, "ranger", out)).toThrow("gap at joint"); expect(existsSync(join(out, "ranger"))).toBe(false);
  });
  it("exports with only one view, using it as a stand-in, and says so", () => {
    const { cs, chars } = setup(["side"]); const out = tmp("out-"); const r = exportCutout(cs, chars, "ranger", out);
    expect(r.warnings.join("\n")).toContain("missing view for n"); const j = JSON.parse(readFileSync(join(out, "ranger", "cutout_export.json"), "utf8")); expect(j.dirs.n).toEqual({ view: "side", mirror: false }); expect(Object.keys(j.views)).toEqual(["side"]);
  });
  it("never writes outside the folder, whatever the part names say", () => {
    const { cs, chars } = setup(); const out = tmp("out-"); const c = cs.get("ranger")!; c.views.front!.parts[0].name = "../../../../../../tmp/mc_pwned" as any; cs.save(c);
    expect(() => exportCutout(cs, chars, "ranger", out)).toThrow("is not a body part"); expect(existsSync("/tmp/mc_pwned.png")).toBe(false); expect(existsSync(join(out, "ranger"))).toBe(false);
  });
  it("exports the scale that turns the view into game units", () => {
    const { cs, chars } = setup(); const c = cs.get("ranger")!; for (const v of VIEWS) c.views[v]!.size = [80, 80]; cs.save(c); const out = tmp("out-"); exportCutout(cs, chars, "ranger", out);
    expect(JSON.parse(readFileSync(join(out, "ranger", "cutout_export.json"), "utf8")).views.front.pixel_scale).toBe(0.8);
  });
  it("needs a cutout and a character", () => {
    const { cs, chars } = setup(); expect(() => exportCutout(new CutoutStore(tmp("cu-")), chars, "ranger", tmp("o-"))).toThrow("no cutout"); expect(() => exportCutout(cs, chars, "nobody", tmp("o-"))).toThrow("no such character");
  });
  it("the api exports only into a folder under the configured export folder", async () => {
    const { cs, chars } = setup(); const root = tmp("exp-");
    const s = makeServer(chars, "web", "", {}, { store: cs, gen: null, exportDir: root }); await new Promise<void>((ok) => s.listen(0, "127.0.0.1", ok)); const b = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
    const post = (out?: string) => fetch(b + "/cutouts/ranger/export", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(out === undefined ? {} : { out }) });
    for (const o of ["../x", "/etc", "a/../../x"]) expect((await post(o)).status, o).toBe(400);
    expect((await post()).status).toBe(200); expect(existsSync(join(root, "ranger", "cutout_export.json"))).toBe(true);
    expect((await post("game")).status).toBe(200); expect(existsSync(join(root, "game", "ranger", "cutout_export.json"))).toBe(true); s.close();
  });
});

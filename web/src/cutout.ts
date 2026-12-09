/** The Cutout tab: drop views, chop, drag joints, preview every animation in every direction, check, export. */
import { ANIM_NAMES, DIRS, VIEWS, generateAnimation, nearestView, presetParams, sampleAnimation, twoBoneReach, type AnimName, type AnimParams, type Character, type Cutout, type Dir, type Part, type View } from "../../src/index.js";

type Kid = Node | string | null;
function el(tag: string, props: Record<string, any> = {}, ...kids: Kid[]): HTMLElement {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k === "on") for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn as any); else if (k === "class") e.className = v; else if (v === true) e.setAttribute(k, ""); else if (v !== false && v != null) e.setAttribute(k, String(v)); }
  for (const kid of kids) if (kid != null) e.append(kid);
  return e;
}
async function call(path: string, method = "GET", body?: unknown, png = false) {
  const r = await fetch(path, { method, headers: { "content-type": png ? "image/png" : "application/json" }, body: body === undefined ? undefined : png ? (body as ArrayBuffer) : JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error ?? r.statusText); return j;
}
const Z = 4, PZ = 3;
/** The way each direction faces, as an aim angle in game space (0 = right, y down). */
const FACING: Record<Dir, number> = { e: 0, se: Math.PI / 4, s: Math.PI / 2, sw: (3 * Math.PI) / 4, w: Math.PI, nw: (-3 * Math.PI) / 4, n: -Math.PI / 2, ne: -Math.PI / 4 };

export function mountCutout(root: HTMLElement, getChar: () => Character | null) {
  let aimOn = true, cut: Cutout | null = null, id = "", view: View = "front", anim: AnimName = "walk", dir: Dir = "e", t0 = performance.now(), bust = Date.now();
  const imgs = new Map<string, HTMLImageElement>();
  const imageFor = (v: View) => { const k = `${id}/${v}/${bust}`; let i = imgs.get(k); if (!i) { i = new Image(); i.src = `/cutouts/${id}/views/${v}?t=${bust}`; imgs.set(k, i); } return i; };
  const say = (t: string, cls = "") => { const s = root.querySelector(".cut-status"); if (s) { s.textContent = t; s.className = "cut-status " + cls; } };
  const params = (c: Character): Record<AnimName, AnimParams> => ({ ...presetParams(c), ...(cut?.params ?? {}) }) as Record<AnimName, AnimParams>;
  const save = async () => { if (!cut) return; await call(`/cutouts/${id}`, "PUT", cut); await checks(); };

  async function load() {
    const c = getChar(); if (!c) { root.replaceChildren(el("div", { class: "hint" }, "Pick a character first.")); return; }
    id = c.id; bust = Date.now(); const have: string[] = await call("/cutouts").catch(() => []); cut = have.includes(id) ? await call(`/cutouts/${id}`).catch(() => null) : null;
    render();
    await checks();
  }
  async function checks() {
    const box = root.querySelector(".checks"); if (!box) return;
    if (!cut) { box.replaceChildren(el("div", { class: "hint" }, "No cutout yet: drop a view above.")); return; }
    try {
      const r = await call(`/cutouts/${id}/check`);
      box.replaceChildren(el("div", { class: r.ok ? "ok cut-ok" : "err cut-ok" }, r.ok ? "Checks pass" : "Fix the errors below"), ...r.issues.map((i: any) => el("div", { class: `cut-issue ${i.level === "error" ? "err" : "warn"}` }, i.msg)));
    } catch (e) { box.replaceChildren(el("div", { class: "hint" }, "No cutout yet: drop a view above.")); }
  }
  async function upload(v: View, f: File) {
    try { say("uploading…"); await call(`/cutouts/${id}/views/${v}`, "PUT", await f.arrayBuffer(), true); const r = await call(`/cutouts/${id}/chop?view=${v}`, "POST"); view = v; say(r.warnings.length ? r.warnings.join("; ") : "chopped", r.warnings.length ? "warn" : "ok"); await load(); }
    catch (e) { say((e as Error).message, "err"); await load(); }
  }

  function stage(): HTMLElement {
    const box = el("div", { class: "stage" }); const v = cut?.views[view]; if (!v) return el("div", { class: "hint" }, `No ${view} view yet.`);
    const im = imageFor(view); im.className = "stage-img"; (im as HTMLElement).style.width = "auto"; box.append(im);
    const place = () => { const w = im.naturalWidth * Z; im.style.width = w + "px"; };
    if (im.complete) place(); else im.addEventListener("load", place, { once: true });
    for (const p of v.parts) {
      box.append(el("div", { class: "box", title: p.name, style: `left:${p.rect.x * Z}px;top:${p.rect.y * Z}px;width:${p.rect.w * Z}px;height:${p.rect.h * Z}px` }));
      const hnd = el("div", { class: "handle", "data-part": p.name, title: `${p.name} box: drag the corner`, style: `left:${(p.rect.x + p.rect.w) * Z}px;top:${(p.rect.y + p.rect.h) * Z}px` });
      hnd.addEventListener("pointerdown", (e) => { (e as PointerEvent).preventDefault(); hnd.setPointerCapture((e as PointerEvent).pointerId); });
      hnd.addEventListener("pointermove", (e) => { if (!hnd.hasPointerCapture((e as PointerEvent).pointerId)) return; const r = box.getBoundingClientRect(); p.rect = { ...p.rect, w: Math.max(1, Math.round(((e as PointerEvent).clientX - r.left) / Z) - p.rect.x), h: Math.max(1, Math.round(((e as PointerEvent).clientY - r.top) / Z) - p.rect.y) }; hnd.style.left = (p.rect.x + p.rect.w) * Z + "px"; hnd.style.top = (p.rect.y + p.rect.h) * Z + "px"; });
      hnd.addEventListener("pointerup", async (e) => { hnd.releasePointerCapture((e as PointerEvent).pointerId); await save().then(load).catch((x) => say(x.message, "err")); });
      box.append(hnd);
      const dot = el("div", { class: "joint", "data-part": p.name, title: `${p.name} joint`, style: `left:${p.pivot[0] * Z}px;top:${p.pivot[1] * Z}px` });
      dot.addEventListener("pointerdown", (e) => { (e as PointerEvent).preventDefault(); dot.setPointerCapture((e as PointerEvent).pointerId); });
      dot.addEventListener("pointermove", (e) => { if (!dot.hasPointerCapture((e as PointerEvent).pointerId)) return; const r = box.getBoundingClientRect(); const x = Math.round(((e as PointerEvent).clientX - r.left) / Z), y = Math.round(((e as PointerEvent).clientY - r.top) / Z); p.pivot = [x, y]; dot.style.left = x * Z + "px"; dot.style.top = y * Z + "px"; });
      dot.addEventListener("pointerup", async (e) => { dot.releasePointerCapture((e as PointerEvent).pointerId); await save().catch((x) => say(x.message, "err")); });
      box.append(dot);
    }
    return box;
  }

  function render() {
    const c = getChar()!;
    const slots = VIEWS.map((v) => {
      const inp = el("input", { type: "file", accept: "image/png", "data-view": v }) as HTMLInputElement;
      inp.addEventListener("change", () => { const f = inp.files?.[0]; if (f) void upload(v, f); });
      return el("div", { class: "slot" + (v === view ? " sel" : ""), "data-view": v },
        el("div", { class: "inline" }, el("b", {}, v.replace("_", " ")), cut?.views[v] ? el("span", { class: "ok" }, "✓") : el("span", { class: "hint" }, "empty")), inp,
        el("div", { class: "inline" }, el("button", { on: { click: () => { view = v; render(); void checks(); } } }, "Edit"), el("button", { on: { click: async () => { try { say("generating…"); await call(`/cutouts/${id}/generate-views?view=${v}`, "POST"); say("generated", "ok"); await load(); } catch (e) { say((e as Error).message, "err"); } } } }, "Generate")));
    });
    const p = params(c)[anim];
    const num = (k: keyof AnimParams) => { const i = el("input", { type: "number", step: "0.05", value: String(p[k]), "data-param": k }) as HTMLInputElement; i.addEventListener("change", async () => { if (!cut) return; cut.params = { ...cut.params, [anim]: { ...p, [k]: Number(i.value) } }; await save().catch((x) => say(x.message, "err")); render(); }); return el("label", {}, k + " ", i); };
    const pick = (opts: readonly string[], cur: string, on: (v: string) => void, name: string) => { const s = el("select", { "data-pick": name }, ...opts.map((o) => el("option", { value: o, selected: o === cur }, o))) as HTMLSelectElement; s.addEventListener("change", () => { on(s.value); t0 = performance.now(); render(); }); return s; };
    root.replaceChildren(
      el("div", { class: "cut-props" }),
      el("div", { class: "hint" }, `Cutout for ${c.name}. Drop a PNG into a slot: it is chopped for you. Drag the yellow joints to fix any wrong ones.`),
      el("div", { class: "slots" }, ...slots),
      el("div", { class: "cut-cols" },
        el("div", {}, el("h4", {}, `Parts: ${view.replace("_", " ")} view`), el("div", { class: "inline" }, el("button", { on: { click: async () => { try { const r = await call(`/cutouts/${id}/chop?view=${view}`, "POST"); say(r.warnings.join("; ") || "chopped", r.warnings.length ? "warn" : "ok"); await load(); } catch (e) { say((e as Error).message, "err"); } } } }, "Chop again")), stage()),
        el("div", {}, el("h4", {}, "Preview"), el("div", { class: "inline" }, pick(ANIM_NAMES, anim, (v) => (anim = v as AnimName), "anim"), pick(DIRS, dir, (v) => (dir = v as Dir), "dir")),
          el("canvas", { id: "cutPreview", width: 320, height: 320 }), el("label", { class: "inline" }, el("input", { type: "checkbox", checked: aimOn, "data-aim": "1", on: { change: (e: any) => { aimOn = e.target.checked; } } }), "Weapon arm reaches the weapon hand (ring)"), el("div", { class: "inline" }, num("cycle"), num("swing"), num("bob"), num("lean")),
          el("h4", {}, "Checks"), el("div", { class: "checks" }), el("div", { class: "inline" }, el("button", { class: "pri", on: { click: async () => { try { const r = await call(`/cutouts/${id}/export`, "POST", {}); say(`exported ${r.files.length} files`, "ok"); } catch (e) { say((e as Error).message, "err"); } } } }, "Export"), el("span", { class: "cut-status" })))),
    );
    void checks(); void props();
  }

  async function props() {
    const box = root.querySelector(".cut-props"); if (!box) return;
    const list: any[] = (await call("/cutout-proposals").catch(() => [])).filter((p: any) => p.character === id);
    box.replaceChildren(...list.map((p) => el("div", { class: "banner cut-prop" }, el("b", {}, "Claude proposes a cutout change"), el("div", { class: "hint" }, `${p.note || "no note"}: ${p.changes.join(", ") || "no changes"}`),
      el("div", { class: "inline" }, el("button", { class: "pri", on: { click: async () => { await call(`/cutout-proposals/${p.id}/accept`, "POST").catch((x) => say(x.message, "err")); await load(); } } }, "Accept"), el("button", { on: { click: async () => { await call(`/cutout-proposals/${p.id}/reject`, "POST").catch(() => 0); await props(); } } }, "Reject")))));
  }

  function paint() {
    if (root.hidden || !cut) return; const cv = root.querySelector("#cutPreview") as HTMLCanvasElement | null; const c = getChar(); if (!cv || !c) return;
    const ctx = cv.getContext("2d")!; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.imageSmoothingEnabled = false;
    let n; try { n = nearestView(cut, dir); } catch { return; }
    const image = imageFor(n.view), parts = cut.views[n.view]!.parts; if (!image.complete || !image.naturalWidth || !parts.length) return;
    const s = sampleAnimation(generateAnimation(anim, params(c)[anim], dir), (performance.now() - t0) / 1000);
    const by = new Map<string, Part>(parts.map((q) => [q.name, q])), torso = by.get("torso"); if (!torso) return;
    const feet = [torso.pivot[0], Math.max(...parts.map((q) => q.rect.y + q.rect.h))];
    // matrices from the feet point (no scale, no mirror); the picture is drawn through `base` on top of them
    const chain = () => { const world = new Map<string, DOMMatrix>(); const wm = (q: Part): DOMMatrix => { let m = world.get(q.name); if (m) return m; const par = q.parent ? by.get(q.parent) : null, pm = par ? wm(par) : new DOMMatrix(), pp = par ? par.pivot : feet, a = s[q.name];
      m = pm.translate(q.pivot[0] - pp[0] + a.pos[0], q.pivot[1] - pp[1] + a.pos[1]).rotate((a.rot * 180) / Math.PI); world.set(q.name, m); return m; }; return wm; };
    // the weapon hand: the arm reaches for the point where the rig holds the weapon (as the game does), except in animations that move the arm themselves
    const up = by.get("arm_weapon_up"), lo = by.get("arm_weapon_lo"); let hand: [number, number] | null = null;
    if (aimOn && up && lo && !["attack_melee", "hurt", "death"].includes(anim)) {
      const w0 = chain(), o = w0(up), pm = up.parent ? w0(by.get(up.parent)!) : new DOMMatrix(), k = (cut.views[n.view]!.size?.[1] ?? c.sprites.size) / c.sprites.size;
      const g = [c.rig.shoulder[0] + Math.cos(FACING[dir]) * c.rig.arm, c.rig.shoulder[1] + Math.sin(FACING[dir]) * c.rig.arm];
      hand = [(n.mirror ? -g[0] : g[0]) * k, g[1] * k]; const r = twoBoneReach(up.rect.h, lo.rect.h, [o.e, o.f], hand, Math.atan2(pm.b, pm.a)); s.arm_weapon_up.rot = r.up; s.arm_weapon_lo.rot = r.lo;
    }
    const base = new DOMMatrix().translate(cv.width / 2, cv.height - 24).scale(n.mirror ? -PZ : PZ, PZ), wm = chain();
    for (const q of [...parts].sort((a, b) => a.z - b.z)) { ctx.setTransform(base.multiply(wm(q))); ctx.drawImage(image, q.rect.x, q.rect.y, q.rect.w, q.rect.h, q.rect.x - q.pivot[0], q.rect.y - q.pivot[1], q.rect.w, q.rect.h); }
    if (hand) { ctx.setTransform(1, 0, 0, 1, 0, 0); const pt = base.transformPoint({ x: hand[0], y: hand[1] }); ctx.strokeStyle = "#f2b84b"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(pt.x, pt.y, 5, 0, 7); ctx.stroke(); }
  }
  setInterval(paint, 33);
  let tick = 0;
  setInterval(() => { if (root.hidden) return; const cur = getChar(); if (cur && cur.id !== id) void load(); else if (++tick % 6 === 0) void props(); }, 500);
  root.addEventListener("show", () => void load());
}

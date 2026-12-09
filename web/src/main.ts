import { derive, gunPose, ranger, rigCheck, validate, type Character, type GunMount } from "../../src/index.js";

import { mountCutout } from "./cutout.js";

type Any = any;
const $ = (id: string) => document.getElementById(id)!;
function h(tag: string, props: Any = {}, ...kids: (Node | string | null)[]): HTMLElement {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k === "on") for (const [ev, fn] of Object.entries(v as Any)) e.addEventListener(ev, fn as Any); else if (k === "class") e.className = v as string; else if (v === true) e.setAttribute(k, ""); else if (v !== false && v != null) e.setAttribute(k, String(v)); }
  for (const kid of kids) if (kid != null) e.append(kid);
  return e;
}
async function api(path: string, method = "GET", body?: unknown) {
  const r = await fetch(path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.errors?.join("; ") ?? j.error ?? r.statusText); return j;
}
const status = (t: string, cls = "") => { const s = $("status"); s.textContent = t; s.className = cls; };

let all: Character[] = []; let cur: Character | null = null; let isNew = false; let dirty = false;
let aim = 0; let gunIdx = 0; let pick: "shoulder" | "grip" | "muzzle" | "" = ""; let sweep = true;
const imgs = new Map<string, HTMLImageElement>();
function img(url: string): HTMLImageElement | null {
  let i = imgs.get(url); if (!i) { i = new Image(); i.onload = () => draw(); i.onerror = () => { (i as Any).bad = true; }; i.src = url; imgs.set(url, i); }
  return i.complete && !(i as Any).bad && i.naturalWidth ? i : null;
}
const touch = () => { dirty = true; draw(); report(); };

function slider(o: Any, key: string, label: string, min: number, max: number, step = 1) {
  const v = h("span", { class: "v" }, String(o[key]));
  const i = h("input", { type: "range", min, max, step, value: o[key] }) as HTMLInputElement;
  i.addEventListener("input", () => { o[key] = Number(i.value); v.textContent = i.value; touch(); });
  return h("div", { class: "row" }, h("label", {}, label), i, v);
}
const group = (title: string, ...kids: HTMLElement[]) => h("fieldset", {}, h("legend", {}, title), ...kids);

function renderList() { const l = $("list"); l.innerHTML = ""; for (const c of all) l.append(h("div", { class: "item" + (cur?.id === c.id ? " sel" : ""), on: { click: () => open(c) } }, c.name, h("div", { class: "hint" }, c.id))); }
function open(c: Character) { cur = JSON.parse(JSON.stringify(c)); isNew = false; dirty = false; gunIdx = 0; renderList(); render(); draw(); report(); }

function render() {
  const f = $("form"); f.innerHTML = ""; if (!cur) return; const c = cur;
  f.append(
    group("Who", h("div", { class: "inline" }, h("label", {}, "Name"), h("input", { value: c.name, on: { input: (e: Any) => { c.name = e.target.value; dirty = true; } } }), h("label", {}, "Id"), isNew ? h("input", { value: c.id, on: { input: (e: Any) => { c.id = e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"); dirty = true; } } }) : h("b", {}, c.id)),
      h("div", { class: "inline" }, h("label", {}, "Sprite folder"), h("input", { value: c.sprites.dir, on: { change: (e: Any) => { c.sprites.dir = e.target.value; draw(); } } })), slider(c.sprites, "size", "Drawn size (px)", 16, 128)),
    group("Movement (px/s)", slider(c.movement, "walk", "Walk", 20, 400, 5), slider(c.movement, "run", "Run", 20, 600, 5), slider(c.movement, "crawl", "Crawl", 10, 200, 5), slider(c.movement, "accel", "Speed up", 200, 8000, 100), slider(c.movement, "brake", "Brake", 200, 8000, 100)),
    group("Health and body", slider(c.health, "half_hearts", "Half hearts", 1, 40), slider(c.hitbox, "radius", "Hitbox radius", 2, 40)),
    group("Dodge", slider(c.dodge, "charges", "Charges", 0, 6), slider(c.dodge, "recharge", "Recharge (s)", 0.2, 10, 0.1), slider(c.dodge, "speed", "Speed", 100, 1200, 10), slider(c.dodge, "time", "Duration (s)", 0.03, 0.6, 0.01), slider(c.dodge, "invincible", "Invincible (s)", 0, 1, 0.05)),
    group("Noise (how far animals hear you)", slider(c.noise, "walk", "Walk", 0, 800, 10), slider(c.noise, "run", "Run", 0, 800, 10), slider(c.noise, "crawl", "Crawl", 0, 800, 10)),
    group("Pickups", slider(c.pickup, "magnet_range", "Magnet range", 0, 400, 5), slider(c.pickup, "collect_range", "Collect range", 4, 100), slider(c.pickup, "magnet_speed", "Magnet speed", 10, 1000, 10)),
    group("Hands", slider(c.rig, "arm", "Arm length", 0, 40), h("div", { class: "inline" }, h("button", { on: { click: () => { pick = "shoulder"; status("click the body in the preview to place the shoulder"); } } }, "Place shoulder (click preview)"), h("span", { class: "hint" }, `shoulder ${c.rig.shoulder.join(", ")}`))),
    group("Guns", h("div", { class: "inline" }, ...c.guns.map((g, i) => h("button", { class: i === gunIdx ? "pri" : "", on: { click: () => { gunIdx = i; render(); draw(); } } }, g.id)), h("button", { on: { click: addGun } }, "+ gun")),
      c.guns[gunIdx] ? gunPanel(c, c.guns[gunIdx]) : h("div")),
  );
}
function addGun() { if (!cur) return; const id = prompt("Gun id (its sprite is gun_<id>_held.png)", "rifle")?.toLowerCase().replace(/[^a-z0-9_]/g, "_"); if (!id) return; cur.guns.push({ id, grip: [10, 20], muzzle: [30, 14] }); gunIdx = cur.guns.length - 1; touch(); render(); }
function gunPanel(c: Character, g: GunMount) {
  const cv = h("canvas", { width: 320, height: 320 }) as HTMLCanvasElement; const px = 10;
  const info = h("div", { class: "hint", id: "gunInfo" });
  const paint = () => { info.textContent = `grip ${g.grip.join(", ")}   muzzle ${(g.muzzle ?? g.grip).join(", ")}`; const x = cv.getContext("2d")!; x.imageSmoothingEnabled = false; x.fillStyle = "#2a5a2a"; x.fillRect(0, 0, 320, 320); const i = img(`/assets/all/gun/gun_${g.id}_held.png`); if (i) x.drawImage(i, 0, 0, 320, 320); else { x.fillStyle = "#fff"; x.fillText("no sprite gun_" + g.id + "_held.png", 10, 20); }
    for (const [v, col, t] of [[g.grip, "#ff3", "grip"], [g.muzzle ?? g.grip, "#f55", "muzzle"]] as const) { x.strokeStyle = col; x.lineWidth = 2; x.beginPath(); x.moveTo(v[0] * px - 10, v[1] * px); x.lineTo(v[0] * px + 10, v[1] * px); x.moveTo(v[0] * px, v[1] * px - 10); x.lineTo(v[0] * px, v[1] * px + 10); x.stroke(); x.fillStyle = col; x.fillText(t, v[0] * px + 8, v[1] * px - 6); } };
  let which: "grip" | "muzzle" = "grip";
  cv.addEventListener("click", (e) => { const r = cv.getBoundingClientRect(); const x = Math.round(((e.clientX - r.left) / r.width) * 32), y = Math.round(((e.clientY - r.top) / r.height) * 32); g[which] = [Math.max(0, Math.min(32, x)), Math.max(0, Math.min(32, y))]; paint(); touch(); });
  const tog = h("div", { class: "inline" }, h("button", { on: { click: () => { which = "grip"; } } }, "Set grip (yellow)"), h("button", { on: { click: () => { which = "muzzle"; } } }, "Set muzzle (red)"),
    h("button", { class: "danger", on: { click: () => { if (c.guns.length > 1) { c.guns.splice(gunIdx, 1); gunIdx = 0; if (!c.guns.some((x) => x.id === c.default_gun)) c.default_gun = c.guns[0].id; touch(); render(); } } } }, "Remove gun"),
    h("button", { on: { click: () => { c.default_gun = g.id; touch(); } } }, "Make default"));
  setTimeout(paint, 0); imgs.forEach(() => 0); (cv as Any)._paint = paint; return h("div", {}, tog, info, h("div", { class: "hint" }, "Click the gun to set the point: the hand holds the yellow grip, bullets leave the red muzzle."), cv);
}

// ---- preview ----
const view = h("canvas", { width: 420, height: 380 }) as HTMLCanvasElement; const Z = 4;
view.addEventListener("mousemove", (e) => { if (!cur) return; const r = view.getBoundingClientRect(); const mx = ((e.clientX - r.left) / r.width) * view.width, my = ((e.clientY - r.top) / r.height) * view.height; const ox = view.width / 2, oy = view.height * 0.62; aim = Math.atan2(my - (oy + cur.rig.shoulder[1] * Z), mx - (ox + cur.rig.shoulder[0] * Z)); draw(); });
view.addEventListener("click", (e) => { if (!cur || pick !== "shoulder") return; const r = view.getBoundingClientRect(); const mx = ((e.clientX - r.left) / r.width) * view.width, my = ((e.clientY - r.top) / r.height) * view.height; cur.rig.shoulder = [Math.round((mx - view.width / 2) / Z), Math.round((my - view.height * 0.62) / Z)]; pick = ""; status(""); render(); touch(); });
function draw() {
  const x = view.getContext("2d")!; x.imageSmoothingEnabled = false; x.clearRect(0, 0, view.width, view.height); x.fillStyle = "#2a5a2a"; x.fillRect(0, 0, view.width, view.height);
  if (!cur) return; const c = cur; const ox = view.width / 2, oy = view.height * 0.62; const g = c.guns[Math.min(gunIdx, c.guns.length - 1)]; if (!g) return;
  const P = gunPose(c, g, aim); const name = c.sprites.dir.split("/").pop();
  const body = img(`/assets/${c.sprites.dir}/${name}_idle.png`); const gun = img(`/assets/all/gun/gun_${g.id}_held.png`);
  const drawBody = () => { if (body) { const fh = body.naturalHeight; x.save(); if (Math.cos(aim) < 0) { x.translate(ox, 0); x.scale(-1, 1); x.translate(-ox, 0); } x.drawImage(body, 0, 0, fh, fh, ox - (c.sprites.size / 2) * Z, oy + (-8 - c.sprites.size / 2) * Z, c.sprites.size * Z, c.sprites.size * Z); x.restore(); } else { x.fillStyle = "#c96"; x.fillRect(ox - 10 * Z, oy - 40 * Z, 20 * Z, 44 * Z); } };
  const drawGun = () => { if (!gun) return; x.save(); x.translate(ox + P.hand[0] * Z, oy + P.hand[1] * Z); x.rotate(P.angle); x.scale(P.flip ? -1 : 1, 1); x.drawImage(gun, -g.grip[0] * Z, -g.grip[1] * Z, 32 * Z, 32 * Z); x.restore(); };
  x.fillStyle = "rgba(0,0,0,.25)"; x.beginPath(); x.ellipse(ox, oy + 2 * Z, c.hitbox.radius * Z, c.hitbox.radius * Z * 0.4, 0, 0, 7); x.fill();
  if (Math.sin(aim) < 0) { drawGun(); drawBody(); } else { drawBody(); drawGun(); }
  x.lineWidth = 1.5; x.strokeStyle = "#7df"; x.beginPath(); x.arc(ox, oy, c.hitbox.radius * Z, 0, 7); x.stroke();
  x.strokeStyle = "rgba(255,255,255,.35)"; x.beginPath(); x.arc(ox + c.rig.shoulder[0] * Z, oy + c.rig.shoulder[1] * Z, c.rig.arm * Z, 0, 7); x.stroke();
  if (sweep) { x.fillStyle = "rgba(255,80,80,.55)"; for (let d = 0; d < 360; d += 6) { const q = gunPose(c, g, (d * Math.PI) / 180); x.fillRect(ox + q.muzzle[0] * Z - 1.5, oy + q.muzzle[1] * Z - 1.5, 3, 3); } }
  x.fillStyle = "#ff3"; x.beginPath(); x.arc(ox + P.hand[0] * Z, oy + P.hand[1] * Z, 3, 0, 7); x.fill();
  x.fillStyle = "#f55"; x.beginPath(); x.arc(ox + P.muzzle[0] * Z, oy + P.muzzle[1] * Z, 3, 0, 7); x.fill();
  x.strokeStyle = "#fff"; x.beginPath(); x.moveTo(ox - 6, oy); x.lineTo(ox + 6, oy); x.moveTo(ox, oy - 6); x.lineTo(ox, oy + 6); x.stroke();
  const gp = document.querySelector("#form canvas") as Any; gp?._paint?.();
}

function report() {
  const s = $("side"); const keep = s.querySelector("#proposals"); s.innerHTML = ""; if (keep) s.append(keep);
  s.append(h("div", { class: "hint" }, "Move the mouse over the preview to turn the character. Yellow = hand, red = muzzle, red dots = where the muzzle goes in a full turn, blue = hitbox, white ring = arm reach."), view,
    h("label", { class: "inline" }, h("input", { type: "checkbox", checked: sweep, on: { change: (e: Any) => { sweep = e.target.checked; draw(); } } }), "Show muzzle sweep"));
  if (!cur) return; const errs = validate(cur);
  s.append(h("h4", {}, "Checks"));
  if (errs.length) s.append(...errs.map((e) => h("div", { class: "err" }, "✕ " + e)));
  else { const r = rigCheck(cur); s.append(h("div", { class: r.ok ? "ok" : "err" }, r.ok ? "✓ valid, guns stay on the hand through a full turn" : "✕ rig problems")); for (const i of r.issues) s.append(h("div", { class: i.level === "error" ? "err" : "warn" }, `${i.level === "error" ? "✕" : "!"} ${i.gun ? i.gun + ": " : ""}${i.msg}`));
    const d = derive(cur) as Any; s.append(h("h4", {}, "What it feels like"), h("table", {}, ...[["Cross 1000 px walking", d.seconds_to_cross_1000px.walk + " s"], ["Cross 1000 px running", d.seconds_to_cross_1000px.run + " s"], ["Dodge distance", d.dodge_distance + " px"], ["Dodges per minute", d.dodge_charges_per_minute], ["Time to full run speed", d.time_to_full_speed_run + " s"], ["Stopping distance (run)", d.stopping_distance_run + " px"], ["Hearts", d.hearts]].map(([a, b]) => h("tr", {}, h("td", {}, String(a)), h("td", {}, String(b)))))); }
  s.append(h("h4", {}, "Sprite clean-up"), spriteTool());
}
function spriteTool() {
  const rep = h("div", { class: "hint" }, "Pick a sprite sheet PNG: removes floating specks and pale outline pixels."); let cleaned = ""; let fname = "sprite.png";
  const input = h("input", { type: "file", accept: "image/png" }) as HTMLInputElement;
  input.addEventListener("change", async () => { const f = input.files?.[0]; if (!f) return; fname = f.name; const buf = new Uint8Array(await f.arrayBuffer()); let b = ""; for (const v of buf) b += String.fromCharCode(v); const r = await api("/sprites/clean", "POST", { png_b64: btoa(b) }); cleaned = r.png_b64; const p = r.report; rep.textContent = `${p.specks} specks (${p.speckPixels} px) and ${p.fringe} pale outline px removed`; });
  return h("div", {}, input, rep, h("button", { on: { click: () => { if (cleaned) h("a", { href: "data:image/png;base64," + cleaned, download: fname.replace(/\.png$/, "") + "_clean.png" }).click(); } } }, "Download cleaned PNG"));
}

async function reload() { all = await api("/characters"); renderList(); await loadProposals(); }
async function loadProposals() {
  const ps = await api("/proposals"); let box = $("side").querySelector("#proposals"); if (box) box.remove();
  if (!ps.length) return; box = h("div", { id: "proposals" }, ...ps.map((p: Any) => h("div", { class: "banner" }, h("b", {}, `Claude proposes: ${p.character.name}`), h("div", { class: "hint" }, p.note || ""), ...p.changes.slice(0, 12).map((c: Any) => h("div", {}, `${c.path}: ${JSON.stringify(c.from)} → ${JSON.stringify(c.to)}`)),
    h("div", { class: "inline" }, h("button", { class: "pri", on: { click: async () => { await api(`/proposals/${p.id}/accept`, "POST"); await reload(); status("accepted", "ok"); } } }, "Accept"), h("button", { on: { click: async () => { await api(`/proposals/${p.id}/reject`, "POST"); await loadProposals(); } } }, "Reject")))));
  $("side").prepend(box);
}
$("bNew").onclick = () => { cur = ranger(); cur.id = "new_character"; cur.name = "New character"; isNew = true; dirty = true; renderList(); render(); draw(); report(); };
$("bSave").onclick = async () => { if (!cur) return; try { await api(isNew ? "/characters" : `/characters/${cur.id}`, isNew ? "POST" : "PUT", cur); isNew = false; dirty = false; await reload(); status("saved", "ok"); } catch (e) { status(String((e as Error).message), "err"); } };
$("bDel").onclick = async () => { if (!cur || isNew || !confirm(`Delete ${cur.name}?`)) return; await api(`/characters/${cur.id}`, "DELETE"); cur = null; await reload(); render(); report(); };
const cutRoot = $("cutout"); mountCutout(cutRoot, () => cur);
$("bCutout").onclick = () => { const on = cutRoot.hidden; cutRoot.hidden = !on; $("form").hidden = on; $("side").hidden = on; $("bCutout").textContent = on ? "Back" : "Cutout"; if (on) cutRoot.dispatchEvent(new Event("show")); };
setInterval(() => { loadProposals().catch(() => 0); }, 3000);
await reload(); if (all[0]) open(all[0]); else report();

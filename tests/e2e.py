"""Browser test: python3 tests/e2e.py [url]  (server must be running)"""
import sys, json, urllib.request, zlib, struct
from playwright.sync_api import sync_playwright
url = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8788"
fails = []
def check(ok, msg): print(("PASS " if ok else "FAIL ") + msg); (not ok) and fails.append(msg)
def api(p, m="GET", b=None):
    r = urllib.request.Request(url + p, method=m, data=json.dumps(b).encode() if b is not None else None, headers={"content-type": "application/json"})
    return json.loads(urllib.request.urlopen(r).read() or b"{}")

def make_png(w, h, boxes):
    px = bytearray(w * h * 4)
    for x0, y0, x1, y1 in boxes:
        for y in range(y0, y1 + 1):
            for x in range(x0, x1 + 1): px[(y * w + x) * 4:(y * w + x) * 4 + 4] = bytes([200, 80, 60, 255])
    raw = b"".join(b"\x00" + bytes(px[y * w * 4:(y + 1) * w * 4]) for y in range(h))
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")
FIGURE = make_png(80, 80, [(27, 4, 36, 13), (24, 14, 39, 33), (26, 34, 31, 59), (32, 34, 37, 59), (16, 14, 23, 33), (40, 14, 47, 33)])
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1500, "height": 950}); errs = []
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and not m.text.startswith("Failed to load resource") else None); pg.on("response", lambda r: errs.append(f"{r.status} {r.url}") if r.status >= 400 and "/assets/" not in r.url else None);  # game art may be absent (GAME_ASSETS unset): ignore only /assets/ misses
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(url); pg.wait_for_selector(".item")
    check(pg.locator(".item").count() >= 2, "characters listed")
    check(pg.locator("#side .ok").count() == 1, "ranger passes the rig check")
    pg.locator("#form .row", has_text="Walk").first.locator("input").fill("200"); pg.wait_for_timeout(200)
    check("200" in pg.locator("#form .row", has_text="Walk").first.inner_text(), "slider shows new walk")
    pg.click("#bSave"); pg.wait_for_function("document.getElementById('status').textContent==='saved'")
    check(api("/characters/ranger")["movement"]["walk"] == 200, "walk saved through the editor")
    api("/characters/ranger", "PUT", {**api("/characters/ranger"), "movement": {**api("/characters/ranger")["movement"], "walk": 140}})
    # place the grip by clicking the gun picture
    pg.locator("#form button", has_text="Set grip").click(); pg.locator("#form canvas").first.scroll_into_view_if_needed(); box = pg.locator("#form canvas").first.bounding_box(); pg.mouse.click(box["x"] + box["width"] * 0.25, box["y"] + box["height"] * 0.5)
    pg.wait_for_timeout(300); check("grip 8, 16" in pg.locator("#gunInfo").inner_text(), "grip readout updates on click: " + pg.locator("#gunInfo").inner_text()); pg.click("#bSave"); pg.wait_for_function("document.getElementById('status').textContent==='saved'")
    g = api("/characters/ranger")["guns"][0]["grip"]; check(g == [8, 16], f"grip set by click ({g})")
    pg.mouse.move(700, 600); pg.wait_for_timeout(200)
    pg.screenshot(path="/tmp/mc_editor.png")
    # break the rig: grip outside the sprite is blocked at the input (clamped) so use a bad shoulder
    pg.locator("#form button", has_text="Place shoulder").click(); vb = pg.locator("#side canvas").bounding_box()
    pg.mouse.click(vb["x"] + vb["width"] * 0.95, vb["y"] + vb["height"] * 0.05); pg.wait_for_timeout(200)
    check(pg.locator("#side .err").count() >= 1, "bad shoulder is flagged")
    # a proposal from "Claude"
    c = api("/characters/scout"); c["hitbox"]["radius"] = 9
    pr = api("/proposals", "POST", {"character": c, "note": "smaller target"}); pg.wait_for_selector(".banner", timeout=8000)
    check("hitbox/radius" in pg.locator(".banner").inner_text(), "proposal diff shown"); pg.locator(".banner button", has_text="Accept").click(); pg.wait_for_timeout(500)
    check(api("/characters/scout")["hitbox"]["radius"] == 9, "accepting saves"); api("/characters/scout", "PUT", {**c, "hitbox": {"radius": 11}})
    # cutout tab: drop a view, it is chopped, joints can be dragged, the preview moves, checks show
    pg.click("#bCutout"); pg.wait_for_selector("#cutout .slot")
    pg.locator('#cutout input[data-view="front"]').set_input_files(files=[{"name": "front.png", "mimeType": "image/png", "buffer": FIGURE}])
    pg.wait_for_function("document.querySelectorAll('#cutout .joint').length===10", timeout=8000)
    check(pg.locator("#cutout .joint").count() == 10, "dropping a view chops it: 10 joints shown")
    head = lambda: [q for q in api("/cutouts/ranger")["views"]["front"]["parts"] if q["name"] == "head"][0]["pivot"]
    before = head(); jb = pg.locator('#cutout .joint[data-part="head"]').bounding_box(); cx, cy = jb["x"] + jb["width"] / 2, jb["y"] + jb["height"] / 2
    pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx + 20, cy + 8, steps=4); pg.mouse.up(); pg.wait_for_timeout(500)
    check(head() != before, f"dragging a joint saves it ({before} -> {head()})")
    rect = lambda: [q for q in api("/cutouts/ranger")["views"]["front"]["parts"] if q["name"] == "leg_a_lo"][0]["rect"]
    r0 = rect(); hb = pg.locator('#cutout .handle[data-part="leg_a_lo"]').bounding_box(); hx, hy = hb["x"] + hb["width"] / 2, hb["y"] + hb["height"] / 2
    pg.mouse.move(hx, hy); pg.mouse.down(); pg.mouse.move(hx + 12, hy + 8, steps=4); pg.mouse.up(); pg.wait_for_timeout(600)
    check(rect()["w"] > r0["w"] and rect()["h"] > r0["h"], f"dragging a box corner resizes the part ({r0} -> {rect()})")
    pg.select_option('#cutout select[data-pick="anim"]', "walk"); pg.select_option('#cutout select[data-pick="dir"]', "w"); pg.wait_for_timeout(300)
    f1 = pg.evaluate("document.getElementById('cutPreview').toDataURL()"); pg.wait_for_timeout(250); f2 = pg.evaluate("document.getElementById('cutPreview').toDataURL()")
    check(f1 != f2, "walk preview animates")
    check(pg.locator("#cutout .checks .cut-ok").count() == 1, "checks are shown")
    # a proposal from "Claude" shows up with what it changes, and accepting saves it
    cur = api("/cutouts/ranger"); nxt = json.loads(json.dumps(cur)); nxt["params"] = {"walk": {"cycle": 0.77, "swing": 0.5, "bob": 1, "lean": 0}}
    api("/cutouts/ranger/propose", "POST", {"cutout": nxt, "note": "nudge"}); pg.wait_for_selector("#cutout .cut-prop", timeout=9000)
    check("walk numbers" in pg.locator("#cutout .cut-prop").inner_text(), "cutout proposal shows what changes")
    pg.locator("#cutout .cut-prop button", has_text="Accept").click(); pg.wait_for_timeout(700)
    check(api("/cutouts/ranger")["params"]["walk"]["cycle"] == 0.77, "accepting a cutout proposal saves it")
    # picking another character while the tab is open switches the cutout
    pg.locator(".item", has_text="Scout").click(); pg.wait_for_function("document.querySelector('#cutout .hint').textContent.includes('Scout')", timeout=5000)
    check(True, "cutout tab follows the picked character")
    pg.locator(".item", has_text="Ranger").click(); pg.wait_for_function("document.querySelector('#cutout .hint').textContent.includes('Ranger')", timeout=5000)
    pg.click("#cutout button.pri"); pg.wait_for_function("document.querySelector('#cutout .cut-status').textContent.startsWith('exported')", timeout=8000)
    check(True, "export button works")
    pg.screenshot(path="/tmp/mc_cutout.png")
    check(not errs, f"no console errors {errs}")
    br.close()
print("FAILS:", fails); sys.exit(1 if fails else 0)

"""Browser test: python3 tests/e2e.py [url]  (server must be running)"""
import sys, json, urllib.request
from playwright.sync_api import sync_playwright
url = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8788"
fails = []
def check(ok, msg): print(("PASS " if ok else "FAIL ") + msg); (not ok) and fails.append(msg)
def api(p, m="GET", b=None):
    r = urllib.request.Request(url + p, method=m, data=json.dumps(b).encode() if b is not None else None, headers={"content-type": "application/json"})
    return json.loads(urllib.request.urlopen(r).read() or b"{}")
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1500, "height": 950}); errs = []
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None); pg.on("pageerror", lambda e: errs.append(str(e)))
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
    check(not errs, f"no console errors {errs}")
    br.close()
print("FAILS:", fails); sys.exit(1 if fails else 0)

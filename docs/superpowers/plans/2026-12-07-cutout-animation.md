# Cutout Animation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** From one character's 5 views, auto-chop into body parts, generate idle/walk/run/crawl/dodge/hurt/death/melee-attack animations in 8 directions, and export parts + keyframes for the Godot game to play live.

**Architecture:** Pure logic (chop, pose engine, checks, weapon maths) in `src/` with vitest tests. Storage, view generation, REST, MCP (stdio + HTTP) in `server/`. Editor tab in `web/src/cutout.ts`. Export in `tools/`, plus a GDScript player in `game/`.

**Tech Stack:** TypeScript, vitest, pngjs, zod, `@modelcontextprotocol/sdk` (already installed), Godot 4 GDScript.

**Spec:** `docs/superpowers/specs/2026-12-07-cutout-animation-design.md`

## Global Constraints

- 8 directions come from 5 views (`side`, `front_diag`, `front`, `back_diag`, `back`); the other 3 directions are mirrors.
- Weapon type is `gun` or `melee`; a gun uses the existing grip and muzzle, a sword uses grip, blade tip and a swing.
- Animations: `idle`, `walk`, `run`, `crawl`, `dodge`, `hurt`, `death`, `attack_melee`.
- The weapon hand stays locked to the weapon grip in every pose and direction.
- The image-AI key is read from an env var on the server only and never appears in any API/MCP response.
- MCP runs over stdio and over HTTP; MCP edits are proposals the user accepts in the editor (as today).
- Parts export at full size. No low-res setting.
- Old character JSON (no weapon `kind`) must stay valid and mean `gun`.
- Follow the repo style: compact TypeScript, ids match `/^[a-z][a-z0-9_]*$/`, tests in `tests/*.test.ts`.

## Review Focus

- Fully transparent or 1-pixel image given to chop: a clear error, not a crash or empty parts.
- Only some of the 5 views imported: preview and export fall back to the nearest view with a warning, never crash.
- Old character JSON without `kind`/`tip`: still validates and still passes the rig check.
- Character or view ids with `../` or odd characters: rejected before touching the disk.
- HTTP MCP with `MCP_TOKEN` set: requests without the token get 401; the image-AI key never shows in any response.

## File Structure

- `src/types.ts` (modify): weapon kind, tip, arc.
- `src/rig.ts` (modify): `meleePose`, rig check for melee.
- `src/cutout.ts` (create): cutout types, directions, view mapping.
- `src/chop.ts` (create): auto-chop.
- `src/anim.ts` (create): pose engine.
- `src/cutout-check.ts` (create): joint gap and weapon lock checks.
- `server/cutout-store.ts` (create): save/load cutouts and view PNGs.
- `server/viewgen.ts` (create): image-AI adapter.
- `server/cutout-routes.ts` (create): REST routes, called from `server/api.ts`.
- `server/mcp.ts` (modify), `server/mcp-http.ts` (create), `docs/remote-mcp.md` (create).
- `tools/export-cutout.ts` (create), `game/cutout_player.gd` (create).
- `web/src/cutout.ts` (create), `web/index.html` and `web/src/main.ts` (modify).

### Task 1: Weapon kinds (gun / melee)

**Files:**
- Modify: `src/types.ts`, `src/rig.ts`, `src/validate.ts`, `schema/character.schema.json`
- Test: `tests/core.test.ts`

**Interfaces:**
- Produces: `GunMount` gains optional `kind?: "gun" | "melee"` (missing = `"gun"`), `tip?: Vec` (melee blade tip, same 32 x 32 coordinates), `arc?: number` (melee swing, degrees, default 120). `meleePose(c: Character, g: GunMount, aim: number, swing: number): { hand: Vec; angle: number; flip: boolean; tip: Vec; back: Vec }` where `swing` is 0..1 across the arc, centred on `aim`.

- [ ] **Step 1: Write failing tests** in `tests/core.test.ts`: `"old guns without kind still validate as gun"` (ranger presets pass `validate` and `rigCheck`); `"melee needs a tip in front of the grip"` (a melee with `tip: [5, 18]` and grip x 10 gives an error containing `"tip must be in front"`; a gun with no `muzzle` is still an error); `"melee swing sweeps the tip across the arc"` (aim 0, arc 120: `meleePose(..., 0).angle` is -60 degrees and `meleePose(..., 1).angle` is +60 degrees, within 1e-6; the hand does not move during the swing).
- [ ] **Step 2: Run** `npx vitest run tests/core.test.ts` and confirm the new tests fail.
- [ ] **Step 3: Implement** the type changes, `meleePose` (reuse the `gunPose` hand/flip maths, using `tip` in place of `muzzle` and `aim + (swing - 0.5) * arc`), melee branches in `rigCheck` (tip in front of grip, tip inside 32 x 32, reach sweep like guns) and `validate`, and the schema (`kind` enum, `tip`, `arc` 10..270).
- [ ] **Step 4: Run** `npm test` and `npm run typecheck`; expect all pass.
- [ ] **Step 5: Commit** `feat: melee weapons (kind, tip, swing arc)`.

### Task 2: Cutout types, directions and storage

**Files:**
- Create: `src/cutout.ts`, `server/cutout-store.ts`
- Modify: `src/index.ts` (export `./cutout.js`)
- Test: `tests/cutout.test.ts`

**Interfaces:**
- Produces in `src/cutout.ts`:
  - `type View = "side" | "front_diag" | "front" | "back_diag" | "back"`
  - `type Dir = "e" | "se" | "s" | "sw" | "w" | "nw" | "n" | "ne"`
  - `const VIEWS: View[]`, `const DIRS: Dir[]`
  - `viewOf(d: Dir): { view: View; mirror: boolean }` (e/side, w/side mirrored, se/front_diag, sw/front_diag mirrored, s/front, n/back, ne/back_diag, nw/back_diag mirrored)
  - `type PartName = "head" | "torso" | "arm_free_up" | "arm_free_lo" | "arm_weapon_up" | "arm_weapon_lo" | "leg_a_up" | "leg_a_lo" | "leg_b_up" | "leg_b_lo"`
  - `interface Part { name: PartName; rect: { x: number; y: number; w: number; h: number }; pivot: Vec; parent: PartName | null; z: number }`
  - `interface CutoutView { image: string; parts: Part[] }`
  - `interface Cutout { schema: 1; character: string; views: Partial<Record<View, CutoutView>>; params: Partial<Record<AnimName, AnimParams>> }` (`AnimName` and `AnimParams` are defined in `src/cutout.ts` in this task, exactly as listed in Task 4's Interfaces; `src/anim.ts` imports and re-exports them)
  - `nearestView(c: Cutout, d: Dir): { view: View; mirror: boolean; fallback: boolean }`: the direction's own view if imported, otherwise the closest imported view with `fallback: true`; throws if no views.
- Produces in `server/cutout-store.ts`: `class CutoutStore { constructor(dir: string); get(id: string): Cutout | null; save(c: Cutout): void; putView(id: string, view: View, png: Buffer): string; getView(id: string, view: View): Buffer | null }`. Files live in `<dir>/<id>/cutout.json` and `<dir>/<id>/<view>.png`. Ids and views are checked against `/^[a-z][a-z0-9_]*$/` and the `VIEWS` list before any disk access; bad ones throw.

- [ ] **Step 1: Write failing tests** `viewOf("w")` is `{ view: "side", mirror: true }` and all 8 dirs map; `nearestView` with only `side` and `front` imported returns `fallback: true` for `ne`; `CutoutStore` round-trips a cutout and a PNG in a temp dir; `store.get("../x")` and `putView("a", "../x" as any, ...)` throw and write nothing outside the dir.
- [ ] **Step 2: Run** `npx vitest run tests/cutout.test.ts`; expect FAIL.
- [ ] **Step 3: Implement** both files. The fallback order for a missing view is the adjacent views on the circle side, then front.
- [ ] **Step 4: Run** `npx vitest run tests/cutout.test.ts`; expect PASS.
- [ ] **Step 5: Commit** `feat: cutout types, direction mapping, storage`.

### Task 3: Auto-chop

**Files:**
- Create: `src/chop.ts`
- Test: `tests/chop.test.ts`

**Interfaces:**
- Consumes: `Rgba` (`src/sprites.ts`), `Part`, `View` (`src/cutout.ts`).
- Produces: `autoChop(img: Rgba, view: View): { parts: Part[]; warnings: string[] }`. Throws `Error("image has no visible pixels")` for an image with no pixel of alpha >= 10, and `Error("figure is too small to chop (needs at least 12 px tall)")` under 12 px tall.

- [ ] **Step 1: Write failing tests** using a helper that paints a 64 x 64 stick figure (head, torso, two arms, two legs) into an `Rgba`: all 10 `PartName`s come back, once each; every `rect` lies inside the figure's bounding box; `head` is above `torso`, and `torso` above the `leg_*` parts; each non-root part's `pivot` lies inside or within 2 px of its parent's rect; `head.parent` and `leg_a_up.parent` are `"torso"`, `torso.parent` is `null`; a fully transparent image throws the "no visible pixels" error; a 1 x 1 opaque image throws the "too small" error; the same figure shifted by 10 px gives rects shifted by exactly 10 px.
- [ ] **Step 2: Run** `npx vitest run tests/chop.test.ts`; expect FAIL.
- [ ] **Step 3: Implement** `autoChop`: take the bounding box of opaque pixels, split it by body proportions (head about the top 25 percent, torso to about 55 percent, legs below; arm columns outside the central torso band; upper/lower halves split at the middle), and place each pivot at the top-centre of the part (arms at the shoulder, legs at the hip). For `front`/`back` views the two arms and legs are split left/right at the centre line; for the other views the near and far limbs are split by their overlap. Add a warning string when a part has fewer than 4 opaque pixels. Exact proportions are the implementer's call.
- [ ] **Step 4: Run** `npx vitest run tests/chop.test.ts`; expect PASS.
- [ ] **Step 5: Commit** `feat: auto-chop a sprite into body parts`.

### Task 4: Pose engine

**Files:**
- Create: `src/anim.ts`
- Test: `tests/anim.test.ts`

**Interfaces:**
- Consumes: `Character` (`src/types.ts`), `Dir`, `PartName`, `AnimName`, `AnimParams` (`src/cutout.ts`, defined in Task 2 as below).
- Produces:
  - (defined in `src/cutout.ts`, re-exported here) `type AnimName = "idle" | "walk" | "run" | "crawl" | "dodge" | "hurt" | "death" | "attack_melee"`
  - `interface AnimParams { cycle: number; swing: number; bob: number; lean: number }` (seconds, radians, px, radians)
  - `interface Key { t: number; rot: number; pos: Vec }` (`t` in seconds)
  - `interface Track { part: PartName; keys: Key[] }`
  - `interface Animation { name: AnimName; dir: Dir; duration: number; loop: boolean; tracks: Track[] }`
  - `presetParams(c: Character): Record<AnimName, AnimParams>`: walk and run cycle time follow `c.movement` speeds (faster means a shorter cycle); dodge `cycle` equals `c.dodge.time`; crawl cycle follows `c.movement.crawl`.
  - `generateAnimation(name: AnimName, p: AnimParams, dir: Dir): Animation`: `loop` is true for idle, walk, run, crawl and false for the rest; every Animation has a track for all 10 parts; the first and last key of a looping track are equal.
  - `sampleAnimation(a: Animation, t: number): Record<PartName, { rot: number; pos: Vec }>`: linear interpolation, wraps `t` when `loop`, clamps otherwise.

- [ ] **Step 1: Write failing tests**: every `AnimName` x every `Dir` yields tracks for all 10 parts with sorted keys; looping tracks close (first key equals last key); `sampleAnimation(walk, 0)` equals `sampleAnimation(walk, duration)`; `presetParams` for a character with `run` 290 and `walk` 165 gives `run.cycle < walk.cycle`; for a walk, `leg_a_up` and `leg_b_up` rotations at `t = cycle / 4` are opposite in sign; the dodge animation's `duration` equals `c.dodge.time`; mirrored directions (`e` vs `w`) give the same keys (the mirror is applied at draw time, not in the data).
- [ ] **Step 2: Run** `npx vitest run tests/anim.test.ts`; expect FAIL.
- [ ] **Step 3: Implement** `src/anim.ts`. The walk, run and crawl cycles move legs and free arm in opposition with a vertical torso bob. The idle is a slow breathing bob. The dodge is a forward lean with a tucked roll over the duration. The hurt is a short recoil. The death is a fall over 1 second that holds on the last key. The melee attack is a windup, slash and recover on `arm_weapon_*` plus a torso twist. For `back` and `back_diag` directions, flip the sign of the arm swing so the arms swing the right way as seen from behind. The numbers are the implementer's call; the tests above pin the shape.
- [ ] **Step 4: Run** `npx vitest run tests/anim.test.ts`; expect PASS.
- [ ] **Step 5: Commit** `feat: procedural pose engine`.

### Task 5: Cutout checks (joint gaps, weapon lock)

**Files:**
- Create: `src/cutout-check.ts`
- Test: `tests/cutout-check.test.ts`

**Interfaces:**
- Consumes: `Cutout`, `Dir`, `viewOf`, `nearestView` (`src/cutout.ts`); `generateAnimation`, `sampleAnimation`, `presetParams` (`src/anim.ts`); `meleePose`, `gunPose` (`src/rig.ts`); `Character`.
- Produces: `checkCutout(cut: Cutout, c: Character): { ok: boolean; issues: { level: "error" | "warn"; dir?: Dir; anim?: AnimName; msg: string }[] }`.

- [ ] **Step 1: Write failing tests**: a cutout built from `autoChop` on the test figure with the `ranger` preset passes (`ok: true`); a cutout with a part pivot moved 20 px away from its parent gives an error whose message contains `"gap at joint"` and names the part; a cutout with only `side` imported gives a `warn` containing `"missing view"` for each fallback direction, and no error; `arm_weapon_lo` end point stays within 1.5 px of the weapon grip for a gun in `walk` and a melee in `attack_melee`, in all 8 directions, including mirrored ones (the grip flips with the mirror).
- [ ] **Step 2: Run** `npx vitest run tests/cutout-check.test.ts`; expect FAIL.
- [ ] **Step 3: Implement** `checkCutout`: for each of the 8 directions and each animation, sample at 8 times across the duration, compute each joint's world position by walking the parent chain, and flag a joint farther than 3 px from its parent's attach point; compare the weapon arm's hand point with the weapon grip from `gunPose` or `meleePose`.
- [ ] **Step 4: Run** `npm test`; expect all pass.
- [ ] **Step 5: Commit** `feat: cutout joint and weapon-lock checks`.

### Task 6: Image-AI view generation

**Files:**
- Create: `server/viewgen.ts`
- Test: `tests/viewgen.test.ts`

**Interfaces:**
- Consumes: `Rgba`, `View`.
- Produces: `interface ViewGenerator { generate(base: Rgba, view: View): Promise<Rgba> }`; `geminiGenerator(env: Record<string, string | undefined>): ViewGenerator | null` (returns `null` when `GEMINI_API_KEY` is unset); `makeViewGenerator(env): ViewGenerator | null` that picks by env, so adding a provider later is one function.

- [ ] **Step 1: Write failing tests**: `geminiGenerator({})` is `null`; with a key and a stubbed `fetch` the generator sends the base image and a prompt naming the view (for example `"back view"`), and returns the decoded PNG as `Rgba`; a non-200 response rejects with an error that does not contain the key text; the request is made with the key in a header, not logged.
- [ ] **Step 2: Run** `npx vitest run tests/viewgen.test.ts`; expect FAIL.
- [ ] **Step 3: Implement** with global `fetch` (injectable via an optional second parameter `fetchImpl = fetch`), PNG via `server/png.ts`. Prompt text: keep the same character, pixel-art style, transparent background, requested view only.
- [ ] **Step 4: Run** `npx vitest run tests/viewgen.test.ts`; expect PASS.
- [ ] **Step 5: Commit** `feat: image-AI view generator adapter`.

### Task 7: REST routes

**Files:**
- Create: `server/cutout-routes.ts`
- Modify: `server/api.ts` (call the new handler before the 404), `server/index.ts` (create a `CutoutStore` at `process.env.CUTOUTS_DIR ?? <root>/cutouts` and pass it with the generator)
- Test: `tests/api.test.ts`

**Interfaces:**
- Consumes: `CutoutStore`, `ViewGenerator`, `autoChop`, `generateAnimation`, `presetParams`, `checkCutout`, `decodePng`, `encodePng`.
- Produces: `handleCutout(store: CutoutStore, chars: Store, gen: ViewGenerator | null, url: URL, method: string, body: () => Promise<Buffer>): Promise<{ status: number; json?: unknown; png?: Buffer } | null>` (null = not a cutout route). `makeServer` gets an extra optional parameter `cutouts?: { store: CutoutStore; gen: ViewGenerator | null }`. Routes:
  - `PUT /cutouts/:id/views/:view` (PNG body, saves the view)
  - `GET /cutouts/:id/views/:view` (PNG)
  - `POST /cutouts/:id/chop?view=` (runs `autoChop`, stores parts, returns them)
  - `PUT /cutouts/:id` (save joints and params, JSON)
  - `GET /cutouts/:id`
  - `GET /cutouts/:id/animation?name=&dir=` (JSON from `generateAnimation`)
  - `GET /cutouts/:id/check` (JSON from `checkCutout`)
  - `POST /cutouts/:id/generate-views?view=` (needs the `front` view saved first; 400 `"set GEMINI_API_KEY to generate views"` when no generator)

- [ ] **Step 1: Write failing tests** in `tests/api.test.ts` (same style as the existing ones): upload a view, chop it, `GET` it back; `GET /cutouts/ranger/animation?name=walk&dir=w` returns an Animation with 10 tracks; `check` returns an `ok` field; chopping an empty PNG returns 400 with the chop error text; `PUT /cutouts/..%2Fx/views/side` returns 400; `generate-views` without a generator returns 400 with the message above; with a fake generator the saved view equals the fake's output; no response body anywhere contains the string set as `GEMINI_API_KEY` in the test env.
- [ ] **Step 2: Run** `npx vitest run tests/api.test.ts`; expect the new tests FAIL.
- [ ] **Step 3: Implement** the routes, mapping thrown errors to 400 with `{ error }`.
- [ ] **Step 4: Run** `npm test`; expect all pass.
- [ ] **Step 5: Commit** `feat: cutout REST API`.

### Task 8: MCP tools, HTTP transport, guide

**Files:**
- Modify: `server/mcp.ts`, `package.json` (script `"mcp:http": "tsx server/mcp-http.ts"`)
- Create: `server/mcp-http.ts`, `docs/remote-mcp.md`
- Test: `tests/mcp.test.ts`

**Interfaces:**
- Consumes: the REST routes from Task 7 (via the existing `call` helper in `buildMcp`).
- Produces: new tools in `buildMcp`: `import_view` (`id`, `view`, `path` to a PNG on disk), `chop_character` (`id`, `view`), `generate_views` (`id`, `view`), `set_cutout` (`id`, `cutout`), `get_cutout` (`id`), `get_animation` (`id`, `name`, `dir`), `check_cutout` (`id`), `export_cutout` (`id`, `out` folder). `startHttp(api: string, port: number, token?: string): http.Server` in `server/mcp-http.ts`: serves the MCP over streamable HTTP at `/mcp` on `127.0.0.1`; when `token` is set, every request without `Authorization: Bearer <token>` gets 401. Env: `MAINCHARACTER_API`, `MCP_PORT` (default 8789), `MCP_TOKEN`.

- [ ] **Step 1: Write failing tests** in `tests/mcp.test.ts`: with a stub `fetch`, `chop_character` calls `POST /cutouts/<id>/chop?view=<view>`; `startHttp(api, 0, "secret")` returns 401 with no header, 401 with a wrong token, and a normal MCP `initialize` response with the right token; the tool list from `buildMcp` includes all 8 new names.
- [ ] **Step 2: Run** `npx vitest run tests/mcp.test.ts`; expect FAIL.
- [ ] **Step 3: Implement** the tools (export tool shells out to `tools/export-cutout.ts` logic via its exported function from Task 9; until then it may import lazily) and `mcp-http.ts` using the SDK's `StreamableHTTPServerTransport`. Write `docs/remote-mcp.md`: how to run `npm run mcp:http` with `MCP_TOKEN`, how to expose it with a tunnel or hosting for ChatGPT (public HTTPS URL ending `/mcp`), how to add it in Claude desktop (stdio) and ChatGPT (remote URL + token), and a warning to always set a token when public.
- [ ] **Step 4: Run** `npm test`; expect all pass.
- [ ] **Step 5: Commit** `feat: cutout MCP tools and HTTP transport`.

### Task 9: Export and Godot player

**Files:**
- Create: `tools/export-cutout.ts`, `game/cutout_player.gd`
- Modify: `tools/export-characters.ts` (also export cutouts when `cutouts/` exists), `package.json` (script `"export:cutout"`)
- Test: `tests/export.test.ts`

**Interfaces:**
- Consumes: `CutoutStore`, `generateAnimation`, `presetParams`, `checkCutout`, `DIRS`, `viewOf`, `decodePng`, `encodePng`.
- Produces: `exportCutout(store: CutoutStore, chars: Store, id: string, outDir: string): { files: string[]; warnings: string[] }`. Writes `<outDir>/<id>/parts/<view>_<part>.png` (each part cropped at full size from its view) and `<outDir>/<id>/cutout_export.json` with `{ schema: 1, character, views: {<view>: {parts: Part[]}}, dirs: {<dir>: {view, mirror}}, animations: {<anim>: {<dir>: Animation}} }`. Refuses (throws) when `checkCutout` has an error; missing views are exported using the fallback view and add a warning.

- [ ] **Step 1: Write failing tests** in `tests/export.test.ts`: export a cutout built from the test figure; the JSON lists all 8 dirs and 8 animations; the part PNG sizes equal their `rect` sizes; with an injected joint gap the export throws and writes no files; with only `side` imported, `warnings` mentions the fallback and the export still completes.
- [ ] **Step 2: Run** `npx vitest run tests/export.test.ts`; expect FAIL.
- [ ] **Step 3: Implement** `exportCutout` and the CLI wrapper (`npm run export:cutout -- <id> <outDir>`). Write `game/cutout_player.gd`: a `Node2D` that loads `cutout_export.json` and the part PNGs, builds `Sprite2D` children parented as `parent` says, sets `z_index` from `z`, mirrors the whole node with `scale.x = -1` for mirrored dirs, plays an animation by sampling the keys each frame (linear interpolation, loop flag), and exposes `play(name: String, dir: String)` and `set_aim(angle: float)`. When `set_aim` is used with a weapon, `arm_weapon_*` follow the aim through the character's rig numbers.
- [ ] **Step 4: Run** `npm test`; expect all pass. The GDScript is not run in CI; it is checked in the game (see the final step).
- [ ] **Step 5: Commit** `feat: export cutouts and Godot player`.

### Task 10: Editor tab

**Files:**
- Create: `web/src/cutout.ts`
- Modify: `web/index.html` (a "Cutout" tab next to the existing ones), `web/src/main.ts` (import and mount)
- Test: `tests/e2e.py`

**Interfaces:**
- Consumes: the REST routes from Task 7.
- Produces: a Cutout tab with: five view slots (drop a PNG or press "Generate" when a key is set), a "Chop" button per view, a canvas showing parts and joint dots that can be dragged (drag saves via `PUT /cutouts/:id`), animation and direction pickers with a live preview, number inputs for each animation's `AnimParams`, the `check` issues list, and an "Export" button. Every action is one click, and Chop plus Save are on by default after a drop.

- [ ] **Step 1: Write the failing browser test** in `tests/e2e.py` (same style as the existing checks): open the Cutout tab, upload a test PNG into the `side` slot, click Chop, assert 10 joint dots are drawn, drag one joint and assert the saved cutout JSON changed, choose `walk` + `w` and assert the preview canvas changes between two timestamps, and assert the checks list is shown.
- [ ] **Step 2: Run** `python3 tests/e2e.py` with `npm run serve` running; expect FAIL.
- [ ] **Step 3: Implement** `web/src/cutout.ts` and mount it. Build with `npm run build:web`.
- [ ] **Step 4: Run** `python3 tests/e2e.py` and `npm test`; expect all pass.
- [ ] **Step 5: Commit** `feat: cutout editor tab`.

### Task 11: Game check and docs

**Files:**
- Modify: `README.md`, `HANDOFF.md`

- [ ] **Step 1:** In the README, add the cutout flow (import or generate views, chop, fix joints, pick animations, export), the new MCP tools, `GEMINI_API_KEY`, and a pointer to `docs/remote-mcp.md`.
- [ ] **Step 2:** In `HANDOFF.md`, note that `game/cutout_player.gd` must be copied into `digitalsafari` and wired to `CharacterDef`, and that it has not yet been run in Godot.
- [ ] **Step 3:** Run `npm test` and `npm run typecheck`; expect pass. Ask the user to open the exported character in Godot and report anything off (this is the only check of the GDScript).
- [ ] **Step 4: Commit** `docs: cutout animation flow`.

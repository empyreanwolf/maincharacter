# Cutout animation for maincharacter: design

## Intent
Draw a character once, and get every pose for it automatically. The tool chops the character into body parts, then makes idle, walk, run, crawl, dodge, hurt and death by moving those parts, in all 8 directions. The game plays the parts live. Based on the cutout-animation video the user shared: chop into parts, rebuild in the engine, keyframe the parts, keep a low chunky render resolution.

Why: frame-by-frame sheets are slow to make and hard to change. With parts, changing a pose or its timing means editing a few numbers.

## Goals
- One character image set in, all animations x 8 directions out.
- Auto-chop with drag-to-fix: one click to accept, drag any joint that is wrong.
- Gun hand stays locked to the existing hand rig (no gun clipping out of the hand).
- Live preview of every animation in the editor.
- Export that the Godot game plays live.

## Non-goals
- Hand-keyframe timeline editor (maybe later).
- Replacing the existing sprite clean-up tool.
- Making new art. The art comes from the user or an image AI.

## Anti-goals
- Parts drifting apart at joints (visible gaps) during a pose.
- Animations that look different per direction (speed or timing mismatch).
- Anything that needs the user to edit 8 directions separately.

## Constraints
- Existing stack: TypeScript, REST + MCP, web editor, characters/*.json, rig math in src/rig.ts. Build on it.
- Game is Godot (GDScript); it reads characters/*.json via CharacterDef.
- Flat sprites hide what is behind overlaps (arm over torso), so auto-chop is a guess and needs the fix step.

## Approaches considered
- **A. Procedural animations from joint settings (chosen).** A few numbers (swing, bob, speed) generate every animation. Change a number, all 8 directions update.
- B. Hand-keyframed timeline. Most control, but 7 animations x 8 directions of manual work.
- C. Claude proposes keyframes via MCP. Less predictable; still needs A's engine.

## Design
1. **Views in.** 5 views (front, front-diagonal, side, back-diagonal, back). The other 3 directions are mirrors. Two ways to get them:
   - Import: the user generates views elsewhere and drops the images in.
   - Generate: the user adds an image-AI key; the tool makes the views from one image. The key is read server-side from an env var and is never sent to the browser.
2. **Auto-chop.** For each view, find the connected shapes, then split into head, torso, upper/lower arms, hands, upper/lower legs, feet, using body proportions. Joints are placed at the overlap between parts. The editor shows the cuts and joints; the user drags any wrong one.
3. **Pose engine** (pure functions, in src/): per animation, a small parameter set -> a keyframe track for every part (rotation, offset, draw order per direction). Presets: idle, walk, run, crawl, dodge roll, hurt, death. Speeds link to the character's existing movement and dodge stats.
4. **Weapon hand.** Guns and swords are held differently, so each weapon has a type (`gun` or `melee`) and its own hold pose.
   - Gun: aimed arm, existing grip and muzzle from the rig, so bullets leave from the right spot in every pose.
   - Sword: grip and blade tip, a lower carry pose, and a swing animation (wind-up, slash arc, recover) in all 8 directions.
   - The hand stays locked to the weapon's grip in every pose (no clipping).
5. **API and MCP.** Everything the editor does is also in the REST API and as MCP tools: import views, generate views, chop, move joints, set animation numbers, set weapon grips, preview, validate, export.
   - MCP runs over stdio (Claude desktop) and over HTTP (for ChatGPT and any remote client), so Claude and ChatGPT can both drive the tool.
   - Changes proposed through MCP show up in the editor for the user to accept, as today.
6. **Preview.** The editor plays the chosen animation and direction live, with the validation checks (gaps at joints, gun off hand) listed.
7. **Export.** Parts as PNGs plus one JSON (parts, joints, draw order, animation tracks, per direction). A small GDScript player in the game builds the character from the parts and plays the tracks live.

## Left to the builder
- Exact chop heuristics and the joint-overlap size.
- Parameter ranges for each preset.
- File layout of the exported parts.
- Test approach for chop and pose math.

## My calls (please check)
- Mirror 5 views to 8 directions.
- The image-AI provider is behind a small adapter; the first one is whichever the user has a key for (default guess: Gemini).
- No low render resolution: the tool exports parts at full size. Render resolution is the game's choice.
- ChatGPT needs a public HTTPS address for the MCP. I'll add the HTTP server and a short guide for exposing it (tunnel or hosting); the tool does not host it.
- A weapon is `gun` or `melee`; more types (bow, staff) later.
- The GDScript player lives in this repo and is copied into the game by the existing export step.

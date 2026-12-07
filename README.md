# maincharacter

Make main characters for Digital Sanctuary: speed, dodge, hitbox, health, noise, pickups and the **hand rig** (shoulder, arm, per-gun grip and muzzle). The rig check guarantees guns stay in the hand through a full turn.

- Editor + REST API: `npm run serve` → http://127.0.0.1:8788
- MCP (Claude proposes, you accept): `npm run mcp` (env `MAINCHARACTER_API`)
- Tests: `npm test`; browser test: `python3 tests/e2e.py` (server running)
- Export to the game: `npm run export -- ../digitalsafari/data/characters` (or `tools/sync_characters.sh` in the game)

A new character: click New, pick the sprite folder, click each gun to set grip (yellow) and muzzle (red), save. Red dots in the preview show where the muzzle goes in a full turn; the checks panel flags a grip off the body or sprite.

Rules: guns need `gun_<id>_held.png` (32x32). Sprite clean-up tab removes specks and pale fringes.

## Cutout animation (one drawing, every pose)
Draw the character once, cut it into body parts, and get idle, walk, run, crawl, dodge, hurt, death and melee attack in 8 directions.
1. Open the **Cutout** tab. Drop a PNG into each view slot (side, front diag, front, back diag, back; the west directions are mirrors), or set `GEMINI_API_KEY` and press **Generate** to make the other views from the front one.
2. Each dropped view is chopped into 10 parts automatically. Drag any wrong yellow joint.
3. Pick an animation and direction to preview it; change its numbers (cycle, swing, bob, lean). The Checks list shows joint gaps, missing views and weapon arm reach.
4. **Export** writes the parts, `cutout_export.json` and `cutout_player.gd` into `export/` (or `CUTOUT_EXPORT_DIR`). `npm run export:cutout -- <id> <folder>` writes anywhere.

Weapons are `gun` (grip + muzzle) or `melee` (grip + tip + swing arc). MCP tools: `import_view`, `chop_character`, `generate_views`, `set_cutout`, `get_cutout`, `get_animation`, `check_cutout`, `export_cutout`. For ChatGPT (remote HTTP MCP) see `docs/remote-mcp.md`.

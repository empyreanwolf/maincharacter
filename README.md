# maincharacter

Make main characters for Digital Sanctuary: speed, dodge, hitbox, health, noise, pickups and the **hand rig** (shoulder, arm, per-gun grip and muzzle). The rig check guarantees guns stay in the hand through a full turn.

- Editor + REST API: `npm run serve` → http://127.0.0.1:8788
- MCP (Claude proposes, you accept): `npm run mcp` (env `MAINCHARACTER_API`)
- Tests: `npm test`; browser test: `python3 tests/e2e.py` (server running)
- Export to the game: `npm run export -- ../digitalsafari/data/characters` (or `tools/sync_characters.sh` in the game)

A new character: click New, pick the sprite folder, click each gun to set grip (yellow) and muzzle (red), save. Red dots in the preview show where the muzzle goes in a full turn; the checks panel flags a grip off the body or sprite.

Rules: guns need `gun_<id>_held.png` (32x32). Sprite clean-up tab removes specks and pale fringes.

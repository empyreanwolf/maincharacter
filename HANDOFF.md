# Handoff
- Source of truth: `characters/*.json` (schema `schema/character.schema.json`, validator `src/validate.ts`, rig math `src/rig.ts`).
- Game reads them via `src/core/character_def.gd` (defaults = original values, missing file is safe). Active id: `CharacterDef.ACTIVE`.
- Game also reads gun muzzle (bullet spawn) and has a Character button on the base screen (cycles data/characters/*.json, remembered in user://character.txt). Not yet: per-character sprites.
- Repo `empyreanwolf/maincharacter` must be created on GitHub (session can't create repos); remote is added, then `git push -u origin main`.
- Cutout animation: `game/cutout_player.gd` (copied by the export) must be wired into the game next to `CharacterDef`; it has NOT been run in Godot yet. Parts are exported at full size. The weapon arm reaches the rig hand point with two-bone reach (`set_aim_hand`).

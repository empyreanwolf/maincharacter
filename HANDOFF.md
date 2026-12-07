# Handoff
- Source of truth: `characters/*.json` (schema `schema/character.schema.json`, validator `src/validate.ts`, rig math `src/rig.ts`).
- Game reads them via `src/core/character_def.gd` (defaults = original values, missing file is safe). Active id: `CharacterDef.ACTIVE`.
- Not yet wired in game: gun `muzzle` points (game still uses MUZZLE const), character select, per-character sprites other than ranger.
- Repo `empyreanwolf/maincharacter` must be created on GitHub (session can't create repos); remote is added, then `git push -u origin main`.

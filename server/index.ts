import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { makeServer } from "./api.js";
import { Store } from "./store.js";
import { CutoutStore } from "./cutout-store.js";
import { makeViewGenerator } from "./viewgen.js";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const port = Number(process.env.PORT ?? 8788);
const store = new Store(process.env.CHARACTERS_DIR ?? resolve(root, "characters"));
// the game's cleaned sprites first, then its originals ("a:b" = try a, then b)
const guess = (process.env.GAME_ASSETS ? [process.env.GAME_ASSETS] : [resolve(root, "../digitalsafari/assets/clean"), resolve(root, "../digitalsafari/assets/art")]).filter((d) => existsSync(d)).join(":");
const schemaPath = resolve(root, "schema/character.schema.json");
makeServer(store, resolve(root, "web"), guess, existsSync(schemaPath) ? JSON.parse(readFileSync(schemaPath, "utf8")) : {}, { store: new CutoutStore(process.env.CUTOUTS_DIR ?? resolve(root, "cutouts")), gen: makeViewGenerator(process.env), exportDir: process.env.CUTOUT_EXPORT_DIR ?? resolve(root, "export") }).listen(port, "127.0.0.1", () => console.log(`maincharacter on http://127.0.0.1:${port}  (characters: ${store.dir}, assets: ${guess || "none - set GAME_ASSETS"})`));

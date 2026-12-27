import { cp } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The compositor is bundled into dist/, so its bundled caption fonts
// (Noto Sans Bengali) must sit beside the bundle at dist/fonts.
const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const source = path.resolve(packageRoot, "../compositor/fonts");
const target = path.join(packageRoot, "dist/fonts");

await cp(source, target, { recursive: true });
console.log("fonts: bundled caption fonts copied to dist/fonts");

// Same for the encoder's bundled SFX (click/keystroke WAVs + license),
// which the bundled encoder looks for at dist/assets/sfx.
const sfxSource = path.resolve(packageRoot, "../encoder/assets/sfx");
const sfxTarget = path.join(packageRoot, "dist/assets/sfx");
await cp(sfxSource, sfxTarget, { recursive: true });
console.log("sfx: bundled click/key WAVs copied to dist/assets/sfx");

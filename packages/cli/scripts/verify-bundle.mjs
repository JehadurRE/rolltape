import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];

function specifierPattern(name) {
  return new RegExp(`(?:from\\s+|import\\s*\\(\\s*|require\\(\\s*)["']${name}[^"']*["']`);
}

for (const file of ["dist/cli.js", "dist/index.js", "dist/cli.d.ts", "dist/index.d.ts"]) {
  const source = await readFile(path.join(root, file), "utf8");
  if (specifierPattern("@rolltape/").test(source)) {
    failures.push(`${file} still imports @rolltape/* (workspace packages must be bundled)`);
  }
}

const cli = await readFile(path.join(root, "dist/cli.js"), "utf8");
if (!cli.startsWith("#!/usr/bin/env node")) failures.push("dist/cli.js is missing its shebang");
if (!cli.includes("realpathSync")) failures.push("dist/cli.js is missing the npx realpathSync entry check");
for (const name of ["playwright", "@napi-rs/canvas", "ffmpeg-static", "commander", "picocolors"]) {
  if (!specifierPattern(name.replace("/", "\\/")).test(cli) && !cli.includes(`"${name}"`) && !cli.includes(`'${name}'`)) {
    failures.push(`dist/cli.js should keep ${name} external`);
  }
}

for (const font of ["NotoSansBengali-Regular.ttf", "NotoSansBengali-SemiBold.ttf", "LICENSE"]) {
  try {
    await access(path.join(root, "dist/fonts", font));
  } catch {
    failures.push(`dist/fonts/${font} is missing (bundled caption fonts must ship with the CLI)`);
  }
}

for (const asset of ["click.wav", "key.wav", "README.md"]) {
  try {
    await access(path.join(root, "dist/assets/sfx", asset));
  } catch {
    failures.push(`dist/assets/sfx/${asset} is missing (bundled SFX must ship with the CLI)`);
  }
}

if (failures.length > 0) {
  console.error(failures.map((line) => `bundle: ${line}`).join("\n"));
  process.exit(1);
}

console.log("bundle: workspace packages inlined, runtime deps external");

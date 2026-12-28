// Copies the repo README/LICENSE next to the CLI package BEFORE `npm publish`
// starts. npm reads README.md for registry metadata before running the
// `prepack` lifecycle script, so copying only in prepack left npmjs.com
// showing "This package does not have a README" (rolltape@0.6.1).
// This runs as part of `build` and explicitly in publish.yml before publish.
// Relative links/images are rewritten to absolute GitHub URLs so they
// render on npmjs.com, where relative paths do not resolve.
import { copyFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(packageRoot, "../..");
const RAW = "https://raw.githubusercontent.com/JehadurRE/rolltape/main";
const BLOB = "https://github.com/JehadurRE/rolltape/blob/main";
const TREE = "https://github.com/JehadurRE/rolltape/tree/main";
const IMAGE = /\.(png|jpe?g|gif|webp|svg|avif)(\?.*)?$/i;

export function absolutize(url) {
  if (/^(https?:|mailto:|data:|#|\/\/)/i.test(url)) return url;
  const clean = url.replace(/^\.\//, "");
  if (IMAGE.test(clean)) return `${RAW}/${clean}`;
  if (clean.endsWith("/")) return `${TREE}/${clean.replace(/\/$/, "")}`;
  return `${BLOB}/${clean}`;
}

export function rewriteReadme(markdown) {
  return markdown
    .replace(/(!?\[[^\]]*\]\()([^)\s]+)(\))/g, (_, open, url, close) => `${open}${absolutize(url)}${close}`)
    .replace(/((?:src|href)=")([^"]+)(")/g, (_, open, url, close) => `${open}${absolutize(url)}${close}`);
}

const readme = await readFile(path.join(repoRoot, "README.md"), "utf8");
await writeFile(path.join(packageRoot, "README.md"), rewriteReadme(readme));
await copyFile(path.join(repoRoot, "LICENSE"), path.join(packageRoot, "LICENSE"));

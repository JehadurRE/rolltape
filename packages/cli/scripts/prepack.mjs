import { copyFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const packageRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(packageRoot, "../..");

await copyFile(path.join(repoRoot, "README.md"), path.join(packageRoot, "README.md"));
await copyFile(path.join(repoRoot, "LICENSE"), path.join(packageRoot, "LICENSE"));

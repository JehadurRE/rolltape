import path from "node:path";
import { expandVariants, parseTape, relocateOutputs, suffixOutputs, validateTape } from "@rolltape/core";

export interface PlannedOutput {
  declared: string;
  rendered: string;
  format: string;
  variant: string;
}

export function planTapeOutputs(source: string, file: string, outDir: string, workspace: string): PlannedOutput[] {
  const config = validateTape(parseTape(source, file));
  let resolved = expandVariants(config);
  if (resolved.length > 1) {
    resolved = resolved.map((item) => ({
      ...item,
      config: suffixOutputs(item.config, item.id),
    }));
  }
  const planned: PlannedOutput[] = [];
  for (const item of resolved) {
    const relocated = relocateOutputs(item.config, outDir);
    for (let index = 0; index < item.config.outputs.length; index++) {
      const original = item.config.outputs[index];
      const moved = relocated.outputs[index];
      if (!original || !moved) continue;
      planned.push({
        declared: path.resolve(workspace, original.file),
        rendered: path.resolve(moved.file),
        format: original.format,
        variant: item.label,
      });
    }
  }
  return planned;
}

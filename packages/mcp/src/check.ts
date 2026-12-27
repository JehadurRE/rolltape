import { access, readFile } from "node:fs/promises";
import path from "node:path";
import {
  estimateDuration,
  expandVariants,
  formatTapeError,
  parseTape,
  resolveTapeFilePath,
  tapeFileRefLabel,
  tapeFileRefs,
  TapeError,
  TapeValidationError,
  validateTape,
} from "@rolltape/core";
import type { CheckResult, Diagnostic } from "./types.js";

export async function checkTape(input: {
  tape?: string;
  path?: string;
  cwd?: string;
  allowOutsidePaths?: boolean;
}): Promise<CheckResult> {
  const cwd = input.cwd ?? process.cwd();
  const inline = input.tape?.trim();
  const filePath = input.path?.trim();
  if (!inline && !filePath) {
    throw new Error("Pass tape (inline source) or path (a .tape file).");
  }

  let source: string;
  let file: string;
  if (inline) {
    source = input.tape ?? "";
    file = filePath ? path.resolve(cwd, filePath) : "tape";
  } else {
    file = path.resolve(cwd, filePath!);
    try {
      source = await readFile(file, "utf8");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Could not read ${file}. ${message}`);
    }
  }

  try {
    const doc = parseTape(source, file);
    const config = validateTape(doc);
    for (const ref of tapeFileRefs(config)) {
      const resolved = resolveTapeFilePath(file, ref.file, {
        allowOutsidePaths: input.allowOutsidePaths,
        label: tapeFileRefLabel(ref.kind),
        loc: ref.loc,
      });
      try {
        await access(resolved);
      } catch {
        throw new TapeError(`${tapeFileRefLabel(ref.kind)} not found: ${ref.file} (looked for ${resolved}). Paths are relative to the tape file.`, {
          file,
          line: ref.loc.line,
          column: ref.loc.column,
          source,
        });
      }
    }
    const variants = expandVariants(config);
    return {
      ok: true,
      file,
      diagnostics: [],
      summary: {
        statements: doc.statements.length,
        width: config.width,
        height: config.height,
        fps: config.fps,
        durationMs: estimateDuration(config.actions),
        variants: variants.map((item) => ({ id: item.id, label: item.label })),
        outputs: config.outputs.map((output) => ({ file: output.file, format: output.format })),
      },
    };
  } catch (error) {
    if (error instanceof TapeValidationError) {
      return { ok: false, file, diagnostics: error.issues.map(toDiagnostic) };
    }
    if (error instanceof TapeError) {
      return { ok: false, file, diagnostics: [toDiagnostic(error)] };
    }
    throw error;
  }
}

function toDiagnostic(error: TapeError): Diagnostic {
  return {
    message: error.message,
    line: error.line,
    column: error.column,
    file: error.file,
    formatted: formatTapeError(error),
  };
}

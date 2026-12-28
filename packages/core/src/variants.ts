import type { Action, ColorSchemeName, ResolvedTape, TapeConfig } from "./ast.js";
import { effectiveColorScheme } from "./validator.js";

export function expandVariants(config: TapeConfig): ResolvedTape[] {
  const axes = [...config.variants];
  const hasTheme = axes.some((axis) => axis.name.toLowerCase() === "theme");
  if (!hasTheme && config.theme === "both") {
    axes.unshift({
      name: "theme",
      values: ["light", "dark"],
      loc: { line: 1, column: 1 },
    });
  }

  if (axes.length === 0) {
    return [
      {
        id: "default",
        label: "default",
        values: {},
        config: finalize(config, {}),
      },
    ];
  }

  const combos = cartesian(axes.map((axis) => axis.values.map((value) => ({ name: axis.name, value }))));
  return combos.map((combo) => {
    const values: Record<string, string> = {};
    for (const entry of combo) values[entry.name] = entry.value;
    const id = combo.map((entry) => slug(entry.value)).join("-");
    return {
      id,
      label: combo.map((entry) => `${entry.name}=${entry.value}`).join(" "),
      values,
      config: finalize(config, values),
    };
  });
}

function finalize(config: TapeConfig, values: Record<string, string>): TapeConfig {
  const next: TapeConfig = {
    ...config,
    actions: config.actions.map((action) => applyVariantToAction(action, values)),
    outputs: config.outputs.map((output) => ({ ...output })),
    aspects: [...config.aspects],
    masks: [...config.masks],
    variants: [],
  };
  const theme = lookup(values, "theme");
  if (theme === "light" || theme === "dark") next.theme = theme;
  const locale = lookup(values, "locale");
  if (locale) next.locale = locale;
  const scheme = lookup(values, "colorscheme") ?? lookup(values, "colorScheme");
  if (scheme === "light" || scheme === "dark" || scheme === "no-preference") {
    next.colorScheme = scheme;
    next.colorSchemeExplicit = true;
  }
  if (!next.colorSchemeExplicit) {
    // Neutral by default: a theme variant styles the frame only and
    // must not leak into the website's prefers-color-scheme.
    next.colorScheme = effectiveColorScheme(next);
  }
  return next;
}

function applyVariantToAction(action: Action, values: Record<string, string>): Action {
  if (action.kind !== "goto" || Object.keys(values).length === 0) return action;
  try {
    const url = new URL(action.url);
    for (const [name, value] of Object.entries(values)) {
      url.searchParams.set(`rt.${name}`, value);
    }
    return { ...action, url: url.toString() };
  } catch {
    return action;
  }
}

export function suffixOutputs(config: TapeConfig, suffix: string | null): TapeConfig {
  if (!suffix) return config;
  return {
    ...config,
    outputs: config.outputs.map((output) => ({
      ...output,
      file: insertSuffix(output.file, suffix),
    })),
  };
}

export function insertSuffix(file: string, suffix: string): string {
  const slash = Math.max(file.lastIndexOf("/"), file.lastIndexOf("\\"));
  const dot = file.lastIndexOf(".");
  if (dot > slash) return `${file.slice(0, dot)}-${suffix}${file.slice(dot)}`;
  return `${file}-${suffix}`;
}

export function filterVariants(resolved: ResolvedTape[], specs: string[]): ResolvedTape[] {
  if (specs.length === 0) return resolved;
  const wanted = specs.map(parseVariantSpec);
  return resolved.filter((item) =>
    wanted.every((spec) => {
      if (spec.name) {
        const actual = lookup(item.values, spec.name) ?? configAxis(item.config, spec.name);
        return actual?.toLowerCase() === spec.value.toLowerCase();
      }
      const pool = Object.values(item.values);
      if (pool.length === 0) pool.push(item.config.theme, item.config.locale);
      return pool.some((value) => value.toLowerCase() === spec.value.toLowerCase());
    }),
  );
}

function configAxis(config: TapeConfig, name: string): string | undefined {
  const key = name.toLowerCase();
  if (key === "theme") return config.theme;
  if (key === "locale") return config.locale;
  if (key === "colorscheme" || key === "color-scheme") return config.colorScheme;
  return undefined;
}

function parseVariantSpec(spec: string): { name?: string; value: string } {
  const eq = spec.indexOf("=");
  if (eq === -1) return { value: spec.trim() };
  return { name: spec.slice(0, eq).trim(), value: spec.slice(eq + 1).trim() };
}

function lookup(values: Record<string, string>, name: string): string | undefined {
  for (const [key, value] of Object.entries(values)) {
    if (key.toLowerCase() === name.toLowerCase()) return value;
  }
  return undefined;
}

function cartesian<T>(lists: T[][]): T[][] {
  if (lists.length === 0) return [[]];
  return lists.reduce<T[][]>(
    (acc, list) => acc.flatMap((prefix) => list.map((item) => [...prefix, item])),
    [[]],
  );
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function relocateOutputs(config: TapeConfig, directory: string): TapeConfig {
  return {
    ...config,
    outputs: config.outputs.map((output) => ({
      ...output,
      file: joinBase(directory, output.file),
    })),
  };
}

function joinBase(directory: string, file: string): string {
  const base = file.split(/[/\\]/).pop() ?? file;
  const sep = directory.endsWith("/") || directory.endsWith("\\") ? "" : "/";
  return `${directory}${sep}${base}`;
}

export function overrideFormats(config: TapeConfig, formatList: string): TapeConfig {
  const formats = formatList
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  const first = config.outputs[0]?.file ?? "rolltape.gif";
  const stem = first.replace(/\.[^.]+$/, "");
  const allowed = new Set(["mp4", "webm", "gif", "webp", "png", "apng", "srt", "vtt", "html"]);
  return {
    ...config,
    outputs: formats.map((format) => {
      if (!allowed.has(format)) {
        throw new Error(`unsupported format '${format}'. Use mp4, webm, gif, webp, png, apng, srt, vtt, or html.`);
      }
      return {
        file: `${stem}.${format}`,
        format: format as TapeConfig["outputs"][number]["format"],
      };
    }),
  };
}

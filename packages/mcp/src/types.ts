export interface Diagnostic {
  message: string;
  line: number;
  column: number;
  file: string;
  formatted: string;
}

export interface CheckSummary {
  statements: number;
  width: number;
  height: number;
  fps: number;
  durationMs: number;
  variants: Array<{ id: string; label: string }>;
  outputs: Array<{ file: string; format: string }>;
}

export interface CheckResult {
  ok: boolean;
  file: string;
  summary?: CheckSummary;
  diagnostics: Diagnostic[];
}

export interface InitRequest {
  url: string;
  goal?: string;
  out?: string;
  theme?: "light" | "dark" | "both";
  viewport?: string;
  locale?: string;
  matrix?: string;
  force?: boolean;
  cwd?: string;
}

export interface InitResult {
  tape: string;
  wrote: boolean;
  path?: string;
  variants: string[];
  outputs: string[];
}

export interface RenderRequest {
  file: string;
  serve?: string;
  outDir?: string;
  format?: string;
  noCache?: boolean;
  allowOutsidePaths?: boolean;
  variant?: string[];
  verbose?: boolean;
  cacheDir?: string;
}

export interface RenderedOutput {
  file: string;
  format: string;
  bytes: number;
  frames?: number;
  fps?: number;
  width?: number;
  height?: number;
  durationMs?: number;
  variant?: string;
  withinBudget?: boolean;
}

export interface RenderResult {
  outputs: RenderedOutput[];
  variants?: string[];
}

export interface RolltapeMcpDeps {
  render?: (request: RenderRequest) => Promise<RenderResult>;
  cwd?: string;
}

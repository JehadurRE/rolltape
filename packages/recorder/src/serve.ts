import { spawn, type ChildProcess } from "node:child_process";

export async function withDevServer(
  command: string,
  readyUrl: string,
  fn: () => Promise<void>,
  options?: { timeoutMs?: number; verbose?: boolean },
): Promise<void> {
  const child = spawn(command, {
    shell: true,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: process.env,
  });

  let stderr = "";
  child.stdout?.on("data", (chunk: Buffer) => {
    if (options?.verbose) process.stdout.write(chunk);
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    stderr += chunk.toString();
    if (stderr.length > 12_000) stderr = stderr.slice(-12_000);
    if (options?.verbose) process.stderr.write(chunk);
  });

  try {
    await waitForHttp(readyUrl, options?.timeoutMs ?? 60_000, () => stderr, child);
    await fn();
  } finally {
    await stopChild(child);
  }
}

export async function waitForHttp(
  url: string,
  timeoutMs: number,
  stderr: () => string = () => "",
  child?: ChildProcess,
): Promise<void> {
  const started = Date.now();
  let last = "connection refused";
  while (Date.now() - started < timeoutMs) {
    if (child && (child.exitCode !== null || child.signalCode !== null)) {
      throw new Error(
        `dev server exited before it was ready (code ${child.exitCode ?? child.signalCode}).\n${stderr().trim()}`,
      );
    }
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (response.status < 500) return;
      last = `HTTP ${response.status}`;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
    await delay(200);
  }
  const extra = stderr().trim();
  throw new Error(`Timed out waiting for ${url} (${last}).${extra ? `\n${extra}` : ""}`);
}

async function stopChild(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const pid = child.pid;
  if (pid) {
    try {
      process.kill(-pid, "SIGTERM");
    } catch {
      child.kill("SIGTERM");
    }
  } else {
    child.kill("SIGTERM");
  }
  const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
  const timedOut = await Promise.race([exited.then(() => false), delay(2500).then(() => true)]);
  if (timedOut && pid) {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      child.kill("SIGKILL");
    }
    await Promise.race([exited, delay(1000)]);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

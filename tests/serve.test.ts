import { createServer } from "node:net";
import { describe, expect, it } from "vitest";
import { withDevServer } from "@rolltape/recorder";

describe("dev server helper", () => {
  it("waits for readiness and tears the process down", async () => {
    const port = await freePort();
    const url = `http://127.0.0.1:${port}`;
    const command = `node -e "require('node:http').createServer((q,s)=>{s.end('ok')}).listen(${port},'127.0.0.1')"`;
    let seen = 0;
    await withDevServer(command, url, async () => {
      const response = await fetch(url);
      expect(response.status).toBe(200);
      expect(await response.text()).toBe("ok");
      seen += 1;
    });
    expect(seen).toBe(1);
    await expect(fetch(url, { signal: AbortSignal.timeout(1000) })).rejects.toThrow();
  });
});

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

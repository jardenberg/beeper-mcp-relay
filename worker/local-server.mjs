import http from "node:http";
import { readFile } from "node:fs/promises";
import { Readable } from "node:stream";
import worker from "../dist/server/index.js";

export async function runGateway(configPath) {
  const config = JSON.parse(await readFile(configPath, "utf8"));
  if (config.AUTH_MODE !== "bearer" || config.MCP_ACCESS_TOKEN?.length < 40) {
    throw new Error(
      "The local gateway requires AUTH_MODE=bearer and a strong MCP_ACCESS_TOKEN.",
    );
  }
  const port = config.PORT || 8787;
  config.CANONICAL_ORIGIN ||= `http://127.0.0.1:${port}`;
  const server = http.createServer(async (incoming, outgoing) => {
    try {
      const request = new Request(
        new URL(incoming.url, config.CANONICAL_ORIGIN),
        {
          method: incoming.method,
          headers: incoming.headers,
          ...(incoming.method !== "GET" && incoming.method !== "HEAD"
            ? { body: Readable.toWeb(incoming), duplex: "half" }
            : {}),
        },
      );
      const response = await worker.fetch(request, config);
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
      else outgoing.end();
    } catch {
      outgoing.writeHead(500, { "content-type": "application/json" });
      outgoing.end(JSON.stringify({ error: "Gateway request failed." }));
    }
  });
  server.headersTimeout = 10000;
  server.requestTimeout = 70000;
  server.listen(port, "127.0.0.1", () =>
    console.log(`Beeper MCP Relay gateway listening on localhost:${port}`),
  );
  return server;
}

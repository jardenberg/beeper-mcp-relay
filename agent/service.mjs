import http from "node:http";
import { timingSafeEqual } from "node:crypto";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { cliArgs, tools } from "../shared/catalog.mjs";
import { APP_VERSION } from "../shared/version.mjs";

const MAX_BODY_BYTES = 128 * 1024;
const MAX_OUTPUT_BYTES = 2 * 1024 * 1024;

export class BeeperRPC {
  constructor(binary = "beeper", timeoutMs = 60000) {
    this.binary = binary;
    this.timeoutMs = timeoutMs;
    this.nextID = 0;
    this.pending = null;
    this.buffer = "";
    this.child = null;
  }

  start() {
    if (this.child) return;
    const child = spawn(this.binary, ["rpc"], {
      stdio: ["pipe", "pipe", "pipe"],
      detached: process.platform !== "win32",
      env: { ...process.env, BEEPER_ACCESS_TOKEN: "" },
    });
    this.child = child;
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      if (this.child !== child) return;
      this.buffer += chunk;
      if (Buffer.byteLength(this.buffer) > MAX_OUTPUT_BYTES) {
        this.stop("Beeper output exceeded the response limit.");
        return;
      }
      let end;
      while ((end = this.buffer.indexOf("\n")) !== -1) {
        const line = this.buffer.slice(0, end);
        this.buffer = this.buffer.slice(end + 1);
        try {
          const response = JSON.parse(line);
          if (this.pending?.id === response.id) {
            const pending = this.pending;
            this.pending = null;
            clearTimeout(pending.timer);
            pending.resolve(response);
          }
        } catch {
          this.stop("Invalid response from Beeper CLI.");
          return;
        }
      }
    });
    // CLI diagnostics can contain message contents. Never log them.
    child.stderr.resume();
    child.stdin.on("error", () => {
      if (this.child === child)
        this.stop(
          "Beeper CLI connection failed. Check a change before retrying.",
        );
    });
    child.on("error", () => {
      if (this.child === child) this.stop("Beeper CLI could not start.");
    });
    child.on("exit", () => {
      if (this.child === child)
        this.stop("Beeper CLI stopped. Check a change before retrying.");
    });
  }

  stop(message = "Beeper service stopped.") {
    const child = this.child;
    this.child = null;
    this.buffer = "";
    if (this.pending) {
      clearTimeout(this.pending.timer);
      this.pending.reject(new Error(message));
      this.pending = null;
    }
    if (!child?.pid) return;
    try {
      // Kill the CLI and its RPC command children together on macOS.
      if (process.platform !== "win32") process.kill(-child.pid, "SIGTERM");
      else child.kill();
    } catch {
      /* The process may already have exited. */
    }
  }

  async call(name, args) {
    const argv = cliArgs(name, args);
    if (this.pending)
      throw new Error(
        "Beeper is busy. Wait for the current operation to finish.",
      );
    this.start();
    const id = ++this.nextID;
    const response = await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () =>
          this.stop(
            "Beeper timed out. A change may have completed. Check before retrying.",
          ),
        this.timeoutMs,
      );
      this.pending = { id, resolve, reject, timer };
      this.child.stdin.write(JSON.stringify({ id, args: argv }) + "\n");
    });
    let envelope;
    try {
      envelope = JSON.parse(response.stdout || "{}");
    } catch {
      throw new Error("Beeper CLI returned an unreadable response.");
    }
    if (!response.ok || envelope.success === false) {
      throw new Error(
        "Beeper CLI rejected the operation. Check local authorization and the supplied IDs.",
      );
    }
    return envelope.data ?? envelope;
  }
}

function sendJSON(response, status, value) {
  response.writeHead(status, {
    "content-type": "application/json",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  response.end(JSON.stringify(value));
}

function hasSecret(request, secret) {
  const actual = Buffer.from(request.headers.authorization || "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

async function readJSON(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Error("Request too large.");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

export function createServer({
  secret,
  rpc = new BeeperRPC(),
  proxyPort = 23373,
  proxyBeeper = false,
  readOnly = false,
  allowedOrigins = [],
}) {
  if (typeof secret !== "string" || secret.length < 40)
    throw new Error("A strong relay secret is required.");
  const server = http.createServer(async (request, response) => {
    if (
      request.headers.origin &&
      !allowedOrigins.includes(request.headers.origin)
    ) {
      sendJSON(response, 403, { error: "Origin not allowed." });
      return;
    }
    let path;
    try {
      path = new URL(request.url, "http://localhost").pathname;
    } catch {
      sendJSON(response, 400, { error: "Invalid request target." });
      return;
    }
    if (!path.startsWith("/bridge/")) {
      if (!proxyBeeper) return sendJSON(response, 404, { error: "Not found." });
      // Optional compatibility for existing Beeper native OAuth endpoints.
      const upstream = http.request(
        {
          hostname: "127.0.0.1",
          port: proxyPort,
          path: request.url,
          method: request.method,
          headers: request.headers,
          timeout: 65000,
        },
        (incoming) => {
          response.writeHead(incoming.statusCode, incoming.headers);
          incoming.pipe(response);
        },
      );
      upstream.on("timeout", () => upstream.destroy());
      upstream.on("error", () => {
        if (!response.headersSent)
          sendJSON(response, 502, { error: "Beeper Desktop is unavailable." });
        else response.destroy();
      });
      request.on("aborted", () => upstream.destroy());
      request.pipe(upstream);
      return;
    }
    if (!hasSecret(request, secret))
      return sendJSON(response, 401, { error: "Unauthorized." });
    try {
      if (path === "/bridge/health" && request.method === "GET") {
        await rpc.call("get_accounts", {});
        return sendJSON(response, 200, {
          ok: true,
          version: APP_VERSION,
          tools: tools.filter(
            (tool) => !readOnly || tool.annotations.readOnlyHint,
          ).length,
          beeper: "connected",
          readOnly,
        });
      }
      if (path !== "/bridge/call" || request.method !== "POST")
        return sendJSON(response, 404, { error: "Not found." });
      if (!request.headers["content-type"]?.startsWith("application/json"))
        return sendJSON(response, 415, { error: "JSON required." });
      const input = await readJSON(request);
      if (
        !input ||
        Array.isArray(input) ||
        Object.keys(input).some((key) => !["name", "arguments"].includes(key))
      ) {
        return sendJSON(response, 400, { error: "Invalid request." });
      }
      cliArgs(input.name, input.arguments ?? {});
      const tool = tools.find((tool) => tool.name === input.name);
      if (readOnly && !tool.annotations.readOnlyHint)
        return sendJSON(response, 403, { error: "This relay is read-only." });
      const data = await rpc.call(input.name, input.arguments ?? {});
      return sendJSON(response, 200, {
        ok: true,
        data,
        observedAt: new Date().toISOString(),
      });
    } catch (error) {
      return sendJSON(response, 400, { ok: false, error: error.message });
    }
  });
  server.headersTimeout = 10000;
  server.requestTimeout = 70000;
  server.on("clientError", (_error, socket) =>
    socket.end("HTTP/1.1 400 Bad Request\r\n\r\n"),
  );
  return server;
}

export async function runService(configPath) {
  const config = JSON.parse(await readFile(configPath, "utf8"));
  const rpc = new BeeperRPC(config.binary);
  const server = createServer({ ...config, rpc });
  server.listen(config.port || 23374, "127.0.0.1", () =>
    console.log(
      `Beeper MCP Relay ${APP_VERSION} listening on localhost:${config.port || 23374}`,
    ),
  );
  const stop = () => {
    server.close(() => {
      rpc.stop();
      process.exit(0);
    });
    server.closeIdleConnections();
    setTimeout(() => {
      rpc.stop();
      server.closeAllConnections();
      process.exit(0);
    }, 5000).unref();
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
  return server;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  await runService(process.argv[2]);

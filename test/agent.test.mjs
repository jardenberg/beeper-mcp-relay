import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, BeeperRPC } from "../agent/service.mjs";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import http from "node:http";

test("malformed HTTP request targets do not terminate the service", async () => {
  const server = createServer({ secret: "x".repeat(64) });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const status = await new Promise((resolve, reject) => {
      const request = http.request(
        { hostname: "127.0.0.1", port: server.address().port, path: "//[" },
        (response) => {
          response.resume();
          resolve(response.statusCode);
        },
      );
      request.on("error", reject);
      request.end();
    });
    assert.equal(status, 400);
    assert.equal(
      (await fetch(`http://127.0.0.1:${server.address().port}/bridge/health`))
        .status,
      401,
    );
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("agent blocks direct API proxy, browser origins and writes in read-only mode", async () => {
  let calls = 0;
  const secret = "x".repeat(64);
  const server = createServer({
    secret,
    readOnly: true,
    rpc: {
      async call() {
        calls++;
        return [];
      },
    },
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(base + "/v0/mcp")).status, 404);
    assert.equal(
      (
        await fetch(base + "/bridge/health", {
          headers: {
            authorization: "Bearer " + secret,
            origin: "https://evil.example",
          },
        })
      ).status,
      403,
    );
    const headers = {
      authorization: "Bearer " + secret,
      "content-type": "application/json",
    };
    const write = await fetch(base + "/bridge/call", {
      method: "POST",
      headers,
      body: JSON.stringify({
        name: "send_message",
        arguments: { chatID: "123", text: "test" },
      }),
    });
    assert.equal(write.status, 403);
    assert.equal(calls, 0);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("persistent CLI RPC handles real child I/O, busy calls and process exits", async () => {
  const root = await mkdtemp(join(tmpdir(), "relay-rpc-"));
  const binary = join(root, "fake-cli");
  await writeFile(
    binary,
    `#!/usr/bin/env node
const readline=require('node:readline');
readline.createInterface({input:process.stdin}).on('line',line=>{const r=JSON.parse(line);setTimeout(()=>{process.stdout.write(JSON.stringify({id:r.id,ok:true,stdout:JSON.stringify({success:true,data:[]})})+'\\n')},20)});
`,
    { mode: 0o700 },
  );
  const rpc = new BeeperRPC(binary, 5000);
  try {
    const first = rpc.call("get_accounts", {});
    await assert.rejects(rpc.call("get_accounts", {}), /busy/);
    assert.deepEqual(await first, []);
    rpc.stop();
    assert.deepEqual(await rpc.call("get_accounts", {}), []);
  } finally {
    rpc.stop();
    await rm(root, { recursive: true, force: true });
  }
});

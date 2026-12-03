import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "../agent/service.mjs";
import { cliArgs, tools } from "../shared/catalog.mjs";
import worker from "../worker/index.js";

test("only explicit operations and validated flags can reach the CLI", () => {
  assert.throws(() => cliArgs("shell", { command: "rm -rf /" }));
  assert.throws(() => cliArgs("get_accounts", { target: "remote" }));
  assert.throws(() => cliArgs("get_accounts", JSON.parse('{"__proto__":"x"}')));
  assert.throws(() => cliArgs("list_messages", { chatID: "123", limit: 201 }));
  assert.throws(() =>
    cliArgs("list_messages", {
      chatID: "123",
      beforeCursor: "a",
      afterCursor: "b",
    }),
  );
  assert.throws(() => cliArgs("search_messages", {}));
  assert.throws(() => cliArgs("send_message", { chatID: "123", text: "a\0b" }));
  const text = "--base-url=https://evil.test $(touch /tmp/nope)\nhello";
  const args = cliArgs("send_message", { chatID: "123", text });
  assert.ok(args.includes("--message=" + text));
  assert.equal(args.filter((x) => x.startsWith("--target=")).length, 1);
  assert.deepEqual(cliArgs("search_chats", { query: "--debug" }).slice(-2), [
    "--",
    "--debug",
  ]);
  assert.ok(cliArgs("get_accounts", {}).includes("--read-only"));
  assert.ok(!args.includes("--read-only"));
  assert.equal(tools.length, 18);
  for (const t of tools)
    assert.equal(t.inputSchema.additionalProperties, false);
});
test("agent rejects unauthenticated, malformed and unsupported operations before execution", async () => {
  let calls = 0;
  const secret = "x".repeat(64),
    rpc = {
      async call(name, args) {
        calls++;
        return { name, args };
      },
    };
  const server = createServer({ secret, rpc });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}/bridge/call`;
  try {
    assert.equal(
      (await fetch(url, { method: "POST", body: "{}" })).status,
      401,
    );
    const headers = {
      authorization: `Bearer ${secret}`,
      "content-type": "application/json",
    };
    assert.equal(
      (
        await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify({ name: "api", arguments: {} }),
        })
      ).status,
      400,
    );
    assert.equal(calls, 0);
    const r = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "get_accounts", arguments: {} }),
    });
    assert.equal(r.status, 200);
    assert.equal(calls, 1);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
function req(method, params, identity = true) {
  return new Request("https://bridge.test/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(identity ? { "oai-authenticated-user-id": "owner" } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}
test("MCP discovery works without touching the iMac, calls require identity", async () => {
  const result = await (
    await worker.fetch(req("tools/list", {}, false), { AUTH_MODE: "sites" })
  ).json();
  assert.equal(result.result.tools.length, 18);
  const denied = await (
    await worker.fetch(
      req("tools/call", { name: "get_accounts", arguments: {} }, false),
      { AUTH_MODE: "sites" },
    )
  ).json();
  assert.equal(denied.error.code, -32001);
  const bad = await (
    await worker.fetch(req("tools/call", { name: "shell", arguments: {} }), {
      AUTH_MODE: "sites",
    })
  ).json();
  assert.equal(bad.error.code, -32602);
  const discover = await (
    await worker.fetch(req("server/discover"), { AUTH_MODE: "sites" })
  ).json();
  assert.deepEqual(discover.result.supportedVersions, [
    "2026-07-28",
    "2025-11-25",
    "2025-06-18",
  ]);
});
test("cloud forwarding uses fixed destination, bearer and one request; failures are not retried", async () => {
  const original = globalThis.fetch;
  let calls = 0;
  const env = {
    AUTH_MODE: "sites",
    BEEPER_AGENT_URL: "https://imac.test",
    BEEPER_BRIDGE_SECRET: "secret",
  };
  try {
    globalThis.fetch = async (url, options) => {
      calls++;
      assert.equal(String(url), "https://imac.test/bridge/call");
      assert.equal(options.headers.authorization, "Bearer secret");
      assert.equal(options.redirect, "manual");
      assert.deepEqual(JSON.parse(options.body), {
        name: "get_accounts",
        arguments: {},
      });
      return new Response(
        JSON.stringify({ ok: true, data: [{ network: "Example" }] }),
      );
    };
    const r = await (
      await worker.fetch(
        req("tools/call", { name: "get_accounts", arguments: {} }),
        env,
      )
    ).json();
    assert.equal(r.result.isError, false);
    assert.equal(calls, 1);
    globalThis.fetch = async () => {
      calls++;
      throw Error("secret data");
    };
    const failed = await (
      await worker.fetch(
        req("tools/call", { name: "get_accounts", arguments: {} }),
        env,
      )
    ).json();
    assert.equal(failed.result.isError, true);
    assert.equal(calls, 2);
    assert.ok(!JSON.stringify(failed).includes("secret data"));
  } finally {
    globalThis.fetch = original;
  }
});

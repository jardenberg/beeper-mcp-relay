import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { compactVerify, importJWK } from "jose";
import canonicalize from "canonicalize";
import worker from "../worker/index.js";
import { digest, TRUST_KEY } from "../shared/trust.mjs";

const token = "a".repeat(64);
const { privateKey } = generateKeyPairSync("ed25519");
const env = {
  AUTH_MODE: "bearer",
  MCP_ACCESS_TOKEN: token,
  CANONICAL_ORIGIN: "https://relay.example",
  SIGNING_PRIVATE_JWK: JSON.stringify(privateKey.export({ format: "jwk" })),
  BEEPER_AGENT_URL: "https://mac.example",
  BEEPER_BRIDGE_SECRET: "b".repeat(64),
};

function request(method, params = {}, version = "2026-07-28", auth = true) {
  return new Request("https://relay.example/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "mcp-protocol-version": version,
      ...(auth ? { authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
}

async function verify(message, text, expected) {
  const card = await (
    await worker.fetch(
      new Request("https://relay.example/.well-known/mcp.json"),
      env,
    )
  ).json();
  const envelope =
    message.result?._meta?.[TRUST_KEY] || message.error?.data?.[TRUST_KEY];
  assert.ok(envelope);
  const [headerPart] = envelope.jws.split(".");
  const header = JSON.parse(Buffer.from(headerPart, "base64url"));
  assert.equal(header.alg, "EdDSA");
  assert.equal(header.typ, "verifiable-mcp+jws");
  const jwk = card.signing.jwks.keys.find((key) => key.kid === header.kid);
  assert.ok(jwk);
  assert.ok(!jwk.d);
  const key = await importJWK(jwk, "EdDSA");
  const { payload } = await compactVerify(envelope.jws, key);
  const wrapper = JSON.parse(new TextDecoder().decode(payload));
  assert.equal(new TextDecoder().decode(payload), canonicalize(wrapper));
  assert.deepEqual(wrapper.payload, expected);
  assert.equal(
    wrapper.payload_digest,
    "sha256:" + (await digest(canonicalize(expected))),
  );
  assert.equal(wrapper.content_digest, "sha256:" + (await digest(text)));
  assert.equal(wrapper.provenance.canonical_origin, env.CANONICAL_ORIGIN);
  assert.equal(
    ["license", "legal_basis", "rights"].filter(
      (key) => key in wrapper.provenance,
    ).length,
    1,
  );
  assert.equal(wrapper.req.id, 1);
  assert.equal(wrapper.exp - wrapper.iat, 60);
  return { wrapper, envelope, key };
}

test("standalone transport fails closed and does not trust forged Sites headers", async () => {
  assert.equal(
    (await worker.fetch(request("tools/list", {}, undefined, false), env))
      .status,
    401,
  );
  const forged = request("tools/list", {}, undefined, false);
  forged.headers.set("oai-authenticated-user-id", "owner");
  assert.equal((await worker.fetch(forged, env)).status, 401);
  assert.equal((await worker.fetch(request("tools/list"), {})).status, 401);
  const badOrigin = request("tools/list");
  badOrigin.headers.set("origin", "https://evil.example");
  assert.equal((await worker.fetch(badOrigin, env)).status, 403);
});

test("every advertised protocol negotiates and has appropriate caching fields", async () => {
  for (const version of ["2026-07-28", "2025-11-25", "2025-06-18"]) {
    const initialized = await (
      await worker.fetch(
        request("initialize", { protocolVersion: version }, version),
        env,
      )
    ).json();
    assert.equal(initialized.result.protocolVersion, version);
    const list = await (
      await worker.fetch(request("tools/list", {}, version), env)
    ).json();
    assert.equal(list.result.tools.length, 18);
    assert.ok(!list.result.nextCursor);
    if (version === "2026-07-28") {
      assert.equal(list.result.resultType, "complete");
      assert.equal(list.result.cacheScope, "private");
      assert.equal(list.result.ttlMs, 60000);
    } else assert.ok(!("ttlMs" in list.result));
  }
  const mismatch = request("tools/list");
  mismatch.headers.set("mcp-method", "tools/call");
  assert.equal((await worker.fetch(mismatch, env)).status, 400);
  const unsupported = await (
    await worker.fetch(
      request("initialize", { protocolVersion: "2099-01-01" }),
      env,
    )
  ).json();
  assert.ok(unsupported.error);
});

test("authenticated read-only relay hides and rejects mutations", async () => {
  const ro = { ...env, READ_ONLY: "true" };
  const list = await (await worker.fetch(request("tools/list"), ro)).json();
  assert.equal(list.result.tools.length, 8);
  const result = await (
    await worker.fetch(
      request("tools/call", {
        name: "send_message",
        arguments: { chatID: "123", text: "Hi" },
      }),
      ro,
    )
  ).json();
  assert.ok(result.error);
});

test("real signatures bind successful payloads and text, reject tampering and expose only public keys", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          ok: true,
          data: [{ network: "Fixture" }],
          observedAt: "2026-12-03T08:00:00Z",
        }),
      );
    const message = await (
      await worker.fetch(
        request("tools/call", { name: "get_accounts", arguments: {} }),
        env,
      )
    ).json();
    assert.equal(message.result.isError, false);
    const { envelope, key } = await verify(
      message,
      message.result.content[0].text,
      message.result.structuredContent,
    );
    const parts = envelope.jws.split(".");
    const bytes = Buffer.from(parts[1], "base64url");
    bytes[10] ^= 1;
    parts[1] = bytes.toString("base64url");
    await assert.rejects(compactVerify(parts.join("."), key));
    assert.ok(!("ttlMs" in message.result));
  } finally {
    globalThis.fetch = original;
  }
});

test("JSON-RPC errors and tool failures are signed, missing keys degrade visibly", async () => {
  const rpc = await (await worker.fetch(request("not-a-method"), env)).json();
  await verify(rpc, rpc.error.message, {
    id: 1,
    error: { code: rpc.error.code, message: rpc.error.message },
  });
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async () => {
      throw new Error("private data must stay private");
    };
    const message = await (
      await worker.fetch(request("tools/call", { name: "get_accounts" }), env)
    ).json();
    assert.equal(message.result.isError, true);
    await verify(
      message,
      message.result.content[0].text,
      message.result.structuredContent,
    );
    assert.ok(!JSON.stringify(message).includes("private data"));
    const unsigned = await (
      await worker.fetch(request("tools/call", { name: "get_accounts" }), {
        ...env,
        SIGNING_PRIVATE_JWK: "invalid",
      })
    ).json();
    assert.match(unsigned.result._meta["beeper-mcp-relay/signing"], /unsigned/);
  } finally {
    globalThis.fetch = original;
  }
});

import canonicalize from "canonicalize";

export const TRUST_KEY = "org.jardenberg/verifiable-mcp";
const encoder = new TextEncoder();

function base64url(bytes) {
  const array = new Uint8Array(bytes);
  let binary = "";
  for (let offset = 0; offset < array.length; offset += 32768) {
    binary += String.fromCharCode(...array.subarray(offset, offset + 32768));
  }
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

export async function digest(value) {
  const hash = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return [...new Uint8Array(hash)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function publicKey(privateJwk) {
  if (
    privateJwk.kty !== "OKP" ||
    privateJwk.crv !== "Ed25519" ||
    !privateJwk.x
  ) {
    throw new Error("An Ed25519 signing key is required.");
  }
  const key = { crv: "Ed25519", kty: "OKP", x: privateJwk.x };
  const hash = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode(canonicalize(key)),
  );
  return { ...key, kid: base64url(hash), alg: "EdDSA", use: "sig" };
}

export async function signingState(env) {
  try {
    const jwk = JSON.parse(env.SIGNING_PRIVATE_JWK);
    const publicJwk = await publicKey(jwk);
    const key = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "Ed25519" },
      false,
      ["sign"],
    );
    const previous = JSON.parse(
      env.SIGNING_PREVIOUS_PUBLIC_JWKS || '{"keys":[]}',
    ).keys;
    if (
      !Array.isArray(previous) ||
      previous.some((item) => item.d || item.crv !== "Ed25519")
    ) {
      throw new Error("Invalid previous public keys.");
    }
    return { key, publicJwk, previous };
  } catch {
    return null;
  }
}

export async function signPayload(
  payload,
  text,
  env,
  requestBinding,
  observedAt,
) {
  const state = await signingState(env);
  if (!state)
    return {
      "beeper-mcp-relay/signing":
        "unsigned: missing or invalid signing configuration",
    };
  const now = Math.floor(Date.now() / 1000);
  const payloadHash = await digest(canonicalize(payload));
  const wrapper = {
    iat: now,
    exp: now + 60,
    payload,
    payload_digest: "sha256:" + payloadHash,
    content_digest: "sha256:" + (await digest(text)),
    provenance: {
      server_operator:
        env.SERVER_OPERATOR || "Self-hosted Beeper MCP Relay operator",
      canonical_origin: env.CANONICAL_ORIGIN,
      dataset_version: "sha256:" + payloadHash,
      last_updated: observedAt || new Date().toISOString(),
      rights:
        "Private account-authorized messaging data. Rights remain with participants and providers.",
    },
    req: requestBinding,
  };
  const header = {
    alg: "EdDSA",
    typ: "verifiable-mcp+jws",
    kid: state.publicJwk.kid,
  };
  const input =
    base64url(encoder.encode(canonicalize(header))) +
    "." +
    base64url(encoder.encode(canonicalize(wrapper)));
  const signature = await crypto.subtle.sign(
    "Ed25519",
    state.key,
    encoder.encode(input),
  );
  return {
    [TRUST_KEY]: {
      spec: "0.2.1",
      alg: "EdDSA",
      kid: state.publicJwk.kid,
      signed: "wrapper",
      jws: input + "." + base64url(signature),
    },
  };
}

export async function serverCard(env) {
  const state = await signingState(env);
  return {
    name: "Beeper MCP Relay",
    endpoint: env.CANONICAL_ORIGIN + "/mcp",
    signing: state
      ? {
          alg: "EdDSA",
          kid: state.publicJwk.kid,
          previous_kids: state.previous.map((key) => key.kid),
          jwks: { keys: [state.publicJwk, ...state.previous] },
          canonicalization: "RFC 8785 (JCS)",
          spec: TRUST_KEY,
          spec_version: "0.2.1",
        }
      : { status: "unsigned" },
  };
}

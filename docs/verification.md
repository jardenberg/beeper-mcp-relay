# Verification and provenance

The gateway implements the signed-wrapper format from [Verifiable MCP 0.2.1](https://github.com/jardenberg/verifiable-mcp/blob/main/SPEC.md).

An Ed25519 signature covers the RFC 8785 canonical wrapper, including the payload, payload digest, exact text digest, issue time, expiry, declared provenance and request binding. The served `structuredContent` is exactly the signed payload. Tool-level errors and JSON-RPC errors use the formats defined by the spec.

`dataset_version` is the response snapshot's canonical payload digest. `last_updated` records when the relay observed that snapshot, using the local agent's observation timestamp when available. It does not describe when every underlying message was authored or synchronized. Expiry is 60 seconds after signing. The request binding includes ID, method, parameter digest and authenticated-subject digest. No message is labelled as AI-authored unless the source actually provides that information. Relay status and error descriptions are program-generated metadata.

Public keys appear in `/.well-known/mcp.json`. `kid` is the RFC 7638 thumbprint. Use `SIGNING_PREVIOUS_PUBLIC_JWKS` to retain earlier public keys during rotation. A missing or malformed private key results in a visible unsigned marker while allowing the service to respond.

## Adapter boundary

The standalone bearer adapter makes the card anonymously readable, while protecting MCP calls and health information. An owner-private Sites deployment also places the card behind its platform authentication. That platform limitation prevents anonymous discovery required by the full standard. Such a deployment must not claim complete Verifiable MCP conformance. Authorized operators can retrieve the card and verify signatures, preserving the private service boundary.

The protocol supports MCP 2026-07-28, 2025-11-25 and 2025-06-18. Complete modern discovery/list results include top-level `ttlMs=60000` and `cacheScope=private`. Calls are not cached. Legacy responses omit the modern cache fields. No push change notifications are advertised.

The signed representation does not prove message truth, provider identity or user intent. It does not authorize actions or deduplicate incoming writes. Verification must use the expected origin or independently pinned public keys and must reject unknown keys, algorithms, types and mismatched payloads.

See the release evidence for the official positive/negative vectors, live checks and any remaining gaps.

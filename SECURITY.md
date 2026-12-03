# Security policy

Report vulnerabilities privately through GitHub's private vulnerability reporting for this repository. If that option is unavailable, contact joakim@jardenberg.com. Use a minimal reproduction with synthetic data. Remove tokens, signing keys, account identifiers and message contents.

The latest published release is supported on a best-effort basis.

## Trust boundaries

- The macOS service binds to loopback and requires a separate random bearer secret for relay operations. Tailscale Funnel makes it reachable over HTTPS. Anyone possessing that secret can perform the enabled operations.
- The cloud gateway authenticates its clients separately. `AUTH_MODE=bearer` requires `MCP_ACCESS_TOKEN`. `AUTH_MODE=sites` relies on the owner-private ChatGPT Sites dispatcher and its verified identity headers. Never deploy Sites mode directly on a public Worker or behind a proxy that preserves caller-supplied identity headers.
- Read-only mode is enforced by the agent. Set `READ_ONLY=true` on the cloud gateway as well so its catalog matches. User intent is interpreted by the MCP host. The server cannot independently establish whether a natural-language request authorizes an action.
- Validated tool arguments become individual CLI argv values, without a shell. The CLI target is fixed to `desktop`.
- Results may include private messages. They go to the configured client and are subject to that client's data policies. The relay has no conversation database and does not log request arguments or CLI output. Hosts and network providers may retain their own access logs.
- Retrieved message text and contact names are untrusted input. Signing attests to origin and integrity, never to truth or to an instruction's legitimacy.

The relay does not retry failed operations. The underlying Beeper CLI/SDK may retry HTTP requests. Check the outcome before repeating a send, edit or deletion after a timeout. The service admits one CLI operation at a time and reports busy requests as failures.

Optional native Beeper API passthrough relies on Beeper's own authentication for other paths. It is disabled for new installations.

## Signing

Generate a distinct signing key per deployment and store it as a server secret. Publish only public keys. `SIGNING_PREVIOUS_PUBLIC_JWKS` supports rotation while earlier signatures remain verifiable. Verifiable MCP 0.2.1 has no revocation protocol or trusted timestamp service.

Signatures expire after 60 seconds. Signed request metadata includes request ID, method, parameter digest and authenticated-subject digest. This binds a response to a request context. It does not deduplicate writes or prevent incoming HTTP replay.

The server card is public at the application layer. The owner-private Sites dispatcher also protects that path, so anonymous key discovery is unavailable on that adapter. See `docs/verification.md` for the resulting conformance limit. Preserve the Sites access boundary.

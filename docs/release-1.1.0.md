# Release qualification for 1.1.0

Date 2026-12-03. Public project name Beeper MCP Relay. Scope is an installable community package for an always-on Mac and an authenticated remote MCP gateway. MIT was selected for the project code. Apache-2.0 notices are retained for the bundled canonicalization library.

## Executed checks

| Check | Surface | Result |
| --- | --- | --- |
| Authentication, input validation, read-only enforcement, protocol negotiation, process lifecycle and signatures | Node.js 24 on Linux | 11 tests passed |
| All current positive and negative Verifiable MCP vectors | Reference Node and Python verifiers | 9 cases passed in each verifier |
| Dependency advisory check | `npm audit` | Zero reported vulnerabilities at qualification time |
| Package contents | npm tarball | Checked for private config, deployment identifiers, private keys and machine-specific paths |
| Native package installation and health | Apple Silicon iMac, macOS, Node.js 26 | Installed from the tarball and completed a real read-only Beeper account connection check |
| Signed live account result and JSON-RPC error | Packaged local gateway and official Node verifier | Passed signature, digest, payload equality and key discovery checks |
| Signed live account result | Packaged local gateway and official Python verifier | Passed independent verification |
| Crash recovery | Packaged macOS LaunchAgent | Recovered after SIGKILL and passed health readback |
| Uninstall and recovery retention | Packaged macOS command | Startup job removed and private recovery configuration retained |

The live gateway qualification used a separate loopback listener, fresh per-test signing key and separate client token. It accessed the established HTTPS agent for account discovery. The new packaged local agent was independently checked through its own installation and health route. These checks do not claim a new cloud-hosted deployment or a full new-installation phone test.

The original private deployment was observed working in ChatGPT on desktop and phone. GitHub Actions additionally checks Node.js 22/24 on Linux/macOS. Its observed status is available on the repository's Actions page and the GitHub Release points to the exact source commit.

## Catalog

The full catalog has 18 tools. Read-only mode has 8. Input schemas and names are preserved from the private prototype. There is no pagination cursor in either list.

Fingerprints are SHA-256 over RFC 8785 canonical descriptors sorted by tool name.

- Full catalog `e8875558957eb6cb5aa4e834d82f0772fa0935ffabba42ae95eb4fc08bbf82ae`.
- Read-only catalog `bbec4d1b05cd422625bbd740b3df77564f086827ef23db9777968d6bf4185b8d`.

## Verification sources

Reference verifier and vectors are pinned to `jardenberg/verifiable-mcp` commit `7f0e5c9fc3c19334323f52bb6e0458e597c1d3af`, tooling 0.2.2, signing specification 0.2.1. The source fixtures and their MIT licence are in `test/upstream/`. Additional package tests independently verify Ed25519 signatures using jose and reproduce payload/text digests and request bindings.

MCP 2026-07-28 caching requirements were checked against https://modelcontextprotocol.io/specification/2026-07-28/server/utilities/caching on the qualification date. Modern complete list/discovery results include the required cache fields. Legacy responses omit them.

## Remaining boundaries

- New write operations were exercised with synthetic fixtures and authorization checks, without sending or deleting real messages during release qualification. Real-network write behavior remains dependent on Beeper and each network.
- The Sites adapter cannot provide anonymous key discovery through an owner-private platform gate. Complete Verifiable MCP conformance is not claimed for that adapter.
- Installer execution was checked on Apple Silicon. Intel paths are discovered through PATH, with CI providing additional macOS checks. This is not a claim of manual Intel-hardware qualification.
- One CLI operation is admitted at a time. Busy calls fail explicitly. Repeating a timed-out change requires checking the outcome first.
- The package uses command-line setup. A macOS login is required after reboot. The local gateway adapter requires operator-managed supervision and HTTPS for remote use.

The release is a community package with bounded observed evidence and best-effort maintenance. Release packages and SHA-256 checksums identify the downloadable artifacts. The private prototype and its source history remain separate from this sanitized public repository.

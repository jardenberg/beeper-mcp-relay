# Changelog

## [1.1.1] - 2026-12-03

### Changed

- Expanded the README with the original cross-device goal, the observed direct-connection failures, and the version-specific OAuth callback incompatibility.
- Explained the complete phone-to-ChatGPT-to-Mac request path, with a sequence diagram and the two authentication boundaries.
- Documentation release with updated package/version metadata. The tool catalog and operational behavior are unchanged from 1.1.0.

## [1.1.0] - 2026-12-03

### Added

- First public release under the name Beeper MCP Relay, licensed under MIT.
- macOS installer with automatic login startup, restart on exit, retained upgrade versions, status checks and uninstall.
- Downloadable npm package and checksums from GitHub Releases.
- Authenticated Cloudflare Worker and local HTTP gateway adapters.
- Verifiable MCP 0.2.1 signed tool responses and errors, per-deployment Ed25519 keys, request binding and visible unsigned degradation.
- Read-only installation default, optional write access and browser-origin validation.
- Protocol, authentication, process-lifecycle and signature checks in GitHub Actions.

### Changed

- Removed machine-specific paths, private deployment identifiers and operator-specific defaults from the public package.
- Preserved the existing 18-tool names and input schemas.
- Added complete-result caching hints for MCP 2026-07-28 and explicit support for tested legacy protocol versions.

### Fixed

- Handled CLI stdin failures and terminated command children together on timeout.
- Rejected malformed HTTP request targets without terminating the local service.
- Disabled native Beeper API passthrough by default for new installations.

## [1.0.0] - 2026-12-02

Reconstructed from the private prototype and observed release evidence. The prototype connected an always-on Mac's official Beeper CLI to an owner-private ChatGPT Sites plugin. Account discovery and Signal chat search were verified, and the owner confirmed operation from a phone. It was distributed privately as Beeper Bridge.

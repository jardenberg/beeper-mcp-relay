# Third-party notices

The Worker bundle includes `canonicalize` 2.1.0, an RFC 8785 canonical JSON implementation distributed under Apache-2.0. Its complete licence is retained in `licenses/canonicalize-APACHE-2.0.txt`. The upstream package and author details are available at https://www.npmjs.com/package/canonicalize . The bundled copy is unmodified apart from bundling.

Development and verification use esbuild, Prettier, jose and the upstream Verifiable MCP reference verifier/vectors. Their licence notices remain in their packages or, for vendored verification fixtures, in `test/upstream/LICENSE`. The published runtime package excludes test fixtures and development dependencies.

The official Beeper CLI is installed separately by the operator. Its source is https://github.com/beeper/cli . This project does not redistribute the Beeper Desktop application or the CLI binary.

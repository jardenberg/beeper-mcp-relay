# Deployment

## The local HTTPS endpoint

Install and sign into Tailscale on the Mac. Enable Funnel according to its current official instructions, then point it at the relay's loopback port.

```sh
/Applications/Tailscale.app/Contents/MacOS/Tailscale funnel --bg --https=443 http://127.0.0.1:23374
```

This changes the route on that port. Review `tailscale funnel status` first if you already use it for another application. Preserve your previous route for rollback. The optional `proxyBeeper` configuration preserves native Beeper HTTPS/OAuth paths by forwarding them to the fixed local API port. New installations leave it disabled.

Use the resulting HTTPS origin as `BEEPER_AGENT_URL`. Keep this secret separate from the gateway's client authentication token. The relay secret can be piped directly into a hosting provider's secret command.

```sh
beeper-mcp-relay secret | npx wrangler secret put BEEPER_BRIDGE_SECRET --config wrangler.example.jsonc
```

The `secret` command prints a credential intentionally. Use it only in a local terminal and avoid shared logs or shell transcripts.

## ChatGPT Sites

This adapter is for an owner-private ChatGPT Site with authenticated dispatch.

1. Build the project using `npm ci` and `npm run build`.
2. Register a private Site with your own account. Add its returned project ID to a local `.openai/hosting.json` with `capabilities: ["mcp"]`. This deployment-specific file is intentionally excluded from Git.
3. Configure `AUTH_MODE=sites`, `BEEPER_AGENT_URL`, and `READ_ONLY=true` for a read-only agent. Store `BEEPER_BRIDGE_SECRET` and `SIGNING_PRIVATE_JWK` as secrets. Set `CANONICAL_ORIGIN` to your Site origin and `SERVER_OPERATOR` to your chosen public operator name.
4. Publish `dist/server/index.js` with the deployment manifest through the supported Sites source/publishing workflow. Sites provisions the canonical plugin for that Site. Reuse that plugin.
5. Test `get_accounts` through the plugin in a real ChatGPT conversation. Test any additional intended devices separately.

Sites availability and its publishing tools depend on your ChatGPT account. This repository cannot create an entitlement. The first private deployment was observed working on desktop and phone. Future host behavior is controlled by the host.

Only use `AUTH_MODE=sites` behind the owner-private Sites dispatcher. It trusts the authenticated identity header supplied by that platform. It is unsafe to expose this mode directly on a public HTTP server. The private platform also gates anonymous public-key discovery, as documented in [verification](verification.md).

## Standalone Cloudflare Worker

The standalone adapter requires a bearer token on every private route. Your MCP host must support a configured Authorization header or provide an independently configured authenticated proxy. This package does not provide an OAuth authorization server.

1. Run `npm ci && npm run build`.
2. Copy `wrangler.example.jsonc` to your own configuration file. Set your agent URL, canonical public origin, operator name and `READ_ONLY=true` if applicable. Keep `AUTH_MODE=bearer`.
3. Generate a separate random client token of at least 40 characters. Configure it through `wrangler secret put MCP_ACCESS_TOKEN`. Configure the agent secret separately as above.
4. Generate a deployment-specific signing key and configure it as a secret.

```sh
beeper-mcp-relay keygen signing.jwk
npx wrangler secret put SIGNING_PRIVATE_JWK --config wrangler.example.jsonc < signing.jwk
npx wrangler deploy --config wrangler.example.jsonc
```

The `.jwk` file contains a private key. Store or remove it according to your key-recovery policy. Never commit it.

Connect the host to `https://your-relay.example.com/mcp` with `Authorization: Bearer <your client token>`. The public `/.well-known/mcp.json` endpoint publishes verification metadata only.

## Local authenticated HTTP gateway

For testing and hosts that can reach a local authenticated HTTP endpoint, create a private JSON file with mode 0600 containing the same environment keys used above, plus an optional `PORT`.

```json
{
  "AUTH_MODE": "bearer",
  "MCP_ACCESS_TOKEN": "REPLACE_WITH_A_SEPARATE_RANDOM_CLIENT_TOKEN",
  "BEEPER_AGENT_URL": "https://your-mac.example.ts.net",
  "BEEPER_BRIDGE_SECRET": "REPLACE_WITH_THE_LOCAL_AGENT_SECRET",
  "READ_ONLY": "true",
  "PORT": 8787
}
```

Add the private JWK as the `SIGNING_PRIVATE_JWK` JSON string to enable signatures. `CANONICAL_ORIGIN` defaults to the loopback origin for local testing. Use your externally trusted HTTPS origin when exposing a gateway through an authenticated transport.

```sh
beeper-mcp-relay gateway /path/to/private-gateway.json
```

The gateway binds only to `127.0.0.1`. It runs in the foreground. Production supervision and HTTPS are the operator's responsibility for this adapter.

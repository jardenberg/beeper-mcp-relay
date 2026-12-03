#!/usr/bin/env node
import { homedir, platform } from "node:os";
import { join, delimiter } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, generateKeyPairSync } from "node:crypto";
import {
  access,
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { APP_VERSION } from "../shared/version.mjs";
import { runService } from "../agent/service.mjs";

const LABEL = "net.jardenberg.beeper-mcp-relay";
const root = join(
  homedir(),
  "Library",
  "Application Support",
  "Beeper MCP Relay",
);
const configPath = join(root, "config.json");
const launchAgents = join(homedir(), "Library", "LaunchAgents");
const plistPath = join(launchAgents, LABEL + ".plist");
const source = fileURLToPath(new URL("../", import.meta.url));

async function findExecutable(name) {
  for (const directory of (process.env.PATH || "").split(delimiter)) {
    const candidate = join(directory, name);
    try {
      await access(candidate, 1);
      return candidate;
    } catch {
      /* Continue searching PATH. */
    }
  }
  throw new Error(`${name} is missing from PATH. Install it first.`);
}

function xml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function launchPlist(label, args, extra = "") {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>Label</key><string>${label}</string><key>ProgramArguments</key><array>${args.map((arg) => `<string>${xml(arg)}</string>`).join("")}</array><key>RunAtLoad</key><true/>${extra}</dict></plist>\n`;
}

function launchctl(...args) {
  return execFileSync("/bin/launchctl", args, {
    stdio: "pipe",
    encoding: "utf8",
  });
}

async function install(options) {
  if (platform() !== "darwin")
    throw new Error("The background-service installer requires macOS.");
  if (
    options.some(
      (option) =>
        !["--enable-writes", "--read-only", "--start-apps"].includes(option),
    )
  )
    throw new Error("Unknown install option. Run beeper-mcp-relay --help.");
  if (options.includes("--enable-writes") && options.includes("--read-only"))
    throw new Error("Choose either --enable-writes or --read-only.");
  const binary = await findExecutable("beeper");
  const domain = `gui/${process.getuid()}`;
  await access("/Applications/Beeper Desktop.app");
  if (options.includes("--start-apps"))
    await access("/Applications/Tailscale.app");
  let existing;
  try {
    existing = JSON.parse(await readFile(configPath, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const config = existing
    ? structuredClone(existing)
    : {
        secret: randomBytes(32).toString("hex"),
        binary,
        port: 23374,
        readOnly: !options.includes("--enable-writes"),
        proxyBeeper: false,
      };
  if (options.includes("--enable-writes")) config.readOnly = false;
  if (options.includes("--read-only")) config.readOnly = true;
  await mkdir(root, { recursive: true, mode: 0o700 });
  await chmod(root, 0o700);
  // Keep old release directories and the launch pointer for rollback.
  let oldPlist;
  try {
    oldPlist = await readFile(plistPath, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (existing) {
    const backup = join(
      root,
      "backups",
      new Date().toISOString().replaceAll(":", "-"),
    );
    await mkdir(backup, { recursive: true, mode: 0o700 });
    await copyFile(configPath, join(backup, "config.json"));
    if (oldPlist)
      await writeFile(join(backup, "service.plist"), oldPlist, { mode: 0o600 });
  }
  await mkdir(join(root, "releases"), { recursive: true, mode: 0o700 });
  const releaseRoot = await mkdtemp(join(root, "releases", APP_VERSION + "-"));
  for (const file of [
    "agent/service.mjs",
    "shared/catalog.mjs",
    "shared/version.mjs",
  ]) {
    await mkdir(join(releaseRoot, file, ".."), {
      recursive: true,
      mode: 0o700,
    });
    await copyFile(join(source, file), join(releaseRoot, file));
  }
  await writeFile(configPath, JSON.stringify(config, null, 2) + "\n", {
    mode: 0o600,
  });
  await chmod(configPath, 0o600);
  await mkdir(join(root, "logs"), { recursive: true, mode: 0o700 });
  await mkdir(launchAgents, { recursive: true });
  const extra = `<key>KeepAlive</key><true/><key>ThrottleInterval</key><integer>5</integer><key>ProcessType</key><string>Background</string><key>StandardOutPath</key><string>${xml(join(root, "logs/service.log"))}</string><key>StandardErrorPath</key><string>${xml(join(root, "logs/error.log"))}</string><key>EnvironmentVariables</key><dict><key>HOME</key><string>${xml(homedir())}</string><key>PATH</key><string>${xml(process.env.PATH)}</string></dict>`;
  try {
    launchctl("bootout", domain, plistPath);
  } catch {
    /* A first installation has no loaded job. */
  }
  await writeFile(
    plistPath,
    launchPlist(
      LABEL,
      [process.execPath, join(releaseRoot, "agent/service.mjs"), configPath],
      extra,
    ),
    { mode: 0o600 },
  );
  try {
    launchctl("bootstrap", domain, plistPath);
  } catch (error) {
    if (oldPlist) {
      await writeFile(plistPath, oldPlist, { mode: 0o600 });
      await writeFile(configPath, JSON.stringify(existing, null, 2) + "\n", {
        mode: 0o600,
      });
      launchctl("bootstrap", domain, plistPath);
    }
    throw error;
  }
  if (options.includes("--start-apps")) {
    for (const [suffix, application] of [
      ["beeper", "/Applications/Beeper Desktop.app"],
      ["tailscale", "/Applications/Tailscale.app"],
    ]) {
      await access(application);
      const path = join(launchAgents, `${LABEL}.${suffix}.plist`);
      try {
        launchctl("bootout", domain, path);
      } catch {
        /* Not loaded yet. */
      }
      await writeFile(
        path,
        launchPlist(`${LABEL}.${suffix}`, [
          "/usr/bin/open",
          "-gj",
          application,
        ]),
        { mode: 0o600 },
      );
      launchctl("bootstrap", domain, path);
    }
  }
  console.log(
    `Installed Beeper MCP Relay ${APP_VERSION}. ${config.readOnly ? "Read-only mode." : "Write operations enabled."}`,
  );
  console.log(`Private configuration: ${configPath}`);
  console.log(
    "The service starts at macOS login. Run beeper-mcp-relay status to check the connection.",
  );
}

async function status() {
  const config = JSON.parse(await readFile(configPath, "utf8"));
  const response = await fetch(
    `http://127.0.0.1:${config.port || 23374}/bridge/health`,
    {
      headers: { authorization: "Bearer " + config.secret },
      signal: AbortSignal.timeout(65000),
    },
  );
  const result = await response.json();
  console.log(JSON.stringify(result, null, 2));
  if (!response.ok) process.exitCode = 1;
}

async function uninstall() {
  if (platform() !== "darwin") throw new Error("Uninstall requires macOS.");
  const domain = `gui/${process.getuid()}`;
  for (const suffix of ["", ".beeper", ".tailscale"]) {
    const path = join(launchAgents, LABEL + suffix + ".plist");
    try {
      launchctl("bootout", domain, path);
    } catch {
      /* Already stopped. */
    }
    await rm(path, { force: true });
  }
  console.log(
    `Removed startup jobs. Configuration and recovery files remain at ${root}`,
  );
}

const [command, ...options] = process.argv.slice(2);
try {
  if (command === "install") await install(options);
  else if (command === "status") await status();
  else if (command === "uninstall") await uninstall();
  else if (command === "start") await runService(options[0] || configPath);
  else if (command === "gateway") {
    if (!options[0])
      throw new Error("Specify the private gateway JSON configuration.");
    const { runGateway } = await import("../worker/local-server.mjs");
    const server = await runGateway(options[0]);
    const stop = () => {
      server.close();
      server.closeIdleConnections();
    };
    process.on("SIGTERM", stop);
    process.on("SIGINT", stop);
  } else if (command === "secret") {
    // Explicit local operator command for piping into a server-side secret store.
    const config = JSON.parse(await readFile(configPath, "utf8"));
    process.stdout.write(config.secret);
  } else if (command === "keygen") {
    if (!options[0])
      throw new Error(
        "Specify a private output filename, for example signing.jwk.",
      );
    const { privateKey } = generateKeyPairSync("ed25519");
    await writeFile(
      options[0],
      JSON.stringify(privateKey.export({ format: "jwk" })),
      { mode: 0o600, flag: "wx" },
    );
    console.log(
      "Created a new private signing key. Store it as SIGNING_PRIVATE_JWK on your server.",
    );
  } else if (command === "--version" || command === "version")
    console.log(APP_VERSION);
  else if (!command || command === "--help") {
    console.log(
      `Beeper MCP Relay ${APP_VERSION}\n\nCommands\n  install [--enable-writes | --read-only] [--start-apps]\n  status\n  start [private-config-path]\n  gateway <private-gateway-config.json>\n  uninstall\n  secret\n  keygen <private-output.jwk>\n  --version`,
    );
  } else throw new Error("Unknown command. Run beeper-mcp-relay --help.");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

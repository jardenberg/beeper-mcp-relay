import { readFile, mkdir, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const project = new URL("../", import.meta.url);
const pkg = JSON.parse(
  await readFile(new URL("package.json", project), "utf8"),
);
await writeFile(
  new URL("shared/version.mjs", project),
  `// Generated from package.json.\nexport const APP_VERSION = ${JSON.stringify(pkg.version)};\n`,
);
await mkdir(new URL("dist/server/", project), { recursive: true });
await build({
  entryPoints: [new URL("worker/index.js", project).pathname],
  outfile: new URL("dist/server/index.js", project).pathname,
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  legalComments: "eof",
});
console.log(`Built Beeper MCP Relay ${pkg.version}`);

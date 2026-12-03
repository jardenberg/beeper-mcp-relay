import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { APP_VERSION } from "../shared/version.mjs";

const pkg = JSON.parse(await readFile("package.json", "utf8"));
assert.equal(APP_VERSION, pkg.version);
assert.match(
  await readFile("CHANGELOG.md", "utf8"),
  new RegExp("\\[" + pkg.version.replaceAll(".", "\\.") + "\\]"),
);
const [pack] = JSON.parse(
  execFileSync("npm", ["pack", "--dry-run", "--json", "--ignore-scripts"], {
    encoding: "utf8",
  }),
);
const paths = new Set(pack.files.map((file) => file.path));
for (const required of [
  "bin/relay.mjs",
  "agent/service.mjs",
  "shared/version.mjs",
  "dist/server/index.js",
  "LICENSE",
  "THIRD_PARTY_NOTICES.md",
  "docs/deployment.md",
])
  assert.ok(paths.has(required), "Missing package file: " + required);
for (const file of pack.files) {
  assert.ok(
    !/(^|\/)(?:config\.json|\.env|\.dev\.vars|\.git|\.openai)(?:\.|\/|$)|\.(?:jwk|pem|log)$/.test(
      file.path,
    ),
    "Private file in package: " + file.path,
  );
  const contents = await readFile(file.path, "utf8");
  assert.ok(
    !/jjimacm3|tail1b10e9|\/Users\/joakimjardenberg|appgprj_|plugin_asdk_app_|BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY|gh[pousr]_[A-Za-z0-9]{20,}/.test(
      contents,
    ),
    "Private configuration in package: " + file.path,
  );
  assert.ok(
    !/"d"\s*:\s*"[A-Za-z0-9_-]{20,}"/.test(contents),
    "Private JWK in package: " + file.path,
  );
}
console.log(
  `Package audit passed for ${pack.files.length} files, version ${APP_VERSION}.`,
);

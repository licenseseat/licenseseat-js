import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { env, execPath } from "node:process";

// Compile outside the repository so the package cannot resolve to our source
// or pick up the SDK's own tsconfig, dev dependencies or ambient types.
const consumer = mkdtempSync(join(tmpdir(), "licenseseat-types-"));
try {
  const [archive] = JSON.parse(execFileSync(execPath, [
    env.npm_execpath, "pack", "--ignore-scripts", "--json", "--pack-destination", consumer,
  ], { encoding: "utf8" }));
  const sdk = join(consumer, "node_modules/@licenseseat/js");
  mkdirSync(sdk, { recursive: true });
  execFileSync("tar", ["-xzf", join(consumer, archive.filename), "--strip-components=1", "-C", sdk]);
  const manifest = JSON.parse(readFileSync(join(sdk, "package.json"), "utf8"));
  assert.equal(Object.keys(manifest.exports["."])[0], "types");
  assert.equal(manifest.exports["."].types, "./" + manifest.types);

  copyFileSync("tests/package-types.mts", join(consumer, "consumer.mts"));
  writeFileSync(join(consumer, "package.json"), JSON.stringify({ private: true, type: "module" }));
  const readme = readFileSync(join(sdk, "README.md"), "utf8");
  const examples = [...readme.matchAll(/^`{3}typescript\r?\n([\s\S]*?)^`{3}\s*$/gm)];
  assert.ok(examples.length, "Missing TypeScript quickstart");
  const files = examples.map(([, code], i) => {
    const name = "readme-" + i + ".mts";
    writeFileSync(join(consumer, name), code);
    return name;
  });
  const tsc = resolve("node_modules/typescript/bin/tsc");
  for (const [module, resolution] of [["NodeNext", "NodeNext"], ["ESNext", "Bundler"]]) {
    execFileSync(execPath, [
      tsc, "--noEmit", "--strict", "--verbatimModuleSyntax", "--target", "ES2020",
      "--module", module, "--moduleResolution", resolution, "consumer.mts", ...files,
    ], { cwd: consumer, stdio: "inherit" });
  }
} finally {
  rmSync(consumer, { recursive: true, force: true });
}

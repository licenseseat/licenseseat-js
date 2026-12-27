import { readFileSync } from "node:fs";
import { argv } from "node:process";
import { build } from "esbuild";

// CDN consumers only receive this file, so keep the dependency notices with it.
const { dependencies } = JSON.parse(readFileSync("package.json", "utf8"));
const notices = [readFileSync("LICENSE.txt", "utf8")];
for (const name of Object.keys(dependencies)) {
  const dir = `node_modules/${name}`;
  const { version } = JSON.parse(readFileSync(`${dir}/package.json`, "utf8"));
  notices.push(`${name} ${version}\n${readFileSync(`${dir}/LICENSE`, "utf8")}`);
}

const iife = argv.includes("--iife");
await build({
  entryPoints: ["src/index.js"],
  bundle: true,
  platform: "browser",
  banner: { js: `/*!\n${notices.join("\n").replaceAll("*/", "* /")}\n*/` },
  ...(iife
    ? { format: "iife", globalName: "LicenseSeat", outfile: "dist/index.global.js" }
    : { format: "esm", outfile: "dist/index.bundled.js" }),
});

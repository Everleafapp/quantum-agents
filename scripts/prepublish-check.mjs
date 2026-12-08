#!/usr/bin/env node
// Runs before `npm publish` (prepublishOnly). Refuses a publish that would ship something broken or unpinned.
import { readFileSync, existsSync } from "node:fs";

const root = new URL("..", import.meta.url);
const pkg = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
const srv = JSON.parse(readFileSync(new URL("server.json", root), "utf8"));
const problems = [];

for (const [name, spec] of Object.entries(pkg.dependencies ?? {})) {
  if (/^(git\+|git:|github:|https?:|file:|link:)/.test(spec) || spec.includes("/") && !spec.startsWith("npm:")) {
    problems.push(`dependency ${name} is "${spec}": publish it to npm first and depend on its version`);
  }
}
if (srv.version !== pkg.version) problems.push(`server.json version ${srv.version} != package.json ${pkg.version}`);
for (const p of srv.packages ?? []) if (p.version !== pkg.version) problems.push(`server.json package version ${p.version} != ${pkg.version}`);
if (srv.name !== pkg.mcpName) problems.push(`server.json name ${srv.name} != mcpName ${pkg.mcpName}`);
for (const [name, path] of Object.entries(pkg.bin ?? {})) {
  if (path.startsWith("./")) problems.push(`bin ${name}: write "${path.slice(2)}" (npm drops "./" paths)`);
  if (!existsSync(new URL(path, root))) problems.push(`bin ${name}: ${path} is missing, run npm run build`);
}

if (problems.length) {
  console.error("Not ready to publish:\n" + problems.map((p) => `  - ${p}`).join("\n"));
  process.exit(1);
}
console.log("prepublish check: ok");

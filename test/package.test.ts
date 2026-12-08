import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { VERSION } from "../src/version.js";

const root = new URL("../../", import.meta.url);
const pkg = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
const srv = JSON.parse(readFileSync(new URL("server.json", root), "utf8"));

test("npm package and MCP Registry server.json agree", () => {
  assert.equal(pkg.version, VERSION);
  assert.equal(srv.version, pkg.version);
  assert.equal(srv.name, pkg.mcpName);
  assert.match(srv.name, /^io\.github\.Everleafapp\//);
  assert.ok(srv.description.length <= 100, "registry descriptions are short");
  const p = srv.packages[0];
  assert.equal(p.registryType, "npm");
  assert.equal(p.identifier, pkg.name);
  assert.equal(p.version, pkg.version);
  assert.equal(p.transport.type, "stdio");
  assert.ok(pkg.files.includes("server.json"));
  assert.equal(pkg.private, undefined, "publishable (publishing itself is the owner's step)");
  assert.ok(pkg.bin["quantum-agents"]);
});

test("bin paths are in the form npm keeps (no leading ./, which npm 11 drops at publish)", () => {
  for (const [name, path] of Object.entries(pkg.bin as Record<string, string>)) assert.doesNotMatch(path, /^\.\//, `bin ${name}`);
});

test("the quantum-kit dependency is pinned to a commit", () => {
  assert.match(pkg.dependencies["@everleaf/quantum-kit"], /#[0-9a-f]{40}$/);
});

test("the prepublish check blocks publishing while quantum-kit is a git dependency", () => {
  const r = spawnSync(process.execPath, [fileURLToPath(new URL("scripts/prepublish-check.mjs", root))], { encoding: "utf8" });
  const gitDep = /^git\+/.test(pkg.dependencies["@everleaf/quantum-kit"]);
  assert.equal(r.status, gitDep ? 1 : 0, r.stderr);
  if (gitDep) assert.match(r.stderr, /publish it to npm first/);
});

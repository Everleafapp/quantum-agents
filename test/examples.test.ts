import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";

const ROOT = join(import.meta.dirname, "..", "..");
const run = promisify(execFile);

test("the MCP client config is valid JSON and starts the package", () => {
  const cfg = JSON.parse(readFileSync(join(ROOT, "examples", "mcp-config.json"), "utf8"));
  const s = cfg.mcpServers["quantum-agents"];
  assert.equal(s.command, "npx");
  assert.ok(s.args.includes("github:Everleafapp/quantum-agents"));
  assert.ok(!JSON.stringify(cfg).includes("SEED"), "the example config is read-only");
});

test("the example script talks to the real server over stdio (offline path)", async () => {
  const env = { ...process.env, QUANTUM_AGENTS_BIN: join(ROOT, "build", "src", "bin.js") };
  const err = await run(process.execPath, [join(ROOT, "examples", "check-address.mjs"), "not-an-address"], { env }).catch((e) => e);
  assert.equal(err.code, 1);
  assert.match(err.stderr, /not an EVM, Starknet, Solana or Bitcoin address/);
  const usage = await run(process.execPath, [join(ROOT, "examples", "check-address.mjs")], { env }).catch((e) => e);
  assert.equal(usage.code, 1);
  assert.match(usage.stderr, /usage:/);
});

test("the server binary refuses a bad configuration with a clear message", async () => {
  const env = { ...process.env, QUANTUM_AGENTS_SEED_FILE: "relative/phrase.txt" };
  const err = await run(process.execPath, [join(ROOT, "build", "src", "bin.js")], { env }).catch((e) => e);
  assert.equal(err.code, 1);
  assert.match(err.stderr, /must be an absolute path/);
  const v = await run(process.execPath, [join(ROOT, "build", "src", "bin.js"), "--version"]);
  assert.match(v.stdout, /^\d+\.\d+\.\d+\n$/);
});

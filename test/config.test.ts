import { test } from "node:test";
import assert from "node:assert/strict";
import { readConfig } from "../src/config.js";

test("no environment: read-only, public endpoints", () => {
  const c = readConfig({});
  assert.equal(c.signing, null);
  assert.deepEqual(c.rpcs, {});
  assert.equal(c.timeoutMs, 10_000);
});

test("QK_RPC_<ID> overrides, https only", () => {
  const c = readConfig({ QK_RPC_BSC: "https://a.example, https://b.example", QK_RPC_SOLANA: "http://127.0.0.1:8899" });
  assert.deepEqual(c.rpcs, { bsc: ["https://a.example", "https://b.example"], solana: ["http://127.0.0.1:8899"] });
  assert.throws(() => readConfig({ QK_RPC_BASE: "http://node.example" }), /https/);
});

test("timeout bounds", () => {
  assert.equal(readConfig({ QUANTUM_AGENTS_TIMEOUT_MS: "5000" }).timeoutMs, 5000);
  assert.throws(() => readConfig({ QUANTUM_AGENTS_TIMEOUT_MS: "10" }), /100 to 120000/);
});

test("signing turns on only with an absolute seed file path", () => {
  const c = readConfig({ QUANTUM_AGENTS_SEED_FILE: "/secure/vault/phrase.txt" });
  assert.deepEqual(c.signing, { seedFile: "/secure/vault/phrase.txt", ledgerFile: "/secure/vault/ledger.json", treeDir: "/secure/vault", maxValueWei: null });
  assert.throws(() => readConfig({ QUANTUM_AGENTS_SEED_FILE: "phrase.txt" }), /absolute/);
  const d = readConfig({ QUANTUM_AGENTS_SEED_FILE: "/s/p.txt", QUANTUM_AGENTS_LEDGER: "/l/ledger.json", QUANTUM_AGENTS_TREE_DIR: "/t", QUANTUM_AGENTS_MAX_VALUE_WEI: "1000" });
  assert.deepEqual(d.signing, { seedFile: "/s/p.txt", ledgerFile: "/l/ledger.json", treeDir: "/t", maxValueWei: 1000n });
  assert.throws(() => readConfig({ QUANTUM_AGENTS_SEED_FILE: "/s/p.txt", QUANTUM_AGENTS_MAX_VALUE_WEI: "1 ETH" }), /whole number/);
});

test("signing settings without a seed file are refused, not silently ignored", () => {
  assert.throws(() => readConfig({ QUANTUM_AGENTS_LEDGER: "/l/ledger.json" }), /QUANTUM_AGENTS_SEED_FILE is not/);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { scanAddress } from "../src/tools/scan-address.js";
import { call, ctx, deadNet, mockNet } from "./helpers.js";

const EVM = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";

test("an EVM address that sent on one chain is exposed on all of them", async () => {
  const net = mockNet((url, method) => {
    if (method === "eth_getTransactionCount") return url.includes("bsc") ? "0x5" : "0x0";
    if (method === "eth_getBalance") return url.includes("base") ? "0xde0b6b3a7640000" : "0x0"; // 1 ETH on Base
    if (method === "eth_getCode") return "0x";
    throw new Error("unexpected " + method);
  });
  const r = await call(scanAddress, { address: EVM, chains: ["bsc", "base", "8453"] }, ctx(net));
  assert.ok(r.ok);
  assert.equal(r.out.family, "evm");
  assert.equal(r.out.exposure, "exposed");
  assert.deepEqual(r.out.exposedOn, ["bsc"]);
  assert.equal(r.out.chains.length, 2, "duplicate chains are read once");
  const base = r.out.chains.find((c: any) => c.chain === "base");
  assert.equal(base.status, "exposed");
  assert.equal(base.balance, "1");
  assert.equal(base.atRisk, "1");
  assert.equal(base.balanceRaw, "1000000000000000000");
  assert.deepEqual(r.out.atRiskTotal, [{ symbol: "ETH", amount: "1" }]);
  assert.ok(r.out.notes.some((n: string) => /No such machine exists today/.test(n)));
  assert.ok(net.calls.every((c) => /bsc|base/.test(c)), "only the asked chains are read");
});

test("a never-used EVM address with funds is hidden", async () => {
  const net = mockNet((_u, m) => (m === "eth_getBalance" ? "0x10" : m === "eth_getCode" ? "0x" : "0x0"));
  const r = await call(scanAddress, { address: EVM, chains: ["bsc"] }, ctx(net));
  assert.ok(r.ok);
  assert.equal(r.out.exposure, "hidden");
  assert.deepEqual(r.out.atRiskTotal, []);
});

test("operator endpoints replace the defaults", async () => {
  const net = mockNet((_u, m) => (m === "eth_getCode" ? "0x" : "0x0"));
  await call(scanAddress, { address: EVM, chains: ["bsc"] }, ctx(net, { rpcs: { bsc: ["https://my-node.example"] } }));
  assert.ok(net.calls.length > 0 && net.calls.every((c) => c.startsWith("https://my-node.example")));
});

test("Solana is always exposed; the balance is counted", async () => {
  const net = mockNet((_u, m) => (m === "getBalance" ? { value: 2_500_000_000 } : undefined));
  const r = await call(scanAddress, { address: "So11111111111111111111111111111111111111112" }, ctx(net));
  assert.ok(r.ok);
  assert.equal(r.out.family, "solana");
  assert.equal(r.out.exposure, "exposed");
  assert.deepEqual(r.out.atRiskTotal, [{ symbol: "SOL", amount: "2.5" }]);
});

test("Bitcoin: a key-hash address that never spent is hidden", async () => {
  const stats = { funded_txo_count: 1, funded_txo_sum: 50_000, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 1 };
  const zero = { funded_txo_count: 0, funded_txo_sum: 0, spent_txo_count: 0, spent_txo_sum: 0, tx_count: 0 };
  const net = mockNet((url) => (url.includes("/address/") ? { chain_stats: stats, mempool_stats: zero } : undefined));
  const r = await call(scanAddress, { address: "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4" }, ctx(net));
  assert.ok(r.ok);
  assert.equal(r.out.exposure, "hidden");
  assert.equal(r.out.chains[0].balance, "0.0005");
  assert.equal(r.out.chains[0].addressType, "p2wpkh");
});

test("a dead network reports unread chains, not a verdict", async () => {
  const r = await call(scanAddress, { address: EVM, chains: ["bsc"] }, ctx(deadNet));
  assert.ok(r.ok);
  assert.equal(r.out.exposure, "unknown");
  assert.equal(r.out.chains[0].status, "unread");
  assert.equal(r.out.chains[0].balance, null);
});

test("refusals: unknown address, chains on a non-EVM address, unknown chain, extra arguments", async () => {
  const c = ctx();
  const bad = await call(scanAddress, { address: "hello" }, c);
  assert.ok(!bad.ok && /not an EVM, Starknet, Solana or Bitcoin address/.test(bad.error));
  const sol = await call(scanAddress, { address: "So11111111111111111111111111111111111111112", chains: ["bsc"] }, c);
  assert.ok(!sol.ok && /EVM addresses only/.test(sol.error));
  const chain = await call(scanAddress, { address: EVM, chains: ["mars"] }, c);
  assert.ok(!chain.ok && /chains must be one of/.test(chain.error));
  const extra = await call(scanAddress, { address: EVM, phrase: "x" }, c);
  assert.ok(!extra.ok && /invalid arguments/.test(extra.error));
});

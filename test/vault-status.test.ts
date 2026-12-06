import { test } from "node:test";
import assert from "node:assert/strict";
import { vaultStatus } from "../src/tools/vault-status.js";
import { call, ctx, deadNet, hex32, mockVaultNet, NOW } from "./helpers.js";

const VAULT = "0x12Abae6aB18FB96AA5582035a1Cfc75abFe39787";

test("a deployed vault: counters, leaves left, balance", async () => {
  const net = mockVaultNet({ vault: VAULT, balance: 5n * 10n ** 17n, state: { root: hex32(0x2d), pubSeed: hex32(0x0e), epoch: 1, nextLeaf: 12, nextReserved: 4081 } });
  const r = await call(vaultStatus, { chain: "bsc", vault: VAULT.toLowerCase() }, ctx(net));
  assert.ok(r.ok, !r.ok ? r.error : "");
  assert.equal(r.out.vault, VAULT);
  assert.deepEqual(r.out.chain, { id: "bsc", name: "BNB Chain", chainId: 56 });
  assert.equal(r.out.deployed, true);
  assert.equal(r.out.balance, "0.5");
  assert.equal(r.out.symbol, "BNB");
  assert.equal(r.out.root, hex32(0x2d));
  assert.equal(r.out.epoch, 1);
  assert.equal(r.out.nextLeaf, 12);
  assert.equal(r.out.leavesLeft, 4068);
  assert.equal(r.out.reservedLeft, 15);
  assert.equal(r.out.guardian, null);
  assert.equal(r.out.recovery, null);
  assert.ok(r.out.warnings.some((w: string) => /not audited/.test(w)));
});

test("an undeployed vault address reads as epoch 0, leaf 0, with funds", async () => {
  const net = mockVaultNet({ vault: VAULT, deployed: false, balance: 10n ** 16n });
  const r = await call(vaultStatus, { chain: 8453, vault: VAULT }, ctx(net));
  assert.ok(r.ok);
  assert.equal(r.out.deployed, false);
  assert.equal(r.out.nextLeaf, 0);
  assert.equal(r.out.balance, "0.01");
  assert.ok(r.out.warnings.some((w: string) => /Not deployed yet/.test(w)));
});

test("warnings: few leaves left, a pending recovery", async () => {
  const net = mockVaultNet({ vault: VAULT, state: { root: hex32(1), nextLeaf: 4000, guardianRoot: hex32(7), guardianEpoch: 1, pendingRoot: hex32(9), recoveryReadyAt: NOW + 3600 } });
  const r = await call(vaultStatus, { chain: "base", vault: VAULT }, ctx(net));
  assert.ok(r.ok);
  assert.equal(r.out.leavesLeft, 80);
  assert.deepEqual(r.out.guardian, { root: hex32(7), epoch: 1, nextLeaf: 0 });
  assert.equal(r.out.recovery.readyNow, false);
  assert.ok(r.out.warnings.some((w: string) => /regrow/.test(w)));
  assert.ok(r.out.warnings.some((w: string) => /recovery is pending/.test(w)));
});

test("refusals: other contracts, used EOAs, chains without the factory, a dead RPC", async () => {
  const other = await call(vaultStatus, { chain: "bsc", vault: VAULT }, ctx(mockVaultNet({ vault: VAULT, isLeafVault: false })));
  assert.ok(!other.ok && /did not create: not a Leaf Vault/.test(other.error));
  const eoa = await call(vaultStatus, { chain: "bsc", vault: VAULT }, ctx(mockVaultNet({ vault: VAULT, deployed: false, nonce: 3 })));
  assert.ok(!eoa.ok && /ordinary account/.test(eoa.error));
  const eth = await call(vaultStatus, { chain: "ethereum", vault: VAULT }, ctx());
  assert.ok(!eth.ok && /no Leaf Vault factory on Ethereum/.test(eth.error));
  const dead = await call(vaultStatus, { chain: "bsc", vault: VAULT }, ctx(deadNet));
  assert.ok(!dead.ok && /could not read BNB Chain/.test(dead.error));
  const bad = await call(vaultStatus, { chain: "bsc", vault: "0x1234" }, ctx());
  assert.ok(!bad.ok && /vault must be/.test(bad.error));
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { vaultAddress } from "../src/tools/vault-address.js";
import { call, ctx } from "./helpers.js";

// The Quantum Kit's public test vault (test/vectors/kit/vault.json there). Never send funds to it.
const ROOT = "0x2d2ffc4087975bf9fb4229aba1074cb544bc94ff5bcfa20b67df9a200c5e2057";
const SALT = "0x0e9f7b3d69a8de90779f1888ca8af0b350fba3c96ab31d3a96ac4d868b9a8dd5";
const VAULT = "0x12Abae6aB18FB96AA5582035a1Cfc75abFe39787";

test("predicts the kit's reference vault address", async () => {
  const r = await call(vaultAddress, { root: ROOT, salt: SALT }, ctx());
  assert.ok(r.ok);
  assert.equal(r.out.address, VAULT);
  assert.equal(r.out.factory, "0x8a59Bf08A900Cc93e2df97A2Ed43490f5aB96DaF");
  assert.ok(r.out.chains.some((c: any) => c.chainId === 56));
  assert.ok(!r.out.chains.some((c: any) => c.chain === "ethereum"));
  assert.ok(r.out.notes.some((n: string) => /not audited/.test(n)));
});

test("upper-case input gives the same address", async () => {
  const r = await call(vaultAddress, { root: "0x" + ROOT.slice(2).toUpperCase(), salt: SALT }, ctx());
  assert.ok(r.ok && r.out.address === VAULT && r.out.root === ROOT);
});

test("refusals: malformed values, swapped or zero inputs, a phrase instead of a root", async () => {
  const short = await call(vaultAddress, { root: ROOT.slice(0, 40), salt: SALT }, ctx());
  assert.ok(!short.ok && /root must be 0x followed by 64 hex/.test(short.error));
  const same = await call(vaultAddress, { root: ROOT, salt: ROOT }, ctx());
  assert.ok(!same.ok && /same value/.test(same.error));
  const zero = await call(vaultAddress, { root: "0x" + "0".repeat(64), salt: SALT }, ctx());
  assert.ok(!zero.ok && /zero/.test(zero.error));
  const phrase = await call(vaultAddress, { root: "abandon ".repeat(23) + "art", salt: SALT }, ctx());
  assert.ok(!phrase.ok);
  const extra = await call(vaultAddress, { root: ROOT, salt: SALT, seed: ROOT }, ctx());
  assert.ok(!extra.ok && /invalid arguments/.test(extra.error));
});

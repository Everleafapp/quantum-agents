import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDestination } from "../src/tools/check-destination.js";
import { call, ctx, deadNet } from "./helpers.js";
import type { ToolDef } from "../src/tools/types.js";

const T = checkDestination as unknown as ToolDef;
const ADDR = "0x" + "12".repeat(20);

test("offline: a vault address on a chain without the factory is refused", async () => {
  const r = await call(T, { family: "evm", chain: "ethereum", address: ADDR, offline: true }, ctx());
  assert.ok(r.ok);
  assert.equal(r.out.allowed, false);
  assert.equal(r.out.level, "refuse");
  assert.equal(r.out.code, "NO_VAULT_FACTORY");
  assert.match(r.out.next, /Do not build/);
  assert.equal(r.out.checked, "offline (no chain read)");
});

test("offline: a bad address and an unknown chain are refused with their codes", async () => {
  const bad = await call(T, { family: "evm", chain: "bsc", address: "0x1234", offline: true }, ctx());
  assert.ok(bad.ok && bad.out.code === "BAD_ADDRESS" && !bad.out.allowed);
  const unk = await call(T, { family: "evm", chain: "nochain", address: ADDR, offline: true }, ctx());
  assert.ok(unk.ok && unk.out.code === "UNKNOWN_CHAIN" && !unk.out.allowed);
});

test("offline: Solana vault destinations are refused while the program is on no public cluster", async () => {
  const r = await call(T, { family: "solana", chain: "solana", address: "11111111111111111111111111111111", offline: true }, ctx());
  assert.ok(r.ok);
  assert.equal(r.out.allowed, false);
  assert.equal(r.out.code, "NO_VAULT_PROGRAM");
});

test("live: when the chain cannot be read, the destination is refused, never assumed fine", async () => {
  const r = await call(T, { family: "evm", chain: "bsc", address: ADDR }, ctx(deadNet));
  assert.ok(r.ok);
  assert.equal(r.out.allowed, false);
  assert.equal(r.out.code, "CHAIN_UNREAD");
  assert.equal(r.out.checked, "live (chain read)");
});

test("unknown arguments are refused", async () => {
  const r = await call(T, { family: "evm", chain: "bsc", address: ADDR, amount: 1 }, ctx());
  assert.equal(r.ok, false);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { ToolError } from "../src/errors.js";
import { bytes32, evmAddress, evmChain, hexData, smallInt, uint, vaultChain } from "../src/validate.js";

test("evmAddress checks the shape and returns checksum casing", () => {
  assert.equal(evmAddress("0xd8da6bf26964af9d7eed9e03e53415d37aa96045", "a"), "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045");
  for (const bad of ["", "0x12", "d8da6bf26964af9d7eed9e03e53415d37aa96045", "0xZZda6bf26964af9d7eed9e03e53415d37aa96045", 5, null]) {
    assert.throws(() => evmAddress(bad, "to"), (e: Error) => e instanceof ToolError && /to must be/.test(e.message));
  }
});

test("bytes32 wants exactly 32 bytes of hex", () => {
  assert.equal(bytes32("0x" + "AB".repeat(32), "root"), "0x" + "ab".repeat(32));
  assert.throws(() => bytes32("0x" + "ab".repeat(31), "root"), /root must be/);
  assert.throws(() => bytes32("ab".repeat(32), "root"), /root must be/);
});

test("hexData allows empty and refuses odd or non-hex", () => {
  assert.equal(hexData(undefined, "data"), "0x");
  assert.equal(hexData("0xA9059CBB", "data"), "0xa9059cbb");
  assert.throws(() => hexData("0xabc", "data"), /even number/);
  assert.throws(() => hexData("0xzz", "data"), /data must be/);
});

test("uint takes decimal strings and safe integers, nothing else", () => {
  assert.equal(uint("10000000000000000000000", "value"), 10n ** 22n);
  assert.equal(uint(7, "value"), 7n);
  for (const bad of ["-1", "1.5", "1e18", "0x10", "", 2 ** 60, -3, 1.5]) assert.throws(() => uint(bad, "value"), ToolError);
  assert.throws(() => uint("9".repeat(78), "value"), /2\^256/);
});

test("smallInt bounds", () => {
  assert.equal(smallInt(4095, "leaf", 4095), 4095);
  assert.throws(() => smallInt(4096, "leaf", 4095), /0 to 4095/);
  assert.throws(() => smallInt(-1, "leaf"), ToolError);
});

test("chains by id or chain id; vault chains only where the factory is", () => {
  assert.equal(evmChain("bsc").chainId, 56);
  assert.equal(evmChain(8453).id, "base");
  assert.equal(evmChain("8453").id, "base");
  assert.equal(evmChain("ethereum").leafVault, false);
  assert.throws(() => evmChain("nope"), /chain must be one of/);
  assert.equal(vaultChain("56").id, "bsc");
  assert.throws(() => vaultChain("ethereum"), /no Leaf Vault factory on Ethereum/);
});

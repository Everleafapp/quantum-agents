import { test } from "node:test";
import assert from "node:assert/strict";
import { prepareVaultAction } from "../src/tools/prepare-vault-action.js";
import { call, ctx, hex32, mockVaultNet, selectorHex } from "./helpers.js";

// The Quantum Kit's public test vault and its vectors (test/vectors/kit/vault.json there). Never send funds to it.
const VAULT = "0x12Abae6aB18FB96AA5582035a1Cfc75abFe39787";
const DEAD = "0x000000000000000000000000000000000000dEaD";
const DEADLINE = 4102444800;
const at = (net: ReturnType<typeof mockVaultNet>) => ({ ...ctx(net), now: () => DEADLINE - 3600 });

test("first spend of an undeployed vault: the kit's deploy digest for leaf 0", async () => {
  const net = mockVaultNet({ vault: VAULT, deployed: false, balance: 10n ** 17n });
  const r = await call(prepareVaultAction, { chain: "bsc", vault: VAULT, actions: [{ type: "send_native", to: DEAD, value: "10000000000000000" }] }, at(net));
  assert.ok(r.ok, !r.ok ? r.error : "");
  assert.equal(r.out.signed, false);
  assert.equal(r.out.deployed, false);
  assert.equal(r.out.leafIndex, 0);
  assert.equal(r.out.epoch, 0);
  assert.equal(r.out.deadline, DEADLINE);
  assert.equal(r.out.digest, "0xa8a55f204a40c39f1fb13a614393ff2d9e2349f34e2b3107adfb392792aa3325");
  assert.deepEqual(r.out.calls, [{ target: DEAD, value: "10000000000000000", data: "0x" }]);
  assert.deepEqual(r.out.summary, [`send 0.01 BNB to ${DEAD}`]);
  assert.equal(r.out.nativeValue, "10000000000000000");
  assert.ok(r.out.notes.some((n: string) => /deployAndExecute/.test(n)));
});

test("a deployed vault: the next on-chain leaf, two sends and a relay fee", async () => {
  const net = mockVaultNet({ vault: VAULT, state: { root: hex32(1), nextLeaf: 1 } });
  const r = await call(
    prepareVaultAction,
    {
      chain: 56,
      vault: VAULT,
      maxRelayFee: "1000000000000000",
      actions: [
        { type: "send_native", to: DEAD, value: "20000000000000000" },
        { type: "send_native", to: DEAD, value: "30000000000000000" },
      ],
    },
    at(net),
  );
  assert.ok(r.ok, !r.ok ? r.error : "");
  assert.equal(r.out.leafIndex, 1);
  assert.equal(r.out.digest, "0xf94e58b6d312459bd42979109f41ec8c59e03df975db2057b2734a933f5e412e");
  assert.equal(r.out.maxRelayFee, "1000000000000000");
  assert.equal(r.out.nativeValue, "50000000000000000");
});

test("tokens, contract calls and vault management build the right calls", async () => {
  const net = mockVaultNet({ vault: VAULT, state: { root: hex32(1), nextLeaf: 5, nextReserved: 4082 } });
  const token = "0x55d398326f99059fF775485246999027B3197955";
  const r = await call(
    prepareVaultAction,
    {
      chain: "bsc",
      vault: VAULT,
      actions: [
        { type: "send_token", token, to: DEAD, amount: "5000000" },
        { type: "contract_call", target: DEAD, data: "0xDEADBEEF", value: "1" },
      ],
    },
    at(net),
  );
  assert.ok(r.ok, !r.ok ? r.error : "");
  assert.equal(r.out.calls[0].target, token);
  assert.ok(r.out.calls[0].data.startsWith("0xa9059cbb"));
  assert.equal(r.out.calls[1].data, "0xdeadbeef");
  assert.equal(r.out.nativeValue, "1");

  const m = await call(prepareVaultAction, { chain: "bsc", vault: VAULT, reserved: true, actions: [{ type: "regrow", newRoot: hex32(0x42) }, { type: "set_guardian", guardianRoot: hex32(0) }, { type: "cancel_recovery" }] }, at(net));
  assert.ok(m.ok, !m.ok ? m.error : "");
  assert.equal(m.out.leafIndex, 4082);
  assert.equal(m.out.reserved, true);
  assert.ok(m.out.calls.every((c: any) => c.target === VAULT && c.value === "0"));
  assert.equal(m.out.calls[0].data.slice(0, 10), selectorHex("setRoot(bytes32)"));
  assert.deepEqual(m.out.summary.slice(1), ["remove the guardian", "cancel the pending guardian recovery"]);
});

test("an explicit leaf above the vault's next one is honoured", async () => {
  const net = mockVaultNet({ vault: VAULT, state: { root: hex32(1), nextLeaf: 3 } });
  const r = await call(prepareVaultAction, { chain: "bsc", vault: VAULT, leafIndex: 9, actions: [{ type: "send_native", to: DEAD, value: "1" }] }, at(net));
  assert.ok(r.ok && r.out.leafIndex === 9);
});

test("refusals", async () => {
  const net = mockVaultNet({ vault: VAULT, state: { root: hex32(1), nextLeaf: 3 } });
  const send = [{ type: "send_native", to: DEAD, value: "1" }];
  const cases: [unknown, RegExp, ReturnType<typeof mockVaultNet>?][] = [
    [{ chain: "bsc", vault: VAULT, reserved: true, actions: send }, /reserved leaf only signs/],
    [{ chain: "bsc", vault: VAULT, leafIndex: 2, actions: send }, /below the vault's next leaf \(3\)/],
    [{ chain: "bsc", vault: VAULT, leafIndex: 4085, actions: send }, /0 to 4079/],
    [{ chain: "bsc", vault: VAULT, actions: [{ type: "send_native", to: DEAD, value: "0" }] }, /sending 0 does nothing/],
    [{ chain: "bsc", vault: VAULT, actions: [{ type: "send_native", to: "0xdead", value: "1" }] }, /actions\[0\]\.to must be/],
    [{ chain: "bsc", vault: VAULT, actions: [{ type: "send_native", to: DEAD, value: "1.5" }] }, /actions\[0\]\.value must be/],
    [{ chain: "bsc", vault: VAULT, actions: [{ type: "regrow", newRoot: hex32(0) }] }, /lock the vault/],
    [{ chain: "bsc", vault: VAULT, ttlSeconds: 10, actions: send }, /ttlSeconds must be/],
    [{ chain: "bsc", vault: VAULT, maxRelayFee: "-1", actions: send }, /maxRelayFee must be/],
    [{ chain: "ethereum", vault: VAULT, actions: send }, /no Leaf Vault factory/],
    [{ chain: "bsc", vault: VAULT, actions: [] }, /invalid arguments/],
    [{ chain: "bsc", vault: VAULT, actions: Array(17).fill(send[0]) }, /invalid arguments/],
    [{ chain: "bsc", vault: VAULT, actions: [{ type: "approve_all" }] }, /invalid arguments/],
    [{ chain: "bsc", vault: VAULT, actions: send, phrase: "x" }, /invalid arguments/],
    [{ chain: "bsc", vault: VAULT, actions: [{ type: "cancel_recovery" }] }, /not deployed yet/, mockVaultNet({ vault: VAULT, deployed: false })],
    [{ chain: "bsc", vault: VAULT, actions: send }, /no signing leaves left/, mockVaultNet({ vault: VAULT, state: { root: hex32(1), nextLeaf: 4080 } })],
  ];
  for (const [args, re, n] of cases) {
    const r = await call(prepareVaultAction, args, at(n ?? net));
    assert.ok(!r.ok, `should refuse ${JSON.stringify(args)}`);
    assert.match(r.error, re);
  }
});

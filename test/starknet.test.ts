import { test } from "node:test";
import assert from "node:assert/strict";
import { exposure } from "@everleaf/quantum-kit";
import { leafAccountInfo, starknetExposureCheck } from "../src/tools/starknet.js";
import { scanAddress } from "../src/tools/scan-address.js";
import { NOW, call, ctx, deadNet } from "./helpers.js";

const ACC = "0x04a1" + "2b".repeat(30);
const STRK = exposure.STARKNET_TOKENS[0].address;
const names = ["signer_info", "get_public_key", "getPublicKey", "get_signers", "get_owner", "get_owner_guid", "balance_of", "guardian", "delay", "pending_count", "limit", "pending"];
const SEL = Object.fromEntries(names.map((n) => [exposure.starknetSelector(n), n]));

/** A fake Starknet node. `getters` answers starknet_call by function name; missing ones are "entry point not found". */
function node(o: { deployed?: boolean; nonce?: number; getters?: Record<string, (calldata: string[]) => string[]>; strk?: bigint }) {
  const calls: string[] = [];
  const f = (async (url: string, init?: { body?: string }) => {
    const { method, params } = JSON.parse(init!.body!);
    const reply = (b: object) => ({ ok: true, status: 200, json: async () => ({ jsonrpc: "2.0", id: 1, ...b }) });
    if (method === "starknet_getClassHashAt") return reply(o.deployed === false ? { error: { code: 20, message: "Contract not found" } } : { result: "0x1" });
    if (method === "starknet_getNonce") return reply({ result: "0x" + (o.nonce ?? 0).toString(16) });
    const name = SEL[params[0].entry_point_selector];
    calls.push(`${url} ${name}`);
    if (name === "balance_of") return reply({ result: params[0].contract_address === STRK ? ["0x" + (o.strk ?? 0n).toString(16), "0x0"] : ["0x0", "0x0"] });
    const g = o.getters?.[name];
    return reply(g ? { result: g(params[0].calldata) } : { error: { code: 40, message: "entry point not found" } });
  }) as exposure.FetchLike & { calls: string[] };
  f.calls = calls;
  return f;
}

test("a deployed STARK-key account is exposed, with its signer and the upgrade path", async () => {
  const net = node({ nonce: 9, getters: { get_public_key: () => ["0xabc"] }, strk: 3n * 10n ** 18n });
  const r = await call(starknetExposureCheck, { address: ACC }, ctx(net));
  assert.ok(r.ok);
  assert.equal(r.out.exposure, "exposed");
  assert.equal(r.out.deployed, true);
  assert.deepEqual(r.out.signer, { kind: "stark", publicKey: "0xabc", via: "get_public_key" });
  assert.equal(r.out.nonce, 9);
  assert.deepEqual(r.out.balances[0], { symbol: "STRK", balance: "3", atRisk: "3" });
  assert.match(r.out.upgrade, /leaf account in place/);
});

test("Ethereum-address owners, leaf accounts and undeployed addresses", async () => {
  const eth = await call(starknetExposureCheck, { address: ACC }, ctx(node({ nonce: 0, getters: { get_owner: () => ["0x" + "12".repeat(20)] } })));
  assert.ok(eth.ok);
  assert.equal(eth.out.exposure, "hidden");
  assert.equal(eth.out.signer.kind, "eth-address");
  assert.equal(eth.out.upgrade, null);
  const leaf = await call(starknetExposureCheck, { address: ACC }, ctx(node({ nonce: 2, getters: { signer_info: () => ["0x77", "0x1", "0xa", "0x0", "0x2", "0x3c0"] } })));
  assert.ok(leaf.ok);
  assert.equal(leaf.out.exposure, "vault");
  assert.equal(leaf.out.signer.kind, "leaf");
  const none = await call(starknetExposureCheck, { address: "0x1234" }, ctx(node({ deployed: false, strk: 5n })));
  assert.ok(none.ok);
  assert.equal(none.out.deployed, false);
  assert.deepEqual(none.out.signer, { kind: "not-deployed" });
  assert.equal(none.out.nonce, null);
  assert.equal(none.out.address, "0x" + "1234".padStart(64, "0"));
});

test("bad addresses and a dead network", async () => {
  assert.ok(!(await call(starknetExposureCheck, { address: "0xzz" }, ctx())).ok);
  assert.ok(!(await call(starknetExposureCheck, { address: "0x" + "f".repeat(64) }, ctx())).ok);
  assert.ok(!(await call(starknetExposureCheck, { address: ACC, extra: 1 }, ctx())).ok);
  const r = await call(starknetExposureCheck, { address: ACC }, ctx(deadNet));
  assert.ok(r.ok);
  assert.equal(r.out.exposure, "unknown");
  assert.equal(r.out.deployed, null);
});

test("scan_address routes Starknet addresses and honours QK_RPC_STARKNET", async () => {
  const net = node({ nonce: 1, getters: { getPublicKey: () => ["0x5"] } });
  const r = await call(scanAddress, { address: ACC }, ctx(net, { rpcs: { starknet: ["https://my-sn.example"] } }));
  assert.ok(r.ok);
  assert.equal(r.out.family, "starknet");
  assert.equal(r.out.exposure, "exposed");
  assert.ok(net.calls.every((c) => c.startsWith("https://my-sn.example")));
});

const leafGetters = (o: { next?: number; pending?: [number, number, number][] } = {}) => ({
  signer_info: () => ["0x77", "0x1234", "0xa", "0x1", "0x" + (o.next ?? 4).toString(16), "0x3c0"],
  guardian: () => ["0x" + "99".repeat(31)],
  delay: () => ["0x15180"],
  pending_count: () => ["0x" + (o.pending?.length ?? 0).toString(16)],
  limit: () => ["0x1", "0x" + (100n * 10n ** 18n).toString(16), "0x0"],
  pending: (cd: string[]) => {
    const [ready, expires, state] = o.pending![Number(BigInt(cd[0]))];
    return ["0xca11", "0x" + ready.toString(16), "0x" + expires.toString(16), "0x" + state.toString(16)];
  },
});

test("leaf_account_info reads the tree, leaves, guardian, delay, limit and queued batches", async () => {
  const pending: [number, number, number][] = [
    [NOW - 100, NOW + 1000, 2],
    [NOW - 10, NOW + 600000, 1],
    [NOW + 50, NOW + 600050, 1],
  ];
  const r = await call(leafAccountInfo, { address: ACC, recentPending: 2 }, ctx(node({ getters: leafGetters({ pending }) })));
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.out.signer.height, 10);
  assert.equal(r.out.signer.epoch, 1);
  assert.deepEqual(r.out.leaves, { next: 4, transactionLeaves: 960, left: 956, messageLeaves: 64 });
  assert.equal(r.out.delaySeconds, 86400);
  assert.deepEqual(r.out.strkLimit, { raw: (100n * 10n ** 18n).toString(), amount: "100" });
  assert.equal(r.out.pendingCount, 3);
  assert.deepEqual(r.out.pending.map((p: any) => [p.id, p.state, p.runnable]), [[2, "queued", false], [1, "queued", true]]);
  assert.ok(r.out.warnings.some((w: string) => /queued/.test(w)));
});

test("leaf_account_info warns when leaves run low and refuses other accounts", async () => {
  const low = await call(leafAccountInfo, { address: ACC }, ctx(node({ getters: leafGetters({ next: 950 }) })));
  assert.ok(low.ok);
  assert.equal(low.out.leaves.left, 10);
  assert.ok(low.out.warnings.some((w: string) => /rotate/.test(w)));
  const other = await call(leafAccountInfo, { address: ACC }, ctx(node({ getters: { get_public_key: () => ["0x5"] } })));
  assert.ok(!other.ok);
  assert.match(other.error, /not a leaf account/);
  const dead = await call(leafAccountInfo, { address: ACC }, ctx(deadNet));
  assert.ok(!dead.ok);
});

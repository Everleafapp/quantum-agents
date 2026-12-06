import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, copyFileSync, existsSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { vault, wots } from "@everleaf/quantum-kit";
import type { SigningConfig } from "../src/config.js";
import { signVaultAction } from "../src/tools/sign-vault-action.js";
import { call, ctx, hex32, mockVaultNet } from "./helpers.js";

// The Quantum Kit's PUBLIC test seed (test/vectors/kit/wots.json there) and its vault. Anyone can sign for this vault:
// never send funds to it. test/fixtures/tree-0-0.json is its epoch-0 main tree (public leaves).
const TEST_SEED = "0xbe98bf045a49151514cf8557fce7345a250039686f165a89ba2390f3a2eb656f";
const ROOT = "0x2d2ffc4087975bf9fb4229aba1074cb544bc94ff5bcfa20b67df9a200c5e2057";
const PUB_SEED = "0x0e9f7b3d69a8de90779f1888ca8af0b350fba3c96ab31d3a96ac4d868b9a8dd5";
const VAULT = "0x12Abae6aB18FB96AA5582035a1Cfc75abFe39787";
const DEAD = "0x000000000000000000000000000000000000dEaD";
const DEADLINE = 4102444800;
const FIXTURE = join(import.meta.dirname, "..", "..", "test", "fixtures", "tree-0-0.json");

function setup(o: { seed?: string; mode?: number; cap?: bigint } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "qa-sign-"));
  const seedFile = join(dir, "phrase.txt");
  writeFileSync(seedFile, vault.seedToPhrase(o.seed ?? TEST_SEED) + "\n", { mode: 0o600 });
  if (o.mode !== undefined) chmodSync(seedFile, o.mode);
  copyFileSync(FIXTURE, join(dir, "tree-0-0.json"));
  const signing: SigningConfig = { seedFile, ledgerFile: join(dir, "ledger.json"), treeDir: dir, maxValueWei: o.cap ?? null };
  return { dir, signing };
}

const at = (net: ReturnType<typeof mockVaultNet>, signing: SigningConfig) => ({ ...ctx(net, { signing }), now: () => DEADLINE - 3600 });
const send = (value = "10000000000000000") => ({ chain: "bsc", vault: VAULT, actions: [{ type: "send_native", to: DEAD, value }] });
const ledgerOf = (dir: string) => (existsSync(join(dir, "ledger.json")) ? JSON.parse(readFileSync(join(dir, "ledger.json"), "utf8")).trees : {});
const ctxOf = { pubSeed: wots.pubSeedOf(TEST_SEED), kind: 0, epoch: 0 };

test("first spend of an undeployed vault: leaf 0, the kit's digest, a verifying signature, deploy calldata", async () => {
  const { dir, signing } = setup();
  const r = await call(signVaultAction, send(), at(mockVaultNet({ vault: VAULT, deployed: false }), signing));
  assert.ok(r.ok, !r.ok ? r.error : "");
  assert.equal(r.out.signed, true);
  assert.equal(r.out.leafIndex, 0);
  assert.equal(r.out.digest, "0xa8a55f204a40c39f1fb13a614393ff2d9e2349f34e2b3107adfb392792aa3325");
  assert.ok(wots.verify({ sig: r.out.sig.map((h: string) => Buffer.from(h.slice(2), "hex")), leafIndex: 0, authPath: r.out.authPath.map((h: string) => Buffer.from(h.slice(2), "hex")) }, r.out.digest, ROOT, ctxOf));
  assert.equal(r.out.relay.chain, "bsc");
  assert.equal(r.out.relay.request.deployRoot, ROOT);
  assert.equal(r.out.relay.request.salt, PUB_SEED);
  assert.equal(r.out.submitTo, vault.LEAF_VAULT_FACTORY);
  assert.ok(r.out.calldata.startsWith("0x" + Buffer.from(vault.selector(vault.SIGNATURES.deployAndExecute)).toString("hex")));
  assert.deepEqual(ledgerOf(dir), { "0e9f7b3d69a8de90/0/0": [0] });
  assert.ok(!JSON.stringify(r.out).includes(TEST_SEED.slice(2)), "the seed never appears in a result");
});

test("never reuses a leaf: the ledger moves on even when the chain has not", async () => {
  const { dir, signing } = setup();
  const net = mockVaultNet({ vault: VAULT, deployed: false });
  const a = await call(signVaultAction, send(), at(net, signing));
  const b = await call(signVaultAction, send("20000000000000000"), at(net, signing));
  assert.ok(a.ok && b.ok);
  assert.equal(a.out.leafIndex, 0);
  assert.equal(b.out.leafIndex, 1);
  assert.deepEqual(ledgerOf(dir), { "0e9f7b3d69a8de90/0/0": [0, 1] });
});

test("concurrent calls on one server are queued and get different leaves", async () => {
  const { signing } = setup();
  const net = mockVaultNet({ vault: VAULT, deployed: false });
  const rs = await Promise.all([1, 2, 3].map((i) => call(signVaultAction, send(String(i)), at(net, signing))));
  assert.deepEqual(rs.map((r) => (r.ok ? r.out.leafIndex : r.error)).sort(), [0, 1, 2]);
});

test("a deployed vault: starts at the on-chain next leaf; reserved leaves for management", async () => {
  const { dir, signing } = setup();
  const net = mockVaultNet({ vault: VAULT, state: { root: ROOT, pubSeed: PUB_SEED, nextLeaf: 7, nextReserved: 4081 } });
  const r = await call(signVaultAction, send(), at(net, signing));
  assert.ok(r.ok, !r.ok ? r.error : "");
  assert.equal(r.out.leafIndex, 7);
  assert.equal(r.out.submitTo, VAULT);
  assert.equal(r.out.relay.request.deployRoot, undefined);
  const g = await call(signVaultAction, { chain: "bsc", vault: VAULT, reserved: true, actions: [{ type: "set_guardian", guardianRoot: hex32(0x79) }] }, at(net, signing));
  assert.ok(g.ok, !g.ok ? g.error : "");
  assert.equal(g.out.leafIndex, 4081);
  assert.deepEqual(ledgerOf(dir), { "0e9f7b3d69a8de90/0/0": [7], "0e9f7b3d69a8de90/0/0/reserved": [4081] });
});

test("refuses a vault the configured key does not control, and spends no leaf", async () => {
  const { dir, signing } = setup();
  const other = mockVaultNet({ vault: VAULT, state: { root: hex32(0x99), pubSeed: PUB_SEED } });
  const r = await call(signVaultAction, send(), at(other, signing));
  assert.ok(!r.ok && /does not control/.test(r.error));
  const elsewhere = "0x1111111111111111111111111111111111111111";
  const u = await call(signVaultAction, { ...send(), vault: elsewhere }, at(mockVaultNet({ vault: elsewhere, deployed: false }), signing));
  assert.ok(!u.ok && /not the vault of the configured key/.test(u.error));
  assert.deepEqual(ledgerOf(dir), {});
});

test("refuses a tree cache made from another phrase", async () => {
  const { signing } = setup({ seed: hex32(0x42) });
  const r = await call(signVaultAction, send(), at(mockVaultNet({ vault: VAULT, deployed: false }), signing));
  assert.ok(!r.ok && /belongs to another phrase/.test(r.error));
});

test("seed file checks: permissions, links, content, existence", async () => {
  const loose = setup({ mode: 0o644 });
  const net = mockVaultNet({ vault: VAULT, deployed: false });
  const a = await call(signVaultAction, send(), at(net, loose.signing));
  assert.ok(!a.ok && /chmod 600/.test(a.error));

  const linked = setup();
  const link = join(linked.dir, "link.txt");
  symlinkSync(linked.signing.seedFile, link);
  const b = await call(signVaultAction, send(), at(net, { ...linked.signing, seedFile: link }));
  assert.ok(!b.ok && /symbolic link/.test(b.error));

  const junk = setup();
  writeFileSync(junk.signing.seedFile, "correct horse battery staple\n");
  const c = await call(signVaultAction, send(), at(net, junk.signing));
  assert.ok(!c.ok && /valid 24-word/.test(c.error));
  assert.ok(!c.error.includes("horse"), "the file content is never echoed");

  const d = await call(signVaultAction, send(), at(net, { ...junk.signing, seedFile: join(junk.dir, "missing.txt") }));
  assert.ok(!d.ok && /does not exist/.test(d.error));
});

test("the operator's value limit counts value plus relay fee", async () => {
  const { dir, signing } = setup({ cap: 1000n });
  const net = mockVaultNet({ vault: VAULT, deployed: false });
  const r = await call(signVaultAction, { ...send("900"), maxRelayFee: "101" }, at(net, signing));
  assert.ok(!r.ok && /above the operator's limit of 1000 wei/.test(r.error));
  const ok = await call(signVaultAction, { ...send("900"), maxRelayFee: "100" }, at(net, signing));
  assert.ok(ok.ok);
  assert.deepEqual(ledgerOf(dir), { "0e9f7b3d69a8de90/0/0": [0] });
});

test("a held lock or a broken ledger stops signing before any signature exists", async () => {
  const { dir, signing } = setup();
  const net = mockVaultNet({ vault: VAULT, deployed: false });
  writeFileSync(signing.ledgerFile + ".lock", "");
  const a = await call(signVaultAction, send(), at(net, signing));
  assert.ok(!a.ok && /another signer holds/.test(a.error));

  const fresh = setup();
  writeFileSync(fresh.signing.ledgerFile, "{}");
  const b = await call(signVaultAction, send(), at(net, fresh.signing));
  assert.ok(!b.ok && /not a leaf ledger file/.test(b.error));
  assert.ok(!existsSync(fresh.signing.ledgerFile + ".lock"), "the lock is released after a failure");
  assert.ok(dir);
});

test("no argument can carry a seed, choose a leaf or point at a file", async () => {
  const { signing } = setup();
  const net = mockVaultNet({ vault: VAULT, deployed: false });
  for (const extra of [{ seed: TEST_SEED }, { phrase: vault.seedToPhrase(TEST_SEED) }, { leafIndex: 0 }, { seedFile: "/tmp/x" }, { ledger: "/tmp/l.json" }]) {
    const r = await call(signVaultAction, { ...send(), ...extra }, at(net, signing));
    assert.ok(!r.ok && /invalid arguments/.test(r.error), JSON.stringify(Object.keys(extra)));
  }
});

test("without a signing config the tool refuses", async () => {
  const r = await call(signVaultAction, send(), ctx(mockVaultNet({ vault: VAULT, deployed: false })));
  assert.ok(!r.ok && /not enabled/.test(r.error));
});

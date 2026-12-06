import { test } from "node:test";
import assert from "node:assert/strict";
import { explainExposure, STATUSES } from "../src/tools/explain-exposure.js";
import { call, ctx } from "./helpers.js";

test("every status has a headline, a meaning, options and the same caveats", async () => {
  for (const status of STATUSES) {
    const r = await call(explainExposure, { status }, ctx());
    assert.ok(r.ok, status);
    assert.equal(r.out.status, status);
    assert.ok(r.out.headline && r.out.meaning && r.out.options.length > 0, status);
    assert.ok(r.out.caveats.some((c: string) => /no quantum computer today/.test(c)));
  }
});

test("family and address type make the explanation specific", async () => {
  const sol = await call(explainExposure, { status: "exposed", family: "solana" }, ctx());
  assert.ok(sol.ok && /Solana address is its ed25519 public key/.test(sol.out.meaning));
  const tr = await call(explainExposure, { status: "exposed", family: "bitcoin", addressType: "p2tr" }, ctx());
  assert.ok(tr.ok && /carries its key in the output/.test(tr.out.meaning));
  const evm = await call(explainExposure, { status: "hidden", family: "evm" }, ctx());
  assert.ok(evm.ok && /visible for all of them/.test(evm.out.meaning));
});

test("honest framing: no 'quantum-proof' claim, no urgency", async () => {
  for (const status of STATUSES) {
    const r = await call(explainExposure, { status, family: "evm" }, ctx());
    assert.ok(r.ok);
    const text = JSON.stringify(r.out).toLowerCase();
    assert.ok(!/quantum-proof(?!')/.test(text.replace(/nothing is 'quantum-proof'/g, "")), status);
    assert.ok(!/urgent(?!\.)|act now|immediately/.test(text.replace("nothing is urgent", "")), status);
  }
});

test("offline, deterministic, strict input", async () => {
  const a = await call(explainExposure, { status: "vault" }, ctx());
  const b = await call(explainExposure, { status: "vault" }, ctx());
  assert.deepEqual(a, b);
  const bad = await call(explainExposure, { status: "safe" }, ctx());
  assert.ok(!bad.ok);
  const extra = await call(explainExposure, { status: "vault", address: "0x00" }, ctx());
  assert.ok(!extra.ok);
});

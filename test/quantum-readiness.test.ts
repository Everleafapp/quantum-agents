import { test } from "node:test";
import assert from "node:assert/strict";
import { quantumReadiness } from "../src/tools/quantum-readiness.js";
import { READINESS, READINESS_VERSION } from "../src/readiness.js";
import { call, ctx } from "./helpers.js";
import type { ToolDef } from "../src/tools/types.js";

const T = quantumReadiness as unknown as ToolDef;

test("every note has a status, a date and an https source", () => {
  assert.match(READINESS_VERSION, /^\d{4}-\d{2}-\d{2}$/);
  for (const c of READINESS) {
    assert.match(c.checked, /^\d{4}-\d{2}-\d{2}$/, c.id);
    assert.ok(c.checked <= READINESS_VERSION, c.id);
    assert.ok(c.today.length > 20 && c.canDoNow.length > 0, c.id);
    for (const i of c.items) {
      assert.ok(["live", "scheduled", "proposal", "plan", "research"].includes(i.status), `${c.id}: ${i.status}`);
      assert.match(i.date, /^\d{4}-\d{2}(-\d{2})?$/, `${c.id}: ${i.what}`);
      assert.ok(i.sources.length > 0 && i.sources.every((u) => u.startsWith("https://")), `${c.id}: sources`);
    }
    assert.doesNotMatch(JSON.stringify(c), /quantum-proof|quantum-safe forever|FIPS 206/i, c.id);
  }
});

test("all chains, one chain by alias, and an unknown chain", async () => {
  const all = await call(T, {}, ctx());
  assert.ok(all.ok);
  assert.deepEqual(all.out.chains.map((c: { id: string }) => c.id), ["bitcoin", "ethereum", "solana", "starknet"]);
  const one = await call(T, { chain: "BTC" }, ctx());
  assert.ok(one.ok && one.out.chains.length === 1 && one.out.chains[0].id === "bitcoin");
  const none = await call(T, { chain: "dogecoin" }, ctx());
  assert.equal(none.ok, false);
});

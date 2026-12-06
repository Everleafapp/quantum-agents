import { test } from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../src/server.js";
import type { Context } from "../src/tools/types.js";
import { ctx } from "./helpers.js";

async function connect(c: Context) {
  const server = createServer(c);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "0.0.0" });
  await Promise.all([server.connect(a), client.connect(b)]);
  return client;
}

export const READ_ONLY = ["scan_address", "explain_exposure", "vault_address", "vault_status", "prepare_vault_action"];

test("the server lists the read-only tools, all marked read-only, with strict inputs", async () => {
  const client = await connect(ctx());
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), [...READ_ONLY].sort());
  for (const t of tools) {
    assert.equal(t.annotations?.readOnlyHint, true, t.name);
    assert.equal(t.inputSchema.additionalProperties, false, t.name);
  }
  await client.close();
});

test("a bad argument comes back as a tool error, over MCP", async () => {
  const client = await connect(ctx());
  const r = await client.callTool({ name: "scan_address", arguments: { address: "not-an-address" } });
  assert.equal(r.isError, true);
  assert.match((r.content as { text: string }[])[0].text, /not an EVM, Solana or Bitcoin address/);
  const x = await client.callTool({ name: "scan_address", arguments: { address: "0x00", seed: "abc" } });
  assert.equal(x.isError, true);
  await client.close();
});

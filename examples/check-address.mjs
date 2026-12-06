#!/usr/bin/env node
/**
 * A minimal MCP client: start the quantum-agents server over stdio, scan one address, explain the verdict.
 *
 *   npm run build
 *   node examples/check-address.mjs 0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045 bsc,base
 *
 * Exit code: 0 hidden or no key, 2 exposed, 1 on an error.
 */
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const [address, chains] = process.argv.slice(2);
if (!address) {
  console.error("usage: node examples/check-address.mjs <address> [evm-chain,evm-chain,...]");
  process.exit(1);
}

const bin = process.env.QUANTUM_AGENTS_BIN ?? fileURLToPath(new URL("../dist/bin.js", import.meta.url));
const transport = new StdioClientTransport({ command: process.execPath, args: [bin], stderr: "ignore" });
const client = new Client({ name: "check-address-example", version: "1.0.0" });
await client.connect(transport);

async function tool(name, args) {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content[0]?.text ?? "";
  if (r.isError) throw new Error(text);
  return JSON.parse(text);
}

let code = 0;
try {
  const report = await tool("scan_address", { address, ...(chains ? { chains: chains.split(",") } : {}) });
  console.log(`${report.address} (${report.family}): ${report.exposure.toUpperCase()}`);
  console.log(report.reason);
  for (const c of report.chains) {
    if (c.status === "empty") continue;
    console.log(`  ${c.name.padEnd(18)} ${c.status.padEnd(8)} ${c.balance ?? "?"} ${c.symbol}${c.atRisk !== "0" ? `  (under an exposed key: ${c.atRisk})` : ""}`);
  }
  const why = await tool("explain_exposure", { status: report.exposure, family: report.family });
  console.log(`\n${why.headline} ${why.meaning}`);
  for (const o of why.options) console.log(`  - ${o}`);
  code = report.exposure === "exposed" ? 2 : 0;
} catch (e) {
  console.error(e.message);
  code = 1;
} finally {
  await client.close();
}
process.exit(code);

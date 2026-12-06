#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { ConfigError, readConfig } from "./config.js";
import { createServer } from "./server.js";
import { VERSION } from "./version.js";

const arg = process.argv[2];
if (arg === "--version" || arg === "-v") {
  process.stdout.write(VERSION + "\n");
  process.exit(0);
}
if (arg === "--help" || arg === "-h") {
  process.stdout.write(`quantum-agents ${VERSION}: an MCP server (stdio) for the Everleaf Quantum Kit.
Start it from an MCP client; see README.md for the client config and the environment settings.\n`);
  process.exit(0);
}

try {
  const config = readConfig(process.env);
  const server = createServer({ config, now: () => Math.floor(Date.now() / 1000) });
  await server.connect(new StdioServerTransport());
  process.stderr.write(`quantum-agents ${VERSION} ready (${config.signing ? "signing ON: sign_vault_action is available" : "read-only"})\n`);
} catch (e) {
  process.stderr.write(`quantum-agents: ${e instanceof ConfigError ? e.message : (e as Error).message}\n`);
  process.exit(1);
}

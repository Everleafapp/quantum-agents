/**
 * The MCP server: the read-only tools always, sign_vault_action only when the operator configured a seed file.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { ToolError } from "./errors.js";
import { toJson } from "./json.js";
import { readOnlyTools, signingTools } from "./tools/index.js";
import type { Context, ToolDef } from "./tools/types.js";
import { NAME, VERSION } from "./version.js";

export const INSTRUCTIONS =
  "Everleaf Quantum Kit tools. scan_address reports whether an address's public key is already on-chain (and so open " +
  "to a future quantum attack) and what balance sits under it; explain_exposure explains a verdict; vault_address " +
  "predicts a Leaf Vault address from public data and vault_status reads a vault's on-chain state; prepare_vault_action " +
  "builds an unsigned batch and its digest (Leaf Vaults are beta and not audited). Report results plainly: no machine today can break these keys, and nothing here is " +
  "'quantum-proof'.";

/** The tools this context exposes. */
export function toolsFor(ctx: Context): ToolDef[] {
  return ctx.config.signing ? [...readOnlyTools, ...signingTools] : [...readOnlyTools];
}

export async function callTool(t: ToolDef, args: unknown, ctx: Context): Promise<CallToolResult> {
  try {
    const out = await t.run(args as never, ctx);
    return { content: [{ type: "text", text: toJson(out) }] };
  } catch (e) {
    const msg = e instanceof ToolError ? e.message : `internal error: ${String((e as Error)?.message ?? e).slice(0, 300)}`;
    return { isError: true, content: [{ type: "text", text: msg }] };
  }
}

export function createServer(ctx: Context): McpServer {
  const server = new McpServer({ name: NAME, version: VERSION }, { instructions: INSTRUCTIONS });
  for (const t of toolsFor(ctx)) {
    server.registerTool(t.name, { title: t.title, description: t.description, inputSchema: t.input, annotations: t.annotations }, ((args: unknown) =>
      callTool(t, args, ctx)) as never);
  }
  return server;
}

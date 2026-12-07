/**
 * quantum_readiness: where a chain stands on quantum computers, from dated and sourced notes kept in this package
 * (src/readiness.ts). No network.
 */
import { z } from "zod";
import { ToolError } from "../errors.js";
import { READINESS, READINESS_VERSION, readinessFor } from "../readiness.js";
import { defineTool } from "./types.js";

export const quantumReadiness = defineTool({
  name: "quantum_readiness",
  title: "Where a chain stands on quantum computers",
  description:
    "Dated, sourced notes on Bitcoin, Ethereum/EVM, Solana and Starknet: what is live, scheduled, proposed or only " +
    "planned for quantum resistance, and what a holder can do today. Each item has a status, a date and source URLs; " +
    "repeat the dates when you answer, and do not present a proposal or plan as done. No network.",
  input: z.strictObject({
    chain: z.string().max(32).optional().describe("bitcoin, ethereum (or evm), solana or starknet; omit for all"),
  }),
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  async run(args) {
    const chains = readinessFor(args.chain);
    if (!chains.length) throw new ToolError(`no notes for "${args.chain}"; known: ${READINESS.map((c) => c.id).join(", ")}`);
    return {
      notesVersion: READINESS_VERSION,
      reminder: "Facts as of the dates given. Proposals and plans can change or be dropped; check the sources.",
      chains,
    };
  },
});

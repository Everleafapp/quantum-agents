/**
 * check_destination: may funds be sent to this address as a "safe place"? Uses the Quantum Kit's guard: a Leaf Vault
 * address only belongs to someone on a chain where the vault factory (EVM) or program (Solana) is really deployed,
 * and a Starknet destination must be a leaf account. Reads public chain data only; refuses when the chain cannot be
 * read. An agent should run this before it proposes or builds any move.
 */
import { guard } from "@everleaf/quantum-kit";
import { z } from "zod";
import { defineTool, rpcOptions } from "./types.js";

export const checkDestination = defineTool({
  name: "check_destination",
  title: "Check a destination before moving funds to it",
  description:
    "Before suggesting or building a transfer to a Leaf Vault (EVM or Solana), a Starknet leaf account or a fresh " +
    "plain address: is that destination usable on that chain? Returns allowed (true/false), a level (ok, warn, " +
    "refuse), a stable code (NO_VAULT_FACTORY, NOT_A_LEAF_VAULT, DESTINATION_HAS_SENT, CHAIN_UNREAD, ...) and a " +
    "plain message to show the user. Never build a move when allowed is false. Reads public chain data only; with " +
    "offline=true it runs only the checks that need no network.",
  input: z.strictObject({
    family: z.enum(["evm", "solana", "starknet"]).describe("The chain family"),
    chain: z
      .union([z.string().max(32), z.number().int()])
      .describe('EVM: a chain id such as "bsc" or "base", or a numeric chain id; Solana: "solana" or "solana-devnet"; Starknet: "starknet"'),
    address: z.string().min(3).max(100).describe("The destination address"),
    kind: z
      .enum(["leaf-vault", "leaf-account", "address"])
      .optional()
      .describe("What the destination is meant to be. Default: leaf-vault (EVM, Solana) or leaf-account (Starknet)"),
    firstRoot: z.string().regex(/^0x[0-9a-fA-F]{64}$/).optional().describe("EVM: the vault's first root, to prove an undeployed vault address"),
    salt: z.string().regex(/^0x[0-9a-fA-F]{64}$/).optional().describe("EVM: the vault's salt (its WOTS+ public seed)"),
    offline: z.boolean().optional().describe("Only the checks that need no network (format, known chain, deployment list)"),
  }),
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
  async run(args, ctx) {
    const d: guard.DestinationInput = {
      family: args.family,
      chain: args.chain,
      address: args.address.trim(),
      ...(args.kind ? { kind: args.kind } : {}),
      ...(args.firstRoot ? { firstRoot: args.firstRoot } : {}),
      ...(args.salt ? { salt: args.salt } : {}),
    };
    const r = args.offline ? guard.checkDestinationStatic(d) : await guard.checkDestination(d, { ...rpcOptions(ctx), rpcs: ctx.config.rpcs });
    return {
      ...r,
      checked: args.offline ? "offline (no chain read)" : "live (chain read)",
      next: r.allowed
        ? r.level === "warn"
          ? "Allowed, but tell the user the message before going on."
          : "Allowed."
        : "Do not build or suggest this move. Tell the user the message.",
    };
  },
});

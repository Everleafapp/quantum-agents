/**
 * prepare_vault_action: the unsigned batch for a Leaf Vault and the digest its next one-time key would sign. Nothing
 * is signed or sent; the result is for review, or for a signer that holds the key (the Quantum Kit CLI, an app, or
 * sign_vault_action when the operator enabled it).
 */
import { vault } from "@everleaf/quantum-kit";
import { z } from "zod";
import { batchShape, buildBatch, callsToJson, MAX_TTL, type Action, type Batch } from "../actions.js";
import { ToolError } from "../errors.js";
import { bytesHex } from "../bytes.js";
import { smallInt, uint, vaultChain } from "../validate.js";
import { defineTool, type Context } from "./types.js";
import { readStatus, type StatusResult } from "./vault-status.js";

const LEAVES = 4096;
const RESERVED_START = 4080;

export interface BatchArgs {
  chain: string | number;
  vault: string;
  actions: Action[];
  maxRelayFee?: string | number;
  ttlSeconds?: number;
  reserved?: boolean;
}

export interface PreparedBatch {
  status: StatusResult;
  batch: Batch;
  maxRelayFee: bigint;
  deadline: number;
  reserved: boolean;
  /** The lowest leaf the vault accepts in the chosen region. */
  minLeaf: number;
}

/** Check the arguments, read the vault, and build its batch. */
export async function prepareBatch(ctx: Context, args: BatchArgs): Promise<PreparedBatch> {
  const chain = vaultChain(args.chain);
  const maxRelayFee = args.maxRelayFee === undefined ? 0n : uint(args.maxRelayFee, "maxRelayFee");
  const ttl = args.ttlSeconds ?? 3600;
  if (!Number.isSafeInteger(ttl) || ttl < 60 || ttl > MAX_TTL) throw new ToolError(`ttlSeconds must be 60 to ${MAX_TTL} (7 days)`);
  const status = await readStatus(ctx, chain.id, args.vault);
  const batch = buildBatch(status.vault, args.actions, chain);
  const reserved = !!args.reserved;
  if (reserved && !vault.reservedLeafMaySign(status.vault, batch.calls)) {
    throw new ToolError("a reserved leaf only signs regrow, set_guardian and cancel_recovery on the vault itself: drop `reserved` or the other actions");
  }
  if (batch.calls.some((c) => c.target.toLowerCase() === status.vault.toLowerCase()) && !status.deployed) {
    throw new ToolError("the vault is not deployed yet: its first batch cannot call the vault itself; send funds first, then manage it");
  }
  const st = status.state;
  const minLeaf = reserved ? st.nextReserved : st.nextLeaf;
  if (minLeaf >= (reserved ? LEAVES : RESERVED_START)) throw new ToolError(reserved ? "no reserved leaves left in this tree" : "no signing leaves left in this tree: regrow it with a reserved leaf");
  return { status, batch, maxRelayFee, deadline: ctx.now() + ttl, reserved, minLeaf };
}

export const prepareVaultAction = defineTool({
  name: "prepare_vault_action",
  title: "Prepare an unsigned Leaf Vault batch",
  description:
    "Build the calls for a Leaf Vault action (send the native coin, send a token, call a contract, regrow the tree, " +
    "set the guardian, cancel a recovery) and compute the digest the vault's next one-time key must sign, using the " +
    "vault's on-chain epoch and next leaf. Returns the unsigned batch for review: nothing is signed or sent.",
  input: z.strictObject({
    ...batchShape,
    leafIndex: z.number().int().optional().describe("Prepare for this leaf instead of the vault's next one (must not be below it)"),
  }),
  annotations: { readOnlyHint: true, idempotentHint: false, openWorldHint: true },
  async run(args, ctx) {
    const p = await prepareBatch(ctx, args);
    const st = p.status.state;
    const end = p.reserved ? LEAVES - 1 : RESERVED_START - 1;
    const leafIndex = args.leafIndex === undefined ? p.minLeaf : smallInt(args.leafIndex, "leafIndex", end);
    if (leafIndex < p.minLeaf) throw new ToolError(`leaf ${leafIndex} is below the vault's next ${p.reserved ? "reserved " : ""}leaf (${p.minLeaf}): the vault would refuse it`);
    if (!p.reserved && leafIndex >= RESERVED_START) throw new ToolError("leaves 4080..4095 are reserved: set `reserved` (regrow, set_guardian and cancel_recovery only)");
    const params = { chainId: p.status.chain.chainId, vault: p.status.vault, epoch: st.epoch, leafIndex, calls: p.batch.calls, maxRelayFee: p.maxRelayFee, deadline: p.deadline };
    return {
      signed: false,
      chain: p.status.chain,
      vault: p.status.vault,
      deployed: p.status.deployed,
      epoch: st.epoch,
      leafIndex,
      reserved: p.reserved,
      summary: p.batch.summary,
      nativeValue: p.batch.nativeValue.toString(),
      balance: `${p.status.balance} ${p.status.symbol}`,
      calls: callsToJson(p.batch.calls),
      callsHash: bytesHex(vault.callsHash(p.batch.calls)),
      digest: bytesHex(vault.executeDigest(params)),
      maxRelayFee: p.maxRelayFee.toString(),
      deadline: p.deadline,
      deadlineIso: new Date(p.deadline * 1000).toISOString(),
      notes: [
        `Unsigned: nothing was signed or sent. The digest is valid only for leaf ${leafIndex} at epoch ${st.epoch} on chain ${p.status.chain.chainId}.`,
        "A one-time leaf must sign exactly once, ever. If the signer's ledger is already past this leaf, prepare again for its next leaf; never sign a second digest with a used leaf.",
        p.status.deployed
          ? "Submit the signed batch as LeafVault.execute on the vault, or as a relay request."
          : "The vault is not deployed yet: the signed batch must go through LeafVaultFactory.deployAndExecute (or a relay request with deployRoot and salt), which needs the vault's first root and public seed.",
        "Check that the balance covers the calls plus the relay fee. The Leaf Vault contracts are beta and not audited.",
      ],
    };
  },
});

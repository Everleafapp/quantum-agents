/**
 * sign_vault_action: OFF unless the operator sets QUANTUM_AGENTS_SEED_FILE. Signs a Leaf Vault batch with the vault's
 * next unused one-time key. The key comes only from the operator's seed file; no tool argument can carry a seed, pick
 * a leaf or point at another file. Every leaf is written to the ledger before its signature exists and never offered
 * again. Nothing is submitted: the result is a signed bundle to relay or send.
 */
import { vault } from "@everleaf/quantum-kit";
import { z } from "zod";
import { batchShape, callsToJson } from "../actions.js";
import { ToolError } from "../errors.js";
import { loadMainTree, loadSeed, withSigningLock } from "../signing.js";
import { defineTool } from "./types.js";
import { prepareBatch } from "./prepare-vault-action.js";

export const signVaultAction = defineTool({
  name: "sign_vault_action",
  title: "Sign a Leaf Vault batch (spends a one-time key)",
  description:
    "Sign a Leaf Vault batch with the operator's configured vault key, using the next unused one-time leaf. The leaf is " +
    "recorded as spent before the signature is made and is never used again, even if the batch is never submitted. " +
    "Returns the signed batch, a relay request and calldata; it does not submit anything. Only sign what the user " +
    "explicitly asked for, after showing them the summary from prepare_vault_action.",
  input: z.strictObject(batchShape),
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
  async run(args, ctx) {
    const cfg = ctx.config.signing;
    if (!cfg) throw new ToolError("signing is not enabled on this server");
    const p = await prepareBatch(ctx, args);
    const outflow = p.batch.nativeValue + p.maxRelayFee;
    if (cfg.maxValueWei !== null && outflow > cfg.maxValueWei) {
      throw new ToolError(`refused: the batch can move ${outflow} wei (value plus relay fee), above the operator's limit of ${cfg.maxValueWei} wei`);
    }
    const st = p.status.state;

    return withSigningLock(cfg.ledgerFile, async () => {
      const seed = loadSeed(cfg.seedFile);
      try {
        const tree = loadMainTree(seed, cfg.treeDir, st.epoch);
        const pubSeed = "0x" + Buffer.from(tree.ctx.pubSeed).toString("hex");
        if (p.status.deployed) {
          if (st.root !== tree.root || st.pubSeed !== pubSeed) throw new ToolError(`refused: the configured key's epoch-${st.epoch} tree does not control ${p.status.vault} (its on-chain root differs)`);
        } else if (vault.predictVaultAddress(tree.root, tree.ctx.pubSeed) !== p.status.vault) {
          throw new ToolError(`refused: ${p.status.vault} is not the vault of the configured key`);
        }
        const ledger = new vault.FileLedger(cfg.ledgerFile);
        const s = await vault.signExecute(
          tree,
          { chainId: p.status.chain.chainId, vault: p.status.vault, calls: p.batch.calls, maxRelayFee: p.maxRelayFee, deadline: p.deadline, reserved: p.reserved, minLeaf: p.minLeaf },
          ledger,
        );
        const deploy = p.status.deployed ? undefined : { firstRoot: tree.root, salt: pubSeed };
        return {
          signed: true,
          chain: p.status.chain,
          vault: s.vault,
          deployed: p.status.deployed,
          epoch: s.epoch,
          leafIndex: s.leafIndex,
          summary: p.batch.summary,
          calls: callsToJson(s.calls),
          digest: s.digest,
          maxRelayFee: s.maxRelayFee.toString(),
          deadline: s.deadline,
          deadlineIso: new Date(s.deadline * 1000).toISOString(),
          sig: s.sig,
          authPath: s.authPath,
          relay: { chain: vault.RELAY_CHAINS[s.chainId], request: vault.toRelayRequest(s, deploy) },
          calldata: deploy ? vault.encodeDeployAndExecute({ ...s, ...deploy }) : vault.encodeExecute(s),
          submitTo: deploy ? vault.LEAF_VAULT_FACTORY : s.vault,
          notes: [
            `Leaf ${s.leafIndex} is now spent and recorded in the ledger. It will never be used again, whether or not this batch is submitted.`,
            "Nothing was submitted. Hand `relay.request` to a relayer, or send `calldata` to `submitTo` from any account.",
            "The signature is public data once it leaves this machine. The Leaf Vault contracts are beta and not audited.",
          ],
        };
      } finally {
        seed.fill(0);
      }
    });
  },
});

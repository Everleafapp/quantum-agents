/**
 * vault_status: a Leaf Vault's public on-chain state, read over JSON-RPC: whether it is deployed (and made by the
 * factory), its balance, its tree counters and any pending guardian recovery.
 */
import { exposure, vault } from "@everleaf/quantum-kit";
import { z } from "zod";
import { ToolError } from "../errors.js";
import { evmAddress, vaultChain, type Hex } from "../validate.js";
import { defineTool, rpcOptions, rpcsFor, type Context } from "./types.js";

const LEAVES = 4096;
const RESERVED_START = 4080;
/** Below this many signing leaves, suggest regrowing the tree. */
export const LOW_LEAVES = 100;

export interface StatusResult {
  chain: { id: string; name: string; chainId: number };
  vault: Hex;
  deployed: boolean;
  state: vault.VaultState;
  balanceRaw: string;
  balance: string;
  symbol: string;
}

/** Read and check one vault. Used by vault_status, prepare_vault_action and sign_vault_action. */
export async function readStatus(ctx: Context, chainArg: unknown, vaultArg: unknown): Promise<StatusResult> {
  const chain = vaultChain(chainArg);
  const addr = evmAddress(vaultArg, "vault");
  const urls = rpcsFor(ctx, chain);
  const o = rpcOptions(ctx);
  let probe: exposure.EvmProbe;
  try {
    probe = await exposure.probeEvm(chain, addr, { ...o, rpcs: { [chain.id]: urls } });
  } catch (e) {
    throw new ToolError(`could not read ${chain.name}: ${(e as Error).message}`);
  }
  const hasCode = probe.code !== "0x" && probe.code !== "" && !exposure.isDelegated(probe.code);
  if (hasCode && !probe.isLeafVault) throw new ToolError(`${addr} on ${chain.name} is a contract the Leaf Vault factory did not create: not a Leaf Vault`);
  if (!hasCode && probe.nonce > 0) throw new ToolError(`${addr} on ${chain.name} is an ordinary account that has sent transactions: not a Leaf Vault`);
  let state: vault.VaultState;
  try {
    state = await vault.readVault(urls, addr, o);
  } catch (e) {
    throw new ToolError(`could not read the vault on ${chain.name}: ${(e as Error).message}`);
  }
  return {
    chain: { id: chain.id, name: chain.name, chainId: chain.chainId },
    vault: addr,
    deployed: state.deployed,
    state,
    balanceRaw: probe.balance.toString(),
    balance: exposure.formatUnits(probe.balance, chain.decimals),
    symbol: chain.symbol,
  };
}

export const vaultStatus = defineTool({
  name: "vault_status",
  title: "Read a Leaf Vault's on-chain state",
  description:
    "Read a Leaf Vault on one chain: deployed or not (an undeployed vault address can already hold funds), native " +
    "balance, the main tree's epoch and next unused leaf, leaves left, the reserved and guardian counters, and any " +
    "pending guardian recovery. Public data only; refuses addresses that are not Leaf Vaults.",
  input: z.strictObject({
    chain: z.union([z.string().max(32), z.number().int()]).describe("A chain with the Leaf Vault factory, by id (bsc, base, elysium, ...) or EVM chain id"),
    vault: z.string().describe("The vault address (0x...)"),
  }),
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
  async run(args, ctx) {
    const s = await readStatus(ctx, args.chain, args.vault);
    const st = s.state;
    const leavesLeft = Math.max(0, RESERVED_START - st.nextLeaf);
    const reservedLeft = Math.max(0, LEAVES - st.nextReserved);
    const now = ctx.now();
    const warnings: string[] = [];
    if (!s.deployed) warnings.push("Not deployed yet: the first signed batch must deploy it (deployAndExecute through the factory, or a relay request with deployRoot and salt).");
    if (s.deployed && leavesLeft < LOW_LEAVES) warnings.push(`Only ${leavesLeft} signing leaves left in this tree: regrow it (a reserved-leaf setRoot batch) before they run out.`);
    if (st.pendingRoot) {
      warnings.push(
        `A guardian recovery is pending: it can replace the main root after ${new Date(st.recoveryReadyAt * 1000).toISOString()}. If the owner did not start it, cancel it with a reserved-leaf cancelRecovery batch before then.`,
      );
    }
    warnings.push("The Leaf Vault contracts are beta and not audited: keep small amounts only.");
    return {
      chain: s.chain,
      vault: s.vault,
      deployed: s.deployed,
      balance: s.balance,
      balanceRaw: s.balanceRaw,
      symbol: s.symbol,
      root: st.root,
      pubSeed: st.pubSeed,
      epoch: st.epoch,
      nextLeaf: st.nextLeaf,
      leavesLeft,
      nextReserved: st.nextReserved,
      reservedLeft,
      guardian: st.guardianRoot ? { root: st.guardianRoot, epoch: st.guardianEpoch, nextLeaf: st.nextGuardianLeaf } : null,
      recovery: st.pendingRoot ? { pendingRoot: st.pendingRoot, readyAt: new Date(st.recoveryReadyAt * 1000).toISOString(), readyNow: now >= st.recoveryReadyAt } : null,
      warnings,
    };
  },
});

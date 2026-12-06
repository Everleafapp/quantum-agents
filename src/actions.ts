/**
 * Vault actions an agent may describe, turned into the calls a Leaf Vault batch runs. Shared by prepare_vault_action
 * (which returns the unsigned batch and its digest) and sign_vault_action.
 */
import { exposure, vault } from "@everleaf/quantum-kit";
import { z } from "zod";
import { ToolError } from "./errors.js";
import { bytes32, evmAddress, hexData, uint, type Hex } from "./validate.js";

const addr = z.string().describe("0x address");
const amount = z.union([z.string(), z.number().int()]).describe("Base units as a decimal string (wei, or the token's smallest unit)");

export const ActionSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("send_native"), to: addr, value: amount }),
  z.strictObject({ type: z.literal("send_token"), token: addr, to: addr, amount }),
  z.strictObject({ type: z.literal("contract_call"), target: addr, data: z.string().max(65_536).describe("0x call data"), value: amount.optional() }),
  z.strictObject({ type: z.literal("regrow"), newRoot: z.string().describe("Root of the next main tree (built for epoch + 1)") }),
  z.strictObject({ type: z.literal("set_guardian"), guardianRoot: z.string().describe("Root of the guardian tree (built for guardianEpoch + 1); all zeros removes it") }),
  z.strictObject({ type: z.literal("cancel_recovery") }),
]);
export type Action = z.infer<typeof ActionSchema>;

/** The common input of prepare_vault_action and sign_vault_action. */
export const batchShape = {
  chain: z.union([z.string().max(32), z.number().int()]).describe("A chain with the Leaf Vault factory, by id (bsc, base, elysium, ...) or EVM chain id"),
  vault: z.string().describe("The vault address (0x...)"),
  actions: z.array(ActionSchema).min(1).max(vault.RELAY_MAX_CALLS).describe(`1 to ${vault.RELAY_MAX_CALLS} actions, run in order in one batch`),
  maxRelayFee: amount.optional().describe("Most a relayer may be repaid, in wei of the native coin (default 0: whoever submits pays their own gas)"),
  ttlSeconds: z.number().int().optional().describe("Seconds until the batch expires (default 3600, at most 7 days)"),
  reserved: z.boolean().optional().describe("Use a reserved leaf (4080..4095): only for regrow, set_guardian and cancel_recovery"),
};

export const MAX_TTL = 7 * 24 * 3600;

export interface Batch {
  calls: vault.VaultCall[];
  summary: string[];
  nativeValue: bigint;
}

export function buildBatch(vaultAddr: Hex, actions: readonly Action[], chain: exposure.EvmChain): Batch {
  const calls: vault.VaultCall[] = [];
  const summary: string[] = [];
  let nativeValue = 0n;
  actions.forEach((a, i) => {
    const at = `actions[${i}]`;
    switch (a.type) {
      case "send_native": {
        const v = uint(a.value, `${at}.value`);
        if (v === 0n) throw new ToolError(`${at}: sending 0 does nothing`);
        calls.push(vault.sendNative(evmAddress(a.to, `${at}.to`), v));
        summary.push(`send ${exposure.formatUnits(v, chain.decimals)} ${chain.symbol} to ${evmAddress(a.to, `${at}.to`)}`);
        nativeValue += v;
        break;
      }
      case "send_token": {
        const v = uint(a.amount, `${at}.amount`);
        if (v === 0n) throw new ToolError(`${at}: sending 0 does nothing`);
        const token = evmAddress(a.token, `${at}.token`);
        calls.push(vault.sendToken(token, evmAddress(a.to, `${at}.to`), v));
        summary.push(`send ${v} base units of token ${token} to ${evmAddress(a.to, `${at}.to`)}`);
        break;
      }
      case "contract_call": {
        const v = a.value === undefined ? 0n : uint(a.value, `${at}.value`);
        const data = hexData(a.data, `${at}.data`);
        const target = evmAddress(a.target, `${at}.target`);
        calls.push(vault.contractCall(target, data, v));
        summary.push(`call ${target} with ${(data.length - 2) / 2} bytes of data${v ? ` and ${exposure.formatUnits(v, chain.decimals)} ${chain.symbol}` : ""}`);
        nativeValue += v;
        break;
      }
      case "regrow": {
        const root = bytes32(a.newRoot, `${at}.newRoot`);
        if (/^0x0{64}$/.test(root)) throw new ToolError(`${at}.newRoot is zero: that would lock the vault`);
        calls.push(vault.regrow(vaultAddr, root));
        summary.push(`regrow: install main root ${root} (the next epoch)`);
        break;
      }
      case "set_guardian": {
        const root = bytes32(a.guardianRoot, `${at}.guardianRoot`);
        calls.push(vault.setGuardian(vaultAddr, root));
        summary.push(/^0x0{64}$/.test(root) ? "remove the guardian" : `set the guardian root to ${root}`);
        break;
      }
      case "cancel_recovery":
        calls.push(vault.cancelRecovery(vaultAddr));
        summary.push("cancel the pending guardian recovery");
        break;
    }
  });
  return { calls, summary, nativeValue };
}

export const callsToJson = (calls: readonly vault.VaultCall[]) =>
  calls.map((c) => ({ target: c.target, value: BigInt(c.value ?? 0).toString(), data: typeof c.data === "string" ? c.data : "0x" }));

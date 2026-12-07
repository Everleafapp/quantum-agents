/**
 * scan_address: is this address's public key already on-chain, and what sits under it? A wrapper around the Quantum
 * Kit's scanner with amounts formatted for people.
 */
import { exposure } from "@everleaf/quantum-kit";
import { z } from "zod";
import { ToolError } from "../errors.js";
import { evmChain } from "../validate.js";
import { defineTool, rpcOptions } from "./types.js";

export const SCAN_NOTES = [
  "Native coins only: tokens are not counted and nothing is priced.",
  "Exposed means a quantum computer large enough to run Shor's algorithm could in principle derive the private key. No such machine exists today and nobody knows when one will.",
  "The address was sent to the public RPC and API providers the server uses (or the operator's own, if configured).",
];

export const scanAddress = defineTool({
  name: "scan_address",
  title: "Scan an address for quantum exposure",
  description:
    "Check whether an EVM, Starknet, Solana or Bitcoin address has its public key visible on-chain (exposed), only a hash of it " +
    "(hidden), or is a contract or Leaf Vault, and how much native coin sits under an exposed key on each chain. " +
    "EVM addresses are read on every supported chain unless `chains` narrows it. Reads public data only.",
  input: z.strictObject({
    address: z.string().min(1).max(200).describe("An EVM (0x + 40 hex), Starknet (0x + 41 to 64 hex), Solana (base58) or Bitcoin address, or a raw Bitcoin public key"),
    chains: z.array(z.string().max(32)).min(1).max(20).optional().describe(`EVM only: chain ids to read (default all): ${exposure.EVM_CHAINS.map((c) => c.id).join(", ")}`),
  }),
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
  async run(args, ctx) {
    const address = args.address.trim();
    const family = exposure.detectFamily(address);
    if (!family) throw new ToolError("not an EVM, Starknet, Solana or Bitcoin address (or a raw Bitcoin public key)");
    if (args.chains && family !== "evm") throw new ToolError("`chains` applies to EVM addresses only");
    const chains = args.chains ? [...new Map(args.chains.map((c) => evmChain(c, "chains")).map((c) => [c.id, c])).values()] : undefined;

    const report = await exposure.scan(address, {
      ...rpcOptions(ctx),
      chains,
      rpcs: ctx.config.rpcs,
      solanaRpcs: ctx.config.rpcs.solana,
      bitcoinApis: ctx.config.rpcs.bitcoin,
      starknetRpcs: ctx.config.rpcs.starknet,
    });

    const atRisk = new Map<string, { raw: bigint; decimals: number }>();
    for (const c of report.chains) {
      if (c.atRisk > 0n) {
        const t = atRisk.get(c.symbol) ?? { raw: 0n, decimals: c.decimals };
        t.raw += c.atRisk;
        atRisk.set(c.symbol, t);
      }
    }
    return {
      address: report.address,
      family: report.family,
      exposure: report.exposure,
      reason: report.reason,
      exposedOn: report.exposedOn,
      atRiskTotal: [...atRisk].map(([symbol, t]) => ({ symbol, amount: exposure.formatUnits(t.raw, t.decimals) })),
      chains: report.chains.map((c) => ({
        chain: c.chain,
        name: c.name,
        status: c.status,
        reason: c.reason,
        balance: c.balance === null ? null : exposure.formatUnits(c.balance, c.decimals),
        atRisk: exposure.formatUnits(c.atRisk, c.decimals),
        symbol: c.symbol,
        balanceRaw: c.balance === null ? null : c.balance.toString(),
        ...(c.nonce !== undefined ? { nonce: c.nonce } : {}),
        ...(c.addressType ? { addressType: c.addressType } : {}),
        ...(c.error ? { error: c.error } : {}),
      })),
      checkedAt: new Date(report.checkedAt).toISOString(),
      notes: SCAN_NOTES,
    };
  },
});

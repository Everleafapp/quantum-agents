/**
 * Starknet tools: an exposure check that also says which kind of signer an account uses, and the state of a leaf
 * account (Everleafapp/leaf-account-starknet). Both read public data only.
 */
import { exposure } from "@everleaf/quantum-kit";
import { z } from "zod";
import { ToolError } from "../errors.js";
import { defineTool, rpcOptions, type Context } from "./types.js";
import { SCAN_NOTES } from "./scan-address.js";

const ADDRESS = z.string().min(3).max(80).describe("A Starknet address: 0x followed by up to 64 hex digits");

function starknetAddress(v: string): string {
  const a = v.trim();
  // Short forms such as 0x1 are valid Starknet addresses too; pad them before the kit's check.
  if (!/^0x[0-9a-fA-F]{1,64}$/.test(a)) throw new ToolError("address must be 0x followed by 1 to 64 hex digits (a Starknet address)");
  const padded = "0x" + a.slice(2).padStart(64, "0");
  if (!exposure.isStarknetAddress(padded)) throw new ToolError("address is not below the Starknet field prime");
  return exposure.starknetAddress(padded);
}

const urls = (ctx: Context) => ctx.config.rpcs.starknet ?? exposure.STARKNET_RPCS;

/** One starknet_call on the first endpoint that answers; JSON-RPC errors come back as null (entry point missing). */
async function call(ctx: Context, to: string, fn: string, calldata: string[] = []): Promise<string[] | null> {
  const f = ctx.fetch ?? (globalThis.fetch as unknown as exposure.FetchLike);
  let last = "";
  for (const url of urls(ctx)) {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), ctx.config.timeoutMs);
    try {
      const r = await f(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "starknet_call", params: [{ contract_address: to, entry_point_selector: exposure.starknetSelector(fn), calldata }, "latest"] }),
        signal: ac.signal,
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = (await r.json()) as { result?: string[]; error?: unknown };
      if (j && typeof j === "object" && j.error) return null;
      if (!j || !Array.isArray(j.result)) throw new Error("malformed RPC answer");
      return j.result;
    } catch (e) {
      last = (e as Error)?.name === "AbortError" ? "timed out" : String((e as Error)?.message ?? e);
    } finally {
      clearTimeout(t);
    }
  }
  throw new ToolError(`Starknet did not answer (${last})`);
}

export const starknetExposureCheck = defineTool({
  name: "starknet_exposure_check",
  title: "Check a Starknet account for quantum exposure",
  description:
    "For a Starknet address: is it deployed, which signer does the account use (a STARK-curve key, an Ethereum-address " +
    "owner, a GUID-only signer, a hash-based leaf account, or unknown), is that key visible on-chain, and how much STRK " +
    "and ETH sit under it. A deployed STARK-curve account is exposed from deployment; an Ethereum-address owner once the " +
    "account has sent. Reads public Starknet RPCs only.",
  input: z.strictObject({ address: ADDRESS }),
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
  async run(args, ctx) {
    const address = starknetAddress(args.address);
    const o = { ...rpcOptions(ctx), rpcs: urls(ctx) };
    const report = await exposure.scanStarknet(address, o);
    const deployed = report.exposure !== "unknown" && !report.reason.startsWith("Not deployed");
    const signer: exposure.StarknetSigner | { kind: "not-deployed" } | null = deployed
      ? await exposure.probeStarknetSigner(urls(ctx), address, o).catch(() => null)
      : report.exposure === "unknown"
        ? null
        : { kind: "not-deployed" };
    return {
      address: report.address,
      deployed: report.exposure === "unknown" ? null : deployed,
      exposure: report.exposure,
      reason: report.reason,
      signer,
      nonce: deployed ? (report.chains[0]?.nonce ?? null) : null,
      balances: report.chains.map((c) => ({
        symbol: c.symbol,
        balance: c.balance === null ? null : exposure.formatUnits(c.balance, c.decimals),
        atRisk: exposure.formatUnits(c.atRisk, c.decimals),
        ...(c.error ? { error: c.error } : {}),
      })),
      upgrade:
        report.exposure === "exposed"
          ? "An exposed Starknet account can be turned into a leaf account in place (upgrade + initialize_leaf in one transaction) or emptied into a new leaf account; see github.com/Everleafapp/leaf-account-starknet docs/UPGRADE.md. The leaf account is beta and not audited."
          : null,
      checkedAt: new Date(report.checkedAt).toISOString(),
      notes: [...SCAN_NOTES.slice(1), "Only STRK and ETH balances are read; other tokens are not counted and nothing is priced."],
    };
  },
});

const u256 = (r: string[] | null, i = 0): bigint | null => (r && r.length >= i + 2 ? BigInt(r[i]) + (BigInt(r[i + 1]) << 128n) : null);
const PENDING = ["none", "queued", "executed", "cancelled"];

export const leafAccountInfo = defineTool({
  name: "leaf_account_info",
  title: "Read a Starknet leaf account",
  description:
    "Read the state of a Starknet leaf account (hash-based one-time keys, Everleafapp/leaf-account-starknet): tree root, " +
    "height, epoch, the next transaction leaf and how many are left, guardian, delay, the STRK limit, and the most " +
    "recent queued batches with their state and times. Fails if the address is not a leaf account. Read-only.",
  input: z.strictObject({
    address: ADDRESS,
    recentPending: z.number().int().min(0).max(20).optional().describe("How many of the newest queued batches to list (default 5)"),
  }),
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
  async run(args, ctx) {
    const address = starknetAddress(args.address);
    const info = await call(ctx, address, "signer_info");
    if (!info || info.length !== 6 || BigInt(info[0]) === 0n) throw new ToolError("not a leaf account: signer_info is missing or empty (use starknet_exposure_check for other accounts)");
    const [root, pubSeed, height, epoch, nextLeaf, txLeaves] = info;
    const [guardian, delay, count, limit] = await Promise.all([
      call(ctx, address, "guardian"),
      call(ctx, address, "delay"),
      call(ctx, address, "pending_count"),
      call(ctx, address, "limit", [exposure.STARKNET_TOKENS[0].address]),
    ]);
    const n = count ? Number(BigInt(count[0])) : 0;
    const want = Math.min(n, args.recentPending ?? 5);
    const now = ctx.now();
    const pending = [];
    for (let id = n - 1; id >= n - want; id--) {
      const p = await call(ctx, address, "pending", ["0x" + id.toString(16)]);
      if (!p || p.length < 4) continue;
      const readyAt = Number(BigInt(p[1]));
      const expiresAt = Number(BigInt(p[2]));
      const state = PENDING[Number(BigInt(p[3]))] ?? "unknown";
      pending.push({
        id,
        callsHash: p[0],
        state,
        readyAt: new Date(readyAt * 1000).toISOString(),
        expiresAt: new Date(expiresAt * 1000).toISOString(),
        ...(state === "queued" ? { runnable: now >= readyAt && now < expiresAt, expired: now >= expiresAt } : {}),
      });
    }
    const h = Number(BigInt(height));
    const next = Number(BigInt(nextLeaf));
    const tx = Number(BigInt(txLeaves));
    const strkLimit = limit && limit.length >= 3 && BigInt(limit[0]) !== 0n ? u256(limit, 1) : null;
    return {
      address,
      signer: { scheme: "WOTS+ over Poseidon, Merkle tree of one-time keys", root, pubSeed, height: h, epoch: Number(BigInt(epoch)) },
      leaves: { next: next, transactionLeaves: tx, left: Math.max(0, tx - next), messageLeaves: 2 ** h - tx },
      guardian: guardian && BigInt(guardian[0]) !== 0n ? guardian[0] : null,
      delaySeconds: delay ? Number(BigInt(delay[0])) : null,
      strkLimit: strkLimit === null ? null : { raw: strkLimit.toString(), amount: exposure.formatUnits(strkLimit, 18) },
      pendingCount: n,
      pending,
      warnings: [
        ...(tx - next < 16 ? ["Fewer than 16 transaction leaves left: rotate to a new tree (rotate_signer) soon."] : []),
        ...(pending.some((p) => p.state === "queued") ? ["A batch is queued. If you did not sign it, cancel it (account or guardian) before it becomes runnable."] : []),
      ],
      notes: ["The leaf account is beta and not audited.", "A one-time leaf must never sign twice: sign only through the ledger of the account's own signer."],
    };
  },
});

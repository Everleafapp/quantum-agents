import { vault as kitVault, type exposure } from "@everleaf/quantum-kit";
import { readConfig, type Config } from "../src/config.js";
import { callTool } from "../src/server.js";
import type { Context, ToolDef } from "../src/tools/types.js";

/** A fake network: handler(url, method, params) answers JSON-RPC (POST) or REST (GET, method "GET", params [url]). Throw to fail. */
export function mockNet(handler: (url: string, method: string, params: any[]) => unknown): exposure.FetchLike & { calls: string[] } {
  const calls: string[] = [];
  const f = (async (url: string, init?: { body?: string }) => {
    if (init?.body) {
      const { method, params } = JSON.parse(init.body);
      calls.push(`${url} ${method}`);
      const result = handler(url, method, params);
      return { ok: true, status: 200, json: async () => ({ jsonrpc: "2.0", id: 1, result }) };
    }
    calls.push(`${url} GET`);
    const result = handler(url, "GET", [url]);
    if (result === undefined) return { ok: false, status: 404, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => result };
  }) as exposure.FetchLike & { calls: string[] };
  f.calls = calls;
  return f;
}

/** A network that is down everywhere. */
export const deadNet = mockNet(() => {
  throw new Error("connection refused");
});

export const NOW = 1_900_000_000;

export function ctx(fetch: exposure.FetchLike = deadNet, config: Partial<Config> = {}): Context {
  return { config: { ...readConfig({}), timeoutMs: 1000, ...config }, fetch, now: () => NOW };
}

/** Run a tool through the same path the server uses; returns parsed JSON or the error text. */
export async function call(t: ToolDef, args: unknown, c: Context): Promise<{ ok: true; out: any } | { ok: false; error: string }> {
  const parsed = t.input.safeParse(args);
  if (!parsed.success) return { ok: false, error: "invalid arguments: " + parsed.error.issues.map((i) => i.message).join("; ") };
  const r = await callTool(t, parsed.data, c);
  const text = (r.content[0] as { text: string }).text;
  return r.isError ? { ok: false, error: text } : { ok: true, out: JSON.parse(text) };
}

export const hex32 = (byte: number) => "0x" + byte.toString(16).padStart(2, "0").repeat(32);
export const word = (n: number | bigint) => "0x" + BigInt(n).toString(16).padStart(64, "0");

/** A fake chain holding one Leaf Vault (or nothing, or some other contract). Getter answers can be overridden. */
export function mockVaultNet(o: {
  vault: string;
  deployed?: boolean;
  isLeafVault?: boolean;
  nonce?: number;
  balance?: bigint;
  state?: Partial<Record<"root" | "pubSeed" | "guardianRoot" | "pendingRoot", string> & Record<"epoch" | "nextLeaf" | "nextReserved" | "guardianEpoch" | "nextGuardianLeaf" | "recoveryReadyAt", number>>;
}) {
  const deployed = o.deployed ?? true;
  const s = { root: hex32(0), pubSeed: hex32(0), epoch: 0, nextLeaf: 0, nextReserved: 4080, guardianRoot: hex32(0), guardianEpoch: 0, nextGuardianLeaf: 0, pendingRoot: hex32(0), recoveryReadyAt: 0, ...o.state };
  const getters: Record<string, string> = {};
  for (const [k, v] of Object.entries(s)) getters[selectorHex(`${k}()`)] = typeof v === "number" ? word(v) : v;
  return mockNet((_url, method, params) => {
    const isVault = String(params[0]?.to ?? params[0]).toLowerCase() === o.vault.toLowerCase();
    switch (method) {
      case "eth_getTransactionCount":
        return "0x" + (o.nonce ?? 0).toString(16);
      case "eth_getBalance":
        return "0x" + (o.balance ?? 0n).toString(16);
      case "eth_getCode":
        return isVault && deployed ? "0x363d3d373d3d3d363d73" + "ab".repeat(20) + "5af43d82803e903d91602b57fd5bf3" : "0x";
      case "eth_call": {
        const data: string = params[0].data;
        if (data.startsWith("0x652b9b41")) return word(o.isLeafVault ?? deployed ? 1 : 0);
        if (isVault && deployed && getters[data]) return getters[data];
        return "0x";
      }
    }
    throw new Error("unexpected " + method);
  });
}

export const selectorHex = (sig: string) => "0x" + Buffer.from(kitVault.selector(sig)).toString("hex");

import type { exposure } from "@everleaf/quantum-kit";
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

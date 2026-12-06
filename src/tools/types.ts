import type { exposure } from "@everleaf/quantum-kit";
import type { z } from "zod";
import type { Config } from "../config.js";

export interface Context {
  config: Config;
  /** Injected in tests; defaults to globalThis.fetch. */
  fetch?: exposure.FetchLike;
  /** Unix seconds. */
  now: () => number;
}

export interface ToolDef<S extends z.ZodObject = z.ZodObject> {
  name: string;
  title: string;
  description: string;
  /** A strict object: unknown arguments are refused, not ignored. */
  input: S;
  annotations: { readOnlyHint: boolean; destructiveHint?: boolean; idempotentHint?: boolean; openWorldHint: boolean };
  run(args: z.infer<S>, ctx: Context): Promise<unknown>;
}

export const defineTool = <S extends z.ZodObject>(t: ToolDef<S>): ToolDef<S> => t;

/** RPC options for a kit call: injected fetch and the configured timeout. */
export const rpcOptions = (ctx: Context) => ({ fetch: ctx.fetch, timeoutMs: ctx.config.timeoutMs });

/** Endpoints for one chain: the operator's override, else the kit's defaults. */
export const rpcsFor = (ctx: Context, chain: exposure.EvmChain): string[] => ctx.config.rpcs[chain.id] ?? chain.rpcs;

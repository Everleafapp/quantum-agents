/**
 * Argument checks shared by the tools. The MCP layer checks shapes (zod); these check meaning, and every message says
 * what was expected, so an agent can correct itself.
 */
import { exposure, vault } from "@everleaf/quantum-kit";
import { ToolError } from "./errors.js";

export type Hex = `0x${string}`;

/** An EVM address, returned in EIP-55 checksum casing. */
export function evmAddress(v: unknown, name: string): Hex {
  if (typeof v !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(v.trim())) throw new ToolError(`${name} must be a 0x-prefixed 20-byte EVM address`);
  return vault.toChecksumAddress(v.trim());
}

/** A 32-byte value as lower-case 0x hex. */
export function bytes32(v: unknown, name: string): Hex {
  if (typeof v !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(v.trim())) throw new ToolError(`${name} must be 0x followed by 64 hex characters (32 bytes)`);
  return v.trim().toLowerCase() as Hex;
}

/** Hex call data (may be empty "0x"), lower-cased. */
export function hexData(v: unknown, name: string): Hex {
  if (v === undefined || v === null || v === "") return "0x";
  if (typeof v !== "string" || !/^0x([0-9a-fA-F]{2})*$/.test(v.trim())) throw new ToolError(`${name} must be 0x-prefixed hex with an even number of digits`);
  return v.trim().toLowerCase() as Hex;
}

const MAX_U256 = (1n << 256n) - 1n;

/** A non-negative integer below 2^256, given as a decimal string (preferred, no precision loss) or a safe integer. */
export function uint(v: unknown, name: string): bigint {
  if (typeof v === "number") {
    if (!Number.isSafeInteger(v) || v < 0) throw new ToolError(`${name} must be a non-negative whole number; pass large amounts as a decimal string`);
    return BigInt(v);
  }
  if (typeof v !== "string" || !/^[0-9]{1,78}$/.test(v.trim())) throw new ToolError(`${name} must be a non-negative whole number as a decimal string (base units, e.g. wei)`);
  const x = BigInt(v.trim());
  if (x > MAX_U256) throw new ToolError(`${name} is larger than 2^256 - 1`);
  return x;
}

/** A non-negative safe integer. */
export function smallInt(v: unknown, name: string, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0 || v > max) throw new ToolError(`${name} must be a whole number from 0 to ${max}`);
  return v;
}

/** Any chain the scanner knows, by id ("bsc") or EVM chain id (56 or "56"). */
export function evmChain(v: unknown, name = "chain"): exposure.EvmChain {
  const key = typeof v === "number" ? v : typeof v === "string" ? v.trim().toLowerCase() : undefined;
  const c = key === undefined || key === "" ? undefined : exposure.evmChain(/^[0-9]+$/.test(String(key)) ? Number(key) : key);
  if (!c) throw new ToolError(`${name} must be one of: ${exposure.EVM_CHAINS.map((x) => `${x.id} (${x.chainId})`).join(", ")}`);
  return c;
}

/** A chain where the LeafVaultFactory is deployed. */
export function vaultChain(v: unknown, name = "chain"): exposure.EvmChain {
  const c = evmChain(v, name);
  if (!c.leafVault) {
    const live = exposure.EVM_CHAINS.filter((x) => x.leafVault).map((x) => `${x.id} (${x.chainId})`);
    throw new ToolError(`there is no Leaf Vault factory on ${c.name}; use one of: ${live.join(", ")}`);
  }
  return c;
}

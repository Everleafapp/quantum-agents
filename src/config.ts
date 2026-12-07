/**
 * Server configuration, read once from the environment. Everything is optional: with no environment at all the
 * server is read-only and uses the Quantum Kit's public endpoints.
 *
 *   QK_RPC_<ID>=url[,url]            your own endpoints for a chain (QK_RPC_BSC, QK_RPC_SOLANA, QK_RPC_BITCOIN, QK_RPC_STARKNET, ...)
 *   QUANTUM_AGENTS_TIMEOUT_MS=ms     per-request timeout (default 10000)
 *
 * Signing (off unless QUANTUM_AGENTS_SEED_FILE is set; read SECURITY.md first):
 *   QUANTUM_AGENTS_SEED_FILE=path    a file holding the vault's 24-word phrase, mode 0600
 *   QUANTUM_AGENTS_LEDGER=path       the leaf ledger (default: ledger.json next to the seed file)
 *   QUANTUM_AGENTS_TREE_DIR=path     tree caches, tree-<kind>-<epoch>.json (default: the seed file's folder)
 *   QUANTUM_AGENTS_MAX_VALUE_WEI=n   refuse to sign a batch sending more native coin than this, in total
 */
import { dirname, isAbsolute, join } from "node:path";

export interface SigningConfig {
  seedFile: string;
  ledgerFile: string;
  treeDir: string;
  maxValueWei: bigint | null;
}

export interface Config {
  /** Endpoint overrides by chain id ("bsc", "solana", "bitcoin", ...). */
  rpcs: Record<string, string[]>;
  timeoutMs: number;
  signing: SigningConfig | null;
}

export class ConfigError extends Error {}

const okUrl = (u: string) => /^https:\/\/[^\s]+$/.test(u) || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/[^\s]*)?$/.test(u);

export function readConfig(env: Record<string, string | undefined>): Config {
  const rpcs: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(env)) {
    const m = /^QK_RPC_([A-Z0-9]+)$/.exec(k);
    if (!m || !v) continue;
    const urls = v.split(",").map((s) => s.trim()).filter(Boolean);
    for (const u of urls) if (!okUrl(u)) throw new ConfigError(`${k}: endpoints must use https (or http on localhost)`);
    rpcs[m[1].toLowerCase()] = urls;
  }

  let timeoutMs = 10_000;
  if (env.QUANTUM_AGENTS_TIMEOUT_MS) {
    timeoutMs = Number(env.QUANTUM_AGENTS_TIMEOUT_MS);
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 100 || timeoutMs > 120_000) throw new ConfigError("QUANTUM_AGENTS_TIMEOUT_MS must be 100 to 120000");
  }

  let signing: SigningConfig | null = null;
  const seedFile = env.QUANTUM_AGENTS_SEED_FILE?.trim();
  if (seedFile) {
    if (!isAbsolute(seedFile)) throw new ConfigError("QUANTUM_AGENTS_SEED_FILE must be an absolute path");
    const ledgerFile = env.QUANTUM_AGENTS_LEDGER?.trim() || join(dirname(seedFile), "ledger.json");
    const treeDir = env.QUANTUM_AGENTS_TREE_DIR?.trim() || dirname(seedFile);
    if (!isAbsolute(ledgerFile) || !isAbsolute(treeDir)) throw new ConfigError("QUANTUM_AGENTS_LEDGER and QUANTUM_AGENTS_TREE_DIR must be absolute paths");
    let maxValueWei: bigint | null = null;
    const cap = env.QUANTUM_AGENTS_MAX_VALUE_WEI?.trim();
    if (cap) {
      if (!/^[0-9]{1,78}$/.test(cap)) throw new ConfigError("QUANTUM_AGENTS_MAX_VALUE_WEI must be a whole number of wei");
      maxValueWei = BigInt(cap);
    }
    signing = { seedFile, ledgerFile, treeDir, maxValueWei };
  } else if (env.QUANTUM_AGENTS_LEDGER || env.QUANTUM_AGENTS_TREE_DIR || env.QUANTUM_AGENTS_MAX_VALUE_WEI) {
    throw new ConfigError("signing settings are set but QUANTUM_AGENTS_SEED_FILE is not: signing stays off; remove them or set the seed file");
  }
  return { rpcs, timeoutMs, signing };
}

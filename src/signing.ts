/**
 * The signing side, used only when the operator sets QUANTUM_AGENTS_SEED_FILE. The seed is read from that file at the
 * moment of signing and is never taken from a tool argument, never returned, never logged.
 *
 * Tree caches use the Quantum Kit CLI's format (tree-<kind>-<epoch>.json: public leaves and root), so a vault directory
 * made with `quantum-kit keygen` works as is. A cache is checked against the seed before use.
 */
import { closeSync, existsSync, lstatSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { vault, wots } from "@everleaf/quantum-kit";
import { bytesHex } from "./bytes.js";
import { ToolError } from "./errors.js";

/** Read the 24-word phrase file. Refuses links, other file types, loose permissions and anything not a valid phrase. */
export function loadSeed(file: string): Uint8Array {
  let st;
  try {
    st = lstatSync(file);
  } catch {
    throw new ToolError("the configured seed file does not exist (QUANTUM_AGENTS_SEED_FILE)");
  }
  if (st.isSymbolicLink()) throw new ToolError("the configured seed file is a symbolic link: point QUANTUM_AGENTS_SEED_FILE at the file itself");
  if (!st.isFile()) throw new ToolError("the configured seed file is not a regular file");
  if (process.platform !== "win32" && (st.mode & 0o077) !== 0) throw new ToolError("the configured seed file is readable by other users: chmod 600 it first");
  if (st.size > 1024) throw new ToolError("the configured seed file is too large to be a 24-word phrase");
  try {
    return vault.phraseToSeed(readFileSync(file, "utf8"));
  } catch {
    throw new ToolError("the configured seed file does not hold a valid 24-word recovery phrase");
  }
}

interface TreeFile {
  kind: number;
  epoch: number;
  pubSeed: string;
  root: string;
  leaves: string[];
}

export const treeFile = (dir: string, kind: number, epoch: number) => join(dir, `tree-${kind}-${epoch}.json`);

/**
 * The main tree for an epoch: from its cache file (checked: public seed, 16 leaves recomputed from the seed, root), or
 * grown from the seed (tens of seconds) and cached.
 */
export function loadMainTree(seed: Uint8Array, dir: string, epoch: number): vault.Tree {
  const kind = wots.KIND_MAIN;
  const path = treeFile(dir, kind, epoch);
  if (!existsSync(path)) {
    const t = vault.growTree(seed, { kind, epoch });
    mkdirSync(dir, { recursive: true });
    const data: TreeFile = { kind, epoch, pubSeed: bytesHex(t.ctx.pubSeed), root: t.root, leaves: t.levels[0].map(bytesHex) };
    writeFileSync(path, JSON.stringify(data) + "\n");
    return t;
  }
  let d: TreeFile;
  try {
    d = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new ToolError(`the tree cache ${path} is not valid JSON`);
  }
  if (d.kind !== kind || d.epoch !== epoch || !Array.isArray(d.leaves) || d.leaves.length !== wots.LEAVES) throw new ToolError(`${path} is not a main-tree cache for epoch ${epoch}`);
  const t = vault.growTree(seed, { kind, epoch, leaves: d.leaves });
  if (bytesHex(t.ctx.pubSeed) !== String(d.pubSeed).toLowerCase()) throw new ToolError(`${path} belongs to another phrase`);
  const spot = new Set([0, wots.LEAVES - 1]);
  while (spot.size < 16) spot.add(Math.floor(Math.random() * wots.LEAVES));
  for (const i of spot) {
    if (bytesHex(wots.wotsLeaf(seed, t.ctx, i)) !== String(d.leaves[i]).toLowerCase()) throw new ToolError(`${path} does not match this phrase (leaf ${i})`);
  }
  if (t.root !== String(d.root).toLowerCase()) throw new ToolError(`${path}: the stored root does not match its leaves`);
  return t;
}

/**
 * One signer at a time per ledger: an exclusive lock file next to it (across processes) and a queue (within this one).
 * A lock left by a crash must be removed by hand, after checking no other signer runs.
 */
let queue: Promise<unknown> = Promise.resolve();
export function withSigningLock<T>(ledgerFile: string, fn: () => Promise<T>): Promise<T> {
  const run = async () => {
    const lock = ledgerFile + ".lock";
    let fd: number;
    try {
      mkdirSync(join(lock, ".."), { recursive: true });
      fd = openSync(lock, "wx", 0o600);
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "EEXIST") throw new ToolError(`another signer holds ${lock}; if none is running (a crash), check the ledger, then delete the lock file`);
      throw new ToolError(`cannot create the signing lock next to the ledger: ${(e as Error).message}`);
    }
    try {
      return await fn();
    } finally {
      closeSync(fd);
      unlinkSync(lock);
    }
  };
  const p = queue.then(run, run);
  queue = p.catch(() => undefined);
  return p;
}


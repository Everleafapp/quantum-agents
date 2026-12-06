/**
 * vault_address: where a Leaf Vault lives, from public data only. LeafVaultFactory deploys each vault as a clone at a
 * CREATE2 address fixed by (first tree root, salt), and the salt is the vault's WOTS+ public seed; both are public.
 */
import { exposure, vault } from "@everleaf/quantum-kit";
import { z } from "zod";
import { ToolError } from "../errors.js";
import { bytes32 } from "../validate.js";
import { defineTool } from "./types.js";

export const vaultAddress = defineTool({
  name: "vault_address",
  title: "Predict a Leaf Vault address",
  description:
    "Compute the Leaf Vault address for a first tree root and salt (the vault's public seed), exactly as " +
    "LeafVaultFactory.predict(root, salt) does. Both inputs are public; no secret is needed or accepted. The address is " +
    "the same on every chain with the factory, and can receive funds before the vault is deployed (its first spend deploys it).",
  input: z.strictObject({
    root: z.string().describe("The vault's first main-tree root: 0x + 64 hex"),
    salt: z.string().describe("The vault's public seed (the CREATE2 salt): 0x + 64 hex"),
  }),
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  async run(args) {
    const root = bytes32(args.root, "root");
    const salt = bytes32(args.salt, "salt");
    if (root === salt) throw new ToolError("root and salt are the same value: the salt is the vault's public seed, not its root");
    if (/^0x0{64}$/.test(root)) throw new ToolError("root is zero: that is not a tree root");
    return {
      address: vault.predictVaultAddress(root, salt),
      root,
      salt,
      factory: vault.LEAF_VAULT_FACTORY,
      implementation: vault.LEAF_VAULT_IMPLEMENTATION,
      chains: exposure.EVM_CHAINS.filter((c) => c.leafVault).map((c) => ({ chain: c.id, name: c.name, chainId: c.chainId })),
      notes: [
        "Same address on every chain listed; the factory is not on Ethereum mainnet.",
        "Before sending funds, make sure the 24-word phrase behind this root is backed up offline: without it nothing can leave the vault.",
        "The Leaf Vault contracts are beta and not audited: keep small amounts only.",
      ],
    };
  },
});

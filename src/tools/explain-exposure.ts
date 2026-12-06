/**
 * explain_exposure: what a verdict from scan_address means, in plain words, and what someone could do about it.
 * Offline and deterministic: the same input always gives the same text.
 */
import { z } from "zod";
import { defineTool } from "./types.js";

export const STATUSES = ["exposed", "hidden", "contract", "vault", "empty", "unread", "unknown"] as const;
type Status = (typeof STATUSES)[number];
type Family = "evm" | "solana" | "bitcoin";

const BACKGROUND =
  "Most wallets are protected by an elliptic-curve key (secp256k1 or ed25519). A large, error-corrected quantum " +
  "computer running Shor's algorithm could compute such a private key from its public key. No machine today comes " +
  "close, and nobody knows when, or whether, one will exist. What can be checked now is which public keys are already " +
  "visible on-chain: anything recorded publicly can be collected today and attacked later (harvest now, decrypt later).";

const CAVEATS = [
  "This is about a possible future risk, not a present one: no quantum computer today can derive these keys.",
  "Hash-based signatures (such as the WOTS+ keys a Leaf Vault uses) are quantum-resistant under the assumption that the hash function stays sound; nothing is 'quantum-proof'.",
  "The Leaf Vault contracts are beta and not audited: keep small amounts in them.",
];

interface Explanation {
  headline: string;
  meaning: string;
  options: string[];
}

function explain(status: Status, family: Family | undefined, addressType: string | undefined): Explanation {
  switch (status) {
    case "exposed": {
      const why =
        family === "solana"
          ? "A Solana address is its ed25519 public key, so it is visible from the moment the address exists."
          : family === "bitcoin"
            ? addressType === "p2tr" || addressType === "p2pk"
              ? "This Bitcoin address type carries its key in the output itself, so the key is visible as soon as it is funded."
              : "This Bitcoin address has spent before, which put its public key (or script) on-chain; coins still held there sit under it."
            : "The account has signed a transaction (or an EIP-7702 authorization) on at least one chain, which put its public key on-chain. One key signs on every EVM chain, so balances on all of them sit under that public key.";
      return {
        headline: "The public key is already on-chain.",
        meaning: why + " Today that changes nothing: the key cannot be derived with any existing computer. If large quantum computers arrive, keys that are already public are the first ones open to attack.",
        options: [
          "Nothing is urgent. If you want to reduce long-term exposure, move funds you plan to hold for years to an address whose public key has never been shown, and avoid sending from it.",
          "Or hold them in a wallet with no elliptic-curve key, such as a Leaf Vault (hash-based one-time keys; beta, not audited, small amounts only).",
          family === "bitcoin" ? "For Bitcoin, prefer key-hash address types (p2wpkh) over Taproot for long-term storage, and spend everything at once when you move." : "Keep using the address for day-to-day activity if you like; exposure only matters for what you leave under it long term.",
        ],
      };
    }
    case "hidden":
      return {
        headline: "Only a hash of the public key is visible.",
        meaning:
          "This address has never signed, so the chain shows a hash of its key, not the key. Hashes are not broken by Shor's algorithm. The key becomes visible the first time the address sends a transaction" +
          (family === "evm" ? " on any EVM chain, and then it is visible for all of them." : "."),
        options: [
          "This is the better state for long-term holdings: receive, but do not send, from an address you mean to keep hidden.",
          "When you do spend, move everything at once to a fresh hidden address (or a Leaf Vault) rather than leaving change behind.",
        ],
      };
    case "contract":
      return {
        headline: "A contract, not a key.",
        meaning: "This address is code. It has no private key of its own, so it is exactly as safe as whatever controls it: its owners, signers or admin keys, which usually are elliptic-curve keys.",
        options: ["Scan the addresses that control the contract (owners, multisig signers, upgrade admins) to see whether their keys are exposed."],
      };
    case "vault":
      return {
        headline: "A Leaf Vault.",
        meaning:
          "This is a Leaf Vault: a smart-contract wallet whose only signer is a tree of 4,096 WOTS+ one-time keys over keccak256. Those rest on the hash function alone, which keeps about 128 bits of security against the best known quantum attack (Grover). It still lives on a chain whose validators, bridges and gas-paying accounts use elliptic-curve keys.",
        options: [
          "Use vault_status to read its counters (next leaf, epoch, guardian, pending recovery).",
          "Each one-time key signs once, ever. Sign only through a ledger, from one machine.",
          "The contracts are beta and not audited: keep amounts small.",
        ],
      };
    case "empty":
      return {
        headline: "Nothing here.",
        meaning: "Nothing is held at this address on this chain and it never sent anything here, so there is nothing at risk.",
        options: ["Nothing to do. If the same key is exposed on another chain, anything sent here later would sit under that exposed key."],
      };
    case "unread":
    case "unknown":
      return {
        headline: "The chain did not answer.",
        meaning: "No verdict could be made because the RPC or API did not respond. This says nothing about the address either way.",
        options: ["Try again later, or have the operator configure their own endpoints (QK_RPC_<ID>)."],
      };
  }
}

export const explainExposure = defineTool({
  name: "explain_exposure",
  title: "Explain a quantum-exposure verdict",
  description:
    "Explain, in plain and honest words, what an exposure status from scan_address means and what someone could do " +
    "about it. Offline: no network call. Pass the status (and optionally the address family and Bitcoin address type).",
  input: z.strictObject({
    status: z.enum(STATUSES).describe("An exposure or per-chain status from scan_address"),
    family: z.enum(["evm", "solana", "bitcoin"]).optional().describe("The address family, for a more specific explanation"),
    addressType: z.enum(["p2pk", "p2pkh", "p2sh", "p2wpkh", "p2wsh", "p2tr"]).optional().describe("Bitcoin only: the address type"),
  }),
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  async run(args) {
    return { status: args.status, ...explain(args.status, args.family, args.addressType), background: BACKGROUND, caveats: CAVEATS };
  },
});

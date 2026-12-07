/**
 * Dated, sourced notes on where each chain stands on quantum computers: proposals, plans and what a holder can do
 * today. Facts only, each with a source and the date we last checked it. Plans and proposals are reported as plans
 * and proposals, never as done. Update `checked` whenever an entry is re-read.
 */

export type ReadinessStatus = "live" | "scheduled" | "proposal" | "plan" | "research";

export interface ReadinessItem {
  what: string;
  status: ReadinessStatus;
  /** Date of the event or publication (YYYY-MM-DD, or YYYY-MM). */
  date: string;
  sources: string[];
}

export interface ChainReadiness {
  id: string;
  name: string;
  /** One honest sentence on the state today. */
  today: string;
  /** What a holder can do now. */
  canDoNow: string[];
  items: ReadinessItem[];
  checked: string;
}

export const READINESS_VERSION = "2026-12-07";

export const READINESS: readonly ChainReadiness[] = [
  {
    id: "bitcoin",
    name: "Bitcoin",
    today:
      "No quantum-resistant output type or signature is active. Coins on addresses whose public key has never been revealed are the safer ones.",
    canDoNow: [
      "Keep coins on addresses that have never spent, and never reuse an address.",
      "Move coins away from P2PK, Taproot (P2TR) and reused addresses (bitcoin-quantum-tools can plan this, watch-only).",
    ],
    items: [
      { what: "BIP-360 (P2MR): an output type with no public key on-chain; merged into the BIPs repository as a Draft on 2026-02-11 (text 0.12.1 of 2026-07-24). No Bitcoin Core code merged.", status: "proposal", date: "2026-07-24", sources: ["https://github.com/bitcoin/bips/blob/master/bip-0360.mediawiki"] },
      { what: "BIP-361: phased sunset of legacy signatures (stop sends to vulnerable types, then freeze); described by its authors as a contingency plan; contested.", status: "proposal", date: "2026-04", sources: ["https://www.theblock.co/news/ecosystems/2026-04-15-bitcoin-researchers-propose-phased-sunset-of-legacy-signatures-to-address-quantum-risks-397556"] },
      { what: "SHRINCS / OP_CHECKSHRINCS: a hash-based signature opcode sketched by Blockstream; running on Liquid; draft BIP; security proof still to do when checked.", status: "proposal", date: "2026-05-12", sources: ["https://blog.blockstream.com/op_checkshrincs-a-hash-based-signature-opcode-for-post-quantum-bitcoin/"] },
    ],
    checked: "2026-12-07",
  },
  {
    id: "ethereum",
    name: "Ethereum and EVM chains",
    today:
      "Accounts are ECDSA keys; no protocol-level post-quantum signature is live. Smart-contract wallets can already verify hash-based signatures.",
    canDoNow: [
      "Use a contract wallet that checks hash-based signatures (for example a Leaf Vault, or an ERC-7579 account with a WOTS+ validator module).",
      "Avoid EIP-7702 delegation on keys you want to retire: it keeps the ECDSA key in control.",
    ],
    items: [
      { what: "Ethereum Foundation researchers chose Keccak-256 as the hash for the hash-based signature migration; internal target December 2029, timetable review in January 2027.", status: "plan", date: "2026-11-24", sources: ["https://thequantuminsider.com/2026/11/27/ethereum-shift-hash-based-signatures-post-quantum-security/"] },
      { what: "EIP-8141 (Frame Transactions, native account abstraction): reported as scheduled for the Hegotá upgrade (2027) after the 2026-08-27 core devs call; another source says only considered.", status: "proposal", date: "2026-08-27", sources: ["https://eips.ethereum.org/EIPS/eip-8141", "https://coinmarketcap.com/academy/article/ethereum-locks-eip-8141-into-2027-hegota-upgrade"] },
      { what: "EIP-8288: aggregation of signatures and STARKs in the mempool (draft).", status: "proposal", date: "2026-06-03", sources: ["https://eips.ethereum.org/EIPS/eip-8288"] },
    ],
    checked: "2026-12-07",
  },
  {
    id: "solana",
    name: "Solana",
    today:
      "Every account is an Ed25519 public key, so every address shows its key. A backup-key registry is planned, not live.",
    canDoNow: [
      "Opt-in Winternitz vault programs exist; check their audit status before use.",
      "Plan for registering a post-quantum backup key once the registry ships.",
    ],
    items: [
      { what: "Solana Foundation, 'Solana Is Going Post-Quantum': a native backup-key registry (Falcon-512 as the example) targeted for Q1 2027, post-quantum asset security on mainnet by about 2027-03-31, post-quantum consensus by end of 2027.", status: "plan", date: "2026-12-03", sources: ["https://solana.com/news/solana-is-going-post-quantum", "https://crypto.news/solana-post-quantum-asset-protection-march-2027/"] },
    ],
    checked: "2026-12-07",
  },
  {
    id: "starknet",
    name: "Starknet",
    today:
      "Accounts are contracts, so the signature scheme is the account's choice: hash-based and Falcon-512 accounts exist; most accounts still use STARK-curve keys.",
    canDoNow: [
      "Move to an account with a hash-based or Falcon-512 signer (for example a leaf account, which can upgrade an Argent or Braavos account in place).",
    ],
    items: [
      { what: "StarkWare roadmap: phase 1 replaces Pedersen with BLAKE2 and adds post-quantum consensus signatures; phase 2 a migration toolkit; phase 3 Ethereum-side dependencies.", status: "plan", date: "2026-06-30", sources: ["https://thequantuminsider.com/2026/06/30/starkware-releases-roadmap-to-make-starknet-quantum-safe/"] },
      { what: "StarkWare proposed a quantum-resistant settlement layer (hash-based signatures, withdrawal delay, guardian) to replace Ethereum as Starknet's settlement layer; STRK holders vote; target Q1 2027.", status: "proposal", date: "2026-12-03", sources: ["https://theblock.co/news/ecosystems/2026-12-03-starkware-pitches-quantum-resistant-vault-replace-ethereum-starknets-settlement-layer-449655"] },
    ],
    checked: "2026-12-07",
  },
];

export function readinessFor(id?: string): readonly ChainReadiness[] {
  if (!id) return READINESS;
  const k = id.trim().toLowerCase();
  const alias: Record<string, string> = { btc: "bitcoin", eth: "ethereum", evm: "ethereum", sol: "solana", strk: "starknet" };
  const want = alias[k] ?? k;
  return READINESS.filter((c) => c.id === want);
}

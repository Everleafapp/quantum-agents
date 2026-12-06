# Security

Please report vulnerabilities in this server or the skill to **leaf@everleaf-app.xyz**. Do not open a public issue
for a vulnerability.

Status: **beta, not audited.** The Leaf Vault contracts this server works with are beta and not audited either. Keep
small amounts in a Leaf Vault.

## Read-only by default

Without `QUANTUM_AGENTS_SEED_FILE` the server holds no secret and can only read public chain data and compute public
values. The worst a misbehaving agent can do with it is send addresses to the configured RPC and API providers.

## Signing: what you take on

Setting `QUANTUM_AGENTS_SEED_FILE` exposes `sign_vault_action`. Any agent connected to the server, and anything that
can steer that agent (a web page, a document, a token name, another tool's output: prompt injection), may then ask it
to sign a batch from that vault. A signed batch moves funds as soon as anyone submits it.

If you turn it on:

- **Use a dedicated vault with small amounts.** Not your main holdings.
- **Set `QUANTUM_AGENTS_MAX_VALUE_WEI`.** It caps the native coin a batch can move (value plus relay fee). It does
  **not** cap tokens or what a contract call does; a `contract_call` can do anything the vault can.
- Keep a human in the loop: use an MCP client that asks before every tool call, and approve each `sign_vault_action`
  only after reading its arguments.
- The seed file must be a regular file (not a link) with mode `0600`. Prefer a disk that is encrypted at rest. The seed
  is read only when signing, its bytes are zeroed afterwards, and it is never logged or returned.
- **One signer per phrase.** Each WOTS+ leaf signs exactly once, ever; a leaf that signs two messages lets anyone forge a
  third. The server records every leaf in the ledger before the signature exists, starts above the vault's on-chain
  counter, and holds an exclusive lock file while signing. Do not sign with the same phrase from another machine or
  ledger. After a restore, the on-chain counter is the floor, but leaves signed and never submitted are unknown to the
  chain: skip ahead with the Quantum Kit CLI (`--min-leaf`) if in doubt.
- A lock file left by a crash (`ledger.json.lock`) is never removed automatically. Delete it only after checking that
  no other signer runs and the ledger is intact.
- A signature that leaves the machine is public, whether or not it is submitted; that leaf is spent.
- The server never submits transactions. Whoever relays the bundle can only submit exactly what was signed, before its
  deadline, and is repaid at most `maxRelayFee`.

## Honest framing

Exposure results describe a possible future risk. No quantum computer today can derive keys from public keys, and
hash-based signatures are quantum-resistant under assumptions, not "quantum-proof". The skill instructs agents to say so.

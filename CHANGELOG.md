# Changelog

## 0.2.1 (2026-12-08)

Packaging only, no tool changes.

- `bin` is written as `dist/bin.js`. With `./dist/bin.js`, npm 11.11 dropped the `quantum-agents` command at publish
  time (seen with `npm publish --dry-run`), so `npx @everleaf/quantum-agents` would not have started the server.
- Quantum Kit pinned to 0.2.1 (commit 4aa70a2).
- `scripts/prepublish-check.mjs` runs before `npm publish` and refuses while a dependency is a git URL, while
  `server.json` and `package.json` disagree, or while a `bin` file is missing.
- `npm run pack:check` lists what would be published.

## 0.2.0 (2026-12-07)

- `check_destination`: the Quantum Kit 0.2.0 guard as a tool. Refuses Leaf Vault destinations on chains without the
  factory or program, contracts the factory did not make, addresses that have already sent, unreadable chains, and
  wrong Starknet accounts; warns for plain addresses. `offline` runs only the checks that need no network.
- `quantum_readiness`: dated, sourced notes per chain (Bitcoin, Ethereum/EVM, Solana, Starknet) in
  `src/readiness.ts`, with a status word for each item.
- The skill tells agents to run `check_destination` before any move and to quote dates from `quantum_readiness`.
- Packaging: publishable `package.json` (`mcpName`, `publishConfig`), `server.json` for the official MCP Registry.
  Not published.
- Quantum Kit pinned to commit `54d7d88` (0.2.0, the guard).

## 0.1.x

- `starknet_exposure_check`: a Starknet address's deployment, signer kind (STARK-curve key, Ethereum-address owner,
  GUID signer, leaf account), exposure, STRK and ETH balances, and the in-place upgrade path when exposed.
- `leaf_account_info`: a Starknet leaf account's tree, leaves left, guardian, delay, STRK limit and newest queued
  batches, with warnings for low leaves and queued batches.
- `scan_address` reads Starknet addresses (0x + 41 to 64 hex digits); `QK_RPC_STARKNET` overrides the endpoints.
- Quantum Kit pinned to commit `4b7bfbb` (Starknet exposure and signer).
- The skill covers both new tools and Starknet's exposure rules.

## 0.1.0 (2026-12-06)

First release. Beta, not audited.

- MCP server over stdio (`quantum-agents`), built on `@modelcontextprotocol/sdk` 1.32.1 and the Everleaf Quantum Kit
  0.1.0 (pinned to commit `7243f45`).
- Read-only tools: `scan_address` (EVM on 13 chains, Solana, Bitcoin), `explain_exposure`, `vault_address`,
  `vault_status`, `prepare_vault_action` (unsigned batch and digest for the vault's next leaf).
- `sign_vault_action`, off unless `QUANTUM_AGENTS_SEED_FILE` is set: operator seed file only (mode 0600, no links),
  ownership check against the chain, optional native-value limit, write-ahead `FileLedger`, lock file, no leaf reuse,
  no submission.
- Strict tool inputs: unknown arguments are refused.
- `skills/quantum-check/SKILL.md` for agents, with honest framing of quantum risk.
- Examples: a generic MCP client config and a minimal stdio client script.
- Offline tests with mocked RPC, including the Quantum Kit's reference vault vectors.

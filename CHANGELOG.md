# Changelog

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

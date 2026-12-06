import { explainExposure } from "./explain-exposure.js";
import { scanAddress } from "./scan-address.js";
import { vaultAddress } from "./vault-address.js";
import { vaultStatus } from "./vault-status.js";
import type { ToolDef } from "./types.js";

/** Always on: these read public data and hold no secret. */
export const readOnlyTools: readonly ToolDef[] = [scanAddress, explainExposure, vaultAddress, vaultStatus] as unknown as ToolDef[];

/** Only when the operator sets QUANTUM_AGENTS_SEED_FILE. */
export const signingTools: readonly ToolDef[] = [];

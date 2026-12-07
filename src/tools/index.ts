import { explainExposure } from "./explain-exposure.js";
import { prepareVaultAction } from "./prepare-vault-action.js";
import { signVaultAction } from "./sign-vault-action.js";
import { scanAddress } from "./scan-address.js";
import { vaultAddress } from "./vault-address.js";
import { vaultStatus } from "./vault-status.js";
import { leafAccountInfo, starknetExposureCheck } from "./starknet.js";
import { checkDestination } from "./check-destination.js";
import { quantumReadiness } from "./quantum-readiness.js";
import type { ToolDef } from "./types.js";

/** Always on: these read public data and hold no secret. */
export const readOnlyTools: readonly ToolDef[] = [scanAddress, explainExposure, vaultAddress, vaultStatus, prepareVaultAction, starknetExposureCheck, leafAccountInfo, checkDestination, quantumReadiness] as unknown as ToolDef[];

/** Only when the operator sets QUANTUM_AGENTS_SEED_FILE. */
export const signingTools: readonly ToolDef[] = [signVaultAction as unknown as ToolDef];

/**
 * A ToolError is a refusal or a bad argument: its message goes back to the agent as is. Anything else that throws is
 * reported as an internal error with its message only (never a stack, never arguments).
 */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolError";
  }
}

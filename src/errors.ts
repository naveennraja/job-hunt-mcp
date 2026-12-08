/**
 * An error whose message is safe to show the user as-is (R7).
 * Tool handlers catch it and return it as an MCP tool error (isError: true).
 */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserError";
  }
}

export type ToolResult = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

export function toolText(text: string): ToolResult {
  return { content: [{ type: "text", text }] };
}

export function toolError(message: string): ToolResult {
  return { content: [{ type: "text", text: message }], isError: true };
}

/** Run a tool body; turn UserError (and anything unexpected) into a plain-English tool error. */
export async function runTool(body: () => Promise<ToolResult> | ToolResult): Promise<ToolResult> {
  try {
    return await body();
  } catch (err) {
    if (err instanceof UserError) return toolError(err.message);
    return toolError("Something went wrong while handling that request. Please try again.");
  }
}

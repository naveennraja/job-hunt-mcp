import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  LIST_APPLICATIONS,
  listApplicationsInput,
  listApplicationsHandler,
} from "./tools/list-applications.js";

export type ServerOptions = {
  /** Path to the applications JSON file. Defaults to the real file, else the sample (P1). */
  dataPath?: string;
};

export function createServer(options: ServerOptions = {}): McpServer {
  const server = new McpServer({ name: "job-hunt-mcp", version: "0.1.0" });

  server.registerTool(
    LIST_APPLICATIONS,
    {
      title: "List applications",
      description:
        "List job applications, newest updated first. Optionally filter by status and/or company (substring, case-insensitive).",
      inputSchema: listApplicationsInput,
      annotations: { readOnlyHint: true },
    },
    listApplicationsHandler(options.dataPath),
  );

  return server;
}

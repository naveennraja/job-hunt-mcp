import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  LIST_APPLICATIONS,
  listApplicationsInput,
  listApplicationsHandler,
} from "./tools/list-applications.js";
import {
  GET_APPLICATION,
  getApplicationInput,
  getApplicationHandler,
} from "./tools/get-application.js";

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

  server.registerTool(
    GET_APPLICATION,
    {
      title: "Get application",
      description:
        "Get one job application by its id (case-insensitive). Returns a clear error if no application has that id.",
      inputSchema: getApplicationInput,
      annotations: { readOnlyHint: true },
    },
    getApplicationHandler(options.dataPath),
  );

  return server;
}

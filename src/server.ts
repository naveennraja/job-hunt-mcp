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
import { DUE_FOLLOWUPS, dueFollowupsInput, dueFollowupsHandler } from "./tools/due-followups.js";
import { CHECK_DUPLICATE, checkDuplicateInput, checkDuplicateHandler } from "./tools/check-duplicate.js";
import { ADD_APPLICATION, addApplicationInput, addApplicationHandler } from "./tools/add-application.js";
import {
  UPDATE_APPLICATION,
  updateApplicationInput,
  updateApplicationHandler,
} from "./tools/update-application.js";

export type ServerOptions = {
  /** Path to the applications JSON file. Defaults to the real file, else the sample (P1). */
  dataPath?: string;
  /** Today's date as YYYY-MM-DD. Defaults to today in Europe/Dublin (R9); tests inject a fixed date. */
  today?: () => string;
  /** Current time, used for the automatic `updated` timestamp. Tests inject a fixed time. */
  now?: () => Date;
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

  server.registerTool(
    DUE_FOLLOWUPS,
    {
      title: "Due follow-ups",
      description:
        "List active applications (To apply, Applied, Interviewing, Submitted) whose follow-up date is on or before the given date (default: today, Europe/Dublin), oldest first.",
      inputSchema: dueFollowupsInput,
      annotations: { readOnlyHint: true },
    },
    dueFollowupsHandler({ dataPath: options.dataPath, today: options.today }),
  );

  server.registerTool(
    CHECK_DUPLICATE,
    {
      title: "Check duplicate",
      description:
        "Use BEFORE applying: find past applications (any status) at a matching company, each with status, applied date and source (where applied). If role is given, matches sharing role words are flagged likelyDuplicate and listed first.",
      inputSchema: checkDuplicateInput,
      annotations: { readOnlyHint: true },
    },
    checkDuplicateHandler(options.dataPath),
  );

  server.registerTool(
    ADD_APPLICATION,
    {
      title: "Add application",
      description:
        "Add a new job application. The id is generated as company-role. If a similar application already exists it refuses and explains what to ask the user; then call again with jobId or differentPosting. Status Applied or Submitted needs source (where the user applied).",
      inputSchema: addApplicationInput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    addApplicationHandler({ dataPath: options.dataPath, now: options.now }),
  );

  server.registerTool(
    UPDATE_APPLICATION,
    {
      title: "Update application",
      description:
        "Change fields of an existing application by id (case-insensitive). Only the fields given are changed; updated is set automatically. Unknown id is an error. Changing status to Applied or Submitted needs a source if the record has none.",
      inputSchema: updateApplicationInput,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    updateApplicationHandler({ dataPath: options.dataPath, now: options.now }),
  );

  return server;
}

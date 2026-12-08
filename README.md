# job-hunt-mcp

A small local MCP server that lets Claude read and update my job-hunt tracker, so I stop sending duplicate applications and never miss a follow-up.

> Work in progress (v0.1). See [SPEC.md](SPEC.md) for the full tool list.

## Setup

1. `nvm use` — switches to Node 20 (from `.nvmrc`)
2. `npm install`
3. `npm run build`
4. Add the server to your Claude Desktop config (`claude_desktop_config.json`), then restart Claude Desktop:

   ```json
   {
     "mcpServers": {
       "job-hunt": {
         "command": "node",
         "args": ["/absolute/path/to/job-hunt-mcp/dist/index.js"]
       }
     }
   }
   ```

The server reads `data/applications.json` if it exists (git-ignored), otherwise `data/sample-applications.json`.

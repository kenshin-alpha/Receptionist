# MCP server

Exposes the four booking tools (`check_availability`, `book_appointment`,
`reschedule_appointment`, `cancel_appointment`) over the Model Context
Protocol so any MCP-compatible client (Claude Desktop, IDEs, other LLMs)
can use them. The existing Groq tool-calling path (`src/agent/`) is
unchanged — both paths import the same JSON Schemas from
`src/agent/tool-schemas.ts`.

## Scope

**One clinic per MCP server process.** The clinic is resolved once at
startup from `MCP_CLINIC_SLUG` and stamped into every tool call. No tool
takes `clinic_id` as a parameter — that would let an MCP caller escape
their tenant. If the slug is missing or unknown, the server fails fast at
startup, not per call.

## Run locally

Requires the same `.env` the NestJS app uses (DB creds, `SESSION_SECRET`,
etc.) plus `MCP_CLINIC_SLUG`:

```bash
cd backend
MCP_CLINIC_SLUG=grafton-dental npm run mcp:serve
```

The server speaks MCP on stdio — stdout is the protocol, status messages
go to stderr. Logs look like:

```
[mcp] Scoped to clinic "Grafton Dental" (slug=grafton-dental, id=…)
[mcp] MCP server ready on stdio
```

## Claude Desktop

Add this to `~/Library/Application Support/Claude/claude_desktop_config.json`
on macOS (or `%APPDATA%\Claude\claude_desktop_config.json` on Windows):

```json
{
  "mcpServers": {
    "receptionist": {
      "command": "npm",
      "args": ["run", "mcp:serve"],
      "cwd": "/absolute/path/to/Receptionist/backend",
      "env": {
        "MCP_CLINIC_SLUG": "grafton-dental"
      }
    }
  }
}
```

Restart Claude Desktop. The four tools appear under the tools panel.

## Why not HTTP?

MCP's stdio transport is the lowest-friction way to plug local tools
into Claude Desktop and IDE clients. For remote/multi-tenant use a
different transport and a proper auth layer would be required — out of
scope here.

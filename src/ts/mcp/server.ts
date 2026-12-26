/**
 * The MCP server factory (SPEC §7).
 *
 * **This is the only module in the package that imports the MCP SDK.** The
 * peer is optional: `src/ts/index.ts` never reaches this file, so importing
 * `biblioteca-de-tanna-toh` (the data library) works with no MCP packages installed. The MCP
 * surface is reachable only through `biblioteca-de-tanna-toh/mcp` and the `tanna-toh-mcp`
 * binary.
 *
 * Registration is a thin loop over {@link TOOL_DEFINITIONS}: the descriptions
 * and JSON Schemas live in the SDK-free tool layer, and every handler is the
 * same `callTool(name, args)` dispatcher the Etapa 6 evaluation harness uses.
 * No SQL, no ranking and no filtering happen here — that is `Knowledge.*`.
 *
 * Every tool is read-only and idempotent: the base is a generated artifact and
 * the server never writes to it. The `annotations` block lets a host
 * auto-approve calls.
 */

import { McpServer, fromJsonSchema } from "@modelcontextprotocol/server"
import type { CallToolResult } from "@modelcontextprotocol/server"
import { callTool, TOOL_DEFINITIONS } from "./tools/index.js"
import { AVISO_LEGAL } from "../aviso-legal.js"

/** Server name advertised in the `initialize` handshake. */
export const SERVER_NAME = "biblioteca-de-tanna-toh"

/**
 * Annotations shared by all four tools: they read a local, bundled database.
 * `openWorldHint: false` tells the host no network or external service is used.
 */
const READ_ONLY_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const

/**
 * Creates an `McpServer` with the four tools registered and **not** connected
 * to a transport.
 *
 * Callers own the transport: the CLI wires `serveStdio`, tests use
 * `InMemoryTransport`, and an embedded host can use any transport the SDK
 * supports.
 *
 * @param options - Optional server metadata override (name/version).
 * @returns A configured, unconnected `McpServer`.
 *
 * @example
 * ```ts
 * import { createMcpServer } from "biblioteca-de-tanna-toh/mcp"
 *
 * const server = createMcpServer()
 * await server.connect(transport)
 * ```
 */
export function createMcpServer(options?: {
  name?: string
  version?: string
}): McpServer {
  const server = new McpServer(
    {
      name: options?.name ?? SERVER_NAME,
      version: options?.version ?? "0.0.0",
    },
    // Metadado do servidor (resposta de `initialize`), não do payload das tools.
    { instructions: AVISO_LEGAL }
  )

  for (const tool of TOOL_DEFINITIONS) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: fromJsonSchema(tool.inputSchema),
        annotations: READ_ONLY_ANNOTATIONS,
      },
      async (args: unknown) => (await callTool(tool.name, args)) as CallToolResult
    )
  }

  return server
}

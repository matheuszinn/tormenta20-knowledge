/**
 * @packageDocumentation
 *
 * MCP server for the Tormenta20 knowledge base (SPEC §7).
 *
 * Entry point of the `biblioteca-de-tanna-toh/mcp` subpath. It requires the **optional peer**
 * `@modelcontextprotocol/server`; the data library (`biblioteca-de-tanna-toh`) does not.
 *
 * @example
 * ```ts
 * import { createMcpServer } from "biblioteca-de-tanna-toh/mcp"
 * import { serveStdio } from "@modelcontextprotocol/server/stdio"
 *
 * serveStdio(() => createMcpServer())
 * ```
 *
 * For the SDK-free tool contract (argument validation + JSON envelopes), import
 * `biblioteca-de-tanna-toh/mcp/tools` — no MCP packages needed.
 */

export { createMcpServer, SERVER_NAME } from "./server.js"

export {
  callTool,
  TOOL_DEFINITIONS,
  TOOL_NAMES,
  toolDefinition,
  COMPACT_DESCRIPTION_MAX,
  COMPACT_EFFECT_EVIDENCE_MAX,
  COMPACT_INDEX_MAX,
  COMPACT_SOURCES_MAX,
  VERBOSE_EFFECT_EVIDENCE_MAX,
  VERBOSE_INDEX_MAX,
  USABLE_ENTITY_TYPES,
  RULE_ENTITY_TYPES,
  EFFECT_OPERATIONS,
} from "./tools/index.js"

export type {
  ToolResult,
  ToolName,
  ToolDefinition,
  JsonSchemaObject,
} from "./tools/index.js"

export type { SearchKnowledgeArgs, SearchKnowledgePayload } from "./tools/search-knowledge.js"
export type { GetEntityArgs, GetEntityPayload } from "./tools/get-entity.js"
export type { SearchEffectsArgs, SearchEffectsPayload } from "./tools/search-effects.js"
export type { SearchRulesArgs, SearchRulesPayload } from "./tools/search-rules.js"

export type {
  CompactSource,
  SearchResultPayload,
  RuleResultPayload,
  EffectResultPayload,
  CompactIndexTerm,
  CompactEffectEvidence,
  SearchEnvelope,
  RuleSearchEnvelope,
} from "./format.js"

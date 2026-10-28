/**
 * `search_knowledge` — general entity search (SPEC §7).
 *
 * The handler validates its arguments, calls exactly one `Knowledge.*`
 * function and shapes the response. No SQL, no ranking, no filtering: the
 * engine owns every decision (SPEC §7 / §13 "o mesmo núcleo é utilizado pela
 * biblioteca e pelo MCP").
 *
 * This module must not import `@modelcontextprotocol/*`.
 */

import { searchKnowledge } from "../../knowledge/index.js"
import type { EntityType } from "../../knowledge/index.js"
import {
  searchEnvelope,
  shapeSearchResult,
  type SearchEnvelope,
  type SearchResultPayload,
  type ToolResult,
} from "../format.js"
import {
  asArgumentRecord,
  optionalBookIds,
  optionalBoolean,
  optionalEntityTypes,
  optionalLimit,
  requireQuery,
} from "../validate.js"

/** Arguments accepted by {@link handleSearchKnowledge}. */
export interface SearchKnowledgeArgs {
  query: string
  types?: EntityType[]
  limit?: number
  bookIds?: string[]
  includeIndex?: boolean
  verbose?: boolean
}

/** Payload of a successful `search_knowledge` call. */
export type SearchKnowledgePayload = SearchEnvelope<SearchResultPayload>

/** Parses and validates the raw tool arguments. */
export function parseSearchKnowledgeArgs(args: unknown): SearchKnowledgeArgs {
  const record = asArgumentRecord(args)
  const parsed: SearchKnowledgeArgs = {
    query: requireQuery(record["query"]),
  }
  const types = optionalEntityTypes(record["types"])
  if (types) parsed.types = types
  const limit = optionalLimit(record["limit"])
  if (limit !== undefined) parsed.limit = limit
  const bookIds = optionalBookIds(record["bookIds"])
  if (bookIds) parsed.bookIds = bookIds
  const includeIndex = optionalBoolean(record["includeIndex"], "includeIndex")
  if (includeIndex !== undefined) parsed.includeIndex = includeIndex
  const verbose = optionalBoolean(record["verbose"], "verbose")
  if (verbose !== undefined) parsed.verbose = verbose
  return parsed
}

/** Runs the query and shapes the compact/verbose envelope. */
export function runSearchKnowledge(args: SearchKnowledgeArgs): SearchKnowledgePayload {
  const response = searchKnowledge(args)
  return searchEnvelope(
    response.query,
    response.total ?? response.results.length,
    response.results.map((result) => shapeSearchResult(result, args.verbose === true))
  )
}

/** Tool entry point: never throws — `callTool` handles the error envelope. */
export function handleSearchKnowledge(args: unknown): ToolResult {
  const parsed = parseSearchKnowledgeArgs(args)
  const payload = runSearchKnowledge(parsed)
  return { content: [{ type: "text", text: JSON.stringify(payload) }] }
}

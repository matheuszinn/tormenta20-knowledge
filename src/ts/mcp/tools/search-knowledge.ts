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
  optionalOffset,
  InvalidInputError,
  optionalEnum,
  optionalNumber,
  requireQuery,
} from "../validate.js"
import { CREATURE_MOVEMENTS, CREATURE_TYPES } from "../../knowledge/creature.js"

/** Arguments accepted by {@link handleSearchKnowledge}. */
export interface SearchKnowledgeArgs {
  query: string
  types?: EntityType[]
  limit?: number
  offset?: number
  bookIds?: string[]
  includeIndex?: boolean
  verbose?: boolean
  ndMin?: number
  ndMax?: number
  creatureType?: string
  movement?: string
}

/** Payload of a successful `search_knowledge` call. */
export type SearchKnowledgePayload = SearchEnvelope<SearchResultPayload>

/** Parses and validates the raw tool arguments. */
export function parseSearchKnowledgeArgs(args: unknown): SearchKnowledgeArgs {
  const record = asArgumentRecord(args)
  const ndMin = optionalNumber(record["ndMin"], "ndMin")
  const ndMax = optionalNumber(record["ndMax"], "ndMax")
  const creatureType = optionalEnum(record["creatureType"], "creatureType", CREATURE_TYPES)
  const movement = optionalEnum(record["movement"], "movement", CREATURE_MOVEMENTS)
  for (const [field, value] of [["ndMin", ndMin], ["ndMax", ndMax]] as const) {
    if (value !== undefined && value < 0) {
      throw new InvalidInputError(`"${field}" precisa ser maior ou igual a zero.`)
    }
  }
  if (ndMin !== undefined && ndMax !== undefined && ndMin > ndMax) {
    throw new InvalidInputError('"ndMin" não pode ser maior que "ndMax".')
  }
  const hasCreatureFilter =
    ndMin !== undefined || ndMax !== undefined || creatureType !== undefined || movement !== undefined
  // Com filtro de criatura, a busca sem texto lista as fichas que passam no filtro.
  const rawQuery = record["query"]
  const query =
    hasCreatureFilter && (rawQuery === undefined || rawQuery === null || (typeof rawQuery === "string" && rawQuery.trim() === ""))
      ? ""
      : requireQuery(rawQuery)
  const parsed: SearchKnowledgeArgs = { query }
  if (ndMin !== undefined) parsed.ndMin = ndMin
  if (ndMax !== undefined) parsed.ndMax = ndMax
  if (creatureType !== undefined) parsed.creatureType = creatureType
  if (movement !== undefined) parsed.movement = movement
  const types = optionalEntityTypes(record["types"])
  if (types) parsed.types = types
  const limit = optionalLimit(record["limit"])
  if (limit !== undefined) parsed.limit = limit
  const offset = optionalOffset(record["offset"])
  if (offset !== undefined) parsed.offset = offset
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

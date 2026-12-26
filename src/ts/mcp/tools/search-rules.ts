/**
 * `search_rules` — rules, reference tables and skills, plus the remissive index
 * (SPEC §6.3 / §7).
 *
 * Every result carries `matchKind`:
 * - `"content"` — the entity's own text matched;
 * - `"index"` — only the remissive index matched: a **localization hint**, not
 *   a confirmation that the rule says anything about the query.
 *
 * `indexOccurrences` lists every query-matching index entry (orphans included)
 * and always reports whether it was truncated.
 *
 * This module must not import `@modelcontextprotocol/*`.
 */

import { searchRules } from "../../knowledge/index.js"
import type { RuleEntityType } from "../../knowledge/index.js"
import {
  COMPACT_INDEX_MAX,
  searchEnvelope,
  shapeIndexTerm,
  shapeRuleResult,
  VERBOSE_INDEX_MAX,
  type RuleResultPayload,
  type RuleSearchEnvelope,
  type ToolResult,
} from "../format.js"
import {
  asArgumentRecord,
  optionalBookIds,
  optionalBoolean,
  optionalLimit,
  optionalOffset,
  optionalRuleTypes,
  requireQuery,
} from "../validate.js"

/** Arguments accepted by {@link handleSearchRules}. */
export interface SearchRulesArgs {
  query: string
  types?: RuleEntityType[]
  limit?: number
  offset?: number
  bookIds?: string[]
  includeIndex?: boolean
  verbose?: boolean
}

/** Payload of a successful `search_rules` call. */
export type SearchRulesPayload = RuleSearchEnvelope<RuleResultPayload>

/** Parses and validates the raw tool arguments. */
export function parseSearchRulesArgs(args: unknown): SearchRulesArgs {
  const record = asArgumentRecord(args)
  const parsed: SearchRulesArgs = {
    query: requireQuery(record["query"]),
  }
  const types = optionalRuleTypes(record["types"])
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
export function runSearchRules(args: SearchRulesArgs): SearchRulesPayload {
  const verbose = args.verbose === true
  const response = searchRules(args)
  const cap = verbose ? VERBOSE_INDEX_MAX : COMPACT_INDEX_MAX
  const occurrences = response.indexOccurrences
  const visibleOccurrences = occurrences.slice(0, cap).map((term) => shapeIndexTerm(term, verbose))

  return {
    ...searchEnvelope(
      response.query,
      response.total,
      response.results.map((result) => shapeRuleResult(result, verbose))
    ),
    indexOccurrences: visibleOccurrences,
    // Either the library's own 50-entry cap or this envelope's cap cut the list.
    indexOccurrencesTruncated:
      response.indexOccurrencesTruncated || visibleOccurrences.length < occurrences.length,
  }
}

/** Tool entry point: never throws — `callTool` handles the error envelope. */
export function handleSearchRules(args: unknown): ToolResult {
  const payload = runSearchRules(parseSearchRulesArgs(args))
  return { content: [{ type: "text", text: JSON.stringify(payload) }] }
}

/**
 * `search_effects` — which entities grant or modify X (SPEC §5.4 / §7).
 *
 * The handler keeps the engine's epistemic distinction intact: every returned
 * evidence item carries `classification` (`structured` / `text_match` /
 * `unclassified`), and `value` only exists when the number is extractable from
 * a data field. The handler never promotes a prose match to a proven modifier.
 *
 * This module must not import `@modelcontextprotocol/*`.
 */

import { searchEffects } from "../../knowledge/index.js"
import type { CharacterProfile, EffectSearchResponse, EntityType } from "../../knowledge/index.js"
import {
  searchEnvelope,
  shapeEffectResult,
  type EffectResultPayload,
  type SearchEnvelope,
  type ToolResult,
} from "../format.js"
import {
  asArgumentRecord,
  EFFECT_OPERATIONS,
  InvalidInputError,
  optionalBookIds,
  optionalBoolean,
  optionalCharacter,
  optionalEntityTypes,
  optionalEnum,
  optionalLimit,
  optionalOffset,
  optionalNumber,
  optionalText,
} from "../validate.js"

/** Arguments accepted by {@link handleSearchEffects}. */
export interface SearchEffectsArgs {
  target?: string
  operation?: "bonus" | "penalty" | "any"
  entityTypes?: EntityType[]
  classId?: string
  originId?: string
  minValue?: number
  maxValue?: number
  limit?: number
  offset?: number
  bookIds?: string[]
  verbose?: boolean
  character?: CharacterProfile
}

/** Payload of a successful `search_effects` call. */
export type SearchEffectsPayload = SearchEnvelope<EffectResultPayload> &
  Pick<EffectSearchResponse, "keyAttribute">

/** Parses and validates the raw tool arguments. */
export function parseSearchEffectsArgs(args: unknown): SearchEffectsArgs {
  const record = asArgumentRecord(args)
  const parsed: SearchEffectsArgs = {}

  const target = optionalText(record["target"], "target")
  if (target !== undefined) parsed.target = target
  const operation = optionalEnum(record["operation"], "operation", EFFECT_OPERATIONS)
  if (operation !== undefined) parsed.operation = operation
  const entityTypes = optionalEntityTypes(record["entityTypes"], "entityTypes")
  if (entityTypes) parsed.entityTypes = entityTypes
  const classId = optionalText(record["classId"], "classId")
  if (classId !== undefined) parsed.classId = classId
  const originId = optionalText(record["originId"], "originId")
  if (originId !== undefined) parsed.originId = originId
  const minValue = optionalNumber(record["minValue"], "minValue")
  if (minValue !== undefined) parsed.minValue = minValue
  const maxValue = optionalNumber(record["maxValue"], "maxValue")
  if (maxValue !== undefined) parsed.maxValue = maxValue
  if (minValue !== undefined && maxValue !== undefined && minValue > maxValue) {
    throw new InvalidInputError(
      '"minValue" não pode ser maior que "maxValue".',
      "Inverta os limites ou informe apenas um deles."
    )
  }
  const limit = optionalLimit(record["limit"])
  if (limit !== undefined) parsed.limit = limit
  const offset = optionalOffset(record["offset"])
  if (offset !== undefined) parsed.offset = offset
  const bookIds = optionalBookIds(record["bookIds"])
  if (bookIds) parsed.bookIds = bookIds
  const verbose = optionalBoolean(record["verbose"], "verbose")
  if (verbose !== undefined) parsed.verbose = verbose
  const character = optionalCharacter(record["character"])
  if (character) parsed.character = character

  return parsed
}

/** Runs the query and shapes the compact/verbose envelope. */
export function runSearchEffects(args: SearchEffectsArgs): SearchEffectsPayload {
  const response = search(args)
  const envelope = searchEnvelope(
    response.query,
    response.total,
    response.results.map((result) => shapeEffectResult(result, args.verbose === true))
  )
  return response.keyAttribute ? { ...envelope, keyAttribute: response.keyAttribute } : envelope
}

/** `searchEffects`, with an unknown `character` id reported as invalid input. */
function search(args: SearchEffectsArgs): EffectSearchResponse {
  try {
    return searchEffects(args)
  } catch (error) {
    if (error instanceof RangeError && error.message.startsWith("character.")) {
      throw new InvalidInputError(error.message, "Use os ids da base, como os devolvidos por search_knowledge, e níveis coerentes entre si.")
    }
    throw error
  }
}

/** Tool entry point: never throws — `callTool` handles the error envelope. */
export function handleSearchEffects(args: unknown): ToolResult {
  const payload = runSearchEffects(parseSearchEffectsArgs(args))
  return { content: [{ type: "text", text: JSON.stringify(payload) }] }
}

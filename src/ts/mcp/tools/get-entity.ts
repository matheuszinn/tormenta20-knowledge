/**
 * `get_entity` — deterministic lookup by stable id (SPEC §7).
 *
 * Always returns the **full** entity (amendment 4 §2): no `verbose` flag, no
 * truncation. It is the "pay for detail only for the entity that matters" step
 * after a compact search, so a truncated description would defeat its purpose.
 *
 * A miss is data, not an error: `{ found: false, note }` with `isError` unset.
 *
 * This module must not import `@modelcontextprotocol/*`.
 */

import { getEntity } from "../../knowledge/index.js"
import type { EntityType } from "../../knowledge/index.js"
import {
  entityNotFoundNote,
  shapeSearchResult,
  type SearchResultPayload,
  type ToolResult,
} from "../format.js"
import { asArgumentRecord, optionalEnum, requireId, USABLE_ENTITY_TYPES } from "../validate.js"

/** Arguments accepted by {@link handleGetEntity}. */
export interface GetEntityArgs {
  id: string
  type?: EntityType
}

/** Payload of a `get_entity` call: either a hit or an explicit miss. */
export type GetEntityPayload =
  | { found: true; entity: SearchResultPayload }
  | { found: false; note: string }

/** Parses and validates the raw tool arguments. */
export function parseGetEntityArgs(args: unknown): GetEntityArgs {
  const record = asArgumentRecord(args)
  const parsed: GetEntityArgs = {
    id: requireId(record["id"]),
  }
  const type = optionalEnum(record["type"], "type", USABLE_ENTITY_TYPES)
  if (type !== undefined) parsed.type = type
  return parsed
}

/** Looks the entity up and shapes the hit/miss payload. */
export function runGetEntity(args: GetEntityArgs): GetEntityPayload {
  const entity = getEntity(
    args.type === undefined ? { id: args.id } : { id: args.id, type: args.type }
  )
  if (entity === null) return { found: false, note: entityNotFoundNote(args.id) }
  // `verbose: true` = no caps: full description and every source, with bookName.
  return { found: true, entity: shapeSearchResult(entity, true) }
}

/** Tool entry point: never throws — `callTool` handles the error envelope. */
export function handleGetEntity(args: unknown): ToolResult {
  const payload = runGetEntity(parseGetEntityArgs(args))
  return { content: [{ type: "text", text: JSON.stringify(payload) }] }
}

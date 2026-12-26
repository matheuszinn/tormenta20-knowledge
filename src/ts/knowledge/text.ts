/**
 * Text extraction for the Knowledge Engine search channels.
 *
 * Extracted from `search.ts` (Etapa 3) so `searchKnowledge` and `searchRules`
 * classify matches through exactly the same code. The channel classification
 * is fixed by SPEC §5.1:
 *
 * - `name` — `model.name`;
 * - `description` — `model.description`;
 * - `structured` — scalar/list columns that describe the entity (type,
 *   category, school, skill lists, …) from {@link STRUCTURED_KEYS};
 * - `effect` — JSON mechanical blobs (`effects`, `efeito`, `properties`,
 *   `data`, `headers`, `rows`, …) from {@link EFFECT_KEYS};
 * - `index` — the remissive index (handled by the search entry points).
 */

import { normalize } from "./normalize.js"
import type { MatchChannel } from "./types.js"

/**
 * Structured scalar/list fields used by the `structured` channel: type,
 * category, school, skill lists and similar columns that describe the entity
 * rather than its prose.
 */
export const STRUCTURED_KEYS: ReadonlySet<string> = new Set([
  "type",
  "category",
  "categoria",
  "school",
  "subtype",
  "circle",
  "condition_type",
  "atributo",
  "energy",
  "size",
  "vision",
  "damage_type",
  "execution",
  "range",
  "duration",
  "trained_only",
  "armor_penalty",
  "resistance_skill",
  "escudo_only",
  "conta_como_dois",
  "escalates_to",
  "skills",
  "proficiencies",
  "applicable_to",
  "longevidade",
  // ameacas
  "tipo",
  "subtipo",
  "tamanho",
  "grupo",
  "visao",
  // demais tabelas vindas do upstream
  "base_weapon",
  "base_item",
  "base_class_id",
  "classificacao",
  "comodo_alvo",
  "marca_nome",
  "devotos",
])

/**
 * Structured mechanical fields used by the `effect` channel. These are JSON
 * blobs exposed by the model getters (`effects`, `efeito`, `benefits`, `data`,
 * `headers`, `rows`, …).
 */
export const EFFECT_KEYS: ReadonlySet<string> = new Set([
  "effects",
  "efeito",
  "properties",
  "enhancements",
  "benefits",
  "uses",
  "abilities",
  "powers",
  "prerequisites",
  "costs",
  "items",
  "deities",
  "data",
  "headers",
  "rows",
  "spellcasting",
  "progression",
  "attribute_bonuses",
  "skill_bonuses",
  "racial_abilities",
  "available_chosen_abilities",
  "beliefs_objectives",
  "granted_powers",
  "devotees",
  "obligations_restrictions",
  "holy_symbol",
  "title",
  "preferred_weapon",
  "target",
  "resistance",
  "extra_costs",
  // ameacas
  "ataques",
  "poderes_especiais",
  "imunidades",
  "resistencias",
  "vulnerabilidades",
  "pericias",
  "equipamento",
  "tesouro",
  // distincoes / classes_variantes / construcoes_dominio
  "admissao",
  "marca_descricao",
  "diffs",
  "prerequisito",
])

/** Order used when emitting `matchedBy` (stable and documented). */
export const CHANNEL_ORDER: readonly MatchChannel[] = [
  "name",
  "description",
  "effect",
  "structured",
  "index",
]

/** Normalized texts each model exposes to the search channels. */
export interface ModelTexts {
  name: string
  description: string
  structured: string
  effects: string
}

/**
 * Minimum shape a model must expose to have its text extracted.
 *
 * `description` is optional because some models expose no such getter and
 * nullable descriptions exist.
 */
export interface TextSourceModel {
  readonly name: string
  readonly description?: string | null
  toH(): Record<string, unknown>
}

/**
 * Flattens any JSON-ish value into a list of strings.
 *
 * @param value - Value to flatten.
 * @param out - Accumulator.
 * @param collectObjectKeys - When `true`, object keys are pushed as well as
 *   values. Effect blobs encode meaning in their keys (e.g.
 *   `{ "bonus_intimidacao": 1 }`), so `effect` extraction enables this;
 *   description/structured extraction does not need it.
 */
export function collectText(value: unknown, out: string[], collectObjectKeys = false): void {
  if (value === null || value === undefined) return
  if (typeof value === "string") {
    out.push(value)
    return
  }
  if (typeof value === "number" || typeof value === "boolean") {
    out.push(String(value))
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) collectText(item, out, collectObjectKeys)
    return
  }
  if (typeof value === "object") {
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      if (collectObjectKeys) out.push(key)
      collectText(nested, out, collectObjectKeys)
    }
  }
}

/**
 * Collects the values of `keys` present in `source` into `out`.
 */
export function collectKeys(
  source: Record<string, unknown>,
  keys: ReadonlySet<string>,
  out: string[],
  collectObjectKeys = false
): void {
  for (const key of keys) {
    if (!(key in source)) continue
    collectText(source[key], out, collectObjectKeys)
  }
}

/**
 * Extracts and normalizes every searchable text of a model.
 */
export function textsFor(model: TextSourceModel): ModelTexts {
  const plain = model.toH()
  const structuredParts: string[] = []
  const effectParts: string[] = []
  collectKeys(plain, STRUCTURED_KEYS, structuredParts)
  collectKeys(plain, EFFECT_KEYS, effectParts, true)

  const description = typeof model.description === "string" ? model.description : ""

  return {
    name: normalize(model.name),
    description: normalize(description),
    structured: normalize(structuredParts.join(" ")),
    effects: normalize(effectParts.join(" ")),
  }
}

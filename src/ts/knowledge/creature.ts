/**
 * Filtros de criatura do `searchKnowledge`: ND, tipo da ficha e deslocamento.
 *
 * A busca lexical não responde "criaturas de ND 5 ou mais" nem "monstros que
 * voam": o número e o modo de deslocamento estão nos campos da ficha, não no
 * texto. Estes filtros leem os campos da tabela `ameacas` (`nd`, `tipo`,
 * `deslocamento`) e restringem a busca às criaturas.
 *
 * Os valores aceitos são fechados e vêm do dado: um tipo ou deslocamento fora da
 * lista é erro, não lista vazia silenciosa.
 */

import { normalize } from "./normalize.js"

/** Tipos de ficha presentes em `ameacas.tipo`, na grafia do livro. */
export const CREATURE_TYPES: readonly string[] = Object.freeze([
  "Animal",
  "Construto",
  "Espírito",
  "Humanoide",
  "Monstro",
  "Morto-vivo",
])

/** Modos de deslocamento presentes em `ameacas.deslocamento`. */
export const CREATURE_MOVEMENTS: readonly string[] = Object.freeze([
  "terrestre",
  "voo",
  "escalada",
  "escavacao",
  "natacao",
])

/** Chaves do dado que significam o mesmo deslocamento (`escalar` = `escalada`). */
const MOVEMENT_KEYS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  terrestre: ["terrestre"],
  voo: ["voo"],
  escalada: ["escalada", "escalar"],
  escavacao: ["escavacao", "escavar"],
  natacao: ["natacao"],
})

/** Opções de filtro de criatura, como o chamador as escreve. */
export interface CreatureFilterOptions {
  /** ND mínimo, inclusivo. */
  ndMin?: number
  /** ND máximo, inclusivo. */
  ndMax?: number
  /** Tipo da ficha: um de {@link CREATURE_TYPES} (sem acento e caixa também valem). */
  creatureType?: string
  /** Modo de deslocamento: um de {@link CREATURE_MOVEMENTS}. */
  movement?: string
}

/** Filtro já validado. */
export interface CreatureFilter {
  ndMin?: number
  ndMax?: number
  /** Tipo canônico, na grafia de {@link CREATURE_TYPES}. */
  creatureType?: string
  /** Deslocamento canônico, um de {@link CREATURE_MOVEMENTS}. */
  movement?: string
}

/** Forma mínima de uma ficha para o filtro (o model `Ameaca` a cumpre). */
export interface CreatureLike {
  readonly nd: number
  readonly tipo: string | null
  readonly deslocamento: Record<string, unknown>
}

function canonical(value: string, allowed: readonly string[]): string | undefined {
  const wanted = normalize(value)
  return allowed.find((item) => normalize(item) === wanted)
}

function checkNd(value: unknown, field: string, fnName: string): number | undefined {
  if (value === undefined) return undefined
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new RangeError(`${field} precisa ser um número maior ou igual a 0 (${fnName}).`)
  }
  return value
}

/**
 * Valida as opções e devolve o filtro canônico, ou `null` quando nenhuma opção
 * de criatura foi passada.
 *
 * @throws {RangeError} para ND negativo ou não numérico, `ndMin > ndMax`, ou
 *   tipo/deslocamento fora das listas.
 */
export function resolveCreatureFilter(
  options: CreatureFilterOptions | undefined,
  fnName = "searchKnowledge"
): CreatureFilter | null {
  if (!options) return null
  const filter: CreatureFilter = {}
  const ndMin = checkNd(options.ndMin, "ndMin", fnName)
  const ndMax = checkNd(options.ndMax, "ndMax", fnName)
  if (ndMin !== undefined) filter.ndMin = ndMin
  if (ndMax !== undefined) filter.ndMax = ndMax
  if (ndMin !== undefined && ndMax !== undefined && ndMin > ndMax) {
    throw new RangeError(`ndMin não pode ser maior que ndMax (${fnName}).`)
  }
  if (options.creatureType !== undefined) {
    const type = typeof options.creatureType === "string" ? canonical(options.creatureType, CREATURE_TYPES) : undefined
    if (type === undefined) {
      throw new RangeError(`creatureType precisa ser um de: ${CREATURE_TYPES.join(", ")} (${fnName}).`)
    }
    filter.creatureType = type
  }
  if (options.movement !== undefined) {
    const movement = typeof options.movement === "string" ? canonical(options.movement, CREATURE_MOVEMENTS) : undefined
    if (movement === undefined) {
      throw new RangeError(`movement precisa ser um de: ${CREATURE_MOVEMENTS.join(", ")} (${fnName}).`)
    }
    filter.movement = movement
  }
  return Object.keys(filter).length === 0 ? null : filter
}

/** `true` quando a ficha passa em todas as condições do filtro. */
export function matchesCreatureFilter(creature: CreatureLike, filter: CreatureFilter): boolean {
  if (filter.ndMin !== undefined && !(creature.nd >= filter.ndMin)) return false
  if (filter.ndMax !== undefined && !(creature.nd <= filter.ndMax)) return false
  if (filter.creatureType !== undefined) {
    if (creature.tipo === null || normalize(creature.tipo) !== normalize(filter.creatureType)) return false
  }
  if (filter.movement !== undefined) {
    const keys = MOVEMENT_KEYS[filter.movement] ?? [filter.movement]
    const has = keys.some((key) => {
      const value = creature.deslocamento[key]
      return value !== undefined && value !== null && value !== false && value !== 0
    })
    if (!has) return false
  }
  return true
}

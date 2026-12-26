/**
 * Whether a character can take a bonus source (design §7.4). Annotates, never
 * filters: anything that cannot be checked against the profile is
 * `nao_classificado`, never `nao_cumpre`.
 */
import { ClasseVariante } from "../models/classe_variante.js"
import { Divindade } from "../models/divindade.js"
import { Raca } from "../models/raca.js"
import type { RaceGrant } from "./race-grants.js"
import type { CharacterClass, CharacterProfile, EligibilityResult, UnmetRequirement } from "./types.js"

export type { CharacterClass, CharacterProfile, Eligibility, EligibilityResult, UnmetRequirement } from "./types.js"

/** `null` = requirement met. */
type Verdict = Omit<UnmetRequirement, "requisito"> | null

const fails = (motivo: string): Verdict => ({ estado: "nao_cumpre", motivo })
const unknown = (motivo: string): Verdict => ({ estado: "nao_classificado", motivo })

/** Columns holding requirements: `poderes`/`melhorias`, `encantamentos`, `comodos`/`construcoes_dominio`. */
const REQUIREMENT_KEYS = ["prerequisites", "prerequisitos", "prerequisito"]

/** Races that count as another for race requirements: `sangue_elfico`, `sangue_orc`. */
const COUNTS_AS: Readonly<Record<string, string>> = { meio_elfo: "elfo", meio_orc: "orc" }

/** Derived races whose book text was not checked: the base race may or may not apply. */
const UNVERIFIED_BASE: Readonly<Record<string, string>> = { golem_desperto: "golem", trog_anao: "trog", elfo_do_mar: "elfo" }

let variantBases: ReadonlyMap<string, string | null> | undefined
let raceIds: ReadonlySet<string> | undefined
let deityIds: ReadonlySet<string> | undefined

export function evaluateEligibility(
  table: string,
  plain: Record<string, unknown>,
  character: CharacterProfile,
  grants: ReadonlyMap<string, readonly RaceGrant[]>
): EligibilityResult {
  // A spell is not "taken": casting it depends on caster class and circle, or
  // on an item, neither of which the profile describes.
  if (table === "magias") {
    const motivo = "exige lançar a magia (classe conjuradora e círculo); também pode vir de um item"
    return {
      eligibility: "nao_classificado",
      unmetRequirements: [{ requisito: { magia: plain["id"] }, estado: "nao_classificado", motivo }],
    }
  }

  const unmetRequirements: UnmetRequirement[] = []
  const check = (requisito: unknown, verdict: Verdict): void => {
    if (verdict) unmetRequirements.push({ requisito, ...verdict })
  }

  const granted = table === "poderes" ? grants.get(String(plain["id"])) : undefined
  if (granted) {
    const racas = granted.map((grant) => grant.raca)
    check({ racas }, checkGrant(racas, character))
  }

  const { class_id, deities, origin_id, distincao_id } = plain
  if (typeof class_id === "string") check({ class_id }, checkClass(class_id, character))
  if (Array.isArray(deities) && deities.length > 0) check({ deities }, checkDeity(deities, character))
  if (typeof origin_id === "string") check({ origin_id }, unknown("o personagem não informa origem"))
  if (typeof distincao_id === "string") check({ distincao_id }, unknown("o personagem não informa distinção"))

  for (const key of REQUIREMENT_KEYS) {
    const value = plain[key]
    // A lone object or prose pointer ("ver_texto") counts as a one-item list.
    for (const requisito of value ? [value].flat() : []) check(requisito, checkRequirement(requisito, character, class_id))
  }

  const eligibility = unmetRequirements.some((unmet) => unmet.estado === "nao_cumpre")
    ? "nao_cumpre"
    : unmetRequirements.length > 0
      ? "nao_classificado"
      : "cumpre"
  return { eligibility, unmetRequirements }
}

function checkGrant(racas: readonly string[], { raca }: CharacterProfile): Verdict {
  if (raca === undefined) return unknown(`habilidade racial de ${racas.join(", ")}; o personagem não informa raça`)
  return racas.includes(raca) ? null : fails(`habilidade racial de ${racas.join(", ")}`)
}

function checkClass(classId: string, { classes }: CharacterProfile): Verdict {
  if (!classes?.length) return unknown(`exige a classe ${classId}; o personagem não informa classe`)
  if (classes.some((c) => c.id === classId)) return null
  const variant = variantOf(classId, classes)
  return variant ? unknown(variantMotivo(classId, variant.id)) : fails(`exige a classe ${classId}`)
}

/** A variant of `classId` among the character's classes, the highest level one. */
function variantOf(classId: string, classes: readonly CharacterClass[]): CharacterClass | undefined {
  variantBases ??= new Map(ClasseVariante.all().map((v) => [v.id, v.baseClassId]))
  return classes.filter((c) => variantBases!.get(c.id) === classId).sort((a, b) => b.nivel - a.nivel)[0]
}

function variantMotivo(classId: string, variantId: string): string {
  return `classe variante de ${classId} (${variantId}): confira se a variante mantém o poder`
}

function checkClassLevel(classId: string, level: number, { classes }: CharacterProfile): Verdict {
  const exige = `exige nível ${level} de ${classId}`
  if (!classes?.length) return unknown(`${exige}; o personagem não informa classe`)
  const own = classes.find((c) => c.id === classId)
  if (!own) {
    const variant = variantOf(classId, classes)
    if (!variant) return fails(`${exige} (o personagem não tem essa classe)`)
    return variant.nivel >= level
      ? unknown(variantMotivo(classId, variant.id))
      : fails(`${exige} (o personagem tem ${variant.nivel} na variante ${variant.id})`)
  }
  return own.nivel >= level ? null : fails(`${exige} (o personagem tem ${own.nivel})`)
}

function checkCharacterLevel(level: number, { nivel, classes }: CharacterProfile): Verdict {
  const own = nivel ?? (classes?.length ? classes.reduce((sum, c) => sum + c.nivel, 0) : undefined)
  if (own === undefined) return unknown(`exige nível ${level}; o personagem não informa nível`)
  return own >= level ? null : fails(`exige nível ${level} (o personagem tem ${own})`)
}

/**
 * Race and deity values. Only ids that exist in the base can deny: wildcards
 * ("qualquer…", "nao_humano") and umbrella names ("suraggel", "arton") cannot
 * be compared.
 */
function checkChoice(
  values: readonly unknown[],
  own: string | undefined,
  known: ReadonlySet<string>,
  label: string,
  missing: string
): Verdict {
  const exige = `exige ${label}: ${values.join(", ")}`
  if (own === undefined) return unknown(`${exige}; o personagem não informa ${missing}`)
  if (values.includes(own) || (values.length === 1 && values[0] === "qualquer")) return null
  return values.every((v) => typeof v === "string" && known.has(v)) ? fails(exige) : unknown(exige)
}

/** Race requirements only; racial abilities (`checkGrant`) go by the exact race. */
function checkRace(values: readonly unknown[], own: string | undefined, known: ReadonlySet<string>): Verdict {
  const countsAs = own === undefined ? undefined : COUNTS_AS[own]
  const race = countsAs !== undefined && values.includes(countsAs) ? countsAs : own
  const verdict = checkChoice(values, race, known, "raça", "raça")
  const base = own === undefined ? undefined : UNVERIFIED_BASE[own]
  if (verdict?.estado === "nao_cumpre" && base !== undefined && values.includes(base)) {
    return unknown(`${own} pode contar como ${base}; o livro não foi conferido`)
  }
  return verdict
}

function checkDeity(values: readonly unknown[], { divindade }: CharacterProfile): Verdict {
  deityIds ??= new Set(Divindade.all().map((d) => d.id))
  return checkChoice(values, divindade, deityIds, "devoção", "divindade")
}

/** `ownerClass` is the record's `class_id`: its `character_lvl` counts levels of that class. */
function checkRequirement(requisito: unknown, character: CharacterProfile, ownerClass: unknown): Verdict {
  if (typeof requisito !== "object" || requisito === null) return unknown(`requisito em texto: ${String(requisito)}`)
  const { type, value, race, divinity, note, ...rest } = requisito as Record<string, unknown>

  switch (type) {
    case "character_lvl":
      if (typeof value !== "number") break
      // Without classes, the character level can still deny: no class level exceeds it.
      if (typeof ownerClass === "string" && character.classes?.length) {
        return checkClassLevel(ownerClass, value, character)
      }
      return checkCharacterLevel(value, character)
      break
    case "class_lvl":
      if (typeof value === "number" && typeof rest["class"] === "string") {
        return checkClassLevel(rest["class"], value, character)
      }
      break
    case "race": {
      if (race === undefined) break
      raceIds ??= new Set(Raca.all().map((r) => r.id))
      const verdict = checkRace([race].flat(), character.raca, raceIds)
      // A note narrows the requirement ("apenas fêmeas"): a match is not enough.
      return verdict === null && typeof note === "string" ? unknown(note) : verdict
    }
    case "devotee_of_divinity":
      if (divinity !== undefined) return checkDeity([divinity].flat(), character)
      break
  }
  return unknown(`requisito não verificável: ${String(type)}`)
}

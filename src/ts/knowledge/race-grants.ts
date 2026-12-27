/**
 * Which races grant each racial ability, and how: always (`fixa`), picked from
 * a pool (`escolha`) or traded for a fixed one (`troca`).
 */
import { Poder } from "../models/poder.js"
import { Raca } from "../models/raca.js"

export type RaceGrantForm = "fixa" | "escolha" | "troca"
export interface RaceGrant { raca: string; forma: RaceGrantForm }

let memo: ReadonlyMap<string, readonly RaceGrant[]> | undefined

/** abilityId → raças que a concedem. Memoizado por processo (banco é só leitura). */
export function raceGrants(): ReadonlyMap<string, readonly RaceGrant[]> {
  return (memo ??= buildRaceGrants())
}

function buildRaceGrants(): Map<string, RaceGrant[]> {
  const grants = new Map<string, RaceGrant[]>()
  const add = (abilityId: string, raca: string, forma: RaceGrantForm): void => {
    const list = grants.get(abilityId) ?? []
    // One entry per race: the first form added wins.
    if (!list.some((grant) => grant.raca === raca)) list.push({ raca, forma })
    grants.set(abilityId, list)
  }

  // The order of these three loops is the precedence of `forma`.
  for (const raca of Raca.all()) {
    for (const id of raca.racialAbilities) add(id, raca.id, "fixa")
    for (const id of raca.abilitySwap?.options ?? []) add(id, raca.id, "troca")
    for (const id of raca.availableChosenAbilities as string[]) add(id, raca.id, "escolha")
  }

  // Abilities no race cites are tied to their race only by the source folder.
  for (const poder of Poder.byType("habilidade_de_raca").all()) {
    const { race } = poder.data
    if (!grants.has(poder.id) && typeof race === "string") add(poder.id, race, "fixa")
  }
  return grants
}

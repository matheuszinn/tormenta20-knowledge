/**
 * Os 35 alvos da revisão de bônus, em lotes por atributo, na ordem das Etapas
 * 2–7. Usado por `lista-revisao-bonus.ts` e pelos scripts `validate-fontes-*`.
 */

import { Knowledge } from "../src/ts/index.js"

export const LOTES = {
  CAR: ["carisma", "adestramento", "atuacao", "diplomacia", "enganacao", "intimidacao", "jogatina"],
  SAB: ["sabedoria", "cura", "intuicao", "percepcao", "religiao", "sobrevivencia", "vontade"],
  DES: ["destreza", "acrobacia", "cavalgar", "furtividade", "iniciativa", "ladinagem", "pilotagem", "pontaria", "reflexos"],
  INT: ["inteligencia", "conhecimento", "guerra", "investigacao", "misticismo", "nobreza", "oficio"],
  FOR: ["forca", "atletismo", "luta"],
  CON: ["constituicao", "fortitude"],
} as const

export type Lote = keyof typeof LOTES

export const ALVOS: readonly string[] = Object.values(LOTES).flat()

/** Todas as páginas de `searchEffects` para um alvo. */
export function buscarTudo(
  target: string,
  character?: Knowledge.CharacterProfile
): Knowledge.EffectSearchResponse {
  const pagina = (offset: number): Knowledge.EffectSearchResponse =>
    Knowledge.searchEffects({ target, limit: 50, offset, ...(character ? { character } : {}) })
  const primeira = pagina(0)
  const results = [...primeira.results]
  while (results.length < primeira.total) {
    const proximos = pagina(results.length).results
    if (proximos.length === 0) break
    results.push(...proximos)
  }
  return { ...primeira, results }
}

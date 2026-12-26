#!/usr/bin/env -S npx tsx
/**
 * Validação da Etapa 1 das fontes de bônus por perícia, contra o banco real.
 *
 * Uso: tsx scripts/validate-fontes-etapa1.ts   (depois de `npm run seed`)
 *
 * Prova que os 35 alvos respondem; que nenhum alias de pré-requisito sobrou;
 * que toda habilidade racial tem `grantedBy`, sempre com uma raça que existe;
 * que `character` anota sem mudar a lista; que em multiclasse o nível é o da
 * classe e magia não é classificada; que Disfarce Ilusório sai
 * situacional; e que os arquivos de `revisao_bonus` têm nome de alvo.
 *
 * Exit 0 quando tudo passa, 1 caso contrário.
 */

import { readdirSync, readFileSync } from "node:fs"
import { resolve } from "node:path"

import { Knowledge, Pericia, Poder, Raca } from "../src/ts/index.js"
import { TABLE_TO_MODEL } from "../src/ts/knowledge/effects.js"
import { ALVOS, buscarTudo } from "./lotes-revisao-bonus.js"

const RAIZ = resolve(import.meta.dirname, "..")

/** Habilidades raciais na Etapa 1; a revisão de dado pode acrescentar, nunca perder. */
const HABILIDADES_RACIAIS = 262

const PERSONAGEM: Knowledge.CharacterProfile = {
  raca: "meio_elfo",
  divindade: "hyninn",
  classes: [{ id: "ladino", nivel: 5 }],
}

let falhas = 0
let checagens = 0

function check(rotulo: string, condicao: boolean, detalhe = ""): void {
  checagens += 1
  if (!condicao) falhas += 1
  console.log(`  ${condicao ? "✓" : "✗"} ${rotulo}${detalhe ? ` — ${detalhe}` : ""}`)
}

function titulo(texto: string): void {
  console.log(`\n${texto}`)
}

/** Itens de `lista`, resumidos para o detalhe de uma falha. */
const amostra = (lista: readonly string[]): string =>
  lista.length === 0 ? "" : `${lista.length}: ${lista.slice(0, 5).join(", ")}`

const habilidadesRaciais = new Set(Poder.byType("habilidade_de_raca").all().map((p) => p.id))

titulo("Os 35 alvos, com e sem personagem")
const alvosDoBanco = new Set([...Pericia.all().map((p) => p.id), "carisma", "sabedoria", "destreza", "inteligencia", "forca", "constituicao"])
check(
  "os lotes cobrem as 29 perícias e os 6 atributos",
  ALVOS.length === 35 && new Set(ALVOS).size === 35 && ALVOS.every((alvo) => alvosDoBanco.has(alvo)),
  `${ALVOS.length} alvos`
)
const semGrantedBy = new Set<string>()
for (const alvo of ALVOS) {
  const sem = buscarTudo(alvo)
  const com = buscarTudo(alvo, PERSONAGEM)
  const chaves = (r: Knowledge.EffectSearchResponse): string => r.results.map((x) => `${x.type}:${x.id}`).join()
  for (const r of sem.results) {
    if (r.type === "poder" && habilidadesRaciais.has(r.id) && !r.grantedBy?.length) semGrantedBy.add(r.id)
  }
  check(
    alvo,
    sem.total > 0 &&
      sem.results.length === sem.total &&
      com.total === sem.total &&
      chaves(com) === chaves(sem) &&
      com.results.every((r) => r.eligibility !== undefined),
    `${sem.total} fontes sem personagem, ${com.total} com`
  )
}

titulo("Multiclasse (ladino 1 + guerreiro 6)")
const multiclasse = buscarTudo("Enganação", {
  classes: [
    { id: "ladino", nivel: 1 },
    { id: "guerreiro", nivel: 6 },
  ],
})
const casaca = multiclasse.results.find((r) => r.type === "poder" && r.id === "virar_a_casaca")
check(
  "Virar a Casaca (ladino, 7º nível) não cumpre",
  casaca?.eligibility === "nao_cumpre",
  `eligibility=${casaca?.eligibility ?? "ausente"}`
)
const magias = multiclasse.results.filter((r) => r.type === "magia")
const magiasClassificadas = magias.filter((r) => r.eligibility !== "nao_classificado").map((r) => r.id)
check(
  "nenhuma magia sai cumpre nem nao_cumpre",
  magias.length > 0 && magiasClassificadas.length === 0,
  magiasClassificadas.length === 0 ? `${magias.length} magias` : amostra(magiasClassificadas)
)

titulo("Vocabulário de pré-requisitos")
const vocabulario = JSON.parse(readFileSync(resolve(RAIZ, "src/schema/prerequisitos.json"), "utf8")) as {
  aliases: Record<string, string>
  nivelDeClasse: { padrao: string }
}
const notaDeNivelDeClasse = new RegExp(vocabulario.nivelDeClasse.padrao)
const aliases: string[] = []
const notas: string[] = []
let requisitos = 0
for (const [tabela, model] of Object.entries(TABLE_TO_MODEL)) {
  for (const registro of model.all()) {
    const dados = registro.toH()
    for (const chave of ["prerequisites", "prerequisitos", "prerequisito"]) {
      for (const requisito of dados[chave] ? [dados[chave]].flat() : []) {
        if (typeof requisito !== "object" || requisito === null) continue
        const { type, note } = requisito as { type?: string; note?: string }
        requisitos += 1
        if (type !== undefined && Object.hasOwn(vocabulario.aliases, type)) aliases.push(`${tabela}.${registro.id}: ${type}`)
        if (type === "character_lvl" && notaDeNivelDeClasse.test(note ?? "")) notas.push(`${tabela}.${registro.id}: ${note}`)
      }
    }
  }
}
check("há requisitos tipados para conferir", requisitos > 0, `${requisitos}`)
check("nenhum alias de tipo sobra", aliases.length === 0, amostra(aliases))
check("nenhum nível de classe ficou em nota de character_lvl", notas.length === 0, amostra(notas))

titulo("Raça → habilidade racial")
const grants = Knowledge.raceGrants()
const semRaca = [...habilidadesRaciais].filter((id) => !grants.get(id)?.length)
check(
  `as habilidades raciais (≥ ${HABILIDADES_RACIAIS}) têm raça`,
  habilidadesRaciais.size >= HABILIDADES_RACIAIS && semRaca.length === 0,
  semRaca.length === 0 ? `${habilidadesRaciais.size}` : amostra(semRaca)
)
check("toda habilidade racial devolvida pela busca traz grantedBy", semGrantedBy.size === 0, amostra([...semGrantedBy]))
const racas = new Set(Raca.all().map((r) => r.id))
const racasDesconhecidas = [...new Set([...grants.values()].flat().map((g) => g.raca))].filter((raca) => !racas.has(raca))
check("toda raça de grantedBy existe em racas", racasDesconhecidas.length === 0, amostra(racasDesconhecidas))

titulo("revisao_bonus")
const semAlvo = readdirSync(resolve(RAIZ, "src/json/revisao_bonus")).filter(
  (arquivo) => !arquivo.endsWith(".json") || !ALVOS.includes(arquivo.slice(0, -".json".length))
)
check("todo arquivo é <alvo>.json de um dos 35 alvos", semAlvo.length === 0, amostra(semAlvo))
const disfarce = buscarTudo("Enganação").results.find((r) => r.type === "magia" && r.id === "disfarce_ilusorio")
check(
  "Disfarce Ilusório é situacional em Enganação",
  disfarce?.situational === true && disfarce.condition === "para disfarce",
  `situational=${String(disfarce?.situational)}, condition=${disfarce?.condition ?? "—"}`
)

console.log(`\n${checagens - falhas}/${checagens} checagens passaram`)
process.exit(falhas === 0 ? 0 : 1)

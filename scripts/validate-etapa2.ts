#!/usr/bin/env -S npx tsx
/**
 * Validation script for Etapa 2 (searchKnowledge / getEntity / normalization).
 *
 * Usage:
 *   tsx scripts/validate-etapa2.ts                         # default demo set
 *   tsx scripts/validate-etapa2.ts search <query> [types] [limit]
 *   tsx scripts/validate-etapa2.ts get <id> [type]
 *   tsx scripts/validate-etapa2.ts normalize <text>
 *
 * The demo set exercises the §9 fixture questions that Etapa 2 can answer
 * today: #1 (items mentioning Intimidação), #2 (powers), #3 (spells — empty
 * in the current data), #4 (where the skill rule lives), #5 (effects with
 * numeric values ≥ 2, as far as text search can show), #6 (exact name),
 * #7 (Allihanna), #9 (unaccented query) and #10 (nonexistent term).
 *
 * Exit code: 0 when every check passes, 1 on an unexpected exception or a
 * failed expectation.
 */

import {
  Knowledge,
  Arma,
  Armadura,
  Escudo,
  Item,
  Melhoria,
  Encantamento,
  MaterialEspecial,
  Pocao,
  AcessorioMagico,
  Magia,
  Poder,
  Classe,
  Origem,
  Raca,
  Divindade,
  Condicao,
  Regra,
  Pericia,
  Tabela,
} from "../src/ts/index.js"

// ── Helpers ───────────────────────────────────────────────────────────────────

interface ModelLike {
  toH(): Record<string, unknown>
}

interface ModelCtor {
  find(id: string): ModelLike | null
}

const MODEL_BY_TABLE: Record<string, ModelCtor> = {
  armas: Arma as unknown as ModelCtor,
  armaduras: Armadura as unknown as ModelCtor,
  escudos: Escudo as unknown as ModelCtor,
  itens: Item as unknown as ModelCtor,
  melhorias: Melhoria as unknown as ModelCtor,
  encantamentos: Encantamento as unknown as ModelCtor,
  materiais_especiais: MaterialEspecial as unknown as ModelCtor,
  pocoes: Pocao as unknown as ModelCtor,
  acessorios_magicos: AcessorioMagico as unknown as ModelCtor,
  magias: Magia as unknown as ModelCtor,
  poderes: Poder as unknown as ModelCtor,
  classes: Classe as unknown as ModelCtor,
  origens: Origem as unknown as ModelCtor,
  racas: Raca as unknown as ModelCtor,
  divindades: Divindade as unknown as ModelCtor,
  condicoes: Condicao as unknown as ModelCtor,
  regras: Regra as unknown as ModelCtor,
  pericias: Pericia as unknown as ModelCtor,
  tabelas: Tabela as unknown as ModelCtor,
}

const TABLE_BY_TYPE: Record<string, string> = Object.fromEntries(
  Object.entries(Knowledge.TABLE_TO_ENTITY_TYPE).map(([table, type]) => [type, table])
)

let failures = 0

function header(title: string): void {
  console.log("\n" + "─".repeat(76))
  console.log(`  ${title}`)
  console.log("─".repeat(76))
}

function check(label: string, condition: boolean, detail = ""): void {
  if (condition) {
    console.log(`  ✓ ${label}${detail ? ` — ${detail}` : ""}`)
  } else {
    failures += 1
    console.log(`  ✗ ${label}${detail ? ` — ${detail}` : ""}`)
  }
}

function pagesOf(result: Knowledge.SearchResult): string {
  const pages = result.sources
    .map((source) => source.page)
    .filter((page): page is number => typeof page === "number")
  return pages.length > 0 ? `p. ${pages.join(", ")}` : "sem fonte"
}

function line(result: Knowledge.SearchResult): string {
  const channels = result.matchedBy.length > 0 ? result.matchedBy.join(",") : "—"
  return `${result.type}:${result.id} — ${result.name} — ${pagesOf(result)} — matchedBy=${channels}`
}

function printResults(response: Knowledge.SearchResponse, max = 12): void {
  console.log(`  total: ${response.total ?? response.results.length} | exibidos: ${response.results.length}`)
  for (const result of response.results.slice(0, max)) {
    console.log(`    • ${line(result)}`)
  }
  if (response.results.length > max) {
    console.log(`    … ${response.results.length - max} resultado(s) omitido(s)`)
  }
}

function collectNumbers(value: unknown, out: number[]): void {
  if (typeof value === "number") {
    out.push(value)
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) collectNumbers(item, out)
    return
  }
  if (value !== null && typeof value === "object") {
    for (const nested of Object.values(value as Record<string, unknown>)) collectNumbers(nested, out)
  }
}

function effectNumbers(result: Knowledge.SearchResult): number[] {
  const table = TABLE_BY_TYPE[result.type]
  if (!table) return []
  const model = MODEL_BY_TABLE[table]?.find(result.id)
  if (!model) return []
  const plain = model.toH()
  const numbers: number[] = []
  for (const key of ["effects", "efeito", "properties"]) {
    if (key in plain) collectNumbers(plain[key], numbers)
  }
  return [...new Set(numbers)].sort((a, b) => b - a)
}

// ── Fixtures ──────────────────────────────────────────────────────────────────

function fixture1(): void {
  header("#1 — Quais itens dão bônus em Intimidação?")
  const response = Knowledge.searchKnowledge({ query: "intimidacao", types: ["item"], limit: 50 })
  console.log(`  query: "intimidacao" | types: ["item"]`)
  printResults(response)

  const leakedType = response.results.some((result) => result.type !== "item")
  const leakedBolaDeFogo = response.results.some((result) => result.id === "bola_de_fogo")
  check("todos os resultados são itens", !leakedType)
  check("Bola de Fogo não vazou", !leakedBolaDeFogo)
  check("Bandana encontrada", response.results.some((result) => result.id === "bandana"))

  const bandana = response.results.find((result) => result.id === "bandana")
  if (bandana) {
    console.log(`  Bandana effects numéricos: [${effectNumbers(bandana).join(", ")}]`)
  }
}

function fixture2(): void {
  header("#2 — Quais poderes melhoram Intimidação?")
  const response = Knowledge.searchKnowledge({ query: "intimidacao", types: ["poder"], limit: 50 })
  console.log(`  query: "intimidacao" | types: ["poder"]`)
  printResults(response, 15)

  check("todos os resultados são poderes", response.results.every((result) => result.type === "poder"))
  check("magia Bola de Fogo não vazou", !response.results.some((result) => result.id === "bola_de_fogo"))
  check("Voz Poderosa encontrada", response.results.some((result) => result.id === "voz_poderosa"))
}

function fixture3(): void {
  header("#3 — Quais magias mencionam Intimidação?")
  const response = Knowledge.searchKnowledge({ query: "intimidacao", types: ["magia"], limit: 50 })
  console.log(`  query: "intimidacao" | types: ["magia"]`)
  printResults(response)

  check("todos os resultados são magias", response.results.every((result) => result.type === "magia"))
  check(
    "busca por magias executa sem erro",
    response.total !== undefined,
    response.results.length === 0
      ? "0 magias no DB atual mencionam Intimidação (base vazia para esta fixture)"
      : `${response.results.length} magia(s) encontrada(s)`
  )
}

function fixture4(): void {
  header("#4 — Onde a regra de Intimidação é explicada?")
  const response = Knowledge.searchKnowledge({ query: "intimidacao", limit: 50 })
  const pericia = response.results.find(
    (result) => result.type === "pericia" && result.id === "intimidacao"
  )
  console.log(`  query: "intimidacao"`)
  printResults(response, 6)

  check("perícia Intimidação encontrada", pericia !== undefined)
  check("perícia Intimidação tem fonte", (pericia?.sources.length ?? 0) > 0, pericia ? pagesOf(pericia) : "—")
  check("canal index presente no resultado da perícia", pericia?.matchedBy.includes("index") ?? false)
}

function fixture5(): void {
  header("#5 — Quais efeitos dão +2 ou mais? (aproximação lexical)")
  const response = Knowledge.searchKnowledge({ query: "intimidacao", limit: 50 })
  console.log(`  query: "intimidacao" (sem filtro de tipo)`)
  console.log("  Filtro numérico aplicado sobre effects/efeito/properties dos resultados.")

  const withBonus = response.results
    .map((result) => ({ result, numbers: effectNumbers(result) }))
    .filter(({ numbers }) => numbers.some((value) => value >= 2))

  for (const { result, numbers } of withBonus) {
    console.log(`    • ${result.type}:${result.id} — ${result.name} — valores: [${numbers.join(", ")}]`)
  }

  check("há efeitos com valor numérico ≥ 2 nos resultados", withBonus.length > 0)
  check("Bola de Fogo não vazou", !response.results.some((result) => result.id === "bola_de_fogo"))
  console.log("  Nota: classificar bônus por alvo (ex.: Intimidação) é Etapa 4 (searchEffects).")
}

function fixture6(): void {
  header("#6 — Buscar entidade 'Adaga' pelo nome exato")
  const response = Knowledge.searchKnowledge({ query: "Adaga", types: ["arma"], limit: 1 })
  console.log(`  query: "Adaga" | types: ["arma"] | limit: 1`)
  printResults(response)

  const first = response.results[0]
  check("primeiro resultado é armas(id=adaga)", first?.type === "arma" && first.id === "adaga")
  check("página da Adaga é 152", first?.sources.some((source) => source.page === 152) ?? false)

  const direct = Knowledge.getEntity({ id: "adaga", type: "arma" })
  check("getEntity(id=adaga) também resolve", direct?.id === "adaga" && direct?.type === "arma")

  const full = Knowledge.searchKnowledge({ query: "Adaga", types: ["arma"], limit: 50 })
  const extras = full.results.filter((result) => result.id !== "adaga")
  if (extras.length > 0) {
    console.log(
      `  Nota: sem limit, ${extras.length} match(es) de descrição aparecem abaixo do exato: ${extras
        .map((result) => result.id)
        .join(", ")}`
    )
  }
}

function fixture7(): void {
  header("#7 — Onde aparece 'Allihanna'?")
  const response = Knowledge.searchKnowledge({ query: "Allihanna", limit: 50 })
  console.log(`  query: "Allihanna"`)
  printResults(response, 10)

  const allihanna = response.results.find(
    (result) => result.type === "divindade" && result.id === "allihanna"
  )
  check("divindade Allihanna encontrada", allihanna !== undefined)
  check("fonte p. 103 presente", allihanna?.sources.some((source) => source.page === 103) ?? false)
  check("canal index presente", allihanna?.matchedBy.includes("index") ?? false)
}

function fixture9(): void {
  header("#9 — Busca sem acento ('intimidacao' ↔ 'Intimidação')")
  const plain = Knowledge.searchKnowledge({ query: "intimidacao", limit: 50 })
  const accented = Knowledge.searchKnowledge({ query: "Intimidação", limit: 50 })

  const key = (result: Knowledge.SearchResult) => `${result.type}:${result.id}`
  const plainKeys = plain.results.map(key)
  const accentedKeys = accented.results.map(key)

  console.log(`  "intimidacao": total ${plain.total}`)
  console.log(`  "Intimidação": total ${accented.total}`)
  console.log(`  ids: ${plainKeys.slice(0, 8).join(", ")}${plainKeys.length > 8 ? ", …" : ""}`)

  check("mesmo total com e sem acento", plain.total === accented.total)
  check("mesmos ids na mesma ordem", JSON.stringify(plainKeys) === JSON.stringify(accentedKeys))
  check("grafia original preservada", plain.results.some((result) => result.name === "Intimidação"))
}

function fixture10(): void {
  header("#10 — Buscar 'xyzzy123' (não existe)")
  const response = Knowledge.searchKnowledge({ query: "xyzzy123" })
  printResults(response)
  check("results vazio", response.results.length === 0)
  check("total 0", response.total === 0)
  check("getEntity retorna null", Knowledge.getEntity({ id: "xyzzy123" }) === null)
}

// ── Demo ──────────────────────────────────────────────────────────────────────

function runDemo(): void {
  console.log("\n" + "═".repeat(76))
  console.log("  Knowledge Engine — Etapa 2 validation")
  console.log("═".repeat(76))

  fixture1()
  fixture2()
  fixture3()
  fixture4()
  fixture5()
  fixture6()
  fixture7()
  fixture9()
  fixture10()

  console.log("\n" + "═".repeat(76))
  if (failures === 0) {
    console.log("  ✓ Todas as verificações passaram.")
  } else {
    console.log(`  ✗ ${failures} verificação(ões) falharam.`)
    process.exitCode = 1
  }
  console.log("  Próximo passo: revisão humana (SPEC §11/Etapa 2).")
  console.log("═".repeat(76) + "\n")
}

// ── CLI ───────────────────────────────────────────────────────────────────────

function parseTypes(raw?: string): Knowledge.EntityType[] | undefined {
  if (!raw) return undefined
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0) as Knowledge.EntityType[]
}

function main(): void {
  const args = process.argv.slice(2)

  if (args[0] === "search" && args[1]) {
    const types = parseTypes(args[2])
    const limit = args[3] ? Number.parseInt(args[3], 10) : undefined
    const response = Knowledge.searchKnowledge({ query: args[1], types, limit })
    printResults(response, 100)
    return
  }

  if (args[0] === "get" && args[1]) {
    const result = Knowledge.getEntity({ id: args[1], type: args[2] as Knowledge.EntityType | undefined })
    console.log(JSON.stringify(result, null, 2))
    return
  }

  if (args[0] === "normalize" && args[1] !== undefined) {
    console.log(
      JSON.stringify(
        {
          original: args[1],
          normalized: Knowledge.normalize(args[1]),
          stripped: Knowledge.stripAccents(args[1]),
          tokens: Knowledge.tokenize(args[1]),
          idCandidate: Knowledge.toIdCandidate(args[1]),
        },
        null,
        2
      )
    )
    return
  }

  if (args.length === 0) {
    runDemo()
    return
  }

  console.error("Usage:")
  console.error("  tsx scripts/validate-etapa2.ts                         # demo set")
  console.error("  tsx scripts/validate-etapa2.ts search <query> [types] [limit]")
  console.error("  tsx scripts/validate-etapa2.ts get <id> [type]")
  console.error("  tsx scripts/validate-etapa2.ts normalize <text>")
  process.exitCode = 1
}

try {
  main()
} catch (error) {
  failures += 1
  console.error("\n✗ Unexpected exception during validation:")
  console.error(error instanceof Error ? error.stack ?? error.message : String(error))
  process.exitCode = 1
}

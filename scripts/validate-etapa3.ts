#!/usr/bin/env -S npx tsx
/**
 * Validation script for Etapa 3 (searchRules / remissive index).
 *
 * Usage:
 *   tsx scripts/validate-etapa3.ts                    # default demo set
 *   tsx scripts/validate-etapa3.ts search <query> [limit] [bookIds] [types]
 *   tsx scripts/validate-etapa3.ts occurrences <query> [bookIds]
 *   tsx scripts/validate-etapa3.ts get <id> [type]
 *
 * The demo set exercises the Etapa 3 contract against the real seeded DB:
 * SPEC §9 fixture #4 (where the Intimidação rule is explained), a real
 * `regras` record, a real `tabelas` record, index occurrences, a multi-page
 * term, accent equivalence, a nonexistent term, SQL injection and the
 * "occurrence ≠ confirmation" rule from SPEC §6.3.
 *
 * Exit code: 0 when every check passes, 1 on an unexpected exception or a
 * failed expectation. Nothing here is a substitute for the maintainer's gate.
 */

import { Knowledge, Regra } from "../src/ts/index.js"

// ── Helpers ───────────────────────────────────────────────────────────────────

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

function note(text: string): void {
  console.log(`  Nota: ${text}`)
}

function sourcesLabel(result: Knowledge.RuleSearchResult): string {
  if (result.sources.length === 0) return "sem fonte indexada"
  return result.sources
    .map((source) => `${source.bookAbbreviation ?? source.bookId ?? "?"} p. ${source.page ?? "?"}`)
    .join(", ")
}

function line(result: Knowledge.RuleSearchResult): string {
  const channels = result.matchedBy.length > 0 ? result.matchedBy.join(",") : "—"
  return `${result.type}:${result.id} — ${result.name} — ${sourcesLabel(result)} — matchKind=${result.matchKind} — matchedBy=${channels}`
}

function printResults(response: Knowledge.RuleSearchResponse, max = 10): void {
  console.log(
    `  total: ${response.total} | exibidos: ${response.results.length} | ocorrências de índice: ${response.indexOccurrences.length}${response.indexOccurrencesTruncated ? " (truncadas em 50)" : ""}`
  )
  for (const result of response.results.slice(0, max)) {
    console.log(`    • ${line(result)}`)
    if (result.indexTerms.length > 0) {
      const terms = result.indexTerms
        .map(
          (term) =>
            `${term.formatted ?? `${term.bookId ?? "?"} p. ${term.page}`} "${term.term}"${term.entityType ? ` (${term.entityType}/${term.recordId})` : ""}`
        )
        .join("; ")
      console.log(`      termos de índice: ${terms}`)
    }
    if (result.evidence && result.evidence.length > 0) {
      console.log(`      evidência: ${result.evidence.join(" | ")}`)
    }
  }
  if (response.results.length > max) {
    console.log(`    … ${response.results.length - max} resultado(s) omitido(s)`)
  }
  if (response.indexOccurrences.length > 0) {
    for (const occurrence of response.indexOccurrences.slice(0, 6)) {
      const target =
        occurrence.table && occurrence.recordId
          ? ` → ${occurrence.entityType ?? "?"}:${occurrence.recordId}`
          : " → (sem registro associado)"
      console.log(
        `    ◦ ${occurrence.formatted ?? `${occurrence.bookId ?? "?"} p. ${occurrence.page}`} — ${occurrence.term}${target}`
      )
    }
    if (response.indexOccurrences.length > 6) {
      console.log(`    … ${response.indexOccurrences.length - 6} ocorrência(s) omitida(s)`)
    }
  }
}

// ── Fixtures ──────────────────────────────────────────────────────────────────

function fixtureIntimidacao(): void {
  header("#4 — Onde a regra de Intimidação é explicada?")
  const response = Knowledge.searchRules({ query: "intimidacao", limit: 50 })
  console.log('  searchRules({ query: "intimidacao" })')
  printResults(response)

  const pericia = response.results.find(
    (result) => result.type === "pericia" && result.id === "intimidacao"
  )
  check("perícia Intimidação devolvida por searchRules", pericia !== undefined)
  check(
    "página 126 presente em sources",
    pericia?.sources.some((source) => source.page === 126) ?? false,
    pericia ? sourcesLabel(pericia) : "—"
  )
  check(
    "termo de índice da p. 126 associado a pericias/intimidacao",
    pericia?.indexTerms.some(
      (term) => term.page === 126 && term.recordId === "intimidacao" && term.entityType === "pericia"
    ) ?? false
  )
  check("matchKind content", pericia?.matchKind === "content")
  check(
    "canal index presente (nome + descrição + índice)",
    pericia?.matchedBy.includes("index") ?? false,
    pericia?.matchedBy.join(",") ?? "—"
  )
}

function fixtureRegra(): void {
  header("Regra real encontrada pelo nome")
  const response = Knowledge.searchRules({ query: "Acerto Crítico" })
  printResults(response)

  const critico = response.results.find(
    (result) => result.type === "regra" && result.id === "critico"
  )
  check("regra critico encontrada", critico !== undefined)
  check("primeiro resultado é regras/critico", response.results[0]?.id === "critico")
  check("matchKind content", critico?.matchKind === "content")
  check("canal name presente", critico?.matchedBy.includes("name") ?? false)
  check(
    "fonte p. 148",
    critico?.sources.some((source) => source.page === 148) ?? false,
    critico ? sourcesLabel(critico) : "—"
  )
  check(
    "termo de índice p. 148 presente",
    critico?.indexTerms.some((term) => term.page === 148) ?? false
  )
  check(
    "invariante matchKind ⇔ matchedBy",
    response.results.every(
      (result) =>
        (result.matchKind === "index") ===
        (result.matchedBy.length === 1 && result.matchedBy[0] === "index")
    )
  )
}

function fixtureTabela(): void {
  header("Tabela real encontrada pelas linhas (canal effect)")
  const response = Knowledge.searchRules({ query: "aposta", types: ["tabela"] })
  printResults(response)

  const tabela = response.results.find(
    (result) => result.type === "tabela" && result.id === "jogatina_resultados"
  )
  check("tabela jogatina_resultados encontrada", tabela !== undefined)
  check("canal effect presente", tabela?.matchedBy.includes("effect") ?? false)
  check("matchKind content", tabela?.matchKind === "content")
  note(
    "tabelas/jogatina_resultados não possui linha no indice_remissivo; sources fica vazio em vez de inventar página."
  )
}

function fixtureIndexOnly(): void {
  header("Ocorrência de índice SEM confirmação semântica (SPEC §6.3)")
  const response = Knowledge.searchRules({ query: "acertos criticos", limit: 50 })
  printResults(response)

  const occurrence = response.indexOccurrences.find((entry) => entry.term === "acertos críticos")
  check(
    "termo 'acertos críticos' presente no índice",
    occurrence !== undefined,
    occurrence ? (occurrence.formatted ?? `p. ${occurrence.page}`) : "—"
  )
  check("ocorrência não está associada a registro", occurrence?.table === undefined)
  check(
    "nenhuma entidade foi fabricada como index-only",
    response.results.every((result) => result.matchKind === "content")
  )
  note(
    "limitação de dados: todos os termos de índice associados (regras, pericias, tabelas) são " +
      "idênticos ao `name` do registro, então hoje não existe entidade index-only. O caminho " +
      '`matchKind: "index"` está coberto pelo contrato e pelo teste de invariante, mas não é ' +
      "alcançável nesta base."
  )
}

function fixtureMultiPage(): void {
  header("Termo de regra em mais de uma página")
  const response = Knowledge.searchRules({ query: "dano", limit: 50 })
  printResults(response, 4)

  const pages = [...new Set(response.indexOccurrences.map((term) => term.page))]
  check("ocorrências em mais de uma página", pages.length > 1, `páginas: ${pages.join(", ")}`)
  check(
    "páginas em ordem ascendente e sem duplicatas",
    JSON.stringify(pages) === JSON.stringify([...pages].sort((a, b) => a - b))
  )

  const tipos = response.results.find((result) => result.id === "tipos_dano")
  check("regra tipos_dano presente", tipos !== undefined)
  check(
    "tipos_dano tem uma única fonte (p. 236)",
    tipos?.sources.length === 1 && tipos.sources[0].page === 236,
    tipos ? sourcesLabel(tipos) : "—"
  )
  note(
    "nenhuma regra/perícia/tabela tem mais de uma linha no indice_remissivo; o termo 'dano' da " +
      "regra tipos_dano aparece em p. 143, 149, 229, 230 e 236. sources/indexTerms continuam " +
      "refletindo apenas as fontes/termos do registro."
  )
}

function fixtureAccent(): void {
  header("Busca sem acento e sem caixa")
  const plain = Knowledge.searchRules({ query: "acerto critico", limit: 50 })
  const accented = Knowledge.searchRules({ query: "ACERTO CRÍTICO", limit: 50 })

  const key = (result: { type: string; id: string }) => `${result.type}:${result.id}`
  const plainKeys = plain.results.map(key)
  const accentedKeys = accented.results.map(key)

  console.log(`  "acerto critico": total ${plain.total}`)
  console.log(`  "ACERTO CRÍTICO": total ${accented.total}`)
  console.log(`  ids: ${plainKeys.join(", ")}`)

  check("mesmo total com e sem acento", plain.total === accented.total)
  check("mesmos ids na mesma ordem", JSON.stringify(plainKeys) === JSON.stringify(accentedKeys))
  check(
    "grafia original preservada",
    plain.results.some((result) => result.name === "Acerto Crítico")
  )
  check("canal index presente na regra", plain.results[0]?.matchedBy.includes("index") ?? false)
}

function fixtureTypesAndBooks(): void {
  header("Filtros de tipo e de livro")
  const pericias = Knowledge.searchRules({ query: "intimidacao", types: ["pericia"] })
  const regras = Knowledge.searchRules({ query: "intimidacao", types: ["regra"] })

  check("types=['pericia'] devolve apenas perícias", pericias.results.every((r) => r.type === "pericia"))
  check("types=['regra'] não devolve a perícia", regras.results.every((r) => r.type === "regra"))
  check(
    "indexOccurrences são superset (não somem com o filtro de tipo)",
    regras.indexOccurrences.length > 0
  )

  const eja = Knowledge.searchRules({ query: "dano", bookIds: ["t20_eja"] })
  const ameacas = Knowledge.searchRules({ query: "passos de dano", bookIds: ["ameacas_de_arton"] })
  check(
    "bookIds filtra indexOccurrences",
    eja.indexOccurrences.every((term) => term.bookId === "t20_eja")
  )
  check(
    "entidade sem fonte no livro pedido é excluída",
    ameacas.results.every((r) => r.sources.some((source) => source.bookId === "ameacas_de_arton"))
  )
}

function fixtureNonexistent(): void {
  header("Buscar 'xyzzy123' (não existe)")
  const response = Knowledge.searchRules({ query: "xyzzy123" })
  printResults(response)
  check("results vazio", response.results.length === 0)
  check("total 0", response.total === 0)
  check("indexOccurrences vazio", response.indexOccurrences.length === 0)
  check("indexOccurrencesTruncated false", response.indexOccurrencesTruncated === false)
}

function fixtureInjection(): void {
  header("Tentativa de injeção de SQL")
  const before = Regra.all().length
  let threw = false
  let results = -1
  try {
    results = Knowledge.searchRules({ query: "'; DELETE xyzzy; --" }).results.length
  } catch {
    threw = true
  }
  check("não lança exceção", !threw)
  check("nenhum resultado", results === 0)
  check("regras continua populada", Regra.all().length === before, `${Regra.all().length} linhas`)
}

// ── Demo ──────────────────────────────────────────────────────────────────────

function runDemo(): void {
  console.log("\n" + "═".repeat(76))
  console.log("  Knowledge Engine — Etapa 3 validation (searchRules)")
  console.log("═".repeat(76))

  fixtureIntimidacao()
  fixtureRegra()
  fixtureTabela()
  fixtureIndexOnly()
  fixtureMultiPage()
  fixtureAccent()
  fixtureTypesAndBooks()
  fixtureNonexistent()
  fixtureInjection()

  console.log("\n" + "═".repeat(76))
  if (failures === 0) {
    console.log("  ✓ Todas as verificações passaram.")
  } else {
    console.log(`  ✗ ${failures} verificação(ões) falharam.`)
    process.exitCode = 1
  }
  console.log("  Próximo passo: revisão humana (SPEC §11/Etapa 3).")
  console.log("═".repeat(76) + "\n")
}

// ── CLI ───────────────────────────────────────────────────────────────────────

function parseBookIds(raw?: string): string[] | undefined {
  if (!raw) return undefined
  const ids = raw
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0)
  return ids.length > 0 ? ids : undefined
}

function parseTypes(raw?: string): Knowledge.RuleEntityType[] | undefined {
  if (!raw) return undefined
  const types = raw
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0) as Knowledge.RuleEntityType[]
  return types.length > 0 ? types : undefined
}

function main(): void {
  const args = process.argv.slice(2)

  if (args[0] === "search" && args[1]) {
    const limit = args[2] ? Number.parseInt(args[2], 10) : undefined
    const response = Knowledge.searchRules({
      query: args[1],
      limit: Number.isNaN(limit) ? undefined : limit,
      bookIds: parseBookIds(args[3]),
      types: parseTypes(args[4]),
    })
    printResults(response, 100)
    return
  }

  if (args[0] === "occurrences" && args[1]) {
    const response = Knowledge.searchRules({
      query: args[1],
      limit: 50,
      bookIds: parseBookIds(args[2]),
    })
    console.log(JSON.stringify(response.indexOccurrences, null, 2))
    return
  }

  if (args[0] === "get" && args[1]) {
    const result = Knowledge.getEntity({
      id: args[1],
      type: args[2] as Knowledge.EntityType | undefined,
    })
    console.log(JSON.stringify(result, null, 2))
    return
  }

  if (args.length === 0) {
    runDemo()
    return
  }

  console.error("Usage:")
  console.error("  tsx scripts/validate-etapa3.ts                    # demo set")
  console.error("  tsx scripts/validate-etapa3.ts search <query> [limit] [bookIds] [types]")
  console.error("  tsx scripts/validate-etapa3.ts occurrences <query> [bookIds]")
  console.error("  tsx scripts/validate-etapa3.ts get <id> [type]")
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

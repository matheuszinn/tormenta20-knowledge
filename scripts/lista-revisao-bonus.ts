#!/usr/bin/env -S npx tsx
/**
 * Lista de trabalho da revisão de bônus (Etapas 2–7), lida do banco.
 *
 * Uso:
 *   tsx scripts/lista-revisao-bonus.ts --lote CAR                 # markdown
 *   tsx scripts/lista-revisao-bonus.ts --lote CAR --formato json
 *
 * Para cada alvo do lote (o atributo e as suas perícias), cada registro que
 * `search_effects` devolve: `tipo:id`, nome, livro, página, se há bônus
 * `structured` e o valor dele, `situational` atual, pré-requisitos em texto e os
 * alvos de lotes anteriores em que o registro já foi revisado.
 *
 * "Revisado em lote anterior" é ter linha em `revisao_bonus` para um alvo de um
 * lote que vem antes (ordem CAR, SAB, DES, INT, FOR, CON): valor, página e
 * pré-requisito não precisam ser conferidos de novo; `situational` é por alvo.
 * A saída não muda nada no banco nem no JSON.
 */

import { parseArgs } from "node:util"

import { Knowledge, RevisaoBonus } from "../src/ts/index.js"
import { TABLE_TO_MODEL } from "../src/ts/knowledge/effects.js"
import { LOTES, buscarTudo, type Lote } from "./lotes-revisao-bonus.js"

const USO = `uso: tsx scripts/lista-revisao-bonus.ts --lote ${Object.keys(LOTES).join("|")} [--formato md|json]`

function sair(mensagem: string): never {
  console.error(`${mensagem}\n${USO}`)
  process.exit(1)
}

function lerArgumentos(): { lote: Lote; formato: "md" | "json" } {
  let values: { lote?: string; formato?: string }
  try {
    ;({ values } = parseArgs({ options: { lote: { type: "string" }, formato: { type: "string", default: "md" } } }))
  } catch (error) {
    sair(`argumento inválido: ${(error as Error).message}`)
  }
  const lote = values.lote?.toUpperCase()
  if (lote === undefined || !Object.hasOwn(LOTES, lote)) sair("informe um lote válido em --lote")
  if (values.formato !== "md" && values.formato !== "json") sair("--formato aceita md ou json")
  return { lote: lote as Lote, formato: values.formato }
}

/** `tipo` público → tabela, o inverso de `TABLE_TO_ENTITY_TYPE`. */
const TABELA_DO_TIPO = new Map(Object.entries(Knowledge.TABLE_TO_ENTITY_TYPE).map(([tabela, tipo]) => [tipo, tabela]))

const porTabela = new Map<string, Map<string, Record<string, unknown>>>()

function registro(tabela: string, id: string): Record<string, unknown> {
  let registros = porTabela.get(tabela)
  if (!registros) {
    registros = new Map(TABLE_TO_MODEL[tabela]!.all().map((model) => [String(model.id), model.toH()]))
    porTabela.set(tabela, registros)
  }
  const achado = registros.get(id)
  if (!achado) throw new Error(`Registro ${tabela}.${id} veio da busca, mas não está na tabela ${tabela} do banco.`)
  return achado
}

function requisitoEmTexto(requisito: unknown): string {
  if (typeof requisito !== "object" || requisito === null) return `texto: ${String(requisito)}`
  const { type, ...resto } = requisito as Record<string, unknown>
  const campos = Object.entries(resto)
    .map(([chave, valor]) => `${chave}=${typeof valor === "object" ? JSON.stringify(valor) : String(valor)}`)
    .join(", ")
  return campos ? `${String(type)} (${campos})` : String(type)
}

function preRequisitos(dados: Record<string, unknown>): string[] {
  return ["prerequisites", "prerequisitos", "prerequisito"].flatMap((chave) =>
    dados[chave] ? [dados[chave]].flat().map(requisitoEmTexto) : []
  )
}

interface Linha {
  registro: string
  nome: string
  livros: string[]
  paginas: string[]
  structured: boolean
  valores: number[]
  situational: boolean | null
  condition: string | null
  preRequisitos: string[]
  revisadoEm: string[]
}

/** `tabela\0id` → alvos de lotes anteriores que têm linha em `revisao_bonus`. */
function revisadosAntes(lote: Lote): Map<string, string[]> {
  const nomes = Object.keys(LOTES) as Lote[]
  const revisados = new Map<string, string[]>()
  for (const anterior of nomes.slice(0, nomes.indexOf(lote))) {
    for (const alvo of LOTES[anterior]) {
      for (const revisao of RevisaoBonus.forAlvo(alvo)) {
        const chave = `${revisao.tabela}\u0000${revisao.registroId}`
        revisados.set(chave, [...(revisados.get(chave) ?? []), `${anterior}: ${alvo}`])
      }
    }
  }
  return revisados
}

function linhasDoAlvo(alvo: string, revisados: Map<string, string[]>): Linha[] {
  return buscarTudo(alvo).results.map((r) => {
    const tabela = TABELA_DO_TIPO.get(r.type)!
    const provados = r.effectEvidence.filter((e) => e.classification === "structured")
    return {
      registro: `${r.type}:${r.id}`,
      nome: r.name,
      livros: [...new Set(r.sources.flatMap((s) => s.bookName ?? s.bookId ?? []))],
      paginas: r.sources.flatMap((s) => (s.page === undefined ? [] : [`${s.bookAbbreviation ?? s.bookId ?? "?"} p${s.page}`])),
      structured: provados.length > 0,
      valores: [...new Set(provados.flatMap((e) => (e.value === undefined ? [] : [e.value])))],
      situational: r.situational,
      condition: r.condition ?? null,
      preRequisitos: preRequisitos(registro(tabela, r.id)),
      revisadoEm: revisados.get(`${tabela}\u0000${r.id}`) ?? [],
    }
  })
}

const celula = (texto: string): string => texto.replace(/\s+/g, " ").replace(/\|/g, "\\|")

function markdown(lote: Lote, alvos: { alvo: string; registros: Linha[] }[]): string {
  const saida = [`# Lote ${lote}: fontes a revisar`]
  for (const { alvo, registros } of alvos) {
    saida.push(
      "",
      `## ${alvo} (${registros.length})`,
      "",
      "| registro | nome | livro | página | structured | valor | situational | pré-requisitos | revisado antes |",
      "|---|---|---|---|---|---|---|---|---|"
    )
    for (const linha of registros) {
      const situacional = linha.situational === null ? "não revisado" : linha.situational ? `sim: ${linha.condition ?? "sem condição"}` : "não"
      saida.push(
        `| ${[
          linha.registro,
          linha.nome,
          linha.livros.join(", ") || "sem livro",
          linha.paginas.join(", ") || "sem página",
          linha.structured ? "sim" : "não",
          linha.valores.join(", ") || "—",
          situacional,
          linha.preRequisitos.join("; ") || "—",
          linha.revisadoEm.join(", ") || "—",
        ]
          .map(celula)
          .join(" | ")} |`
      )
    }
  }
  return saida.join("\n")
}

const { lote, formato } = lerArgumentos()
const revisados = revisadosAntes(lote)
const alvos = LOTES[lote].map((alvo) => ({ alvo, registros: linhasDoAlvo(alvo, revisados) }))
console.log(formato === "json" ? JSON.stringify({ lote, alvos }, null, 2) : markdown(lote, alvos))

#!/usr/bin/env -S npx tsx
/**
 * Validation script for Etapa 5 (MCP server / 4 tools).
 *
 * Usage:
 *   tsx scripts/validate-etapa5.ts                       # demo set (default)
 *   tsx scripts/validate-etapa5.ts tools                 # catálogo de ferramentas
 *   tsx scripts/validate-etapa5.ts call <tool> [json]     # uma chamada crua
 *   tsx scripts/validate-etapa5.ts search <query> [limit]
 *   tsx scripts/validate-etapa5.ts entity <id> [type]
 *   tsx scripts/validate-etapa5.ts effects <target> [limit]
 *   tsx scripts/validate-etapa5.ts rules <query> [limit]
 *   tsx scripts/validate-etapa5.ts stdio                 # só a pureza do stdout
 *   tsx scripts/validate-etapa5.ts db <caminho>           # só a opção --db
 *
 * The demo set proves the Etapa 5 contract against the real seeded DB:
 * - the 4 tools are listed with their JSON Schemas and read-only annotations;
 * - one real call per tool, printing the compact payload **and** the raw
 *   evidence (effect evidence, index terms, sources) so the human can audit it;
 * - the compact × verbose caps and the truncation flags;
 * - the failure semantics (empty = data, not found = data, invalid input =
 *   error without stack trace, injection = no crash);
 * - stdout purity of the spawned CLI (only JSON-RPC) and stderr-only logs;
 * - `--db` with a valid and with a bogus path;
 * - "same core": the tool answers equal `Knowledge.*` answers;
 * - the §13 acceptance criteria that belong to this Etapa.
 *
 * Exit code: 0 when every check passes, 1 on an unexpected exception or a
 * failed expectation. Nothing here replaces the maintainer's gate.
 */

import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { resolve } from "node:path"
import { Client, InMemoryTransport } from "@modelcontextprotocol/client"

import { Knowledge } from "../src/ts/index.js"
import { createMcpServer } from "../src/ts/mcp/server.js"
import {
  callTool,
  TOOL_DEFINITIONS,
  TOOL_NAMES,
  COMPACT_DESCRIPTION_MAX,
  COMPACT_EFFECT_EVIDENCE_MAX,
  COMPACT_INDEX_MAX,
  COMPACT_SOURCES_MAX,
  type ToolResult,
} from "../src/ts/mcp/tools/index.js"
import { USABLE_ENTITY_TYPES } from "../src/ts/mcp/validate.js"

// ── Helpers ───────────────────────────────────────────────────────────────────

let failures = 0
let checks = 0

const REPO_ROOT = resolve(import.meta.dirname, "..")
const CLI_SOURCE = resolve(REPO_ROOT, "src/ts/mcp/cli.ts")
const DB_PATH = resolve(REPO_ROOT, "db/tormenta20.sqlite3")

function header(title: string): void {
  console.log("\n" + "─".repeat(78))
  console.log(`  ${title}`)
  console.log("─".repeat(78))
}

function check(label: string, condition: boolean, detail = ""): void {
  checks += 1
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

function pretty(value: unknown, max = 1200): string {
  const text = JSON.stringify(value, null, 1)
  return text.length > max ? `${text.slice(0, max)} …` : text
}

/** Extracts the JSON body of a tool result (`content[0].text`). */
function body<T = Record<string, any>>(result: ToolResult): T {
  return JSON.parse(result.content[0].text) as T
}

/** Runs a tool through the SDK-free dispatcher and parses the envelope. */
async function invoke<T = Record<string, any>>(
  name: string,
  args: unknown
): Promise<{ result: ToolResult; payload: T }> {
  const result = await callTool(name, args)
  return { result, payload: body<T>(result) }
}

/** Collects every object key in a JSON value, to prove `score` is absent. */
function allKeys(value: unknown, out: Set<string> = new Set()): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) allKeys(item, out)
  } else if (value !== null && typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      out.add(key)
      allKeys(nested, out)
    }
  }
  return out
}

/** Looks like a stack trace or a source map leak. */
function looksLikeStack(text: string): boolean {
  return /^\s*at\s/m.test(text) || text.includes(".ts:") || text.includes(".js:")
}

// ── In-process MCP client ─────────────────────────────────────────────────────

interface InProcess {
  client: Client
  close: () => Promise<void>
}

/** Boots `createMcpServer()` over `InMemoryTransport` (real protocol, no process). */
async function bootInProcess(): Promise<InProcess> {
  const server = createMcpServer({ name: "tormenta20-validation", version: "validate" })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: "validate-etapa5", version: "1.0.0" })
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
  return {
    client,
    close: async () => {
      await client.close()
      await server.close()
    },
  }
}

async function callOverProtocol(
  client: Client,
  name: string,
  args: Record<string, unknown>
): Promise<{ isError: boolean; text: string; payload: any; annotations?: any }> {
  const result = await client.callTool({ name, arguments: args })
  const block = (result.content as Array<{ type: string; text?: string }>).find(
    (item) => item.type === "text"
  )
  const text = block?.text ?? ""
  let payload: any = null
  try {
    payload = JSON.parse(text)
  } catch {
    payload = null
  }
  return { isError: result.isError === true, text, payload }
}

// ── CLI child process ────────────────────────────────────────────────────────

interface CliRun {
  code: number | null
  stdout: string
  stderr: string
}

interface CliMessage {
  jsonrpc: "2.0"
  id?: number
  method?: string
  result?: any
  params?: unknown
}

const INITIALIZE: CliMessage = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "validate-etapa5", version: "1.0.0" },
  },
}

/**
 * Spawns the real CLI, sends a message sequence, waits for the answer to
 * `waitForId` (or for the process to exit), then closes stdin and collects
 * everything.
 */
async function runCli(
  args: string[],
  messages: CliMessage[] = [],
  waitForId?: number,
  env: Record<string, string> = {}
): Promise<CliRun> {
  const child = spawn(process.execPath, ["--import", "tsx", CLI_SOURCE, ...args], {
    cwd: REPO_ROOT,
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, TORMENTA20_DB_MODE: "", TORMENTA20_DB_PATH: "", ...env },
  })

  let stdout = ""
  let stderr = ""
  child.stdout.setEncoding("utf8")
  child.stderr.setEncoding("utf8")
  child.stdout.on("data", (chunk: string) => {
    stdout += chunk
  })
  child.stderr.on("data", (chunk: string) => {
    stderr += chunk
  })

  const exited = new Promise<number | null>((resolveExit) => {
    child.on("exit", (code) => resolveExit(code))
  })

  for (const message of messages) {
    child.stdin.write(`${JSON.stringify(message)}\n`)
  }

  if (messages.length > 0) {
    await new Promise<void>((resolveWait) => {
      const timer = setTimeout(resolveWait, 30_000)
      const done = (): void => {
        clearTimeout(timer)
        resolveWait()
      }
      if (waitForId === undefined) {
        done()
        return
      }
      const poll = (): void => {
        if (stdout.includes(`"id":${waitForId}`)) done()
      }
      child.stdout.on("data", poll)
      child.on("exit", done)
      poll()
    })
    child.stdin.end()
  }

  const code = await exited
  return { code, stdout, stderr }
}

/** Parses stdout line by line; `null` means a line is not JSON-RPC. */
function parseStdout(stdout: string): Array<CliMessage | null> {
  return stdout
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => {
      try {
        const message = JSON.parse(line) as CliMessage
        return message.jsonrpc === "2.0" ? message : null
      } catch {
        return null
      }
    })
}

// ── Fixtures ─────────────────────────────────────────────────────────────────

async function fixtureToolCatalogue(): Promise<void> {
  header("tools/list — as 4 ferramentas do SPEC §7")
  const session = await bootInProcess()
  try {
    const { tools } = await session.client.listTools()
    console.log(`  nomes: ${tools.map((tool) => tool.name).join(", ")}`)

    check(
      "exatamente as 4 ferramentas, na ordem canônica",
      JSON.stringify(tools.map((tool) => tool.name)) === JSON.stringify([...TOOL_NAMES])
    )
    check("cada ferramenta publica um JSON Schema de objeto", tools.every((tool) => {
      const schema = tool.inputSchema as any
      return schema?.type === "object" && schema.properties !== undefined
    }))
    check(
      "todas são somente-leitura e idempotentes (auto-aprovação no host)",
      tools.every(
        (tool) =>
          tool.annotations?.readOnlyHint === true &&
          tool.annotations?.destructiveHint === false &&
          tool.annotations?.idempotentHint === true &&
          tool.annotations?.openWorldHint === false
      )
    )

    const searchKnowledge = tools.find((tool) => tool.name === "search_knowledge")!
      .inputSchema as any
    const typeEnum: string[] = searchKnowledge.properties.types.items.enum
    // A contagem vem do registro (src/schema/tabelas.json), não de um número
    // fixo: uma tabela nova (como `municoes`) muda o total sem quebrar nada.
    check(
      `search_knowledge publica os ${USABLE_ENTITY_TYPES.length} EntityType utilizáveis do registro`,
      typeEnum.length === USABLE_ENTITY_TYPES.length &&
        USABLE_ENTITY_TYPES.every((type) => typeEnum.includes(type)) &&
        typeEnum.includes("pericia") &&
        typeEnum.includes("tabela"),
      `${typeEnum.length} valores`
    )
    check(
      "criatura é aceito; npc não (não há tabela própria)",
      typeEnum.includes("criatura") && !typeEnum.includes("npc")
    )
    check(
      "search_knowledge exige apenas `query` e fecha additionalProperties",
      JSON.stringify(searchKnowledge.required) === JSON.stringify(["query"]) &&
        searchKnowledge.additionalProperties === false,
      `properties: ${Object.keys(searchKnowledge.properties).join(",")}`
    )

    const getEntity = tools.find((tool) => tool.name === "get_entity")!.inputSchema as any
    check(
      "get_entity não tem `verbose` (sempre completo)",
      Object.keys(getEntity.properties).sort().join(",") === "id,type"
    )

    const searchEffects = tools.find((tool) => tool.name === "search_effects")!.inputSchema as any
    check(
      "search_effects aceita target/operation/entityTypes/minValue/maxValue",
      ["target", "operation", "entityTypes", "minValue", "maxValue"].every(
        (key) => searchEffects.properties[key] !== undefined
      )
    )
    check(
      "search_effects restringe operation a bonus|penalty|any",
      JSON.stringify(searchEffects.properties.operation.enum) ===
        JSON.stringify(["bonus", "penalty", "any"])
    )

    const searchRules = tools.find((tool) => tool.name === "search_rules")!.inputSchema as any
    check(
      "search_rules restringe types a regra|tabela|pericia",
      JSON.stringify(searchRules.properties.types.items.enum) ===
        JSON.stringify(["regra", "tabela", "pericia"])
    )

    console.log("\n  schema de search_effects (como o cliente vê):")
    console.log(pretty(searchEffects, 1600).replace(/^/gm, "  "))
    note(`catálogo do dispatcher puro tem ${TOOL_DEFINITIONS.length} definições (${TOOL_DEFINITIONS.map((tool) => tool.name).join(", ")})`)
  } finally {
    await session.close()
  }
}

async function fixtureSearchKnowledge(): Promise<void> {
  header("search_knowledge — compacto, com fontes e canais")
  const { payload } = await invoke<any>("search_knowledge", { query: "intimidacao", limit: 5 })
  console.log(pretty(payload, 1500).replace(/^/gm, "  "))

  check("total > returned", payload.total > payload.returned, `${payload.total} > ${payload.returned}`)
  check("returned == limit", payload.returned === 5)
  check(
    "todo resultado tem id, type, name, matchedBy e sources",
    payload.results.every(
      (result: any) =>
        typeof result.id === "string" &&
        typeof result.type === "string" &&
        typeof result.name === "string" &&
        Array.isArray(result.matchedBy) &&
        Array.isArray(result.sources)
    )
  )
  check(
    `descrição compacta ≤ ${COMPACT_DESCRIPTION_MAX} caracteres`,
    payload.results.every(
      (result: any) =>
        result.description === undefined || result.description.length <= COMPACT_DESCRIPTION_MAX
    )
  )
  check(
    `no máximo ${COMPACT_SOURCES_MAX} fontes por resultado`,
    payload.results.every((result: any) => result.sources.length <= COMPACT_SOURCES_MAX)
  )
  check(
    // Convenção "proveniência sem página": sem linha no índice, a fonte traz o
    // livro (de `livro_id`) e omite `page`. Nunca se inventa página.
    "fontes compactas trazem bookId e formatted; page é número quando existe",
    payload.results.every((result: any) =>
      result.sources.every(
        (source: any) =>
          typeof source.bookId === "string" &&
          typeof source.formatted === "string" &&
          (source.page === undefined || typeof source.page === "number")
      )
    )
  )
  check("`score` nunca aparece no payload", !allKeys(payload).has("score"))

  const first = payload.results[0]
  check(
    "primeiro resultado é a perícia Intimidação (T20 - EJA p. 126)",
    first.type === "pericia" && first.id === "intimidacao",
    `${first.type}:${first.id} — ${first.sources[0]?.formatted ?? "sem fonte"}`
  )
}

async function fixtureVerbose(): Promise<void> {
  header("compacto × verbose — o mesmo resultado, sem perda silenciosa")
  const compact = (await invoke<any>("search_knowledge", { query: "adaga", limit: 1 })).payload
  const verbose = (
    await invoke<any>("search_knowledge", { query: "adaga", limit: 1, verbose: true })
  ).payload
  const expectation = Knowledge.getEntity({ id: "adaga" })

  console.log(`  compacto: ${JSON.stringify(compact.results[0].description?.length)} caracteres`)
  console.log(`  verbose:  ${JSON.stringify(verbose.results[0].description?.length)} caracteres`)

  check(
    "o verbose devolve a descrição inteira de adaga",
    verbose.results[0].description === expectation?.description
  )
  check(
    "o verbose devolve bookName/bookAbbreviation nas fontes",
    verbose.results[0].sources[0].bookName !== undefined &&
      verbose.results[0].sources[0].bookAbbreviation !== undefined
  )
  check(
    "o compacto corta a descrição em 200 caracteres",
    compact.results[0].description.length <= COMPACT_DESCRIPTION_MAX
  )

  const effectsCompact = (await invoke<any>("search_effects", { target: "dano", limit: 50 })).payload
  const effectsVerbose = (
    await invoke<any>("search_effects", { target: "dano", limit: 50, verbose: true })
  ).payload
  const truncated = effectsCompact.results.filter(
    (result: any) => result.effectEvidenceTruncated === true
  )
  check(
    `effectEvidence ≤ ${COMPACT_EFFECT_EVIDENCE_MAX} no compacto`,
    effectsCompact.results.every(
      (result: any) => result.effectEvidence.length <= COMPACT_EFFECT_EVIDENCE_MAX
    ),
    `${truncated.length} resultado(s) com corte sinalizado`
  )
  check(
    "todo resultado cortado tem exatamente o cap e a flag ligada",
    truncated.every((result: any) => result.effectEvidence.length === COMPACT_EFFECT_EVIDENCE_MAX)
  )
  check(
    "effectEvidence ≤ 10 no verbose",
    effectsVerbose.results.every((result: any) => result.effectEvidence.length <= 10)
  )
}

async function fixtureGetEntity(): Promise<void> {
  header("get_entity — acerto completo e ausência como dado")
  const hit = (await invoke<any>("get_entity", { id: "adaga" })).payload
  console.log(pretty(hit, 900).replace(/^/gm, "  "))
  check("found: true", hit.found === true)
  check(
    "entidade completa, com fontes (livro + página)",
    hit.entity?.sources?.[0]?.bookId === "t20_eja" && hit.entity?.sources?.[0]?.page === 152,
    `${hit.entity?.sources?.[0]?.formatted}`
  )
  check(
    "a descrição não é truncada",
    hit.entity?.description === Knowledge.getEntity({ id: "adaga" })?.description,
    `${hit.entity?.description?.length ?? 0} caracteres`
  )
  check("`matchedBy` vazio: consulta por id não é casamento de busca", hit.entity?.matchedBy?.length === 0)

  const miss = await invoke<any>("get_entity", { id: "xyzzy123" })
  console.log(`  ausência: ${JSON.stringify(miss.payload)}`)
  check("id inexistente devolve found: false", miss.payload.found === false)
  check("a ausência NÃO é erro (isError ausente)", miss.result.isError === undefined)
  check("a nota de ausência é PT-BR e nomeia o id", miss.payload.note?.includes("xyzzy123"))
}

async function fixtureSearchEffects(): Promise<void> {
  header("search_effects — evidência classificada (structured × text_match)")
  const { payload } = await invoke<any>("search_effects", { target: "Intimidação", limit: 20 })
  console.log(
    `  query: ${JSON.stringify(payload.query)} | total: ${payload.total} | returned: ${payload.returned}`
  )
  for (const result of payload.results) {
    console.log(`    • ${result.type}:${result.id} — ${result.name} — ${result.matchedBy.join(",")}`)
    for (const evidence of result.effectEvidence) {
      console.log(
        `        ${evidence.classification} | ${evidence.operation ?? "sem operação"} | ${
          evidence.target ?? "sem alvo"
        } | ${evidence.value ?? "sem valor"} | ${evidence.source ?? "?"} | ${JSON.stringify(evidence.text)}`
      )
    }
  }

  const evidence = payload.results.flatMap((result: any) => result.effectEvidence)
  check("total > 0", payload.total > 0, `${payload.total} entidades`)
  check(
    "toda evidência carrega classification",
    evidence.length > 0 &&
      evidence.every((item: any) =>
        ["structured", "text_match", "unclassified"].includes(item.classification)
      ),
    `${evidence.length} itens`
  )

  const macabra = payload.results.find((result: any) => result.id === "macabra")
  const structured = macabra?.effectEvidence.find(
    (item: any) => item.source === "melhorias.efeito.intimidacao_bonus"
  )
  check(
    "melhoria:macabra — intimacao_bonus é structured, +2, bônus",
    structured?.classification === "structured" &&
      structured.value === 2 &&
      structured.operation === "bonus" &&
      structured.target === "intimidacao",
    structured ? `${structured.target}=${structured.value} (${structured.operation})` : "ausente"
  )

  const bounded = (await invoke<any>("search_effects", { minValue: 2, limit: 10 })).payload
  const boundedEvidence = bounded.results.flatMap((result: any) => result.effectEvidence)
  check(
    "minValue=2: todo item devolvido tem valor ≥ 2 (itens sem valor não são apresentados)",
    boundedEvidence.length > 0 &&
      boundedEvidence.every((item: any) => item.value !== undefined && item.value >= 2),
    `${bounded.total} entidades, ${boundedEvidence.length} itens`
  )

  const explicit = (await invoke<any>("search_effects", { target: "Percepção", limit: 3 })).payload
  check(
    "a fonte de cada evidência é um caminho de dado (tabela.coluna.caminho)",
    explicit.results
      .flatMap((result: any) => result.effectEvidence)
      .every((item: any) => typeof item.source === "string" && item.source.includes("."))
  )
}

async function fixtureSearchRules(): Promise<void> {
  header("search_rules — matchKind e índice remissivo como localização")
  const { payload } = await invoke<any>("search_rules", { query: "intimidacao", limit: 5 })
  console.log(
    `  total: ${payload.total} | indexOccurrences: ${payload.indexOccurrences.length} | truncado: ${payload.indexOccurrencesTruncated}`
  )
  for (const result of payload.results) {
    const terms = result.indexTerms.map((term: any) => `p.${term.page} ${term.term}`).join("; ")
    console.log(
      `    • ${result.type}:${result.id} — matchKind=${result.matchKind} — matchedBy=${result.matchedBy.join(",")}${
        terms ? ` — índice: ${terms}` : ""
      }`
    )
  }

  check("total > 0", payload.total > 0, `${payload.total} resultados`)
  check(
    "todo resultado carrega matchKind content|index",
    payload.results.every((result: any) => ["content", "index"].includes(result.matchKind))
  )
  check(
    "resultado index-only não carrega evidence (ocorrência ≠ confirmação)",
    payload.results
      .filter((result: any) => result.matchKind === "index")
      .every((result: any) => result.evidence === undefined)
  )
  check(
    `indexOccurrences ≤ ${COMPACT_INDEX_MAX} no compacto, com flag`,
    payload.indexOccurrences.length <= COMPACT_INDEX_MAX &&
      typeof payload.indexOccurrencesTruncated === "boolean"
  )

  const wide = (await invoke<any>("search_rules", { query: "condicao", limit: 5 })).payload
  const wideVerbose = (
    await invoke<any>("search_rules", { query: "condicao", limit: 5, verbose: true })
  ).payload
  console.log(
    `  "condicao": compacto ${wide.indexOccurrences.length} (truncado=${wide.indexOccurrencesTruncated}) × verbose ${wideVerbose.indexOccurrences.length}`
  )
  check(
    "o corte do índice é anunciado, não silenciado",
    wide.indexOccurrences.length >= wideVerbose.indexOccurrences.length ||
      wide.indexOccurrencesTruncated === true
  )
}

async function fixtureFailureSemantics(): Promise<void> {
  header("Semântica de falha — vazio é dado, inválido é erro")
  const empty = await invoke<any>("search_knowledge", { query: "xyzzy-bananinha" })
  console.log(`  vazio: ${JSON.stringify(empty.payload)}`)
  check("resultado vazio não é erro", empty.result.isError === undefined)
  check(
    "resultado vazio traz total 0, results [] e nota PT-BR",
    empty.payload.total === 0 &&
      empty.payload.results.length === 0 &&
      empty.payload.note?.includes("Nenhum resultado na base")
  )

  // A busca tolera erro de digitação (Etapa 8): "delete" pode casar
  // `deleite_magico` pelo nome. O que importa é que nada vire SQL executado:
  // cada resultado é uma entidade real, achada por campo de texto, e a base
  // fica igual antes e depois.
  const before = Knowledge.searchKnowledge({ query: "adaga", limit: 50 })
  const injection = await invoke<any>("search_knowledge", { query: "'; DELETE xyzzy; --" })
  check("injeção de SQL não lança", injection.result.isError === undefined)
  check(
    "injeção só devolve entidades reais achadas por texto",
    injection.payload.results.every(
      (result: any) =>
        Knowledge.getEntity({ id: result.id, type: result.type }) !== null &&
        Array.isArray(result.matchedBy) &&
        result.matchedBy.length > 0
    ),
    `${injection.payload.total} resultado(s): ${injection.payload.results.map((r: any) => r.id).join(", ") || "—"}`
  )
  const after = Knowledge.searchKnowledge({ query: "adaga", limit: 50 })
  check(
    "a base continua íntegra depois da injeção",
    Knowledge.getEntity({ id: "adaga" }) !== null &&
      (after.total ?? 0) > 0 &&
      after.total === before.total &&
      JSON.stringify(after.results.map((r) => r.id)) === JSON.stringify(before.results.map((r) => r.id))
  )

  const invalid: Array<[string, unknown]> = [
    ["search_knowledge", { query: "" }],
    ["search_knowledge", { query: "x", limit: -1 }],
    ["search_knowledge", { query: "x", types: ["npc"] }],
    ["get_entity", { id: "" }],
    ["search_effects", { minValue: 5, maxValue: 2 }],
    ["search_effects", { operation: "talvez" }],
    ["search_rules", { query: "x", types: ["arma"] }],
  ]
  for (const [name, args] of invalid) {
    const outcome = await invoke(name, args)
    const error = outcome.payload as any
    const clean = !looksLikeStack(outcome.result.content[0].text)
    check(
      `${name} ${JSON.stringify(args)} → erro PT-BR sem stack trace`,
      outcome.result.isError === true && error.error === "INVALID_INPUT" && clean,
      error.message
    )
  }

  const unknownTool = await callTool("drop_tables", {})
  check(
    "ferramenta desconhecida é erro controlado",
    unknownTool.isError === true && body<any>(unknownTool).error === "UNKNOWN_TOOL"
  )
}

async function fixtureSameCore(): Promise<void> {
  header("Mesmo núcleo — ferramenta e Knowledge.* respondem igual (SPEC §13)")
  const viaTool = (await invoke<any>("search_knowledge", { query: "intimidacao", limit: 7 })).payload
  const viaLibrary = Knowledge.searchKnowledge({ query: "intimidacao", limit: 7 })
  check(
    "search_knowledge == Knowledge.searchKnowledge",
    JSON.stringify(viaTool.results.map((result: any) => `${result.type}:${result.id}`)) ===
      JSON.stringify(viaLibrary.results.map((result) => `${result.type}:${result.id}`)) &&
      viaTool.total === viaLibrary.total,
    `${viaLibrary.results.length} resultados, total ${viaLibrary.total}`
  )

  const effectsTool = (await invoke<any>("search_effects", { target: "Intimidação", limit: 5 })).payload
  const effectsLibrary = Knowledge.searchEffects({ target: "Intimidação", limit: 5 })
  check(
    "search_effects == Knowledge.searchEffects",
    JSON.stringify(effectsTool.results.map((result: any) => `${result.type}:${result.id}`)) ===
      JSON.stringify(effectsLibrary.results.map((result) => `${result.type}:${result.id}`)) &&
      effectsTool.total === effectsLibrary.total
  )

  const rulesTool = (await invoke<any>("search_rules", { query: "intimidacao", limit: 5 })).payload
  const rulesLibrary = Knowledge.searchRules({ query: "intimidacao", limit: 5 })
  check(
    "search_rules == Knowledge.searchRules",
    JSON.stringify(rulesTool.results.map((result: any) => `${result.type}:${result.id}:${result.matchKind}`)) ===
      JSON.stringify(
        rulesLibrary.results.map((result) => `${result.type}:${result.id}:${result.matchKind}`)
      )
  )

  const entityTool = (await invoke<any>("get_entity", { id: "adaga" })).payload
  check(
    "get_entity == Knowledge.getEntity",
    entityTool.entity?.description === Knowledge.getEntity({ id: "adaga" })?.description
  )

  const accented = (await invoke<any>("search_knowledge", { query: "Intimidação", limit: 7 })).payload
  check(
    "acentos e caixa não mudam ids nem ordem",
    JSON.stringify(accented.results.map((result: any) => result.id)) ===
      JSON.stringify(viaTool.results.map((result: any) => result.id))
  )
}

async function fixtureStdio(): Promise<void> {
  header("stdio — stdout puro, logs no stderr, saída limpa")
  const run = await runCli(
    [],
    [
      INITIALIZE,
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
      {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "get_entity", arguments: { id: "adaga" } },
      },
    ],
    3
  )

  const lines = parseStdout(run.stdout)
  console.log(`  stdout: ${lines.length} linha(s) JSON-RPC | stderr: ${run.stderr.split("\n").length} linha(s)`)
  console.log(`  stderr[0]: ${run.stderr.split("\n")[0]}`)

  check("todas as linhas de stdout são JSON-RPC 2.0", lines.every((line) => line !== null))
  check("nenhum ruído de log no stdout", !run.stdout.includes("[tanna-toh-mcp]"))
  check("o relatório de inicialização vai para o stderr", run.stderr.includes("[tanna-toh-mcp] biblioteca-de-tanna-toh"))
  check(
    "o stderr informa modo e caminho resolvido do banco",
    run.stderr.includes("modo: built_in") && run.stderr.includes("tormenta20.sqlite3")
  )

  const listed = lines.find((line) => line?.id === 2)
  check(
    "tools/list responde com as 4 ferramentas",
    listed?.result?.tools?.length === 4,
    listed?.result?.tools?.map((tool: any) => tool.name).join(", ")
  )

  const called = lines.find((line) => line?.id === 3)
  const payload = JSON.parse(called?.result?.content?.[0]?.text ?? "{}")
  check("tools/call responde com a entidade", payload.found === true && payload.entity?.id === "adaga")

  check("o processo encerra com código 0 quando o stdin fecha", run.code === 0, `exit=${run.code}`)
}

async function fixtureDbOption(): Promise<void> {
  header("--db e modo do banco")
  check("o banco do repositório existe", existsSync(DB_PATH), DB_PATH)

  const valid = await runCli(
    ["--db", DB_PATH],
    [
      INITIALIZE,
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} },
    ],
    2
  )
  check("--db <banco real> serve normalmente e sai 0", valid.code === 0, `exit=${valid.code}`)
  check("o stderr registra o caminho absoluto usado", valid.stderr.includes(DB_PATH))

  const bogus = await runCli(["--db", resolve(REPO_ROOT, "db/nao-existe.sqlite3")])
  check("--db <inexistente> sai != 0", bogus.code !== 0, `exit=${bogus.code}`)
  check("a mensagem é clara e PT-BR", bogus.stderr.includes("banco de dados não encontrado"))
  check("nenhum stack trace vazou", !looksLikeStack(bogus.stderr))
  check("o erro foi para o stderr, não para o stdout", bogus.stdout.trim().length === 0)

  const notSqlite = await runCli(["--db", resolve(REPO_ROOT, "package.json")])
  check(
    "--db <arquivo não SQLite> é recusado pela magic byte",
    notSqlite.code !== 0 && notSqlite.stderr.includes("não é um banco SQLite válido")
  )

  const writable = await runCli([], [], undefined, { TORMENTA20_DB_MODE: "create_on_build" })
  check(
    'modo removido (create_on_build) é recusado',
    writable.code !== 0 && writable.stderr.includes('TORMENTA20_DB_MODE="create_on_build" foi removido no 2.0.0')
  )

  const noPath = await runCli([], [], undefined, { TORMENTA20_DB_MODE: "path" })
  check(
    'modo "path" sem TORMENTA20_DB_PATH é recusado',
    noPath.code !== 0 && noPath.stderr.includes("TORMENTA20_DB_PATH")
  )
}

// ── Demo ──────────────────────────────────────────────────────────────────────

async function runDemo(): Promise<void> {
  console.log("\n" + "═".repeat(78))
  console.log("  Knowledge Engine — Etapa 5 validation (servidor MCP)")
  console.log("═".repeat(78))

  await fixtureToolCatalogue()
  await fixtureSearchKnowledge()
  await fixtureVerbose()
  await fixtureGetEntity()
  await fixtureSearchEffects()
  await fixtureSearchRules()
  await fixtureFailureSemantics()
  await fixtureSameCore()
  await fixtureStdio()
  await fixtureDbOption()

  console.log("\n" + "═".repeat(78))
  if (failures === 0) {
    console.log(`  ✓ Todas as ${checks} verificações passaram.`)
  } else {
    console.log(`  ✗ ${failures} de ${checks} verificação(ões) falharam.`)
    process.exitCode = 1
  }
  console.log("  Próximo passo: revisão humana (SPEC §11/Etapa 5).")
  console.log("═".repeat(78) + "\n")
}

// ── CLI ───────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const args = process.argv.slice(2)

  if (args.length === 0) {
    await runDemo()
    return
  }

  if (args[0] === "tools") {
    console.log(JSON.stringify(TOOL_DEFINITIONS, null, 2))
    return
  }

  if (args[0] === "call" && args[1]) {
    const parsed = args[2] ? JSON.parse(args[2]) : {}
    const outcome = await invoke(args[1], parsed)
    console.log(JSON.stringify(outcome.payload, null, 2))
    if (outcome.result.isError) process.exitCode = 1
    return
  }

  if (args[0] === "search" && args[1]) {
    const limit = args[2] ? Number.parseInt(args[2], 10) : undefined
    const outcome = await invoke("search_knowledge", {
      query: args[1],
      limit: Number.isNaN(limit as number) ? undefined : limit,
    })
    console.log(JSON.stringify(outcome.payload, null, 2))
    return
  }

  if (args[0] === "entity" && args[1]) {
    const outcome = await invoke("get_entity", { id: args[1], type: args[2] })
    console.log(JSON.stringify(outcome.payload, null, 2))
    return
  }

  if (args[0] === "effects" && args[1]) {
    const limit = args[2] ? Number.parseInt(args[2], 10) : undefined
    const outcome = await invoke("search_effects", {
      target: args[1],
      limit: Number.isNaN(limit as number) ? undefined : limit,
    })
    console.log(JSON.stringify(outcome.payload, null, 2))
    return
  }

  if (args[0] === "rules" && args[1]) {
    const limit = args[2] ? Number.parseInt(args[2], 10) : undefined
    const outcome = await invoke("search_rules", {
      query: args[1],
      limit: Number.isNaN(limit as number) ? undefined : limit,
    })
    console.log(JSON.stringify(outcome.payload, null, 2))
    return
  }

  if (args[0] === "stdio") {
    await fixtureStdio()
    process.exitCode = failures === 0 ? 0 : 1
    return
  }

  if (args[0] === "db") {
    await fixtureDbOption()
    process.exitCode = failures === 0 ? 0 : 1
    return
  }

  console.error("Usage:")
  console.error("  tsx scripts/validate-etapa5.ts                       # demo set")
  console.error("  tsx scripts/validate-etapa5.ts tools                 # catálogo de ferramentas")
  console.error("  tsx scripts/validate-etapa5.ts call <tool> [json]    # uma chamada crua")
  console.error("  tsx scripts/validate-etapa5.ts search <query> [limit]")
  console.error("  tsx scripts/validate-etapa5.ts entity <id> [type]")
  console.error("  tsx scripts/validate-etapa5.ts effects <target> [limit]")
  console.error("  tsx scripts/validate-etapa5.ts rules <query> [limit]")
  console.error("  tsx scripts/validate-etapa5.ts stdio                 # pureza do stdout")
  console.error("  tsx scripts/validate-etapa5.ts db                    # opção --db")
  process.exitCode = 1
}

try {
  await main()
} catch (error) {
  failures += 1
  console.error("\n✗ Unexpected exception during validation:")
  console.error(error instanceof Error ? error.stack ?? error.message : String(error))
  process.exitCode = 1
}

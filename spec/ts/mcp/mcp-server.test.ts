import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process"
import { existsSync } from "node:fs"
import { resolve } from "node:path"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { Client, InMemoryTransport } from "@modelcontextprotocol/client"
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio"
import { createMcpServer } from "../../../src/ts/mcp/server.js"
import {
  callTool,
  TOOL_DEFINITIONS,
  TOOL_NAMES,
  type ToolResult,
} from "../../../src/ts/mcp/tools/index.js"
import { searchKnowledge } from "../../../src/ts/knowledge/search.js"
import { getEntity } from "../../../src/ts/knowledge/search.js"

// ── Harness ───────────────────────────────────────────────────────────────────

const REPO_ROOT = resolve(import.meta.dirname, "../../..")
const CLI_SOURCE = resolve(REPO_ROOT, "src/ts/mcp/cli.ts")
const DB_PATH = resolve(REPO_ROOT, "db/tormenta20.sqlite3")

/** One tool result, normalised for assertions. */
interface CallOutcome {
  isError: boolean
  text: string
  /** Parsed `content[0].text`; asserts it is valid JSON on first use. */
  json: <T = Record<string, any>>() => T
}

async function call(
  client: Client,
  name: string,
  args: Record<string, unknown>
): Promise<CallOutcome> {
  const result = await client.callTool({ name, arguments: args })
  const content = (result.content ?? []) as Array<{ type: string; text?: string }>
  const block = content.find((item) => item.type === "text")
  const text = block?.text ?? ""
  return {
    isError: result.isError === true,
    text,
    json: <T>() => JSON.parse(text) as T,
  }
}

/** Recursively collects every object key in a JSON value. */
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

let server: ReturnType<typeof createMcpServer>
let client: Client

beforeAll(async () => {
  server = createMcpServer({ name: "tormenta20-test", version: "test" })
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  client = new Client({ name: "vitest-inprocess", version: "1.0.0" })
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
})

afterAll(async () => {
  await client.close()
  await server.close()
})

// ── 0. initialize: atribuição ao conteúdo ────────────────────────────────────

describe("initialize", () => {
  it("as instructions do servidor atribuem o conteúdo à Jambô Editora", () => {
    const instructions = client.getInstructions() ?? ""
    expect(instructions).toContain("Jambô Editora")
    expect(instructions).toContain("https://jamboeditora.com.br")
  })
})

// ── 1. tools/list ─────────────────────────────────────────────────────────────

describe("tools/list", () => {
  it("expõe exatamente as 4 ferramentas do SPEC §7, na ordem canônica", async () => {
    const { tools } = await client.listTools()
    expect(tools.map((tool) => tool.name)).toEqual([
      "search_knowledge",
      "get_entity",
      "search_effects",
      "search_rules",
    ])
    expect(tools.map((tool) => tool.name)).toEqual([...TOOL_NAMES])
  })

  it("publica o JSON Schema de entrada de cada ferramenta, sem raw shape", async () => {
    const { tools } = await client.listTools()
    const byName = new Map(tools.map((tool) => [tool.name, tool]))

    const searchKnowledge = byName.get("search_knowledge")!.inputSchema as any
    expect(searchKnowledge.type).toBe("object")
    expect(searchKnowledge.required).toEqual(["query"])
    expect(Object.keys(searchKnowledge.properties).sort()).toEqual([
      "bookIds",
      "creatureType",
      "includeIndex",
      "limit",
      "movement",
      "ndMax",
      "ndMin",
      "offset",
      "query",
      "types",
      "verbose",
    ])
    expect(searchKnowledge.additionalProperties).toBe(false)
    // The 33 usable types are published as an enum; the reserved one is not.
    const typeEnum: string[] = searchKnowledge.properties.types.items.enum
    expect(typeEnum).toHaveLength(33)
    expect(typeEnum).toContain("pericia")
    expect(typeEnum).toContain("tabela")
    expect(typeEnum).toContain("criatura")
    expect(typeEnum).not.toContain("npc")

    const getEntitySchema = byName.get("get_entity")!.inputSchema as any
    expect(getEntitySchema.required).toEqual(["id"])
    // `get_entity` is always complete: no `verbose` (amendment 4 §2).
    expect(Object.keys(getEntitySchema.properties).sort()).toEqual(["id", "type"])

    const searchEffectsSchema = byName.get("search_effects")!.inputSchema as any
    expect(Object.keys(searchEffectsSchema.properties).sort()).toEqual([
      "bookIds",
      "character",
      "classId",
      "entityTypes",
      "limit",
      "maxValue",
      "minValue",
      "offset",
      "operation",
      "originId",
      "target",
      "verbose",
    ])
    expect(searchEffectsSchema.properties.operation.enum).toEqual(["bonus", "penalty", "any"])
    expect(searchEffectsSchema.properties.classId.type).toBe("string")
    expect(searchEffectsSchema.properties.classId.minLength).toBe(1)
    expect(searchEffectsSchema.properties.originId.type).toBe("string")
    expect(searchEffectsSchema.properties.originId.minLength).toBe(1)
    expect(searchEffectsSchema.required).toEqual([])

    const searchRulesSchema = byName.get("search_rules")!.inputSchema as any
    expect(searchRulesSchema.required).toEqual(["query"])
    expect(searchRulesSchema.properties.types.items.enum).toEqual(["regra", "tabela", "pericia"])
  })

  it("pagina as três buscas com `offset`: as páginas somam `total`, sem repetir", async () => {
    const calls = [
      ["search_knowledge", { query: "Intimidação" }],
      ["search_effects", { target: "Intimidação" }],
      ["search_rules", { query: "teste" }],
    ] as const
    for (const [name, args] of calls) {
      const first = JSON.parse((await callTool(name, { ...args, limit: 50 })).content[0]!.text)
      expect(first.total, name).toBeGreaterThan(50)
      const seen = new Set<string>()
      for (let offset = 0; offset < first.total; offset += 50) {
        const page = JSON.parse((await callTool(name, { ...args, limit: 50, offset })).content[0]!.text)
        expect(page.total, name).toBe(first.total)
        for (const result of page.results) seen.add(`${result.type}:${result.id}`)
      }
      expect(seen.size, name).toBe(first.total)
      const past = JSON.parse((await callTool(name, { ...args, offset: first.total })).content[0]!.text)
      expect(past.returned, name).toBe(0)
    }
    const invalid = await callTool("search_effects", { target: "Intimidação", offset: -1 })
    expect(invalid.isError).toBe(true)
  }, 60_000)

  it("marca as 4 ferramentas como somente-leitura (auto-aprovação no host)", async () => {
    const { tools } = await client.listTools()
    for (const tool of tools) {
      expect(tool.annotations?.readOnlyHint).toBe(true)
      expect(tool.annotations?.destructiveHint).toBe(false)
      expect(tool.annotations?.idempotentHint).toBe(true)
      expect(tool.annotations?.openWorldHint).toBe(false)
      expect(tool.description).toMatch(/verbose|found: false|matchKind/)
    }
  })
})

// ── 2. search_knowledge ───────────────────────────────────────────────────────

describe("search_knowledge", () => {
  it("devolve resultados com sources, matchedBy e descrição compacta", async () => {
    const outcome = await call(client, "search_knowledge", { query: "intimidacao", limit: 5 })
    expect(outcome.isError).toBe(false)
    const payload = outcome.json<any>()

    expect(payload.query).toBe("intimidacao")
    expect(payload.total).toBeGreaterThan(payload.returned)
    expect(payload.returned).toBe(5)
    expect(payload.results.length).toBe(5)

    const first = payload.results[0]
    expect(first.type).toBe("pericia")
    expect(first.id).toBe("intimidacao")
    expect(first.matchedBy.length).toBeGreaterThan(0)
    expect(first.sources.length).toBeGreaterThan(0)
    // Compact sources carry the filter key and a readable label only.
    expect(Object.keys(first.sources[0]).sort()).toEqual(["bookId", "formatted", "page"])
    expect(first.sources[0].page).toBe(126)
    expect(first.description.length).toBeLessThanOrEqual(200)
  })

  it("nunca devolve `score`, nem no compacto nem no verbose", async () => {
    for (const verbose of [false, true]) {
      const payload = (await call(client, "search_knowledge", { query: "adaga", verbose })).json<any>()
      expect(allKeys(payload).has("score")).toBe(false)
      expect(JSON.stringify(payload)).not.toContain('"score"')
    }
  })

  it("o verbose devolve a descrição inteira e todas as fontes", async () => {
    const compact = (await call(client, "search_knowledge", { query: "adaga", limit: 1 })).json<any>()
    const verbose = (
      await call(client, "search_knowledge", { query: "adaga", limit: 1, verbose: true })
    ).json<any>()

    const expected = getEntity({ id: "adaga" })!.description!
    expect(verbose.results[0].description).toBe(expected)
    expect(verbose.results[0].sources[0].bookName).toBeDefined()
    expect(compact.results[0].description.length).toBeLessThanOrEqual(200)
    expect(verbose.results[0].description.length).toBeGreaterThan(200)
  })

  it("normaliza acentos e caixa: mesmos ids, na mesma ordem", async () => {
    const variants = ["intimidacao", "Intimidação", "INTIMIDACAO"]
    const orderings: string[][] = []
    for (const query of variants) {
      const payload = (await call(client, "search_knowledge", { query, limit: 10 })).json<any>()
      orderings.push(payload.results.map((result: any) => `${result.type}:${result.id}`))
    }
    expect(orderings[1]).toEqual(orderings[0])
    expect(orderings[2]).toEqual(orderings[0])
    expect(orderings[0].length).toBeGreaterThan(1)
  })

  it("consulta sem correspondência é resultado vazio com nota, não erro", async () => {
    const outcome = await call(client, "search_knowledge", { query: "xyzzy-bananinha-123" })
    expect(outcome.isError).toBe(false)
    const payload = outcome.json<any>()
    expect(payload).toMatchObject({ total: 0, returned: 0, results: [] })
    expect(payload.note).toContain("Nenhum resultado na base")
  })

  it("filtra por types e por bookIds", async () => {
    const onlyItems = (
      await call(client, "search_knowledge", { query: "intimidacao", types: ["item"], limit: 20 })
    ).json<any>()
    expect(onlyItems.results.every((result: any) => result.type === "item")).toBe(true)

    const onlyEja = (
      await call(client, "search_knowledge", { query: "intimidacao", bookIds: ["t20_eja"], limit: 20 })
    ).json<any>()
    expect(
      onlyEja.results.every((result: any) => result.sources.some((source: any) => source.bookId === "t20_eja"))
    ).toBe(true)
  })

  it("o compacto carrega os campos estruturados da classe (a resposta, não a prosa)", async () => {
    const payload = (
      await call(client, "search_knowledge", { query: "barbaro", types: ["classe"], limit: 1 })
    ).json<any>()
    const barbaro = payload.results[0]
    expect(barbaro.id).toBe("barbaro")
    expect(barbaro.fields.hit_points).toEqual({ initial: 24, per_level: 6 })
    expect(barbaro.fields.skills.mandatory).toHaveLength(2)
    // The description cap did not eat the answer: the block is the answer.
    expect(barbaro.description).toBeUndefined()
  })

  it("o compacto corta a progressão em 5 níveis e anuncia o corte", async () => {
    const compact = (
      await call(client, "search_knowledge", { query: "barbaro", types: ["classe"], limit: 1 })
    ).json<any>()
    const verbose = (
      await call(client, "search_knowledge", {
        query: "barbaro",
        types: ["classe"],
        limit: 1,
        verbose: true,
      })
    ).json<any>()

    // Levels 1–5 are where the class's identity abilities land — and they are
    // enough to answer "o que o bárbaro ganha por nível?" in the default answer.
    expect(compact.results[0].fields.progression).toHaveLength(5)
    expect(compact.results[0].fields.progression[0]).toEqual({ level: 1, abilities: ["furia"] })
    expect(compact.results[0].fields.truncated).toContain("progression")

    // `verbose` pays for the whole table and announces no cut.
    expect(verbose.results[0].fields.progression).toHaveLength(20)
    expect(verbose.results[0].fields.truncated).toBeUndefined()

    // Everything but `progression`/`truncated` is identical across modes.
    const { progression: _c, truncated: _t, ...compactRest } = compact.results[0].fields
    const { progression: _v, ...verboseRest } = verbose.results[0].fields
    expect(compactRest).toEqual(verboseRest)
  })

  it("o equipamento carrega as colunas mecânicas (arma e armadura)", async () => {
    const adaga = (
      await call(client, "search_knowledge", { query: "adaga", types: ["arma"], limit: 1 })
    ).json<any>()
    expect(adaga.results[0].type).toBe("arma")
    expect(adaga.results[0].fields).toMatchObject({
      damage: "1d4",
      damage_type: "perfuracao",
      category: "simples",
    })

    // The measured gap of §18.4: the armor penalty is now in the payload.
    const cota = (
      await call(client, "search_knowledge", { query: "cota de malha", types: ["armadura"], limit: 1 })
    ).json<any>()
    expect(cota.results[0].fields).toMatchObject({
      defense_bonus: 6,
      armor_penalty: -2,
    })
  })

  it("tipos sem conjunto curado não ganham `fields` (tabela)", async () => {
    const payload = (
      await call(client, "search_knowledge", { query: "jogatina", types: ["tabela"], limit: 1 })
    ).json<any>()
    expect(payload.results[0].type).toBe("tabela")
    expect("fields" in payload.results[0]).toBe(false)
  })
})

// ── 3. get_entity ─────────────────────────────────────────────────────────────

describe("get_entity", () => {
  it('encontra "adaga" com as fontes completas', async () => {
    const outcome = await call(client, "get_entity", { id: "adaga" })
    expect(outcome.isError).toBe(false)
    const payload = outcome.json<any>()
    expect(payload.found).toBe(true)
    expect(payload.entity.id).toBe("adaga")
    expect(payload.entity.type).toBe("arma")
    expect(payload.entity.sources[0]).toMatchObject({ bookId: "t20_eja", page: 152 })
    expect(payload.entity.sources[0].bookName).toContain("Tormenta 20")
    // No truncation: the full description survives.
    expect(payload.entity.description).toBe(getEntity({ id: "adaga" })!.description)
  })

  it("um id inexistente é dado (found: false), não erro", async () => {
    const outcome = await call(client, "get_entity", { id: "xyzzy123" })
    expect(outcome.isError).toBe(false)
    const payload = outcome.json<any>()
    expect(payload).toEqual({
      found: false,
      note: 'A base não contém a entidade "xyzzy123".',
    })
  })

  it("aceita o filtro de tipo e respeita o tipo informado", async () => {
    const wrongType = (await call(client, "get_entity", { id: "adaga", type: "magia" })).json<any>()
    expect(wrongType.found).toBe(false)
    const rightType = (await call(client, "get_entity", { id: "adaga", type: "arma" })).json<any>()
    expect(rightType.found).toBe(true)
  })

  it("classe, raça e poder chegam com os campos estruturados", async () => {
    const classe = (await call(client, "get_entity", { id: "barbaro", type: "classe" })).json<any>()
    expect(classe.entity.fields.hit_points).toEqual({ initial: 24, per_level: 6 })
    expect(classe.entity.fields.skills.choose_amount).toBe(4)
    expect(classe.entity.fields.progression).toHaveLength(20)

    const raca = (await call(client, "get_entity", { id: "anao", type: "raca" })).json<any>()
    expect(raca.entity.fields.attribute_bonuses).toEqual({
      constituicao: 2,
      sabedoria: 1,
      destreza: -1,
    })
    expect(raca.entity.fields.vision).toBe("visao_no_escuro")

    const poder = (await call(client, "get_entity", { id: "ambidestria_guerreiro", type: "poder" }))
      .json<any>()
    expect(poder.entity.fields.class_id).toBe("guerreiro")

    const regra = (await call(client, "get_entity", { id: "critico", type: "regra" })).json<any>()
    expect(regra.entity.fields.data.valores_padrao).toEqual({
      margem_ameaca: 20,
      multiplicador: 2,
    })
  })

  it("equipamento, magia, divindade, perícia, condição e origem também trazem `fields`", async () => {
    const arma = (await call(client, "get_entity", { id: "adaga", type: "arma" })).json<any>()
    expect(arma.entity.fields.damage).toBe("1d4")

    const armadura = (
      await call(client, "get_entity", { id: "cota_de_malha", type: "armadura" })
    ).json<any>()
    expect(armadura.entity.fields.armor_penalty).toBe(-2)
    expect(armadura.entity.fields.defense_bonus).toBe(6)

    const item = (
      await call(client, "get_entity", { id: "batata_valkariana", type: "item" })
    ).json<any>()
    expect(item.entity.fields.effects).toMatchObject({ bonus: "+1d6" })

    const magia = (await call(client, "get_entity", { id: "bola_de_fogo", type: "magia" }))
      .json<any>()
    expect(magia.entity.fields).toMatchObject({ circle: "2", school: "evoc" })
    // `get_entity` pays for detail: no compact cap on the curated block.
    expect(magia.entity.fields.enhancements).toHaveLength(3)

    const divindade = (await call(client, "get_entity", { id: "khalmyr", type: "divindade" }))
      .json<any>()
    expect(divindade.entity.fields.energy).toBe("positiva")
    // The flavour field that compact mode drops survives the full lookup.
    expect(divindade.entity.fields.devotees).toBeDefined()

    const pericia = (await call(client, "get_entity", { id: "intimidacao", type: "pericia" }))
      .json<any>()
    expect(pericia.entity.fields.atributo).toBe("CAR")

    const condicao = (await call(client, "get_entity", { id: "abalado", type: "condicao" }))
      .json<any>()
    expect(condicao.entity.fields.condition_type).toBe("medo")

    const origem = (await call(client, "get_entity", { id: "acolito", type: "origem" })).json<any>()
    expect(origem.entity.fields.unique_power).toBe("membro_da_igreja")
  })
})

// ── 4. search_effects ─────────────────────────────────────────────────────────

describe("search_effects", () => {
  it("devolve effectEvidence classificada para o alvo Intimidação", async () => {
    const payload = (await call(client, "search_effects", { target: "Intimidação", limit: 20 })).json<any>()
    expect(payload.total).toBeGreaterThan(0)
    const evidence = payload.results.flatMap((result: any) => result.effectEvidence)
    expect(evidence.length).toBeGreaterThan(0)
    for (const item of evidence) {
      expect(["structured", "text_match", "unclassified"]).toContain(item.classification)
      expect(typeof item.text).toBe("string")
    }
    const macabra = payload.results.find((result: any) => result.id === "macabra")
    const structured = macabra.effectEvidence.find(
      (item: any) => item.source === "melhorias.efeito.intimidacao_bonus"
    )
    expect(structured).toMatchObject({
      classification: "structured",
      value: 2,
      operation: "bonus",
      target: "intimidacao",
    })
  })

  it("minValue=2 nunca apresenta um item sem valor como se satisfizesse o limite", async () => {
    const payload = (await call(client, "search_effects", { minValue: 2, limit: 10 })).json<any>()
    const evidence = payload.results.flatMap((result: any) => result.effectEvidence)
    expect(evidence.length).toBeGreaterThan(0)
    for (const item of evidence) {
      expect(item.value).toBeDefined()
      expect(item.value).toBeGreaterThanOrEqual(2)
    }
  })

  it("o compacto corta a evidência em 5 e sinaliza o corte", async () => {
    const compact = (await call(client, "search_effects", { target: "dano", limit: 50 })).json<any>()
    const verbose = (
      await call(client, "search_effects", { target: "dano", limit: 50, verbose: true })
    ).json<any>()

    const truncating = compact.results.find((result: any) => result.effectEvidenceTruncated === true)
    if (truncating) {
      expect(truncating.effectEvidence.length).toBe(5)
    }
    for (const result of compact.results) {
      expect(result.effectEvidence.length).toBeLessThanOrEqual(5)
    }
    for (const result of verbose.results) {
      expect(result.effectEvidence.length).toBeLessThanOrEqual(10)
    }
  })

  it("consulta sem alvo varre modificadores e é determinística", async () => {
    const first = (await call(client, "search_effects", { limit: 5 })).json<any>()
    const second = (await call(client, "search_effects", { limit: 5 })).json<any>()
    expect(first).toEqual(second)
    expect(first.query).toBe("")
    expect(first.total).toBeGreaterThan(0)
  })

  it("classId restringe aos poderes da classe (golden nl-10)", async () => {
    const payload = (
      await call(client, "search_effects", {
        target: "ataque",
        entityTypes: ["poder"],
        classId: "guerreiro",
        limit: 50,
      })
    ).json<any>()

    const ids = payload.results.map((result: any) => result.id)
    expect(ids).toContain("valentao_guerreiro")
    expect(ids).not.toContain("valentao_lutador")
    for (const result of payload.results) {
      expect(result.type).toBe("poder")
      expect(result.fields.class_id).toBe("guerreiro")
    }
  })

  it("classId vazio é INVALID_INPUT, não filtro silencioso", async () => {
    const outcome = await call(client, "search_effects", { classId: "  " })
    expect(outcome.isError).toBe(true)
    const body = outcome.json<any>()
    expect(body.error).toBe("INVALID_INPUT")
    expect(body.message).toContain("classId")
  })

  it("originId restringe aos poderes da origem", async () => {
    const payload = (
      await call(client, "search_effects", {
        target: "Intimidação",
        entityTypes: ["poder"],
        originId: "capanga",
      })
    ).json<any>()

    const ids = payload.results.map((result: any) => result.id)
    expect(ids).toContain("confissao")
    for (const result of payload.results) {
      expect(result.type).toBe("poder")
      expect(result.fields.origin_id).toBe("capanga")
    }
  })

  it("originId vazio é INVALID_INPUT, não filtro silencioso", async () => {
    const outcome = await call(client, "search_effects", { originId: "  " })
    expect(outcome.isError).toBe(true)
    const body = outcome.json<any>()
    expect(body.error).toBe("INVALID_INPUT")
    expect(body.message).toContain("originId")
  })
})

// ── 5. search_rules ──────────────────────────────────────────────────────────

describe("search_rules", () => {
  it("todo resultado carrega matchKind", async () => {
    const payload = (await call(client, "search_rules", { query: "intimidacao", limit: 5 })).json<any>()
    expect(payload.results.length).toBeGreaterThan(0)
    for (const result of payload.results) {
      expect(["content", "index"]).toContain(result.matchKind)
      expect(Array.isArray(result.indexTerms)).toBe(true)
    }
    expect(typeof payload.indexOccurrencesTruncated).toBe("boolean")
  })

  it("indexOccurrences é cortado em 10 no compacto, com a flag ligada", async () => {
    const compact = (await call(client, "search_rules", { query: "condicao", limit: 5 })).json<any>()
    expect(compact.indexOccurrences.length).toBeLessThanOrEqual(10)
    const verbose = (
      await call(client, "search_rules", { query: "condicao", limit: 5, verbose: true })
    ).json<any>()
    expect(verbose.indexOccurrences.length).toBeLessThanOrEqual(50)
    if (compact.indexOccurrences.length < verbose.indexOccurrences.length) {
      expect(compact.indexOccurrencesTruncated).toBe(true)
    }
  })

  it("indexTerms apontam para a entidade consultável (type + recordId)", async () => {
    const payload = (await call(client, "search_rules", { query: "intimidacao", limit: 5 })).json<any>()
    const term = payload.results.flatMap((result: any) => result.indexTerms)[0]
    expect(term).toMatchObject({ term: "Intimidação", page: 126, bookId: "t20_eja" })
    expect(term.entityType).toBe("pericia")
    const entity = (await call(client, "get_entity", { id: term.recordId, type: term.entityType })).json<any>()
    expect(entity.found).toBe(true)
  })

  it("só aceita regra, tabela e pericia", async () => {
    // The published enum rejects it at the schema layer…
    const viaTransport = await call(client, "search_rules", {
      query: "intimidacao",
      types: ["magia"],
    })
    expect(viaTransport.isError).toBe(true)
    expect(viaTransport.text).not.toMatch(/^\s*at\s/m)

    // …and the SDK-free dispatcher rejects it again with a PT-BR body.
    const viaDispatcher = await callTool("search_rules", { query: "intimidacao", types: ["magia"] })
    expect(viaDispatcher.isError).toBe(true)
    const body = JSON.parse(viaDispatcher.content[0].text)
    expect(body.message).toContain('Tipo de entidade inválido em "types"')
    expect(body.hint).toContain("regra, tabela, pericia")
  })
})

// ── 6. Entrada inválida ──────────────────────────────────────────────────────

describe("entrada inválida", () => {
  const invalid: Array<[string, Record<string, unknown>]> = [
    ["search_knowledge", { query: "" }],
    ["search_knowledge", { query: "   " }],
    ["search_knowledge", { query: "x", limit: -1 }],
    ["search_knowledge", { query: "x", types: ["monstro"] }],
    ["search_knowledge", { query: "x", types: ["npc"] }],
    ["get_entity", { id: "" }],
    ["search_effects", { minValue: 5, maxValue: 2 }],
    ["search_effects", { operation: "talvez" }],
    ["search_rules", { query: "x", limit: 1.5 }],
  ]

  it.each(invalid)("%s recusa %o com isError e sem stack trace", async (name, args) => {
    const outcome = await call(client, name, args)
    expect(outcome.isError).toBe(true)
    expect(outcome.text.length).toBeGreaterThan(0)
    // Neither a stack trace nor a source path may reach the model's context.
    expect(outcome.text).not.toMatch(/^\s*at\s/m)
    expect(outcome.text).not.toContain(".ts:")
    expect(outcome.text).not.toContain(".js:")
    expect(outcome.text).not.toContain("Error: Error")
  })

  it("o dispatcher puro devolve mensagens PT-BR estruturadas", async () => {
    const outcome = await callTool("search_knowledge", { query: "x", types: ["npc"] })
    expect(outcome.isError).toBe(true)
    const body = JSON.parse(outcome.content[0].text)
    expect(body.error).toBe("INVALID_INPUT")
    expect(body.message).toContain("npc")
    expect(body.hint).toContain("arma")
  })

  it("ferramenta desconhecida é erro, não exceção", async () => {
    const outcome = await callTool("drop_tables", {})
    expect(outcome.isError).toBe(true)
    expect(JSON.parse(outcome.content[0].text).error).toBe("UNKNOWN_TOOL")
  })

  it("não aceita caminho de banco nem SQL como argumento", async () => {
    const outcome = await callTool("search_knowledge", { query: "x", dbPath: "/etc/passwd" })
    // Unknown keys are not forwarded anywhere: the query still runs normally.
    expect(outcome.isError).toBeUndefined()
    expect(JSON.parse(outcome.content[0].text).query).toBe("x")
  })
})

// ── 7. Injeção de SQL ────────────────────────────────────────────────────────

describe("injeção de SQL", () => {
  it("não executa nada e a base continua funcionando", async () => {
    const before = (await call(client, "search_knowledge", { query: "adaga", limit: 1 })).json<any>()

    const injection = await call(client, "search_knowledge", {
      query: "'; DROP TABLE itens; --",
    })
    expect(injection.isError).toBe(false)
    // A query vira tokens comuns ("itens" existe no dado), então o resultado
    // pode não ser vazio. A propriedade de segurança é "nada foi executado",
    // não "lista vazia".
    expect(injection.json<any>().results.every((r: any) => typeof r.id === "string")).toBe(true)

    const after = (await call(client, "search_knowledge", { query: "adaga", limit: 1 })).json<any>()
    expect(after).toEqual(before)
  })
})

// ── 8. Envelope dourado ──────────────────────────────────────────────────────

describe("envelope dourado (contrato congelado para a Etapa 6)", () => {
  it("search_knowledge: chaves exatas do envelope e do resultado", async () => {
    const payload = (await call(client, "search_knowledge", { query: "adaga", limit: 1 })).json<any>()
    expect(Object.keys(payload).sort()).toEqual(["query", "results", "returned", "total"])
    // `arma` is curated now: the measured gap (§18.4) added `fields` by design.
    expect(Object.keys(payload.results[0]).sort()).toEqual([
      "description",
      "fields",
      "id",
      "matchedBy",
      "name",
      "sources",
      "type",
    ])
    expect(Object.keys(payload.results[0].fields).sort()).toEqual([
      "category",
      "critical",
      "damage",
      "damage_type",
      "price",
      "properties",
      "range",
      "weight",
    ])
  })

  it("search_knowledge: resultado com campos estruturados ganha exatamente `fields`", async () => {
    // Intended contract change (payload increment): a curated type adds the
    // `fields` key and nothing else. Frozen here so it cannot drift.
    const payload = (
      await call(client, "search_knowledge", { query: "barbaro", types: ["classe"], limit: 1 })
    ).json<any>()
    expect(Object.keys(payload.results[0]).sort()).toEqual([
      "fields",
      "id",
      "matchedBy",
      "name",
      "sources",
      "type",
    ])
    expect(Object.keys(payload.results[0].fields).sort()).toEqual([
      "hit_points",
      "mana_points",
      "progression",
      "skills",
      // Compact mode cut the progression and said so — inside the block, so the
      // result key set stays frozen.
      "truncated",
    ])
  })

  it("get_entity mantém a progressão completa (o detalhe só para a entidade que importa)", async () => {
    const payload = (await call(client, "get_entity", { id: "barbaro", type: "classe" })).json<any>()
    expect(payload.entity.fields.progression).toHaveLength(20)
    expect(payload.entity.fields.truncated).toBeUndefined()
  })

  it("search_knowledge vazio acrescenta apenas a nota", async () => {
    // "xyzzy123" é a fixture #9 do SPEC §9: nenhum token existe na base, logo
    // o resultado é vazio. ("zzz-nada" deixou de servir: "nada" é palavra real
    // em descrições, e a busca tokenizada a encontra legitimamente.)
    const payload = (await call(client, "search_knowledge", { query: "xyzzy123" })).json<any>()
    expect(payload.total).toBe(0)
    expect(payload.returned).toBe(0)
    expect(payload.results).toEqual([])
    expect(Object.keys(payload).sort()).toEqual(["note", "query", "results", "returned", "total"])
  })

  it("search_rules: chaves exatas do envelope e do resultado", async () => {
    const payload = (await call(client, "search_rules", { query: "intimidacao", limit: 1 })).json<any>()
    expect(Object.keys(payload).sort()).toEqual([
      "indexOccurrences",
      "indexOccurrencesTruncated",
      "query",
      "results",
      "returned",
      "total",
    ])
    expect(Object.keys(payload.results[0]).sort()).toEqual([
      "description",
      "evidence",
      "fields",
      "id",
      "indexTerms",
      "matchKind",
      "matchedBy",
      "name",
      "sources",
      "type",
    ])
    // The first hit for "intimidacao" is the skill: its curated block is present.
    expect(payload.results[0].fields).toMatchObject({ atributo: "CAR", trained_only: false })
  })

  it("search_effects: chaves exatas do resultado", async () => {
    const payload = (await call(client, "search_effects", { target: "Intimidação", limit: 1 })).json<any>()
    expect(Object.keys(payload).sort()).toEqual(["keyAttribute", "query", "results", "returned", "total"])
    const keys = Object.keys(payload.results[0]).sort()
    expect(keys).toEqual([
      "description",
      "effectEvidence",
      "evidence",
      "fields",
      "id",
      "matchedBy",
      "name",
      "situational",
      "sources",
      "type",
    ])
    // The proof fields are never renamed or dropped.
    expect(Object.keys(payload.results[0].effectEvidence[0]).sort()).toEqual([
      "classification",
      "operation",
      "source",
      "target",
      "text",
      "value",
    ])
  })

  it("get_entity: chaves exatas do envelope", async () => {
    const hit = (await call(client, "get_entity", { id: "adaga" })).json<any>()
    expect(Object.keys(hit).sort()).toEqual(["entity", "found"])
    const miss = (await call(client, "get_entity", { id: "xyzzy123" })).json<any>()
    expect(Object.keys(miss).sort()).toEqual(["found", "note"])
  })
})

// ── 9. Core compartilhado ────────────────────────────────────────────────────

describe("mesmo núcleo", () => {
  it("a ferramenta e Knowledge.* devolvem os mesmos ids na mesma ordem", async () => {
    const viaTool = (await call(client, "search_knowledge", { query: "intimidacao", limit: 7 })).json<any>()
    const viaLibrary = searchKnowledge({ query: "intimidacao", limit: 7 })
    expect(viaTool.results.map((result: any) => `${result.type}:${result.id}`)).toEqual(
      viaLibrary.results.map((result) => `${result.type}:${result.id}`)
    )
    expect(viaTool.total).toBe(viaLibrary.total)
  })

  it("o payload da ferramenta é JSON serializável e estável entre chamadas", async () => {
    const first = (await call(client, "search_effects", { target: "Percepção", limit: 3 })).text
    const second = (await call(client, "search_effects", { target: "Percepção", limit: 3 })).text
    expect(first).toBe(second)
  })

  it("os 4 tool handlers do dispatcher puro concordam com a definição publicada", async () => {
    expect(TOOL_DEFINITIONS.map((tool) => tool.name)).toEqual([...TOOL_NAMES])
    for (const tool of TOOL_DEFINITIONS) {
      const outcome: ToolResult = await callTool(tool.name, {})
      // Empty args are only valid for search_effects; the rest must be input errors.
      if (tool.name === "search_effects") {
        expect(outcome.isError).toBeUndefined()
      } else {
        expect(outcome.isError).toBe(true)
      }
    }
  })
})

// ── 10. stdio (processo real) ────────────────────────────────────────────────

interface SpawnedServer {
  child: ChildProcessWithoutNullStreams
  stdout: string
  stderr: string
  exited: Promise<number | null>
}

/** Spawns the real CLI over stdio (tsx loader, source entry). */
function spawnServer(args: string[] = []): SpawnedServer {
  const child = spawn(process.execPath, ["--import", "tsx", CLI_SOURCE, ...args], {
    cwd: REPO_ROOT,
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, TORMENTA20_DB_MODE: "", TORMENTA20_DB_PATH: "" },
  })
  const state: SpawnedServer = {
    child,
    stdout: "",
    stderr: "",
    exited: new Promise((resolveExit) => {
      child.on("exit", (code) => resolveExit(code))
    }),
  }
  child.stdout.setEncoding("utf8")
  child.stderr.setEncoding("utf8")
  child.stdout.on("data", (chunk: string) => {
    state.stdout += chunk
  })
  child.stderr.on("data", (chunk: string) => {
    state.stderr += chunk
  })
  return state
}

function send(child: ChildProcessWithoutNullStreams, message: unknown): void {
  child.stdin.write(`${JSON.stringify(message)}\n`)
}

const INITIALIZE = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "vitest-stdio", version: "1.0.0" },
  },
}

describe("stdio (processo real)", () => {
  it(
    "serve JSON-RPC puro em stdout e encerra com código 0 quando o stdin fecha",
    async () => {
      const server = spawnServer()
      send(server.child, INITIALIZE)
      send(server.child, { jsonrpc: "2.0", method: "notifications/initialized" })
      send(server.child, { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })
      send(server.child, {
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: { name: "get_entity", arguments: { id: "adaga" } },
      })

      // The tools/call response is the last message; wait for it before closing.
      await new Promise<void>((resolveDone, rejectDone) => {
        const timer = setTimeout(() => rejectDone(new Error(`timeout; stdout=${server.stdout}`)), 30_000)
        const check = (): void => {
          if (server.stdout.includes('"id":3')) {
            clearTimeout(timer)
            resolveDone()
          }
        }
        server.child.stdout.on("data", check)
        check()
      })

      server.child.stdin.end()
      const code = await server.exited
      expect(code).toBe(0)

      const lines = server.stdout.split("\n").filter((line) => line.length > 0)
      expect(lines.length).toBeGreaterThanOrEqual(3)
      for (const line of lines) {
        const message = JSON.parse(line)
        expect(message.jsonrpc).toBe("2.0")
        expect(message.id ?? message.method).toBeDefined()
      }
      // No log noise, no banners, no startup report on stdout.
      expect(server.stdout).not.toContain("[tanna-toh-mcp]")
      expect(server.stdout).not.toContain("aviso:")
      expect(server.stdout).not.toContain("[tanna-toh-mcp]")
      // The startup report goes to stderr.
      expect(server.stderr).toContain("[tanna-toh-mcp] biblioteca-de-tanna-toh")

      const call = lines
        .map((line) => JSON.parse(line))
        .find((message) => message.id === 3)
      const payload = JSON.parse(call.result.content[0].text)
      expect(payload.found).toBe(true)
      expect(payload.entity.id).toBe("adaga")
      expect(call.result.isError).toBeUndefined()
    },
    45_000
  )

  it(
    "responde a um cliente MCP real (StdioClientTransport) com as 4 ferramentas",
    async () => {
      const client = new Client({ name: "vitest-stdio-client", version: "1.0.0" })
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: ["--import", "tsx", CLI_SOURCE],
        cwd: REPO_ROOT,
        env: { ...process.env, TORMENTA20_DB_MODE: "", TORMENTA20_DB_PATH: "" },
        stderr: "pipe",
      })
      const stderrChunks: string[] = []
      // `StdioClientTransport.stderr` is typed as a bare `Stream`; with
      // `stderr: "pipe"` it is a readable PassThrough.
      const childStderr = transport.stderr as unknown as NodeJS.ReadableStream | null
      childStderr?.setEncoding("utf8")
      childStderr?.on("data", (chunk: string) => stderrChunks.push(chunk))

      await client.connect(transport)
      try {
        const { tools } = await client.listTools()
        expect(tools.map((tool) => tool.name)).toEqual([...TOOL_NAMES])

        const result = await client.callTool({
          name: "search_rules",
          arguments: { query: "intimidacao", limit: 2 },
        })
        const payload = JSON.parse((result.content as any)[0].text)
        expect(payload.results.length).toBeGreaterThan(0)
        expect(payload.total).toBeGreaterThan(0)
        expect(stderrChunks.join("")).toContain("[tanna-toh-mcp]")
      } finally {
        await client.close()
      }
    },
    45_000
  )
})

// ── 11. --db e modo do banco ─────────────────────────────────────────────────

describe("opção --db e modo do banco", () => {
  it(
    "--db com caminho inexistente falha com mensagem clara em stderr e exit != 0",
    async () => {
      const server = spawnServer(["--db", resolve(REPO_ROOT, "db/nao-existe.sqlite3")])
      const code = await server.exited
      expect(code).not.toBe(0)
      expect(server.stderr).toContain("banco de dados não encontrado")
      expect(server.stderr).not.toContain("    at ")
      expect(server.stdout.trim()).toBe("")
    },
    30_000
  )

  it(
    "--db com arquivo que não é SQLite falha sem stack trace",
    async () => {
      const server = spawnServer(["--db", resolve(REPO_ROOT, "package.json")])
      const code = await server.exited
      expect(code).not.toBe(0)
      expect(server.stderr).toContain("não é um banco SQLite válido")
      expect(server.stdout.trim()).toBe("")
    },
    30_000
  )

  it(
    "--db com o banco do repositório serve normalmente",
    async () => {
      expect(existsSync(DB_PATH)).toBe(true)
      const server = spawnServer(["--db", DB_PATH])
      send(server.child, INITIALIZE)
      send(server.child, { jsonrpc: "2.0", method: "notifications/initialized" })
      send(server.child, { jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })

      await new Promise<void>((resolveDone, rejectDone) => {
        const timer = setTimeout(() => rejectDone(new Error(`timeout; stdout=${server.stdout}`)), 30_000)
        const check = (): void => {
          if (server.stdout.includes('"id":2')) {
            clearTimeout(timer)
            resolveDone()
          }
        }
        server.child.stdout.on("data", check)
        check()
      })

      server.child.stdin.end()
      expect(await server.exited).toBe(0)
      const listed = server.stdout
        .split("\n")
        .filter((line) => line.length > 0)
        .map((line) => JSON.parse(line))
        .find((message) => message.id === 2)
      expect(listed.result.tools).toHaveLength(4)
      expect(server.stderr).toContain(DB_PATH)
    },
    45_000
  )

  it(
    'recusa o modo removido TORMENTA20_DB_MODE="create_on_build"',
    async () => {
      const child = spawn(process.execPath, ["--import", "tsx", CLI_SOURCE], {
        cwd: REPO_ROOT,
        stdio: ["pipe", "pipe", "pipe"],
        env: { ...process.env, TORMENTA20_DB_MODE: "create_on_build" },
      })
      let stderr = ""
      child.stderr.setEncoding("utf8")
      child.stderr.on("data", (chunk: string) => {
        stderr += chunk
      })
      const code = await new Promise<number | null>((resolveExit) => child.on("exit", resolveExit))
      expect(code).not.toBe(0)
      expect(stderr).toContain('TORMENTA20_DB_MODE="create_on_build" foi removido no 2.0.0')
    },
    30_000
  )
})

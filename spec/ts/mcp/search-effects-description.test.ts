import { describe, it, expect } from "vitest"
import { searchEffects } from "../../../src/ts/knowledge/effects.js"
import { EFFECT_ENTITY_TYPES } from "../../../src/ts/registro.js"
import { TOOL_DEFINITIONS, USABLE_ENTITY_TYPES } from "../../../src/ts/mcp/tools/index.js"

/**
 * As descrições de `search_effects` são geradas de `EFFECT_ENTITY_TYPES`
 * (src/ts/registro.ts, a partir do registro de tabelas). Este teste segura as
 * duas pontas: o texto publicado lista exatamente esses tipos, com a contagem
 * certa, e cada tipo da lista é aceito pelo schema e de fato devolve evidência
 * de efeito.
 */
describe("search_effects — tipos com payload de efeito", () => {
  const tool = TOOL_DEFINITIONS.find((t) => t.name === "search_effects")!
  const lista = EFFECT_ENTITY_TYPES.join(", ")

  it("a descrição da ferramenta traz a contagem e a lista reais", () => {
    expect(tool.description).toContain(`Tipos com payload de efeito (${EFFECT_ENTITY_TYPES.length}) em \`entityTypes\`: ${lista}.`)
  })

  it("a descrição de entityTypes traz a mesma lista", () => {
    const properties = tool.inputSchema.properties as Record<string, { description: string }>
    expect(properties.entityTypes.description).toBe(`Restringe a estes tipos. Com payload de efeito: ${lista}.`)
  })

  it("todo tipo com payload é um tipo aceito pelo schema", () => {
    for (const type of EFFECT_ENTITY_TYPES) expect(USABLE_ENTITY_TYPES, type).toContain(type)
  })

  it("todo tipo com payload devolve evidência de efeito no banco", () => {
    for (const type of EFFECT_ENTITY_TYPES) {
      const { results } = searchEffects({ entityTypes: [type], limit: 1 })
      expect(results.length, `${type} não devolveu nenhum resultado`).toBeGreaterThan(0)
    }
  })
})

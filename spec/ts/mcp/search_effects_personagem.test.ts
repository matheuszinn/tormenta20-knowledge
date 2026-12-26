import { describe, it, expect } from "vitest"
import { callTool, TOOL_DEFINITIONS } from "../../../src/ts/mcp/tools/index.js"

async function call(args: unknown) {
  const result = await callTool("search_effects", args)
  return { isError: result.isError === true, body: JSON.parse(result.content[0]!.text) }
}

/** Todas as páginas de Enganação com os mesmos argumentos extras. */
async function todos(extra: Record<string, unknown> = {}) {
  const results: any[] = []
  for (let offset = 0; ; offset += 50) {
    const { body } = await call({ target: "Enganação", limit: 50, offset, ...extra })
    results.push(...body.results)
    if (results.length >= body.total) return results
  }
}

const ladino = { raca: "hynne", classes: [{ id: "ladino", nivel: 5 }] }

describe("search_effects — character e campos novos", () => {
  it("traz keyAttribute, situational, condition e grantedBy", async () => {
    const { body } = await call({ target: "Enganação", limit: 1 })
    expect(body.keyAttribute).toEqual({ target: "carisma", name: "Carisma" })

    const results = await todos()
    const by = (id: string) => results.find((r) => r.id === id)
    expect(by("disfarce_ilusorio")).toMatchObject({ situational: true, condition: "para disfarce" })
    expect(by("pequeno_e_rechonchudo")).toMatchObject({
      situational: null,
      grantedBy: [{ raca: "hynne", forma: "fixa" }],
    })
    expect(by("pequeno_e_rechonchudo")).not.toHaveProperty("eligibility")
    expect(by("pequeno_e_rechonchudo")).not.toHaveProperty("unmetRequirements")
  })

  it("anota eligibility sem filtrar; requisito só no verboso", async () => {
    const sem = await todos()
    const compacto = await todos({ character: ladino })
    const verboso = await todos({ character: ladino, verbose: true })
    expect(compacto.map((r) => r.id)).toEqual(sem.map((r) => r.id))
    for (const r of compacto) {
      expect(["cumpre", "nao_cumpre", "nao_classificado"]).toContain(r.eligibility)
    }

    const i = compacto.findIndex((r) => r.unmetRequirements.length > 0)
    expect(i).toBeGreaterThanOrEqual(0)
    expect(Object.keys(compacto[i].unmetRequirements[0]).sort()).toEqual(["estado", "motivo"])
    expect(verboso[i].unmetRequirements[0]).toHaveProperty("requisito")
    for (const key of ["eligibility", "situational", "condition", "grantedBy"]) {
      expect(compacto.map((r) => r[key])).toEqual(verboso.map((r) => r[key]))
    }
  })

  it.each([
    ["texto", "hynne"],
    ["lista", []],
    ["null", null],
    ["chave desconhecida", { race: "hynne" }],
    ["chave desconhecida na classe", { classes: [{ id: "ladino", nivel: 1, x: 1 }] }],
    ["raca numérica", { raca: 42 }],
    ["divindade numérica", { divindade: 42 }],
    ["classes não é lista", { classes: "ladino" }],
    ["classe não é objeto", { classes: ["ladino"] }],
    ["classe sem id", { classes: [{ nivel: 1 }] }],
    ["classe sem nivel", { classes: [{ id: "ladino" }] }],
    ["id de classe numérico", { classes: [{ id: 42, nivel: 1 }] }],
    ["nivel 0", { nivel: 0 }],
    ["nivel 21", { nivel: 21 }],
    ["nivel fracionário", { nivel: 2.5 }],
    ["nivel texto", { nivel: "5" }],
    ["raça desconhecida", { raca: "elfa" }],
    ["classe desconhecida", { classes: [{ id: "ladin", nivel: 1 }] }],
  ])("recusa character inválido: %s", async (_nome, character) => {
    const { isError, body } = await call({ target: "Enganação", character })
    expect(isError).toBe(true)
    expect(body.error).toBe("INVALID_INPUT")
    expect(body.message).toContain("character")
    expect(body.message).not.toContain("vazio")
    expect(body.hint).toBeTruthy()
  })

  it("recusa nivel menor que a soma das classes", async () => {
    const character = { nivel: 3, classes: [{ id: "ladino", nivel: 5 }] }
    const { isError, body } = await call({ target: "Enganação", character })
    expect(isError).toBe(true)
    expect(body.error).toBe("INVALID_INPUT")
    expect(body.message).toMatch(/^character\.nivel/)
    expect(body.hint).toContain("níve")
  })

  it("publica o schema fechado e o texto da descrição", () => {
    const tool = TOOL_DEFINITIONS.find((t) => t.name === "search_effects")!
    const character = (tool.inputSchema.properties as any).character
    expect(character.additionalProperties).toBe(false)
    expect(Object.keys(character.properties)).toEqual(["raca", "divindade", "nivel", "classes"])
    expect(character.properties.classes.items).toMatchObject({
      additionalProperties: false,
      required: ["id", "nivel"],
    })
    expect(tool.description).toContain(
      '"character" anota cada resultado com "eligibility": "cumpre" (o personagem pode pegar), "nao_cumpre" (motivo em "unmetRequirements") ou "nao_classificado" (há requisito que o dado não permite verificar; nunca trate como "cumpre"). "character" não filtra: a lista e "total" são os mesmos sem ele. "situational": true = bônus condicional (ver "condition"); false = fixo; null = ainda não revisado.'
    )
  })
})

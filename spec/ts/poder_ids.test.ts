import { describe, it, expect } from "vitest"
import { readFileSync, readdirSync, statSync } from "fs"
import { dirname, join, relative } from "path"
import { fileURLToPath } from "url"
import { Poder } from "../../src/ts/models/poder.js"

/**
 * Guarda contra a regressão dos ids duplicados de `poderes`.
 *
 * O mesmo nome de poder existe para classes e raças diferentes (`Devoto` no
 * clérigo e no druida, `Mordida` no gnoll e no trog). Até a renomeação, todos
 * os arquivos compartilhavam o mesmo `id`, e o banco guardava **uma linha por
 * id**: o conteúdo dos outros arquivos era descartado e a citação listava
 * páginas de poderes diferentes. A decisão do mantenedor é que o `id` carrega
 * o discriminador (`<id>_<classe|raca>`), então o id volta a ser único por
 * poder — e o índice remissivo passa a resolver para o poder certo.
 *
 * Este teste falha se:
 *  - dois arquivos em `src/json/poderes/**` voltarem a usar o mesmo `id`;
 *  - a contagem de poderes divergir do que o diretório tem (753 arquivos, 752
 *    com id — `habilidades_de_classe/base.json` é um arquivo sem `id`);
 *  - alguma entrada de `indice_remissivo` com `tabela: "poderes"` apontar para
 *    um id inexistente fora da lista de órfãs conhecidas (abaixo).
 */

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = join(__dirname, "../..")
const PODERES_DIR = join(REPO_ROOT, "src/json/poderes")
const INDICE_DIR = join(REPO_ROOT, "src/json/indice_remissivo")

/**
 * Entradas de índice que ainda apontam para o id antigo.
 *
 * São as ocorrências em que o `pagina` da entrada não identifica **um único**
 * arquivo renomeado: ou nenhum arquivo daquele id declara a página, ou os
 * arquivos irmãos herdaram a mesma página. Deixamos o id antigo (ocorrência
 * órfã) em vez de adivinhar — o mantenedor valida contra o PDF. A lista é
 * fechada de propósito: se um caso novo aparecer, este teste falha.
 *
 * Formato: `termo` → `id` antigo, por livro/página:
 *  - Ambidestria (t20_eja p. 131 — nenhum arquivo declara 131; os dois dizem 143)
 *  - Ambidestria (t20_eja p. 143 — dois arquivos irmãos, mesma página)
 *  - Devoto (t20_eja p. 130 — nenhum arquivo declara 130; os dois dizem 133)
 *  - Devoto (t20_eja p. 133 — dois arquivos irmãos, mesma página)
 *  - Valentão (t20_eja p. 140 — duas entradas, dois arquivos irmãos, mesma página)
 */
const UNRESOLVED_OLD_IDS = ["ambidestria", "devoto", "valentao"]

function jsonFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...jsonFiles(full))
    else if (entry.endsWith(".json")) out.push(full)
  }
  return out.sort()
}

interface PowerFile {
  file: string
  data: Record<string, unknown>
}

const POWER_FILES: PowerFile[] = jsonFiles(PODERES_DIR).map((file) => ({
  file: relative(REPO_ROOT, file),
  data: JSON.parse(readFileSync(file, "utf-8")) as Record<string, unknown>,
}))

const IDS = POWER_FILES.map((p) => p.data.id).filter(
  (id): id is string => typeof id === "string" && id !== "",
)

interface IndexEntry {
  livro: string
  termo: string
  pagina: number
  tabela?: string
  registro_id?: string
}

const INDEX_ENTRIES: IndexEntry[] = readdirSync(INDICE_DIR)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .flatMap((f) =>
    (JSON.parse(readFileSync(join(INDICE_DIR, f), "utf-8")) as IndexEntry[]).map((e) => ({
      ...e,
      livro: f.replace(/\.json$/, ""),
    })),
  )

const POWER_INDEX_ENTRIES = INDEX_ENTRIES.filter((e) => e.tabela === "poderes")

describe("poder ids", () => {
  it("has one id per power file (753 files, 752 with an id)", () => {
    expect(POWER_FILES).toHaveLength(753)
    expect(IDS).toHaveLength(752)
  })

  it("uses ids that are unique across src/json/poderes/**", () => {
    const byId = new Map<string, string[]>()
    for (const power of POWER_FILES) {
      const id = power.data.id
      if (typeof id !== "string" || id === "") continue
      byId.set(id, [...(byId.get(id) ?? []), power.file])
    }
    const duplicates = [...byId.entries()].filter(([, files]) => files.length > 1)

    expect(duplicates).toEqual([])
    expect(new Set(IDS).size).toBe(IDS.length)
  })

  it("carries the class/race discriminator in the renamed ids", () => {
    // The duplicated names are now one id per power, not one id per name.
    expect(Poder.find("mordida")).toBeNull()
    expect(Poder.find("mordida_trog")).not.toBeNull()
    expect(Poder.find("mordida_gnoll")).not.toBeNull()
    expect(Poder.find("devoto")).toBeNull()
    expect(Poder.find("devoto_clerigo")).not.toBeNull()
    expect(Poder.find("devoto_druida")).not.toBeNull()
    // The general power keeps the bare id: `empunhadura_poderosa` is the combat
    // power; the racial abilities are `<id>_bugbear` / `<id>_nezumi`.
    expect(Poder.find("empunhadura_poderosa")).not.toBeNull()
    expect(Poder.find("empunhadura_poderosa_bugbear")).not.toBeNull()
    expect(Poder.find("empunhadura_poderosa_nezumi")).not.toBeNull()
    // The typo `aumento_de_atribulo` was fixed to `aumento_de_atributo`.
    expect(Poder.find("aumento_de_atribulo_arcanista")).toBeNull()
    expect(Poder.find("aumento_de_atributo_arcanista")).not.toBeNull()
  })

  it("stores one row per id in the seeded database", () => {
    expect(Poder.count()).toBe(new Set(IDS).size)
  })

  it("keeps the surviving content of each duplicated name", () => {
    // The old DB kept only the trog's `mordida` (natural weapon 1d6); the id now
    // belongs to the trog alone, so its content must still be the trog's.
    const trog = Poder.find("mordida_trog")
    expect(trog).not.toBeNull()
    expect(trog!.effects).toMatchObject({
      natural_weapon: expect.objectContaining({ damage: "1d6" }),
    })
    // The gnoll's variant is the one with empty effects (p. 115, Ameaças).
    const gnoll = Poder.find("mordida_gnoll")
    expect(gnoll).not.toBeNull()
    expect(gnoll!.effects).toEqual({})
  })

  it("resolves every poder index entry to an existing power or a known orphan", () => {
    const ids = new Set(IDS)
    const dangling = new Set<string>()

    for (const entry of POWER_INDEX_ENTRIES) {
      const id = entry.registro_id
      if (id == null) continue
      if (!ids.has(id)) dangling.add(id)
    }

    // Nothing outside the closed allow-list may dangle...
    for (const id of dangling) {
      expect(UNRESOLVED_OLD_IDS).toContain(id)
    }
    // ...and the allow-list may not grow silently: every id in it must still be
    // the old id of an index entry that no power answers to.
    expect([...dangling].sort()).toEqual([...UNRESOLVED_OLD_IDS].sort())
  })

  it("keeps the ambiguous index entries on the old id instead of guessing", () => {
    const orphans = POWER_INDEX_ENTRIES.filter((e) => UNRESOLVED_OLD_IDS.includes(e.registro_id ?? ""))

    expect(
      orphans.map((e) => `${e.livro}:${e.termo}:${e.pagina}:${e.registro_id}`),
    ).toEqual([
      "t20_eja:Ambidestria:131:ambidestria",
      "t20_eja:Ambidestria:143:ambidestria",
      "t20_eja:Devoto:130:devoto",
      "t20_eja:Devoto:133:devoto",
      "t20_eja:Valentão:140:valentao",
      "t20_eja:Valentão:140:valentao",
    ])
  })
})

/**
 * Referências a poderes fora de `src/json/poderes/**`.
 *
 * `classes/<classe>.json` lista poderes em `powers`/`abilities` (e repete em
 * `progression[].abilities`); `racas/<raca>.json` lista habilidades raciais em
 * `racial_abilities`. A renomeação trocou os ids nesses arrays pelo id com
 * discriminador (`<classe|raca>/<id>.json` → `id`), então um array não pode
 * apontar para um poder que não existe.
 */
const CLASSES_DIR = join(REPO_ROOT, "src/json/classes")
const RACAS_DIR = join(REPO_ROOT, "src/json/racas")

/**
 * O que continua pendurado e NÃO será consertado aqui: são nomes cujo arquivo
 * de poder não existe com o id esperado (`<id>_<classe|raca>`) — ou porque o
 * poder nunca foi escrito, ou porque o id do próprio arquivo tem outro typo
 * (`insolencia` vs `insolenica`). Anteriores à renomeação; fora do escopo dela.
 * Lista fechada: qualquer novo pendurado quebra o teste.
 */
const PRE_EXISTING_DANGLING = {
  /** `classes/*.json` → `powers[]`: o poder não existe em nenhum diretório. */
  powers: [
    "bardo/ispiracao_marcial",
    "bucaneiro/amigos_do_porto",
    "lutador/sequencia_desrtuidora",
    "paladino/aura_atimagia",
  ],
  /** `classes/*.json` → `abilities[]`: arquivo existe, mas com id typo'd. */
  abilities: [
    "bucaneiro/insolencia",
    "bucaneiro/esquiva_sagaz",
    "inventor/propotipo",
    "ladino/a_pessoa_ceerta_para_o_trabalho",
  ],
} as const

const POWER_ID_SET = new Set(IDS)

function danglingRefs(dir: string, pick: (data: Record<string, unknown>) => unknown): string[] {
  const out: string[] = []
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const slug = file.replace(/\.json$/, "")
    const data = JSON.parse(readFileSync(join(dir, file), "utf-8")) as Record<string, unknown>
    for (const ref of pick(data) as unknown[]) {
      if (typeof ref === "string" && !POWER_ID_SET.has(ref)) out.push(`${slug}/${ref}`)
    }
  }
  return out.sort()
}

describe("power references outside src/json/poderes/**", () => {
  const powers = danglingRefs(CLASSES_DIR, (d) => d.powers ?? [])
  const abilities = danglingRefs(CLASSES_DIR, (d) => d.abilities ?? [])
  const racialAbilities = danglingRefs(RACAS_DIR, (d) => [
    ...((d.racial_abilities as unknown[]) ?? []),
    ...((d.available_chosen_abilities as unknown[]) ?? []),
  ])

  it("resolves every classes/*.json powers[] entry except the pre-existing dangling names", () => {
    expect(powers).toEqual([...PRE_EXISTING_DANGLING.powers].sort())
  })

  it("resolves every racas/*.json racial_abilities[] entry", () => {
    expect(racialAbilities).toEqual([])
  })

  it("documents the class abilities[] that stay dangling (pre-existing id typos)", () => {
    expect(abilities).toEqual([...PRE_EXISTING_DANGLING.abilities].sort())
  })

  it("points the renamed references at the class/race variant, not at the bare name", () => {
    const read = (dir: string, file: string) =>
      JSON.parse(readFileSync(join(dir, file), "utf-8")) as Record<string, unknown>

    // The same name in two classes now resolves to two different ids.
    expect(read(CLASSES_DIR, "guerreiro.json").powers).toContain("ambidestria_guerreiro")
    expect(read(CLASSES_DIR, "cacador.json").powers).toContain("ambidestria_cacador")
    expect(read(CLASSES_DIR, "guerreiro.json").powers).not.toContain("ambidestria")
    // Class features (`abilities`) and the level table use the same ids.
    expect(read(CLASSES_DIR, "clerigo.json").abilities).toContain("devoto_clerigo")
    expect(read(CLASSES_DIR, "druida.json").abilities).toContain("devoto_druida")
    // Races resolve into their own directory (bugbear vs nezumi).
    expect(read(RACAS_DIR, "bugbear.json").racial_abilities).toContain("empunhadura_poderosa_bugbear")
    expect(read(RACAS_DIR, "nezumi.json").racial_abilities).toContain("empunhadura_poderosa_nezumi")
    expect(read(RACAS_DIR, "gnoll.json").racial_abilities).toContain("mordida_gnoll")
    expect(read(RACAS_DIR, "trog.json").racial_abilities).toContain("mordida_trog")
    // The typo'd `aumento_de_atribulo` is referenced by the correct spelling.
    expect(read(CLASSES_DIR, "arcanista.json").powers).toContain("aumento_de_atributo_arcanista")
  })
})

/**
 * Referências poder → poder DENTRO de `src/json/poderes/**`.
 *
 * Um poder exige outro poder (`requirements[].id`/`.feature`/`.power`, com
 * `type` de requisito "feature"), melhora outro (`effects[].feature`), o mantém
 * ativo (`hold_feature`), cancela a penalidade dele (`extra_details`) ou declara
 * exclusividade (`exclusive_with`). Depois da renomeação, esses campos precisam
 * apontar para o id com discriminador — não para o nome cru.
 *
 * O universo é o `type` do requisito/efeito, não o nome da chave: a MESMA chave
 * carrega ids de perícia (`requirements[].skill` com `skill_training`) ou nomes
 * de caminho (`requirements[].id` com `caminho_do_arcanista`). Só os tipos
 * abaixo são referências a poder.
 */
const POWER_REQUIREMENT_TYPES = new Set([
  "feature",
  "fearute_actived", // typo no dado: requisito de feature ativa
  "power",
  "class_feature",
  "inflict_damage_feature",
  "success_feature_use",
])

const POWER_EFFECT_TYPES = new Set([
  "feature_improvement",
  "change_dice_feature",
  "change_range_fearture", // typo no dado
  "range_feature_improvement",
  "change_cure_feature",
  "hold_feature",
  "receive_feature",
])

interface PowerRef {
  file: string
  path: string
  value: string
  field: string
}

const POWER_REFS: PowerRef[] = []

function collectEffectRefs(
  effects: unknown,
  file: string,
  base: string,
  out: PowerRef[],
): void {
  if (!Array.isArray(effects)) return
  effects.forEach((effect, i) => {
    if (effect === null || typeof effect !== "object") return
    const node = effect as Record<string, unknown>
    const path = `${base}[${i}]`
    const type = typeof node.type === "string" ? node.type : ""
    if (POWER_EFFECT_TYPES.has(type)) {
      for (const key of ["feature", "item"]) {
        const value = node[key]
        if (typeof value === "string" && value !== "") {
          out.push({ file, path: `${path}.${key}`, value, field: `${base.split("[").at(-1) ?? base}[].${key}` })
        }
      }
    }
    const extra = node.extra_details
    if (extra !== null && typeof extra === "object" && (extra as Record<string, unknown>).type === "feature_cancel_effect") {
      for (const key of ["feature", "fearure"]) {
        const value = (extra as Record<string, unknown>)[key]
        if (typeof value === "string" && value !== "") {
          out.push({ file, path: `${path}.extra_details.${key}`, value, field: "effects[].extra_details.feature" })
        }
      }
    }
    collectEffectRefs((node as Record<string, unknown>).effects, file, `${path}.effects`, out)
  })
}

for (const power of POWER_FILES) {
  const file = power.file.replace("src/json/poderes/", "")
  const data = power.data as Record<string, unknown>

  const requirements = Array.isArray(data.requirements) ? data.requirements : []
  requirements.forEach((req, i) => {
    if (req === null || typeof req !== "object") return
    const node = req as Record<string, unknown>
    if (typeof node.type !== "string" || !POWER_REQUIREMENT_TYPES.has(node.type)) return
    for (const key of ["id", "feature", "skill", "power"]) {
      const value = node[key]
      if (typeof value === "string" && value !== "") {
        POWER_REFS.push({ file, path: `requirements[${i}].${key}`, value, field: `requirements[].${key}` })
      }
    }
    // `requirements[].id` may be a list (`id: ["bruxo","mago"]`), but those are
    // `caminho_do_arcanista` requirements, which are not power ids.
    const nestedEffects = node.effects
    collectEffectRefs(nestedEffects, file, `requirements[${i}].effects`, POWER_REFS)
  })

  collectEffectRefs(data.effects, file, "effects", POWER_REFS)

  // `effects[].requirements[].id` (e.g. Ataque Poderoso exigido por Arremesso Potente).
  const collectRequirementRefs = (effects: unknown, base: string): void => {
    if (!Array.isArray(effects)) return
    effects.forEach((effect, i) => {
      if (effect === null || typeof effect !== "object") return
      const node = effect as Record<string, unknown>
      if (Array.isArray(node.requirements)) {
        node.requirements.forEach((req, j) => {
          if (req === null || typeof req !== "object") return
          const r = req as Record<string, unknown>
          if (typeof r.type !== "string" || !POWER_REQUIREMENT_TYPES.has(r.type)) return
          if (typeof r.id === "string" && r.id !== "") {
            POWER_REFS.push({
              file,
              path: `${base}[${i}].requirements[${j}].id`,
              value: r.id,
              field: "effects[].requirements[].id",
            })
          }
        })
      }
      collectRequirementRefs(node.effects, `${base}[${i}].effects`)
    })
  }
  collectRequirementRefs(data.effects, "effects")

  const exclusive = Array.isArray(data.exclusive_with) ? data.exclusive_with : []
  exclusive.forEach((value, i) => {
    if (typeof value === "string" && value !== "") {
      POWER_REFS.push({ file, path: `exclusive_with[${i}]`, value, field: "exclusive_with[]" })
    }
  })
}

/**
 * Referências que NÃO são poderes (ou que já estavam quebradas antes da
 * renomeação) e ficam como estão. Lista fechada, nos dois sentidos.
 */
const PRE_EXISTING_DANGLING_POWER_REFS = [
  // Caminho do arcanista tratado como feature (o poder é `caminho_do_arcanista`).
  "habilidades_de_classe/arcanista/caldeirao_do_bruxo.json requirements[0].id = bruxo",
  // Nomes que não existem como poder (nem com sufixo de classe/raça).
  "habilidades_de_classe/cavaleiro/montaria_corajosa.json requirements[0].id = montaria",
  "habilidades_de_classe/inventor/granadeiro.json requirements[0].id = alquimisca_de_batalha",
  "habilidades_de_classe/nobre/general.json requirements[1].feature = estrategista",
  "habilidades_de_classe/nobre/general.json requirements[2].id = estrategista",
  "poderes_gerais/poderes_de_combate/encouracado.json requirements[1].id = proficiencia_com_armaduras_pesadaas",
  "poderes_gerais/poderes_de_combate/estilo_de_arma_e_escudo.json requirements[1].id = proeficiencia_com_escudos",
  // Placeholder "a arma que você escolher".
  "poderes_gerais/poderes_de_combate/foco_em_arma.json requirements[1].id = proficiencia_com_arma_escolhida",
  // Perícia (`guerra`, `balistica`) marcada como `type: "feature"`.
  "habilidades_de_classe/guerreiro/planejamento_marcial.json requirements[1].id = guerra",
  "habilidades_de_classe/inventor/ajuste_de_mira.json requirements[1].id = balistica",
  "habilidades_de_classe/inventor/cano_raiado.json requirements[2].id = balistica",
  // O id do poder é `estilo_de_arremeso` (typo no id); a referência usa a grafia correta.
  "poderes_gerais/poderes_de_combate/arremesso_potente.json requirements[2].id = estilo_de_arremesso",
  // `receive_feature` com placeholder, não um poder.
  "poderes_gerais/poderes_de_combate/proficiencia.json effects[0].feature = a_sua_scolha",
].sort()

describe("power references inside src/json/poderes/**", () => {
  const dangling = POWER_REFS.filter((ref) => !POWER_ID_SET.has(ref.value))
    .map((ref) => `${ref.file} ${ref.path} = ${ref.value}`)
    .sort()

  it("inspects exactly these reference fields", () => {
    // Um shape novo (chave/type diferente) não pode passar despercebido.
    expect([...new Set(POWER_REFS.map((r) => r.field))].sort()).toEqual([
      "effects[].extra_details.feature",
      "effects[].feature",
      "effects[].item",
      "effects[].requirements[].id",
      "exclusive_with[]",
      "requirements[].feature",
      "requirements[].id",
      "requirements[].power",
      "requirements[].skill",
    ])
  })

  it("resolves every power-to-power reference except the closed allow-list", () => {
    // Nada fora da lista pode ficar pendurado...
    for (const ref of dangling) expect(PRE_EXISTING_DANGLING_POWER_REFS).toContain(ref)
    // ...e a lista não pode crescer nem encolher sem revisão.
    expect(dangling).toEqual(PRE_EXISTING_DANGLING_POWER_REFS)
  })

  it("points the renamed prerequisites at the class variant", () => {
    const requirement = (file: string, index: number) => {
      const data = JSON.parse(readFileSync(join(PODERES_DIR, file), "utf-8")) as {
        requirements: Record<string, unknown>[]
      }
      return data.requirements[index]
    }

    expect(requirement("habilidades_de_classe/bucaneiro/aparar.json", 1).id).toBe("esgrimista_bucaneiro")
    expect(requirement("habilidades_de_classe/cacador/bote.json", 2).id).toBe("ambidestria_cacador")
    expect(requirement("habilidades_de_classe/cacador/chuva_de_laminas.json", 1).feature).toBe(
      "ambidestria_cacador",
    )
    expect(requirement("habilidades_de_classe/cavaleiro/estandarte.json", 1).id).toBe("titulo_cavaleiro")
    expect(requirement("habilidades_de_classe/nobre/titulo.json", 1).id).toBe("autoridade_feudal_nobre")
    expect(requirement("habilidades_de_classe/druida/companheiro_animal_magico.json", 1).id).toBe(
      "companheiro_animal_druida",
    )

    const estilo = JSON.parse(
      readFileSync(join(PODERES_DIR, "poderes_gerais/poderes_de_combate/estilo_de_duas_armas.json"), "utf-8"),
    ) as { effects: { extra_details: Record<string, unknown> }[] }
    // O efeito cancela a penalidade de quem possui Ambidestria; a chave typo'd
    // `fearure` foi corrigida para `feature`.
    expect(estilo.effects[1].extra_details).toEqual({
      type: "feature_cancel_effect",
      feature: "ambidestria_cacador",
    })
  })

  it("does not treat the Golpe Pessoal menu ids as power references", () => {
    // `effects.options[]` é o menu de efeitos do Golpe Pessoal: `destruidor` ali
    // é uma opção de 2 PM ("+1 no multiplicador de crítico"), não o poder
    // Destruidor. Os demais ids do menu (`preciso`, `letal`, …) não são poderes.
    const golpe = JSON.parse(
      readFileSync(join(PODERES_DIR, "habilidades_de_classe/guerreiro/golpe_pessoal.json"), "utf-8"),
    ) as { effects: { options: { id: string }[] } }
    const optionIds = golpe.effects.options.map((o) => o.id)

    expect(optionIds).toContain("destruidor")
    expect(optionIds).not.toContain("destruidor_guerreiro")
    expect(POWER_REFS.some((r) => r.file.endsWith("golpe_pessoal.json"))).toBe(false)
  })
})

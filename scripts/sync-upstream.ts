#!/usr/bin/env -S npx tsx
/**
 * Sincroniza `src/json/**` com o upstream sem abrir mão do que é nosso.
 *
 * Uso:
 *   npm run sync:upstream                       # simula e resume, não escreve nada
 *   npm run sync:upstream -- --aplicar          # escreve os JSON e o relatório
 *   npm run sync:upstream -- --ref upstream/main --base <commit>
 *
 * O merge é de três vias e por campo: compara o upstream que já tínhamos
 * (`base`), o que temos hoje (`nosso`) e o upstream novo (`deles`).
 *
 * - só o upstream mudou o campo      → entra o valor do upstream;
 * - só nós mudamos o campo           → fica o nosso;
 * - o campo está vazio do nosso lado → entra o do upstream;
 * - os dois mudaram                  → fica o nosso e o caso vai para o relatório;
 * - os dois criaram o registro       → entra o conteúdo do upstream, preservando
 *   `page`, `livro_id`, `id` e os campos que só nós temos.
 *
 * Nada nosso é apagado: o que o upstream remove só aparece no relatório.
 * As exceções moram em `upstream/regras.json`; ver `upstream/README.md`.
 */

import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

// ── Tipos ─────────────────────────────────────────────────────────────────────

type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
type Registro = { [key: string]: Json }
/** Caminho relativo a `src/json` → conteúdo do arquivo. */
export type Arvore = Map<string, Json>

export interface Regras {
  /** Arquivo (`a/b.json`) ou diretório (`a/b/`) do upstream → onde mora no nosso. */
  caminhos: Record<string, string>
  /** Renomeação de campos por tabela; `*` vale para todas. */
  chaves: Record<string, Record<string, string>>
  /** Trechos com grafia corrigida aqui, em chaves e identificadores de qualquer nível. */
  ortografia: Record<string, string>
  /** Vocabulário canônico: tabela → campo → valor encontrado → valor nosso. */
  valores: Record<string, Record<string, Record<string, string>>>
  /** Campos que nunca vêm do upstream quando já preenchidos aqui. */
  sempreNosso: string[]
  /** Conflitos em que o upstream vence mesmo tendo base comum. */
  preferirUpstream: Preferencia[]
  /** Conflitos em que o nosso vence mesmo sem base comum. */
  preferirNosso: Preferencia[]
}

interface Preferencia {
  /** Arquivo ou início de caminho dentro de `src/json`. */
  registro: string
  campos: string[]
  motivo: string
}

export interface Divergencia {
  registro: string
  campo: string
  nosso: Json
  upstream: Json
}

export interface Resultado {
  /** Arquivos a escrever: registros novos e nossos que mudaram. */
  escrever: Arvore
  novos: string[]
  atualizados: string[]
  /** `id` corrigido pelo upstream: antigo → novo, por caminho. */
  renomeados: Array<{ registro: string; de: string; para: string }>
  /** Os dois lados mudaram e ficou o nosso. */
  mantidos: Divergencia[]
  /** Os dois lados divergiram e ficou o do upstream (sem base ou por regra). */
  substituidos: Divergencia[]
  /** Existem aqui e não no upstream. */
  soNossos: string[]
  /** O upstream removeu; mantivemos. */
  removidosLa: string[]
}

/** Arquivos com formato próprio, tratados fora do merge por registro. */
const FORA_DO_MERGE = ["indice_remissivo/", "livros/"]

// ── Funções puras ─────────────────────────────────────────────────────────────

const isDict = (v: Json | undefined): v is Registro =>
  typeof v === "object" && v !== null && !Array.isArray(v)

const isVazio = (v: Json | undefined): boolean =>
  v === undefined ||
  v === null ||
  v === "" ||
  (Array.isArray(v) && v.length === 0) ||
  (isDict(v) && Object.keys(v).length === 0)

export function iguais(a: Json | undefined, b: Json | undefined): boolean {
  if (a === b) return true
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => iguais(v, b[i]))
  }
  if (isDict(a) && isDict(b)) {
    const chaves = Object.keys(a)
    return chaves.length === Object.keys(b).length && chaves.every((k) => k in b && iguais(a[k], b[k]))
  }
  return false
}

const listaDeTextos = (v: Json | undefined): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string")

const normalizarNome = (s: Json | undefined): string =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()

const diretorio = (caminho: string): string => caminho.slice(0, caminho.lastIndexOf("/"))
const ultimoDiretorio = (caminho: string): string => diretorio(caminho).split("/").pop() ?? ""
const arquivo = (caminho: string): string => caminho.slice(caminho.lastIndexOf("/") + 1, -".json".length)

/** Tabela de um registro: os diretórios agregadores têm uma tabela por subdiretório. */
export function tabelaDe(caminho: string): string {
  const [raiz, sub] = caminho.split("/")
  return ["equipamentos", "itens_magicos", "itens_superiores"].includes(raiz) ? `${raiz}/${sub}` : raiz
}

const idDe = (v: Json | undefined): string | undefined =>
  isDict(v) && typeof v.id === "string" ? v.id : undefined

/** Aplica os nomes de chave e o vocabulário do nosso projeto a um registro. */
export function normalizar(caminho: string, valor: Json, regras: Regras): Json {
  const tabela = tabelaDe(caminho)
  const globais = regras.chaves["*"] ?? {}
  const locais = regras.chaves[tabela] ?? {}
  const vocabulario = regras.valores[tabela] ?? {}

  const corrigir = (texto: string): string => {
    if (!/^[A-Za-z0-9_]+$/.test(texto)) return texto
    return Object.entries(regras.ortografia).reduce((t, [de, para]) => t.replaceAll(de, para), texto)
  }
  const visitar = (v: Json, topo: boolean): Json => {
    if (typeof v === "string") return corrigir(v)
    if (Array.isArray(v)) return v.map((x) => visitar(x, false))
    if (!isDict(v)) return v
    const saida: Registro = {}
    for (const [chave, filho] of Object.entries(v)) {
      const nome = (topo ? (locais[chave] ?? globais[chave]) : undefined) ?? corrigir(chave)
      if (nome !== chave && nome in v) continue
      const termos = topo ? vocabulario[nome] : undefined
      const trocar = (x: Json): Json => (typeof x === "string" ? (termos?.[x] ?? x) : x)
      saida[nome] = termos ? (Array.isArray(filho) ? filho.map(trocar) : trocar(filho)) : visitar(filho, false)
    }
    return saida
  }
  return visitar(valor, true)
}

function caminhoNosso(caminho: string, regras: Regras): string {
  for (const [de, para] of Object.entries(regras.caminhos)) {
    if (caminho === de) return para
    if (de.endsWith("/") && caminho.startsWith(de)) return para + caminho.slice(de.length)
  }
  return caminho
}

/**
 * Casa cada registro do upstream com o nosso: pela regra explícita ou caminho,
 * depois pelo `id` na mesma tabela e, por fim, pelo nome no mesmo diretório.
 * Um registro nosso só casa uma vez. Poderes só casam por `id` dentro do mesmo
 * diretório, porque o upstream repete ids entre classes.
 */
export function casar(outra: Arvore, nossa: Arvore, regras: Regras): Map<string, string> {
  const pares = new Map<string, string>()
  const usados = new Set<string>()
  const ligar = (de: string, para: string): void => {
    pares.set(de, para)
    usados.add(para)
  }
  for (const caminho of outra.keys()) {
    const alvo = caminhoNosso(caminho, regras)
    if (nossa.has(alvo)) ligar(caminho, alvo)
  }

  const casarPor = (chaveDe: (caminho: string, valor: Json) => string | undefined): void => {
    const livres = new Map<string, string[]>()
    for (const [caminho, valor] of nossa) {
      const chave = usados.has(caminho) ? undefined : chaveDe(caminho, valor)
      if (chave) livres.set(chave, [...(livres.get(chave) ?? []), caminho])
    }
    for (const [caminho, valor] of outra) {
      if (pares.has(caminho)) continue
      const chave = chaveDe(caminhoNosso(caminho, regras), valor)
      const candidatos = chave ? (livres.get(chave) ?? []).filter((c) => !usados.has(c)) : []
      if (candidatos.length === 1) ligar(caminho, candidatos[0])
    }
  }
  casarPor((caminho, valor) => {
    const id = idDe(valor)
    if (!id) return undefined
    return `${tabelaDe(caminho) === "poderes" ? diretorio(caminho) : tabelaDe(caminho)}#${id}`
  })
  casarPor((caminho, valor) => {
    const nome = isDict(valor) ? normalizarNome(valor.name) : ""
    return nome ? `${diretorio(caminho)}#${nome}` : undefined
  })
  return pares
}

/** Troca, em qualquer texto que seja exatamente um id de poder, o id deles pelo nosso. */
function trocarIds(valor: Json, trocas: Map<string, string>): Json {
  if (typeof valor === "string") return trocas.get(valor) ?? valor
  if (Array.isArray(valor)) return valor.map((v) => trocarIds(v, trocas))
  if (!isDict(valor)) return valor
  return Object.fromEntries(
    Object.entries(valor).map(([k, v]) => [k, k === "name" || k === "description" ? v : trocarIds(v, trocas)]),
  )
}

interface Contexto {
  registro: string
  /** Sem base comum: na dúvida vence o upstream. */
  semBase: boolean
  regras: Regras
  mantidos: Divergencia[]
  substituidos: Divergencia[]
}

/** Merge de três vias de um valor. `campo` é o caminho dentro do registro. */
export function mesclar(
  base: Json | undefined,
  nosso: Json | undefined,
  deles: Json | undefined,
  campo: string,
  ctx: Contexto,
): Json | undefined {
  if (isVazio(deles)) {
    // Campo ausente lá não diz nada; campo esvaziado de propósito é uma mudança.
    const esvaziou = deles !== undefined && !isVazio(base) && iguais(base, nosso)
    return nosso === undefined || (esvaziou && !ctx.regras.sempreNosso.includes(campo)) ? deles : nosso
  }
  if (iguais(nosso, deles)) return nosso
  if (isVazio(nosso)) return deles
  if (ctx.regras.sempreNosso.includes(campo)) return nosso
  if (base !== undefined && iguais(base, nosso)) return deles
  if (base !== undefined && iguais(base, deles)) return nosso

  if (!ctx.semBase) {
    if (isDict(nosso) && isDict(deles)) {
      const b = isDict(base) ? base : {}
      const saida: Registro = {}
      for (const chave of new Set([...Object.keys(nosso), ...Object.keys(deles)])) {
        const v = mesclar(b[chave], nosso[chave], deles[chave], `${campo}.${chave}`, ctx)
        if (v !== undefined) saida[chave] = v
      }
      return saida
    }
    if (listaDeTextos(nosso) && listaDeTextos(deles) && listaDeTextos(base)) {
      const removidos = base.filter((x) => !deles.includes(x))
      const incluidos = deles.filter((x) => !base.includes(x) && !nosso.includes(x))
      return [...nosso.filter((x) => !removidos.includes(x)), ...incluidos]
    }
    if (Array.isArray(nosso) && Array.isArray(deles) && Array.isArray(base)) {
      const [b, n, d] = [base, nosso, deles]
      if (b.length === n.length && n.length === d.length && [...b, ...n, ...d].every(isDict)) {
        return n.map((v, i) => mesclar(b[i], v, d[i], `${campo}[${i}]`, ctx) ?? v)
      }
    }
  }

  const vale = (p: Preferencia): boolean => ctx.registro.startsWith(p.registro) && p.campos.includes(campo)
  const venceUpstream = ctx.semBase ? !ctx.regras.preferirNosso.some(vale) : ctx.regras.preferirUpstream.some(vale)
  const divergencia = { registro: ctx.registro, campo, nosso: nosso as Json, upstream: deles as Json }
  if (venceUpstream) {
    ctx.substituidos.push(divergencia)
    return deles
  }
  ctx.mantidos.push(divergencia)
  return nosso
}

/** Calcula o merge completo das três árvores, sem tocar no disco. */
export function sincronizar(
  baseBruta: Arvore,
  nossaBruta: Arvore,
  delesBruta: Arvore,
  regras: Regras,
): Resultado {
  const preparar = (arvore: Arvore): Arvore =>
    new Map(
      [...arvore]
        .filter(([caminho]) => !FORA_DO_MERGE.some((d) => caminho.startsWith(d)))
        .map(([caminho, valor]) => [caminho, normalizar(caminho, valor, regras)]),
    )
  const base = preparar(baseBruta)
  const nossa = preparar(nossaBruta)
  const deles = preparar(delesBruta)

  const paresDeles = casar(deles, nossa, regras)
  const paresBase = casar(base, nossa, regras)
  const basePorNosso = new Map([...paresBase].map(([b, n]) => [n, b]))

  const r: Resultado = {
    escrever: new Map(),
    novos: [],
    atualizados: [],
    renomeados: [],
    mantidos: [],
    substituidos: [],
    soNossos: [],
    removidosLa: [],
  }

  // Ids finais. O nosso vence, a não ser que seja o id antigo do upstream e ele
  // o tenha corrigido desde então.
  const idFinal = new Map<string, string>()
  const ocupados = new Set<string>()
  const chaveId = (caminho: string, id: string): string => `${tabelaDe(caminho)}#${id}`
  for (const [caminho, valor] of nossa) {
    const id = idDe(valor)
    if (id) ocupados.add(chaveId(caminho, id))
  }
  for (const [caminho, valor] of deles) {
    const alvo = paresDeles.get(caminho)
    const id = idDe(valor)
    if (!alvo || !id) continue
    const nosso = idDe(nossa.get(alvo)) ?? id
    const antigo = idDe(base.get(basePorNosso.get(alvo) ?? ""))
    if (antigo === nosso && nosso !== id && !ocupados.has(chaveId(alvo, id))) {
      idFinal.set(caminho, id)
      ocupados.delete(chaveId(alvo, nosso))
      ocupados.add(chaveId(alvo, id))
      r.renomeados.push({ registro: alvo, de: nosso, para: id })
    } else {
      idFinal.set(caminho, nosso)
    }
  }
  // Ids novos que já têm dono aqui ganham o diretório como sufixo.
  for (const [caminho, valor] of deles) {
    const id = idDe(valor)
    if (paresDeles.has(caminho) || !id) continue
    const alvo = caminhoNosso(caminho, regras)
    const livre = ocupados.has(chaveId(alvo, id)) ? `${id}_${ultimoDiretorio(alvo)}` : id
    if (ocupados.has(chaveId(alvo, livre))) throw new Error(`id sem saída para ${caminho}: ${livre}`)
    idFinal.set(caminho, livre)
    ocupados.add(chaveId(alvo, livre))
  }

  // Referências a poderes: o mesmo id deles pode valer ids diferentes aqui
  // conforme a classe/raça, então a troca é feita por contexto (diretório).
  const montarTrocas = (arvore: Arvore, ids: (caminho: string) => string | undefined) => {
    const porContexto = new Map<string, Map<string, string>>()
    const ocorrencias = new Map<string, Set<string>>()
    for (const [caminho, valor] of arvore) {
      const de = idDe(valor)
      const para = ids(caminho)
      if (tabelaDe(caminho) !== "poderes" || !de || !para) continue
      const contexto = ultimoDiretorio(caminho)
      const mapa = porContexto.get(contexto) ?? new Map<string, string>()
      porContexto.set(contexto, mapa.set(de, para))
      ocorrencias.set(de, (ocorrencias.get(de) ?? new Set()).add(para))
    }
    const globais = new Map<string, string>()
    for (const [de, para] of ocorrencias) if (para.size === 1) globais.set(de, [...para][0])
    return (caminho: string, valor: Json): Json => {
      const contextos = [ultimoDiretorio(caminho), arquivo(caminho)]
      if (isDict(valor) && typeof valor.base_class_id === "string") contextos.push(valor.base_class_id)
      const trocas = new Map(globais)
      for (const c of contextos) for (const [de, para] of porContexto.get(c) ?? []) trocas.set(de, para)
      for (const [de, para] of trocas) if (de === para) trocas.delete(de)
      if (trocas.size === 0 || !isDict(valor)) return valor
      const { id, ...resto } = valor
      const saida = trocarIds(resto, trocas) as Registro
      return id === undefined ? saida : { id, ...saida }
    }
  }
  const trocarDeles = montarTrocas(deles, (c) => idFinal.get(c))
  const finalPorNosso = new Map([...paresDeles].map(([d, n]) => [n, idFinal.get(d)]))
  const trocarBase = montarTrocas(base, (c) => {
    const nosso = paresBase.get(c)
    return nosso ? (finalPorNosso.get(nosso) ?? idDe(nossa.get(nosso))) : undefined
  })
  const trocarNossa = montarTrocas(nossa, (c) => finalPorNosso.get(c) ?? idDe(nossa.get(c)))

  const vistos = new Set<string>()
  for (const [caminho, bruto] of deles) {
    const alvo = paresDeles.get(caminho) ?? caminhoNosso(caminho, regras)
    const valor = trocarDeles(caminho, bruto)
    const id = idFinal.get(caminho)
    if (isDict(valor) && id) valor.id = id
    vistos.add(alvo)

    if (!nossa.has(alvo)) {
      r.escrever.set(alvo, valor)
      r.novos.push(alvo)
      continue
    }
    const nosso = trocarNossa(alvo, nossa.get(alvo) as Json)
    if (isDict(nosso) && id) nosso.id = id
    const caminhoBase = basePorNosso.get(alvo)
    const antes = caminhoBase === undefined ? undefined : trocarBase(caminhoBase, base.get(caminhoBase) as Json)
    if (isDict(antes) && id) antes.id = id

    const ctx: Contexto = {
      registro: alvo,
      semBase: antes === undefined,
      regras,
      mantidos: r.mantidos,
      substituidos: r.substituidos,
    }
    let final: Json
    if (isDict(nosso) && isDict(valor)) {
      const b = isDict(antes) ? antes : {}
      const saida: Registro = {}
      for (const chave of new Set([...Object.keys(nosso), ...Object.keys(valor)])) {
        const v = mesclar(b[chave], nosso[chave], valor[chave], chave, ctx)
        if (v !== undefined) saida[chave] = v
      }
      final = saida
    } else {
      final = mesclar(antes, nosso, valor, "(arquivo)", ctx) as Json
    }
    if (!iguais(final, nossaBruta.get(alvo))) {
      r.escrever.set(alvo, final)
      r.atualizados.push(alvo)
    }
  }

  const naBase = new Set(paresBase.values())
  for (const [caminho, valor] of nossa) {
    if (vistos.has(caminho)) continue
    ;(naBase.has(caminho) ? r.removidosLa : r.soNossos).push(caminho)
    const final = trocarNossa(caminho, valor)
    if (!iguais(final, nossaBruta.get(caminho))) {
      r.escrever.set(caminho, final)
      r.atualizados.push(caminho)
    }
  }
  return r
}

// ── Índice remissivo e relatório ──────────────────────────────────────────────

interface EntradaIndice {
  termo: string
  pagina: number
  tabela?: string
  registro_id?: string
}

/** Entradas do índice deles que não temos: termo novo ou só paginação diferente. */
export function compararIndices(nosso: EntradaIndice[], deles: EntradaIndice[]) {
  const paginas = new Map<string, Set<number>>()
  for (const e of nosso) {
    const termo = normalizarNome(e.termo)
    paginas.set(termo, (paginas.get(termo) ?? new Set()).add(e.pagina))
  }
  const termosNovos: EntradaIndice[] = []
  const outraPagina: Array<{ termo: string; nossas: number[]; upstream: number }> = []
  for (const e of deles) {
    const nossas = paginas.get(normalizarNome(e.termo))
    if (!nossas) termosNovos.push(e)
    else if (!nossas.has(e.pagina)) outraPagina.push({ termo: e.termo, nossas: [...nossas], upstream: e.pagina })
  }
  return { termosNovos, outraPagina }
}

function resumir(v: Json): string {
  const texto = typeof v === "string" ? v : JSON.stringify(v)
  const curto = texto.length > 160 ? `${texto.slice(0, 160)}…` : texto
  return curto.replace(/\|/g, "\\|").replace(/\s+/g, " ")
}

function relatorio(r: Resultado, indice: ReturnType<typeof compararIndices>, de: string, para: string): string {
  const tabela = (itens: Divergencia[]): string[] => [
    "| registro | campo | nosso | upstream |",
    "|---|---|---|---|",
    ...itens.map((d) => `| ${d.registro} | ${d.campo} | ${resumir(d.nosso)} | ${resumir(d.upstream)} |`),
  ]
  const lista = (itens: string[]): string[] => (itens.length ? itens.map((i) => `- ${i}`) : ["Nenhum."])
  return [
    "# Divergências com o upstream",
    "",
    "Gerado por `npm run sync:upstream -- --aplicar`. Não edite: a próxima sincronização reescreve.",
    "",
    `De \`${de.slice(0, 8)}\` até \`${para.slice(0, 8)}\`: ${r.novos.length} registros novos, ` +
      `${r.atualizados.length} atualizados.`,
    "",
    `## Os dois lados mudaram; ficou o nosso (${r.mantidos.length})`,
    "",
    ...(r.mantidos.length ? tabela(r.mantidos) : ["Nenhum."]),
    "",
    `## Sem base comum ou por regra; ficou o do upstream (${r.substituidos.length})`,
    "",
    ...(r.substituidos.length ? tabela(r.substituidos) : ["Nenhum."]),
    "",
    `## Ids corrigidos pelo upstream (${r.renomeados.length})`,
    "",
    ...lista(r.renomeados.map((x) => `${x.registro}: \`${x.de}\` virou \`${x.para}\``)),
    "",
    `## Só existem aqui (${r.soNossos.length})`,
    "",
    ...lista(r.soNossos),
    "",
    `## Removidos no upstream e mantidos aqui (${r.removidosLa.length})`,
    "",
    ...lista(r.removidosLa),
    "",
    `## Índice remissivo do livro básico`,
    "",
    "O índice nunca é importado sozinho, porque a paginação dos dois projetos difere.",
    "",
    `Termos que só o upstream tem (${indice.termosNovos.length}):`,
    "",
    ...lista(indice.termosNovos.map((e) => `${e.termo}, p. ${e.pagina}`)),
    "",
    `Mesmo termo, outra página (${indice.outraPagina.length}):`,
    "",
    ...lista(indice.outraPagina.map((e) => `${e.termo}: nosso ${e.nossas.join(", ")}, upstream ${e.upstream}`)),
    "",
  ].join("\n")
}

// ── Leitura e escrita ─────────────────────────────────────────────────────────

const RAIZ = resolve(import.meta.dirname, "..")
const DIR_JSON = join(RAIZ, "src/json")

function git(args: string[], input?: string): Buffer {
  return execFileSync("git", args, { cwd: RAIZ, input, maxBuffer: 1 << 30 })
}

function lerRef(ref: string): Arvore {
  const linhas = git(["ls-tree", "-r", "-z", ref, "src/json/"]).toString("utf8").split("\0").filter(Boolean)
  const arquivos = linhas
    .map((l) => ({ sha: l.split(/\s+/)[2], caminho: l.slice(l.indexOf("\t") + 1).slice("src/json/".length) }))
    .filter((a) => a.caminho.endsWith(".json"))
  const saida = git(["cat-file", "--batch"], arquivos.map((a) => a.sha).join("\n") + "\n")
  const arvore: Arvore = new Map()
  let pos = 0
  for (const { caminho } of arquivos) {
    const fim = saida.indexOf(10, pos)
    const tamanho = Number(saida.subarray(pos, fim).toString().split(" ")[2])
    arvore.set(caminho, JSON.parse(saida.subarray(fim + 1, fim + 1 + tamanho).toString("utf8")))
    pos = fim + 1 + tamanho + 1
  }
  return arvore
}

function lerDisco(): Arvore {
  const arvore: Arvore = new Map()
  const caminhos = (readdirSync(DIR_JSON, { recursive: true }) as string[]).map((c) => c.replaceAll("\\", "/"))
  for (const caminho of caminhos.filter((c) => c.endsWith(".json")).sort()) {
    arvore.set(caminho, JSON.parse(readFileSync(join(DIR_JSON, caminho), "utf8")))
  }
  return arvore
}

const escreverJson = (destino: string, valor: unknown): void => {
  mkdirSync(dirname(destino), { recursive: true })
  writeFileSync(destino, JSON.stringify(valor, null, 2) + "\n")
}

function main(): void {
  const opcao = (nome: string): string | undefined => {
    const i = process.argv.indexOf(nome)
    return i === -1 ? undefined : process.argv[i + 1]
  }
  const arquivoSync = join(RAIZ, "upstream/sync.json")
  const estado = JSON.parse(readFileSync(arquivoSync, "utf8")) as {
    repositorio: string
    ramo: string
    ultimoCommit: string
  }
  const regras = JSON.parse(readFileSync(join(RAIZ, "upstream/regras.json"), "utf8")) as Regras

  const resolver = (ref: string): string => {
    try {
      return git(["rev-parse", "--verify", `${ref}^{commit}`]).toString().trim()
    } catch {
      console.error(`Não encontrei "${ref}". Rode antes:`)
      console.error(`  git remote add upstream ${estado.repositorio}`)
      console.error(`  git fetch upstream`)
      process.exit(1)
    }
  }
  const de = resolver(opcao("--base") ?? estado.ultimoCommit)
  const para = resolver(opcao("--ref") ?? `upstream/${estado.ramo}`)

  const nossa = lerDisco()
  const deles = lerRef(para)
  const r = sincronizar(lerRef(de), nossa, deles, regras)
  const indice = compararIndices(
    nossa.get("indice_remissivo/t20_eja.json") as unknown as EntradaIndice[],
    (deles.get("indice_remissivo/t20_eja.json") ?? []) as unknown as EntradaIndice[],
  )
  const livrosNovos = [...deles.keys()].filter((c) => c.startsWith("livros/") && !nossa.has(c))

  console.log(`Upstream ${de.slice(0, 8)} → ${para.slice(0, 8)}`)
  console.log(`  registros novos ............ ${r.novos.length}`)
  console.log(`  livros novos ............... ${livrosNovos.length}`)
  console.log(`  registros atualizados ...... ${r.atualizados.length}`)
  console.log(`  ids corrigidos ............. ${r.renomeados.length}`)
  console.log(`  conflitos, ficou o nosso ... ${r.mantidos.length}`)
  console.log(`  sem base, ficou o upstream . ${r.substituidos.length}`)
  console.log(`  só nossos .................. ${r.soNossos.length}`)
  console.log(`  removidos lá ............... ${r.removidosLa.length}`)

  if (!process.argv.includes("--aplicar")) {
    console.log("\nSimulação: nada foi escrito. Use --aplicar para gravar.")
    return
  }

  for (const [caminho, valor] of r.escrever) escreverJson(join(DIR_JSON, caminho), valor)
  for (const caminho of livrosNovos) escreverJson(join(DIR_JSON, caminho), deles.get(caminho))

  // O nosso índice aponta para registros por id; acompanha os renomeados.
  for (const [caminho, valor] of nossa) {
    if (!caminho.startsWith("indice_remissivo/")) continue
    const entradas = valor as unknown as EntradaIndice[]
    let mudou = false
    for (const e of entradas) {
      const novo = r.renomeados.find((x) => x.de === e.registro_id && tabelaDe(x.registro) === e.tabela)
      if (novo) {
        e.registro_id = novo.para
        mudou = true
      }
    }
    if (mudou) escreverJson(join(DIR_JSON, caminho), entradas)
  }

  writeFileSync(join(RAIZ, "upstream/DIVERGENCIAS.md"), relatorio(r, indice, de, para))
  escreverJson(arquivoSync, { ...estado, ultimoCommit: para })
  console.log("\nGravado. Revise upstream/DIVERGENCIAS.md e rode os testes e a paridade.")
}

if (process.argv[1] && existsSync(process.argv[1]) && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main()
}

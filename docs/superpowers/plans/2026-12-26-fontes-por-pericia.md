# Fontes de bônus por perícia — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `search_effects` responde, para as 29 perícias e os 6 atributos, todas as fontes de bônus com livro e página, fixo ou situacional, e — com um personagem — se ele pode pegar cada uma.

**Architecture:** Etapa 1 muda o contrato e a lógica (TS: `src/ts/knowledge/`, MCP, REST) e normaliza pré-requisitos nos dois seeders; funciona com o dado de hoje. As Etapas 2–7 são revisão de dado em seis lotes por atributo, sem mudança de contrato. Situacional/condição ficam numa tabela de revisão própria (`revisao_bonus`, metadado como `indice_remissivo`), chaveada por alvo, para não mexer no formato dos JSON vindos do upstream; valores e fontes que faltam vão no JSON do registro, na convenção da pasta.

**Tech Stack:** TypeScript (Node 22, vitest, better-sqlite3), Ruby 3.3 (`bin/build_db`, rspec), SQLite.

**Spec:** `docs/superpowers/specs/2026-12-26-fontes-por-pericia-design.md`

## Global Constraints

- JSON em `src/json/**` é a fonte da verdade; toda mudança de dado passa pelos dois seeders e `npx tsx scripts/check-seeder-parity.ts` termina com 0 divergências.
- Nunca promover prosa a número: `value` só de campo numérico conferido no PDF; `classification` continua `structured | text_match | unclassified`.
- Página é folio impresso (AGENTS.md); página de livro básico em número de PDF é convertida ao tocar (folio = PDF − 6; Ameaças = PDF − 2). Sem página conferida, só o livro. Atlas de Arton não tem PDF: só o livro.
- `character` anota, nunca filtra: `total` e a lista são os mesmos com e sem `character`.
- `situational` é `true | false | null`; `null` = não revisado. Nunca `false` por omissão.
- `eligibility`: `"cumpre" | "nao_cumpre" | "nao_classificado"`.
- Uma Etapa por vez; o mantenedor valida cada uma antes da próxima; nada marcado ✓ no SPEC antes disso.
- `needs_review` nunca é usado para marcar trabalho em andamento.
- Mensagens de erro e texto de dados em português.
- Payload idêntico em biblioteca, MCP e REST (via `callTool`).

## Review Focus

1. Personagem com id desconhecido (`raca: "elfa"`) — erro de entrada com sugestão, não `nao_cumpre` silencioso. Teste na Task 5.
2. Requisitos com valor coringa (`divinity: "qualquer"`, `"qualquer_uma_de_paladino_exceto_Lena_e_Marah"`, `race: "qualquer"`) — `nao_classificado` (ou `cumpre` para `qualquer` puro com divindade informada), nunca `nao_cumpre`. Teste na Task 4.
3. Personagem parcial (só `raca`) diante de requisito de classe/nível — `nao_classificado`, não `nao_cumpre`. Teste na Task 4.
4. O mesmo registro em dois alvos com situacional diferente (fixo para um, condicional para outro) — a revisão vale por alvo. Teste na Task 5.
5. Paginação com `character` — `offset`/`limit`/`total` iguais aos de sem `character`. Teste na Task 5.

---

## Etapa 1 — contrato e elegibilidade

### Task 1: Vocabulário de pré-requisitos normalizado nos dois seeders

**Files:**
- Create: `src/schema/prerequisitos.json`
- Modify: `src/ts/seeder.ts` (seed de `poderes`, linha ~352), `bin/build_db` (linha ~149), `package.json` `files` se o schema precisar ir no pacote (já vai `src/schema/tabelas.json`; seguir o mesmo)
- Test: `spec/ts/seeder_prerequisitos.test.ts`, `spec/ruby/integration/build_db_spec.rb`

**Interfaces:**
- Produces: em `poderes.prerequisites`, só tipos canônicos; novo tipo `{"type":"class_lvl","sub_type":…,"class":"<id>","value":N}`.

`prerequisitos.json` tem `{"aliases": {<tipo errado>: <canônico>}, "nivelDeClasse": {"padrao": "^(\\d+)º nível de (.+)$"}}`. Aliases a cobrir: `character_level→character_lvl`, `trained_skill→skill_training`, `fearute_actived→feature_actived`, `fearute_use_time→feature_use_time`, `range_terget→range_target`, `terget_codition→target_condition`, `codition→condition`, `manouver→maneuver`, `manouver_attack→maneuver_attack`, `free_moviment→free_movement` (conferir a lista completa com a consulta do Step 1; só tipos, nunca valores). Um `character_lvl` cuja `note` casa o padrão e cujo nome resolve para um id de `classes` ou `classes_variantes` (comparação normalizada sem acento) vira `class_lvl`; senão fica como está.

- [ ] **Step 1:** Liste os tipos atuais: `sqlite3 "file:db/tormenta20.sqlite3?immutable=1" "select json_extract(j.value,'$.type'), count(*) from poderes, json_each(poderes.prerequisites) j where j.type='object' group by 1"`. Fixe os aliases a partir dela.
- [ ] **Step 2: Teste que falha** — `spec/ts/seeder_prerequisitos.test.ts`:
  - nenhum `type` em `poderes.prerequisites` pertence às chaves de `aliases`;
  - `acelerar_sacrario` tem `{type:"class_lvl", class:"frade", value:5}` e nenhum `character_lvl`;
  - contagem de `character_lvl` + `class_lvl` = 393 (381 + 12).
- [ ] **Step 3:** `npm run seed && npx vitest run spec/ts/seeder_prerequisitos.test.ts` → FAIL.
- [ ] **Step 4:** Implemente `normalizePrerequisites(list: unknown[]): unknown[]` em `src/ts/seeder.ts` e `normalize_prerequisites(list)` em `bin/build_db`, ambos lendo `src/schema/prerequisitos.json`; strings passam intactas.
- [ ] **Step 5:** Mesmo teste no rspec (`build_db_spec.rb`: nenhum alias sobra; `acelerar_sacrario` tem `class_lvl`).
- [ ] **Step 6:** `rm db/tormenta20.sqlite3 && npm run seed && npx vitest run spec/ts/seeder_prerequisitos.test.ts && bundle exec rake build_db && bundle exec rspec spec/ruby/integration/build_db_spec.rb && npx tsx scripts/check-seeder-parity.ts` → PASS, 0 divergências.
- [ ] **Step 7:** Commit `feat(seeder): normaliza o vocabulário de pré-requisitos nos dois seeders`.

### Task 2: Tabela de revisão `revisao_bonus`

**Files:**
- Modify: `db/schema.sql`, `src/ts/seeder.ts`, `bin/build_db`, `spec/ts/seeder_cobertura_pastas.test.ts` (exceção de metadado, como `indice_remissivo`)
- Create: `src/json/revisao_bonus/.gitkeep` (ou um arquivo de exemplo vazio `[]`), `src/ts/models/revisao_bonus.ts` + export em `src/ts/index.ts`, `src/ruby/tormenta20/models/revisao_bonus.rb` + accessor em `src/ruby/tormenta20.rb`, `docs/{ts,ruby}/revisao_bonus.md`
- Test: `spec/ts/models/revisao_bonus.test.ts`, `spec/ruby/models/revisao_bonus_spec.rb`

**Interfaces:**
- Produces: tabela

```sql
CREATE TABLE IF NOT EXISTS revisao_bonus (
  alvo TEXT NOT NULL,          -- slug do alvo (enganacao, carisma…), = arquivo
  tabela TEXT NOT NULL,
  registro_id TEXT NOT NULL,
  situacional INTEGER NOT NULL CHECK(situacional IN (0,1)),
  condicao TEXT,               -- obrigatória quando situacional = 1
  PRIMARY KEY (alvo, tabela, registro_id)
);
```

  Arquivo `src/json/revisao_bonus/<alvo>.json` = lista `[{tabela, registro_id, situacional, condicao?}]`; nome do arquivo é o `alvo` (como `indice_remissivo/<livro_id>.json`). Model TS `RevisaoBonus` com `static forAlvo(alvo: string): RevisaoBonus[]` e campos `alvo, tabela, registroId, situacional: boolean, condicao: string | null`.
- [ ] **Step 1: Teste que falha** — com um fixture `src/json/revisao_bonus/enganacao.json` contendo `{tabela:"magias", registro_id:"disfarce_ilusorio", situacional:true, condicao:"para disfarce"}`: `RevisaoBonus.forAlvo("enganacao")` devolve essa linha; os dois seeders recusam (build falha) um registro com `situacional: true` sem `condicao` e um `registro_id` que não existe na `tabela`.
- [ ] **Step 2:** Rode → FAIL. **Step 3:** Implemente schema, `seedRevisaoBonus()` e `seed_revisao_bonus(db)` (depois das tabelas de entidade), models. **Step 4:** `rm db/tormenta20.sqlite3 && npm run seed && npm test && bundle exec rake && npx tsx scripts/check-seeder-parity.ts` → PASS.
- [ ] **Step 5:** Commit `feat(dados): tabela revisao_bonus para fixo/situacional por alvo`. (O fixture de Disfarce Ilusório fica: é revisão real, conferida em T20 EJA p. 197.)

### Task 3: Ligação raça → habilidade racial

**Files:**
- Create: `src/ts/knowledge/race-grants.ts`
- Test: `spec/ts/knowledge/race_grants.test.ts`

**Interfaces:**
- Produces:

```ts
export type RaceGrantForm = "fixa" | "escolha" | "troca"
export interface RaceGrant { raca: string; forma: RaceGrantForm }
/** abilityId → raças que a concedem. Memoizado por processo (banco é só leitura). */
export function raceGrants(): ReadonlyMap<string, readonly RaceGrant[]>
```

Fontes, em ordem de precedência de `forma`: `racas.racial_abilities` (fixa), `racas.ability_swap.options` (troca), `racas.available_chosen_abilities` (escolha), e `poderes.data.race` (pasta) como fixa quando nenhuma das outras cita a habilidade. Uma habilidade citada por várias raças tem várias entradas.

- [ ] **Step 1: Teste que falha:** `pequeno_e_rechonchudo` → `[{raca:"hynne", forma:"fixa"}]`; `carisma_por_enganacao` → `[{raca:"nagah", forma:"fixa"}]` (só pela pasta); uma `heranca_de_*` de aggelus → `forma: "troca"`; uma habilidade de duende fora de `racial_abilities` → `forma: "escolha"`; toda `habilidade_de_raca` (262) tem ao menos uma entrada.
- [ ] **Step 2:** Rode → FAIL. **Step 3:** Implemente. **Step 4:** `npx vitest run spec/ts/knowledge/race_grants.test.ts` → PASS. **Step 5:** Commit `feat(busca): ligação raça → habilidade racial`.

### Task 4: Avaliação de elegibilidade

**Files:**
- Create: `src/ts/knowledge/eligibility.ts`
- Modify: `src/ts/knowledge/types.ts` (tipos públicos), `src/ts/knowledge/index.ts` (export)
- Test: `spec/ts/knowledge/eligibility.test.ts`

**Interfaces:**
- Consumes: `raceGrants()` (Task 3); `poderes.prerequisites` canônico (Task 1).
- Produces:

```ts
export interface CharacterClass { id: string; nivel: number }
export interface CharacterProfile {
  raca?: string; divindade?: string; nivel?: number; classes?: CharacterClass[]
}
export type Eligibility = "cumpre" | "nao_cumpre" | "nao_classificado"
export interface UnmetRequirement {
  /** O requisito como está no dado (objeto tipado ou string). */
  requisito: unknown
  /** "nao_cumpre" ou "nao_classificado". */
  estado: Exclude<Eligibility, "cumpre">
  /** Motivo legível em português, ex. "exige nível 5 de frade (o personagem tem 3)". */
  motivo: string
}
export interface EligibilityResult { eligibility: Eligibility; unmetRequirements: UnmetRequirement[] }
export function evaluateEligibility(
  table: string, plain: Record<string, unknown>, character: CharacterProfile,
  grants: ReadonlyMap<string, readonly RaceGrant[]>
): EligibilityResult
```

Regras = design §7.4. Detalhes fixados aqui: nível de personagem ausente e `nivel` omitido → soma de `classes[].nivel` quando houver classes, senão não classificado. `class_id` compara com qualquer `classes[].id`. `deities` vazio = sem requisito de divindade. `origin_id`/`distincao_id` presentes → `nao_classificado` ("o personagem não informa origem"). Tipos avaliados: `race`, `character_lvl`, `class_lvl`, `devotee_of_divinity`; todo outro tipo e toda string → `nao_classificado`. Valor coringa (`qualquer…`) → `cumpre` se `divindade` informada e o valor é exatamente `"qualquer"`; qualquer outro coringa → `nao_classificado`. `sub_type: "soft"` é avaliado igual a `hard` (registrar no doc se o mantenedor discordar).

- [ ] **Step 1: Testes que falham** (casos com registros reais):
  - `pequeno_e_rechonchudo` + `{raca:"hynne"}` → `cumpre`, `[]`; + `{raca:"humano"}` → `nao_cumpre`, motivo cita "hynne".
  - `golpista_divino` (deities `["hyninn"]`) + `{divindade:"hyninn"}` → `cumpre`; + `{divindade:"khalmyr"}` → `nao_cumpre`; + `{raca:"humano"}` → `nao_classificado`.
  - `vestido_para_a_ocasiao` (ladino + `skill_training enganacao`) + `{classes:[{id:"ladino",nivel:3}]}` → `nao_classificado` (treino não verificável), `unmetRequirements` tem 1 item `nao_classificado`; + `{classes:[{id:"bardo",nivel:3}]}` → `nao_cumpre`.
  - `acelerar_sacrario` + `{classes:[{id:"frade",nivel:3}]}` → `nao_cumpre`, motivo "exige nível 5 de frade (o personagem tem 3)".
  - Review Focus 2: um poder com `divinity: "qualquer"` + `{divindade:"azgher"}` → `cumpre`; com `"qualquer_uma_de_paladino_exceto_Lena_e_Marah"` → `nao_classificado`.
  - Review Focus 3: um poder com `character_lvl 5` + `{raca:"humano"}` → `nao_classificado`.
  - Registro sem nenhum requisito: `itens` `bandana` + qualquer personagem → `cumpre`, `[]`.
- [ ] **Step 2:** Rode → FAIL. **Step 3:** Implemente. **Step 4:** `npx vitest run spec/ts/knowledge/eligibility.test.ts` → PASS. **Step 5:** Commit `feat(busca): elegibilidade de uma fonte para um personagem`.

### Task 5: `searchEffects` com personagem, situacional, raça e atributo-chave

**Files:**
- Modify: `src/ts/knowledge/effects.ts` (`EffectSearchOptions`, `EffectSearchResult`, `EffectSearchResponse`, `searchEffects`, `buildResult`)
- Test: `spec/ts/knowledge/effects_personagem.test.ts`

**Interfaces:**
- Consumes: Tasks 2, 3, 4.
- Produces (aditivo; nada existente muda):

```ts
// EffectSearchOptions
character?: CharacterProfile
// EffectSearchResult
situational: boolean | null
condition?: string
grantedBy?: RaceGrant[]            // só habilidades raciais
eligibility?: Eligibility          // só com character
unmetRequirements?: UnmetRequirement[]  // só com character
// EffectSearchResponse
keyAttribute?: { target: string; name: string }  // alvo é perícia: { target:"carisma", name:"Carisma" }
```

`situational`/`condition` vêm de `revisao_bonus` pelo slug do alvo resolvido (`effectiveRequested`) e `(tabela, id)`; sem linha → `null`. Sem `target`, `situational` é `null`. `keyAttribute` sai de `pericias.atributo` (`CAR→carisma/Carisma`, `SAB`, `DES`, `INT`, `FOR`, `CON`). `character` valida ids contra `racas`, `divindades`, `classes`+`classes_variantes`; id desconhecido → `RangeError` em português com até 3 ids próximos (mesmo estilo de `validateIdFilter`). `nivel` e `classes[].nivel` inteiros 1–20.

- [ ] **Step 1: Testes que falham:**
  - `searchEffects({target:"Enganação", limit:50})`: `keyAttribute` = `{target:"carisma", name:"Carisma"}`; Disfarce Ilusório tem `situational: true`, `condition: "para disfarce"`; todo resultado sem linha de revisão tem `situational: null`; Pequeno e Rechonchudo tem `grantedBy: [{raca:"hynne", forma:"fixa"}]`; nenhum resultado tem `eligibility`.
  - Com `character: {raca:"hynne", classes:[{id:"ladino", nivel:5}], nivel:5}`: todo resultado tem `eligibility`; Pequeno e Rechonchudo `cumpre`.
  - Review Focus 5: com e sem `character`, `total` igual e os ids de `offset:50, limit:50` iguais.
  - Review Focus 4: um fixture de teste em dois arquivos de `revisao_bonus` (mesmo registro, fixo em um alvo, situacional no outro) → cada alvo devolve o seu. (Use um banco temporário via `TORMENTA20_DB_PATH` para não sujar `src/json`.)
  - Review Focus 1: `character: {raca:"elfa"}` → `RangeError` cuja mensagem contém `"elfo"`.
- [ ] **Step 2:** Rode → FAIL. **Step 3:** Implemente; a anotação acontece em `buildResult`, depois do slice (não muda ordenação nem `total`). **Step 4:** `npx vitest run spec/ts/knowledge/` → PASS; `npx tsx scripts/eval-knowledge.ts` → exit 0 (casos existentes intactos).
- [ ] **Step 5:** Commit `feat(busca): search_effects anota personagem, situacional, raça e atributo-chave`.

### Task 6: MCP e REST

**Files:**
- Modify: `src/ts/mcp/tools/search-effects.ts` (args + parse), `src/ts/mcp/validate.ts` (`optionalCharacter`), `src/ts/mcp/tools/index.ts` (JSON Schema do `character`, descrição), `src/ts/mcp/format.ts` (`EffectResultPayload`/`shapeEffectResult` e envelope com `keyAttribute`), `docs/mcp.md`, `docs/rest.md`
- Test: `spec/ts/mcp/search_effects_personagem.test.ts`, `spec/ts/rest/search_effects_personagem.test.ts`

**Interfaces:**
- Consumes: Task 5.
- Produces: argumento MCP/REST `character: {raca?, divindade?, nivel?, classes?: [{id, nivel}]}`; os campos novos da Task 5 saem iguais em compacto e verboso (são curtos; `unmetRequirements[].requisito` só no verboso).

Texto a acrescentar na descrição da ferramenta (fixo): `"character" anota cada resultado com "eligibility": "cumpre" (o personagem pode pegar), "nao_cumpre" (motivo em "unmetRequirements") ou "nao_classificado" (há requisito que o dado não permite verificar; nunca trate como "cumpre"). "character" não filtra: a lista e "total" são os mesmos sem ele. "situational": true = bônus condicional (ver "condition"); false = fixo; null = ainda não revisado.`

- [ ] **Step 1: Testes que falham:** `callTool("search_effects", {target:"Enganação", character:{raca:"hynne"}})` traz `eligibility` e `keyAttribute`; o payload REST `POST /search_effects` com o mesmo corpo é idêntico ao do MCP; `character: {nivel: 0}` e `character: "hynne"` → erro `INVALID_INPUT` com dica em português.
- [ ] **Step 2:** Rode → FAIL. **Step 3:** Implemente. **Step 4:** `npm test` → PASS. **Step 5:** Commit `feat(mcp,rest): argumento character e campos novos em search_effects`.

### Task 7: Ferramentas da revisão e fechamento da Etapa 1

**Files:**
- Create: `scripts/lista-revisao-bonus.ts`, `scripts/validate-fontes-etapa1.ts`
- Modify: `docs/knowledge-query.md` (nova `## 23. Fontes de bônus por perícia (2026-12)` com §23.1 Etapa 1), `CHANGELOG.md` (Unreleased)
- Test: o próprio script de validação

**Interfaces:**
- Produces: `npx tsx scripts/lista-revisao-bonus.ts --lote CAR [--formato md|json]` → para cada alvo do lote (o atributo e suas perícias), cada registro: `tipo:id`, nome, livro, página atual (ou "sem página"), `structured` sim/não, valor, `situational` atual, pré-requisitos em texto; e marca registros já revisados por um lote anterior. Lotes: `CAR` (carisma, adestramento, atuacao, diplomacia, enganacao, intimidacao, jogatina), `SAB` (sabedoria, cura, intuicao, percepcao, religiao, sobrevivencia, vontade), `DES` (destreza, acrobacia, cavalgar, furtividade, iniciativa, ladinagem, pilotagem, pontaria, reflexos), `INT` (inteligencia, conhecimento, guerra, investigacao, misticismo, nobreza, oficio), `FOR` (forca, atletismo, luta), `CON` (constituicao, fortitude).

- [ ] **Step 1:** `validate-fontes-etapa1.ts` prova contra o banco real: os 35 alvos respondem; nenhum alias de pré-requisito sobra; as 262 habilidades raciais têm `grantedBy`; `character` não muda `total` em nenhum dos 35 alvos; Disfarce Ilusório situacional. Sai com código ≠ 0 se algo falhar.
- [ ] **Step 2:** Implemente `lista-revisao-bonus.ts`.
- [ ] **Step 3:** Baseline: `bundle exec rake build_db && npm test && bundle exec rspec && npx tsx scripts/check-seeder-parity.ts && npx tsx scripts/eval-knowledge.ts && npx tsx scripts/validate-fontes-etapa1.ts` → tudo verde.
- [ ] **Step 4:** Doc §23.1 (estado, medições antes/depois, exceções). Commit `docs: estado da Etapa 1 das fontes por perícia`.
- [ ] **Step 5: Parar.** Avisar o mantenedor do que validar (comandos do Step 3, `lista-revisao-bonus.ts --lote CAR`) e esperar a confirmação antes da Etapa 2.

---

## Etapas 2–7 — revisão de dado por lote

Uma task por lote, na ordem **CAR → SAB → DES → INT → FOR → CON**. Cada lote é uma Etapa: validada pelo mantenedor antes da próxima. O procedimento é o mesmo; só muda `<LOTE>`.

### Tasks 8–13: Lote `<LOTE>`

**Files:**
- Modify: JSON dos registros do lote em `src/json/**` (convenção da pasta), `src/json/indice_remissivo/*.json`
- Create: `src/json/revisao_bonus/<alvo>.json` por alvo do lote; `src/json/indice_remissivo/herois_de_arton.json` e `deuses_de_arton.json` no primeiro lote que precisar; `scripts/validate-fontes-<lote>.ts`
- Modify: `eval/cases/knowledge-eval.json` (um caso por alvo), `docs/knowledge-query.md` (§23.N)

- [ ] **Step 1:** `npx tsx scripts/lista-revisao-bonus.ts --lote <LOTE> --formato md > /tmp/…` — a lista de trabalho. Registros já revisados num lote anterior são pulados.
- [ ] **Step 2: Por registro, conferindo no PDF de `books/`:**
  - valor numérico que o livro dá e falta no dado → campo estruturado no JSON, na convenção da pasta (ver irmãos; `grep -l` como manda o AGENTS.md);
  - linha em `revisao_bonus/<alvo>.json` com `situacional` e, se for o caso, `condicao` com o texto do livro;
  - página: entrada em `indice_remissivo/<livro>.json` (folio impresso); `page` de livro básico em número de PDF convertida;
  - pré-requisitos em texto desse registro → lista tipada canônica; o que for prosa de verdade fica como string (vira `nao_classificado`);
  - falso positivo (o registro não dá bônus no alvo, ex. `carisma_por_enganacao` em Enganação) → não entra em `revisao_bonus` e é anotado no doc; se o motivo for vocabulário da busca, registrar como achado, não corrigir aqui.
- [ ] **Step 3: Fontes que faltam:** procurar no PDF o que dá bônus nos alvos do lote e não aparece na lista (raças, itens, magias); acrescentar o dado para que a busca encontre.
- [ ] **Step 4:** Um caso por alvo em `knowledge-eval.json` (`call.tool: "search_effects"`, `limit: 50`, `mustInclude` com as fontes revisadas, `fields` com `situational`/`condition` de duas fontes e `sources[0].page` de uma), mais um caso com `character` de exemplo e a `eligibility` esperada de três fontes. `reviewed: false` — só o mantenedor muda.
- [ ] **Step 5:** `scripts/validate-fontes-<lote>.ts`: todo registro do lote tem linha em `revisao_bonus` ou está listado como falso positivo; toda fonte tem `sources`; nenhuma página de livro básico do lote ficou em número de PDF.
- [ ] **Step 6:** `rm db/tormenta20.sqlite3 && npm run seed && bundle exec rake build_db && npm test && bundle exec rspec && npx tsx scripts/check-seeder-parity.ts && npx tsx scripts/eval-knowledge.ts && npx tsx scripts/validate-fontes-<lote>.ts` → verde.
- [ ] **Step 7:** §23.N no doc: contagens antes/depois (com número, com página, situacionais), falsos positivos, exceções. Commits por alvo (`data(<alvo>): revisão das fontes de bônus`).
- [ ] **Step 8: Parar.** Mantenedor revisa os casos (vira `reviewed: true`) e valida; só então o próximo lote.

---

## Etapa 8 — release

### Task 14: Preparar o release

- [ ] **Step 1:** `npx tsx scripts/validate-fontes-etapa1.ts` e os seis `validate-fontes-<lote>.ts` verdes; `npx tsx scripts/eval-knowledge.ts --only-reviewed` exit 0.
- [ ] **Step 2:** CHANGELOG da versão **2.1.0** (campos novos são aditivos; nada quebra), README (exemplo do personagem), `docs/release.md` seguido até antes de publicar.
- [ ] **Step 3:** SPEC §16: marcar A e B como entregues para perícias e atributos **só depois** da validação do mantenedor.
- [ ] **Step 4: Parar.** Tag e publicação no npm e no RubyGems só com o ok do mantenedor.

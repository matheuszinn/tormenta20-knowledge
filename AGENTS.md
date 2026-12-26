# AGENTS.md

Compact notes for OpenCode sessions working in this repo. Skip what's obvious from filenames.

## What this repo is

Two-language library (Ruby, TypeScript) exposing Tormenta20 TTRPG data through the **same SQLite database** (`db/tormenta20.sqlite3`). JSON files in `src/json/` are the source of truth; the DB and the language bindings are generated artifacts.

- `src/json/**` — gold-master data
- `db/schema.sql` — single schema
- `db/tormenta20.sqlite3` — **generated** (gitignored content; `npm run seed` / `rake build_db`)
- `src/ruby/tormenta20/**` — Ruby models + entrypoint (`require 'tormenta20'`)
- `src/ts/**` — TS models + entrypoint (re-exports from `src/ts/index.ts`)
- `src/python/**` — placeholder; there are no working Python bindings
- `bin/build_db` (Ruby) and `src/ts/seeder.ts` (TS) — **exactly two seeders**, writing the same DB, both covered by the parity check (see gotchas 4 and 9). There is no runtime seeder: a missing `.sqlite3` raises `Tormenta20::DatabaseMissingError`
- `src/ts/knowledge/**` — Knowledge Engine: lexical, deterministic search over the same DB (`searchKnowledge`, `getEntity`, `searchRules`, `searchEffects`, `interpretQuestion`)
- `src/ts/mcp/**` — MCP server over the knowledge tools (`bin: tanna-toh-mcp`, stdio); SDK is an optional peer dep
- `src/ts/rest/**` — REST server delegating to the same tool contract (`bin: tanna-toh-rest`, `node:http`)
- `docs/{ruby,ts}/` — referência por model, **escrita à mão** (34 models × 2 linguagens), servida por `docs/viewer.html`; `npm run docs` (typedoc) gera `docs/typedoc/`
- `docs/{knowledge-query,mcp,rest,release}.md` — audit/state of the Knowledge Engine, MCP, REST and the release procedure; `eval/` + `scripts/` — versioned evaluation sets and verification scripts

- `upstream/**` + `scripts/sync-upstream.ts` — how this project absorbs data from its upstream (see "Upstream")

- `src/schema/tabelas.json` — **table registry**: one entry per entity table (table, public `EntityType`, source folder, interpreter aliases, effect columns, simple vs own seed). Read by both seeders, the Knowledge Engine and MCP/REST (`src/ts/registro.ts`); ships in the npm package

The parallel model layers must stay aligned: a schema change in `db/schema.sql` needs matching changes in both seeders, both model sets, and `docs/*`. For a new table, follow "Adding a table" below.

## Adding a table

Lists of tables are derived from the registry, not repeated by hand: the simple seeders (`SIMPLE_TABLES` in both), `TABLE_TO_ENTITY_TYPE`, the `search_effects` scope and `SOURCE_COLUMNS`, `EFFECT_ENTITY_TYPES` (the MCP descriptions), `USABLE_ENTITY_TYPES`, the interpreter's type words, the `bin/build_db` summary and the key-coverage spec. A new table whose JSON keys are its column names (`seed: "simples"`) needs:

1. `db/schema.sql` — the `CREATE TABLE` (and its indexes).
2. `src/schema/tabelas.json` — one entry: `tabela`, `tipo`, `pasta`, `recursiva`, `aliases` (normalized singular/plural; `[]` if the interpreter should not route to it), `colunasDeEfeito`, `seed: "simples"` and `colunas` (column → value stored when the JSON omits it). Order matters: it is the canonical tie-breaker and the order the tools publish.
3. `src/ts/knowledge/types.ts` — the value in the `EntityType` union, and the same key in `UNION_SEM_NPC` in `spec/ts/registro.test.ts` (`tsc -p tsconfig.check.json` fails until both agree).
4. TS model: `src/ts/models/<nome>.ts` + export in `src/ts/index.ts`, and its entry in `TABLE_TO_MODEL` of `src/ts/knowledge/search.ts` (and of `effects.ts` when `colunasDeEfeito` is not empty).
5. Ruby model: `src/ruby/tormenta20/models/<nome>.rb` (loaded by the glob) + the accessor in `src/ruby/tormenta20.rb`.
6. Recommended: curated fields in `src/ts/knowledge/entity.ts`, model specs, `docs/{ts,ruby}/<tabela>.md`, `docs/nav.js`, the README table.

A table with its own transform (`seed: "proprio"`) also needs its `seed<X>` function in `src/ts/seeder.ts` **and** in `bin/build_db`. `spec/ts/registro.test.ts` fails if the schema has a table the registry lacks, if a declared column does not exist, if a folder with JSON has no table, or if the model maps do not cover the registry. Then: delete `db/tormenta20.sqlite3`, `npm run seed`, `npx tsx scripts/check-seeder-parity.ts`, `npm test`.

## Upstream

This is its own project, not a mirror: it started as a fork and keeps pulling new records from upstream. **Read `upstream/README.md` before touching anything that came from there.**

- Never resolve `src/json/**` with git's line merge. `npm run sync:upstream` does a field-level three-way merge (base = last synced upstream commit, in `upstream/sync.json`); it is a dry run until you pass `-- --aplicar`.
- Conflicts keep **our** value. A field where upstream is right goes in `upstream/regras.json` with a `motivo`; never hand-patch the result, the next sync would undo it.
- `upstream/DIVERGENCIAS.md` is generated. Do not edit it.
- Same content, two shapes: `efeito` is ours (keyed object), `effects` is upstream's (typed list). `melhorias`, `encantamentos` and `acessorios_magicos` have both columns; `materiais_especiais` has `effects` (ours) and `typed_effects`. Never copy one into the other.
- Leftover keys without a column go to the table's `data` column, so no field is lost silently. Every registry table has one: `poderes`, `itens` and `regras` build it in their own seeder (`dataPropria`); the rest get it from the shared pass (`preencherSobras` in TS, `fill_leftovers` in Ruby), which skips column names, `page`/`pagina` and the keys the registry lists under `chavesTransformadas`/`chavesIgnoradas`.
- Rule for a new key: give it a column when nearly every record has it or it is worth filtering on; otherwise leave it in `data` and add it to `SOBRAS_CONHECIDAS` in `spec/ts/seeder_cobertura_chaves.test.ts` (the spec fails on any unlisted leftover).

## Knowledge Engine, MCP, REST — the contract

All three layers share one contract: results carry `sources` (book/page), `matchedBy`, and evidence, and an AI host calls the same 4 tools (`search_knowledge`, `get_entity`, `search_effects`, `search_rules`) via `callTool(name, args)` in `src/ts/mcp/tools/index.ts`. REST routes and MCP handlers both delegate to `callTool`, so their payloads are identical (tested).

- **No LLM, no network, no AI credentials in this repo.** Search is lexical + deterministic; synonyms live in the versioned `src/ts/knowledge/synonyms.ts`; NL routing in `src/ts/knowledge/interpreter.ts`.
- **Evidence classes are part of the API**: `matchKind: "content" | "index"` (rules) and `classification: "structured" | "text_match" | "unclassified"` (effects). Never promote a prose mention to proven data; never infer `+N` without a numeric field.
- **Provenance without a page**: a record with no index row reports the book from `livro_id` and omits `page`. `livro_id = "t20_eja"` with no index row reports nothing, because it is also the column default. Never guess a page.
- **Page convention** for extracted data is the printed folio (see below); basic-book files still carry PDF numbers (conversion pending).
- Full state, measurements and decisions: `docs/knowledge-query.md` (§18–§19 for Etapas 7–8).

## Workflow — per-step validation (knowledge engine work)

Work in this repo follows the **Etapas** listed in
`SPEC-tormenta20-knowledge-ai.md` (§11). Adopt a strict **validate each
step individually** discipline:

1. **One Etapa at a time.** Do not combine adjacent Etapas in the same
   change (e.g. don't ship Etapa 1 + Etapa 2 together). Each Etapa
   becomes a reviewable unit.
2. **At the end of each Etapa**, before moving on, the human runs
   validation end-to-end:
   - **`scripts/validate-etapa1.ts`** (Etapa 1) or analogous script added
     for subsequent Etapas. The script must hit real DB rows and prove
     the new shape against the SPEC.
   - **`npx vitest run spec/ts/<etapa>/`** (TS) or
     **`bundle exec rspec spec/<etapa>/`** (Ruby) for the new specs.
   - **Baseline check** (`bundle exec rake build_db && npm test &&
     bundle exec rspec`) must remain green.
3. **Do not advance to the next Etapa until the human confirms the
   previous one.** The orchestrator surfaces a short "what to validate"
   note at the end of each lane; the user decides when to proceed.
4. **Exceptions / partial completion** belong in the audit doc
   (`docs/knowledge-query.md`) under a `## N. Estado da Etapa X` heading,
   not in the implementation files. Never mark an Etapa ✓ in the SPEC
   before the human has validated it.

Validation scripts live under `scripts/`. Naming: `validate-etapa<N>.ts`
matching the Etapa being shipped (`validate-etapa1.ts` … `validate-etapa5.ts`
exist; Etapas 6 and 8 have a summary in `validate-etapa6-8.ts`, on top of the
eval scripts and the suites).

## Estado das Etapas (SPEC §11)

- **0–5 ✓ concluídas.** Etapa 0 (audit/baseline), 1 (result model), 2 (search API), 3 (rules/index), 4 (effects), 5 (MCP).
- **6 ✓ concluída (2026-12-26).** Os 33 casos da avaliação estão revisados pelo maintainer; o próximo release é **2.0.0** como `biblioteca-de-tanna-toh` (ids únicos por poder são breaking).
- **7 — REST entregue; embeddings descartados** (gate do SPEC §6.5 não satisfeito pela medição); **LLM no repositório não entra** (a IA vive no cliente).
- **8 ✓ concluída (2026-12-26).** Busca em linguagem natural: tokenização, sinônimos, campos curados no payload, interpretador determinístico, relevância, plural/digitação e filtros de criatura. Fechada com 12/21 nas perguntas vagas (ajuste) e 4/17 no controle, registrado como limite (`docs/knowledge-query.md` §22.6).
- **Backlog aberto:** `docs/knowledge-query.md` §19.6 (conversão de páginas do livro básico para folio impresso, 5 entradas de índice, ampliar golden NL). Itens 1 (embeddings) e 4 (`originId`) foram feitos — §19.7 e §19.8.
- **Never mark an Etapa ✓ in the SPEC before the maintainer validates it.**

## JSON key convention: follow the basic book

**There is no single rule — each entity has its own house style.** Look at the existing basic book entries (`livro_id: null` or `livro_id: "t20_eja"`) in the same directory and mirror the same key names. The two active seeders (`bin/build_db`, `src/ts/seeder.ts`) handle the translation to DB columns; the JSON itself stays in the convention its directory uses.

**The pattern per directory, as it actually exists today:**

| Directory | Convention in use | Notes |
|---|---|---|
| `racas/` | English core (`id`, `name`, `description`, `size`, `page`); Portuguese for movement/vision (`movement`, `vision`, `vision_range`, `attribute_bonuses`, `skill_bonuses`, `racial_abilities`, `chosen_abilities_amount`, `available_chosen_abilities`); Ameaças races add `longevidade` (`"Normal"`/`"x2"`/`"x5"`/`"Indefinida"`, `null` when the book gives none) and `devotos` (array of deity slugs, `["qualquer"]` when the book says "Qualquer", `null` when unknown) | `attribute_bonuses` uses Portuguese attribute names as keys (`destreza`, `forca`, `constituicao`, `inteligencia`, `sabedoria`, `carisma`) — these are values-of-keys, not English fields. `devotos: []` in the DB means unknown; `["qualquer"]` means any deity. |
| `classes/` | Mostly English (`id`, `name`, `hit_points`, `mana_points`, `skills`, `description`); `skills` uses `choose_amount` / `choose_from` instead of `choose.amount` / `choose.from`; per-skill objects use `name` + `attribute` | See `arcanista.json` for the canonical shape |
| `origens/` | English (`id`, `name`, `description`, `items`, `benefits`, `page`); `unique_power` value is a slug string (not an object); `items[]` entries have `type: "fixed"` plus a Portuguese `text` field; `benefits.skills`/`powers` are arrays of Portuguese names | |
| `deuses/` | Mixed: English (`id`, `name`, `title`, `description`, `energy`, `devotees`, `granted_powers`, `page`); Portuguese (`beliefs_objectives`, `holy_symbol`, `preferred_weapon`, `obligations_restrictions`) | `devotees` is `{ races: [...], classes: [...] }` |
| `pericias/` | English (`id`, `name`, `trained_only`, `armor_penalty`, `description`, `uses`, `page`); Portuguese (`atributo` as uppercase string like `"FOR"`, `cd`) | `uses[]` entries only have `name` (no `id`); structure is loose, see `atletismo.json` |
| `poderes/` | English (`id`, `name`, `type`, `sub_type`, `description`, `requirements`, `effects`, `page`); inside `requirements`/`effects` entries: `attr` is English, `sub_type` is English, `duration` is English, `weapons` is English | Look at `poderes_gerais/poderes_de_combate/ataque_poderoso.json` |
| `magias/` | Mixed; English core (`id`, `name`, `type`, `circle`, `school`, `execution`, `range`, `target`, `effect`, `duration`, `extra_costs`, `description`, `enhancements`, `effects`, `counterspell`); Portuguese spellbook legacy (`resistance`, `effect_details.dimension`) | `circle` is a **string** `"2"`, not an int. Some fields like `resistance.effect` have trailing `\|` artifacts from the source. Do not "fix" the typos without checking the seeder. |
| `equipamentos/armas/` | English (`id`, `name`, `type`, `description`, `page`); Portuguese (`proficiencia`, `proposito`, `empunhadura`, `preco`, `dano`, `critico`, `alcance`, `tipo_dano`, `espacos`, `habilidades`, `especial`) | `type` is always `"arma"`, `proficiencia` carries the category (`simples`/`marcial`/`exotica`/`fogo`) |
| `equipamentos/armaduras/` | English (`id`, `name`, `type`, `description`); Portuguese (`categoria`, `preco`, `bonus_defesa`, `penalidade_armadura`, `espacos`, `especial`, `vestir_remover`) | `type` is always `"armadura"`; `categoria` is `leve`/`pesada` |
| `equipamentos/escudos/` | Same as armaduras, plus `ataque` object with Portuguese keys | `type` is always `"escudo"` |
| `equipamentos/itens/**/` | English (`id`, `name`, `type`, `description`, `page`); Portuguese core (`categoria`, `preco`, `espacos`); extra Portuguese fields per item type (`cd_fabricacao`, `uso`, `conta_como_vestido`, `doses_veneno_armazenadas`, etc.) | Look at siblings in the same leaf folder before adding new fields. `animais/` files carry a `parceiro` block with `tipo[]` (array: `montaria`/`perseguidor`/`especial`/`besta_de_carga`), `porte`, `pagina_criatura`, `patamares.{iniciante,veterano,mestre}` (per-tier `movement[]`/`damage[]`/`attack[]`/`defense[]`/`skill_bonus[]`/`saving_throw[]`/`senses[]`/`maneuvers[]`/`powers[]`/`extra_actions[]`/`terreno[]`/`special[]`), plus optional `besta_de_carga`, `alternativo`, `restricoes[]`, `isento_restricao_cavalgar_combate`. Both seeders merge these into the `itens.effects` JSON column. |
| `itens_superiores/materiais_especiais/` | English (`id`, `name`, `description`, `page`); Portuguese (`type`, `aparencia`, `origem`, `precos_adicionais`, `efeitos` — plural, with per-item-type nested objects) | No `applicable_to` array |
| `itens_superiores/melhorias/**/` | English (`id`, `name`, `description`, `page`); Portuguese (`type`, `categoria`, `efeito` — singular, `prerequisitos`) | `efeito` (object) and `effects` (typed list from upstream) go to separate columns. |
| `itens_superiores/encantamentos/**/` | English (`id`, `name`, `description`, `page`); Portuguese (`type`, `categoria`, `efeito` — singular) | Inside `efeito`: Portuguese keys like `dano_extra`, `tipo_dano_extra` |
| `itens_magicos/pocoes/` | Portuguese-heavy: `subtipo`, `pm_cost`, `categoria`, `preco`, `roll_min`, `roll_max`, `aprimoramento`; English: `id`, `name`, `spell_id`, `description`, `page` | |
| `ameacas/` | Portuguese (`nd`, `tipo`, `tamanho`, `pv`, `defesa`, `ataques[]`, `poderes_especiais[]`, `salvaguardas`, …); English only in `id`, `name`, `description` | Creatures **and** NPCs. `deslocamento` is an object by mode, `visao` an array |
| `distincoes/`, `complicacoes/`, `classes_variantes/`, `bases_tipos/`, `comodos/`, `mobilias/`, `construcoes_dominio/`, `itens_magicos/{armas_especificas,armaduras_especificas,esotericos,itens_liturgicos,artefatos}/` | Upstream's shape: `id`, `name`, `description`, `effects[]` (typed, `type` + Portuguese keys) plus per-table columns | Came from upstream; keep its shape so the sync stays clean |
| `itens_magicos/acessorios/` | English (`id`, `name`, `description`, `page`); Portuguese (`categoria`, `preco`, `roll_min`, `roll_max`, `efeito` — singular) | `categoria` is `menor`/`medio`/`maior`/`artefato` |
| `condicoes/` | English (`id`, `name`, `description`, `effects`, `condition_type`, `escalates_to`, `page`) | `effects` is a loose list of Portuguese effect descriptions, not structured |
| `regras/` | English core (`id`, `name`, `description`, `page`, `livro_id`) + free-form per-rule keys (e.g. `categorias`, `margens`, `multiplicadores`) | Free-form keys collapse into the `regra.data` JSON column. Treat them as English field names, but the *values* are typically Portuguese. |
| `tabelas/` | English (`id`, `name`, `description`, `headers`, `rows`, `page`, `livro_id`) | `headers`/`rows` are simple arrays |
| `livros/` | Portuguese (`id`, `nome`, `nome_curto`) | DB column names match |
| `indice_remissivo/<livro_id>.json` | Portuguese (`termo`, `pagina`, `tabela`, `registro_id`) — entry-level | DB column names match |
| `revisao_bonus/<alvo>.json` | Portuguese (`tabela`, `registro_id`, `situacional`, `condicao`) — list of entries | File name is the `alvo`; DB column names match |

**Bottom line: when adding a new file, copy the structure of an existing sibling from the basic book.** When in doubt, run `grep -l "your_key" src/json/<dir>/` and copy the pattern. Do not invent a new convention for an existing directory.

## Page convention: `page` is the printed page

`page` (and `pagina_criatura`) always means the **printed folio** — the number a reader sees holding the physical book. Same for `indice_remissivo.pagina` (which is what `bookReference()` returns). Offsets, verified against the PDFs in `books/`:

- Ameaças de Arton: printed = PDF page − 2 (e.g. Rompedor da Realidade text on PDF p405 = printed p403)
- T20 Edição Jogo do Ano: printed = PDF page − 6 (e.g. Adaga text on PDF p152 = printed p146)

Legacy status, so you know what you're looking at:

- Basic-book files (`livro_id` absent): values are still **PDF numbers** (verified: adaga 152, hynne 33). The conversion to printed folio is still pending (≈1,130 files; `docs/knowledge-query.md` §19.6). Convert to printed on touch.
- Ameaças files edited/created after Oct 2026: already printed. Older untouched Ameaças files are mixed — verify against the PDF before trusting.
- The page numbering is therefore **mixed** until the conversion lands: a file extracted lately (e.g. `src/json/regras/penalidade_de_armadura.json`) already uses the printed folio.
- Never add a `page_source`/`page_type` field. If you verified a value, it's printed, full stop.

## Free-form reference: how the DB columns relate to JSON keys

The two seeders (`bin/build_db` em Ruby, `src/ts/seeder.ts` em TS) traduzem per-table. Some mappings are clean 1:1 (e.g. `pericias.atributo` → `pericias.atributo`); others have aliases (`armas.proficiencia` → `armas.category` via `ARMA_CATEGORY_MAP`). When you change a JSON key, check `seeder.ts` to see if you also broke a column.

Known translation sites (TS seeder):
- `armas`: `proficiencia`→`category`, `preco`→`price`, `dano`→`damage`, `tipo_dano`→`damage_type`, `critico`→`critical`, `alcance`→`range`, `espacos`→`weight`, `[habilidades, especial]`→`properties` (Round 1)
- `armaduras`/`escudos`: `preco`→`price`, `bonus_defesa`→`defense_bonus`, `penalidade_armadura`→`armor_penalty`, `espacos`→`weight`, `habilidades`→`properties`
- `itens`: `preco`→`price`, `espacos`→`weight`, `category`/`categoria`→`category`, `efeito`→`effects` (Round 1; antes só `effects`)
- `melhorias`, `encantamentos`, `acessorios_magicos`: `efeito`→`efeito`, `effects`→`effects` (duas colunas, nunca mescladas)
- `poderes`: `requirements`→`prerequisites`, plus `type` is set per-directory (`PODER_DIR_TYPE_MAP`); typed requirement `type`s are normalized by both seeders from `src/schema/prerequisitos.json` (aliases → canonical name; a `character_lvl` whose note names a class → `class_lvl`), the JSON keeps its original spelling
- `magias`: `resistance`→split into `resistance_effect`/`resistance_skill`, `target` flattened into `target_amount`/`target_up_to`/`target_type`, `effect_details.other_details`→`effect_other_details`, `effect_details.dimension`→`effect_dimension` (Round 3; antes `effect_dimention`)

**Multi-fonte**: cada entity pode aparecer em múltiplas páginas no `indice_remissivo` (mesmo `(tabela, registro_id)`). `bookReference()` (singular) retorna a primeira; `bookReferences()` (plural, Round 3) retorna `BookReference[]` ordenado por `(livro_id, pagina)`. Exemplo: `melhorias.espinhosa` aparece em `ameacas_de_arton` p401 **e** `t20_eja` p171.

## Critical gotchas

1. **Runtime DB is read-only.** `src/ruby/tormenta20/models/base.rb:41` makes every ActiveRecord model `readonly? = true`; class-level writes (`create`, `update_all`, `delete_all`, …) raise `ReadOnlyError`. The DB ships pre-populated. Re-run the seeder to apply data changes — do not try to write through ActiveRecord. There is no write escape hatch any more (the runtime `Tormenta20::Seeder` and `Thread.current[:tormenta20_seeding]` were removed): `readonly?` is always true, `Database.reset` and the `exe/tormenta20` CLI are gone, the `create_on_build` mode was removed in 2.0.0 from both libraries (Ruby raises `ArgumentError`, TS throws from `database.mode`; the TS connection is always read-only), and a missing DB file raises `Tormenta20::DatabaseMissingError` ("banco não encontrado em <caminho>; rode `bundle exec rake build_db`").

2. **JSON is the source of truth, not the models.** Editing only `src/ts/models/*` or `src/ruby/tormenta20/models/*` has zero runtime effect on consumers (they read the seeded DB). To change data: edit `src/json/**` and re-seed.

3. **Build order matters.** Both CI jobs run `bundle exec rake build_db` / `npm run seed` **before** tests, because specs exercise the seeded DB. Locally the same applies: `rake` auto-runs `build_db` via `Rakefile:24` (`Rake::Task[:spec].enhance([:build_db])`), but TS does **not** — `npm test` requires `npm run seed` to have been run first in this checkout. If a TS spec fails with "no such table", the DB wasn't rebuilt.

4. **Two seeders must agree.** `bin/build_db` (Ruby, used by CI test-ruby via `rake build_db` → `bin/test` → `bin/ci`) and `src/ts/seeder.ts` (TS, used by CI test-ts + `npm run seed` + npm publish) write the same `.sqlite3` from the same `src/json/`. **These are the only two seeders**: `db/seeds.rb` (dead code) and the runtime `Tormenta20::Seeder` were removed; their data checks now run against the built DB in `spec/ruby/integration/build_db_spec.rb`. `db/seeds_helpers.rb` stays — it is a helper of `bin/build_db`. When you add a new top-level JSON folder or a new column, update **both** seeders; `spec/ts/seeder_cobertura_pastas.test.ts` and `spec/ts/seeder_cobertura_chaves.test.ts` fail when a folder or a key has no destination. Both seeders use plain `INSERT`, so a duplicate id in one table fails the build, and `bin/build_db` exits non-zero when any file fails to import. Field renames (e.g. `proficiencia` → `category`, `preco` → `price` in `armas`/`armaduras`) live in the seeder transforms; the JSON keeps the basic-book keys. After Round 1+2, ambos os seeders canônicos produzem DBs idênticos byte-a-byte nos dados (paridade verificada via `comm` em `indice_remissivo`).

5. **`Rakefile:24` enhancements apply to user-run `rake` but not `rspec` directly.** `bundle exec rake` builds the DB then runs specs; `bundle exec rspec spec/models/regra_spec.rb` does not — it expects a pre-built DB at `db/tormenta20.sqlite3` or it fails. Use `bin/test` or `bin/ci` wrappers that build first.

6. **`Melhoria.effects` mudou de forma.** O objeto que ficava em `melhorias.effects` está em `melhorias.efeito`; `effects` é a lista tipada do upstream. `materiais_especiais.applicable_to` ainda é `[]` em alguns caminhos — verificar caso a caso.

7. ~~`npm run seed` aborts on `racas` ("no column named page")~~ — fixed by adding `page`, `livro_id`, `longevidade`, `devotos` columns and making `seedRacas` map explicitly. **Round 1**: `livro_id TEXT REFERENCES livros(id)` agora tem FK. If you change `db/schema.sql`, delete the local `db/tormenta20.sqlite3` (gitignored, generated) before re-seeding — `CREATE TABLE IF NOT EXISTS` will not add columns to an existing DB file.

8. **Builds refuse when any JSON has `needs_review`.** Both build paths (`npm run seed`, `bin/build_db`) deep-scan `src/json/**` for a `needs_review` key (any truthy value, at any depth) and abort listing every flagged file:line before touching the DB (guard em `src/ts/seeder.ts:56` e `bin/build_db:618`). **Hoje nenhum arquivo está marcado** — as cinco entradas que apareciam aqui (`deuses/hippion.json`, `equipamentos/itens/animais/elefante.json` em `$.besta_de_carga`, `racas/mashin.json`, `racas/soterrado.json`, `racas/trog_anao.json`) tiveram o dado corrigido e a flag removida, e `grep -rn needs_review src/json` volta vazio. O guard continua valendo: marcar um arquivo **bloqueia o build inteiro** até o dado ser corrigido. Nunca contorne o guard — corrija o JSON e apague a flag.

9. **Seeders must agree, and parity is enforced.** `npx tsx scripts/check-seeder-parity.ts` compares the Ruby and TS seeder outputs over the whole DB (currently 0 divergences in 34 tables, 6.602 lines) and fails on any divergence. Run it after touching either seeder or `db/schema.sql`.

## Commands

| Task | Command |
|---|---|
| Build DB (Ruby path) | `bundle exec rake build_db` (or `bin/build_db`) |
| Build DB (TS path) | `npm run seed` (also covers `npm publish` via `prepublishOnly`) |
| Ruby specs | `bundle exec rake` (= rspec + rubocop) or `bin/test` |
| Single Ruby spec | `bundle exec rspec spec/ruby/models/regra_spec.rb` *(needs DB already built)* |
| TS specs | `npm test` *(needs DB already built; `npm run seed` first)* |
| TS single file | `npx vitest run spec/ts/models/regra.test.ts` |
| TS coverage | `npm run coverage` (excludes `src/ts/seeder.ts`) |
| TS typecheck | `npx tsc --noEmit` |
| TS build → `dist/` | `npm run build` |
| Ruby lint | `bundle exec rubocop` |
| JSON lint | `find src/json -name "*.json" \| xargs bundle exec jsonlint` (install via `gem install jsonlint`) |
| Full local CI | `bin/ci` |
| Override DB path (TS) | `TORMENTA20_DB_PATH=/some/path.db npm run seed` |
| Knowledge golden (33 cases) | `npx tsx scripts/eval-knowledge.ts` (gate; exit 0) |
| NL→tool golden (20 questions) | `npx tsx scripts/eval-nl.ts` (R1 measured, R2 gate, R3 report) |
| Vague questions (measurement only) | `npx tsx scripts/eval-nl-vagas.ts` |
| Etapas 6 + 8 summary | `npx tsx scripts/validate-etapa6-8.ts` (roteiro: `docs/validacao-etapas-6-e-8.md`) |
| Compare with upstream (dry run) | `npm run sync:upstream` (add `-- --aplicar` to write) |
| Seeder parity check | `npx tsx scripts/check-seeder-parity.ts` |
| Etapa validation scripts | `npx tsx scripts/validate-etapa<N>.ts` (1–5) |
| MCP server | `npx tanna-toh-mcp` |
| REST server | `npx tanna-toh-rest` |

Subpath exports (ESM-only, `exports` map in `package.json`): `biblioteca-de-tanna-toh`, `biblioteca-de-tanna-toh/knowledge`, `biblioteca-de-tanna-toh/mcp`, `biblioteca-de-tanna-toh/mcp/tools`, `biblioteca-de-tanna-toh/rest`.

## Project layout rules

- **`src/json/regras/*.json`** — rule entries. Shape: `{ id, name, description, page?, livro_id?, ...free-form }`. Free-form keys collapse into the `regra.data` JSON column (`seeder.ts:326`). Each rule has its own internal schema (e.g. `alcances.json` uses `categorias[]`, `critico.json` uses `margens[]/multiplicadores[]`). No per-rule JSON Schema. The TS/Ruby `Regra.data` getter just returns the blob.
- **`src/json/tabelas/*.json`** — generic `headers[]/rows[]` tables.
- **`src/json/indice_remissivo/<livro_id>.json`** — remissive index entries. File name **is** the `livro_id`. Each entry is `{ termo, pagina, tabela?, registro_id? }`. Without an entry, `bookReference()` returns `null` even if the entity exists.
- **`src/json/revisao_bonus/<alvo>.json`** — review metadata: is the bonus a record gives to `alvo` (a pericia or attribute slug) fixed or situational. File name **is** the `alvo`. Each entry is `{ tabela, registro_id, situacional, condicao? }`; both seeders refuse a situational entry without `condicao` and a `registro_id` that does not exist in `tabela`. No entry means not reviewed.
- **`src/json/livros/*.json`** — book registry (`id`, `nome`, `nome_curto`). The DB columns are Portuguese, the JSON keys are Portuguese to match.
- `books/` — source PDFs for extraction work. Not consumed at runtime.

## Style and conventions

- Ruby: `.rubocop.yml` enforces double quotes, target 3.0, line length 200, **most complexity metrics disabled**.
- TS: strict mode, `Node16` modules, `"type": "module"`. `dist/` is built output.
- Ruby version pinned in `.ruby-version` (3.3). CI uses the same.
- Portuguese is the data language: descriptions, labels, rule names — even error messages.
- **Field-name convention is per-directory** — see the table above. There is no global "Portuguese or English" rule for field names; only the *values* are universally Portuguese.
- Gem relies on `libsqlite3` system lib (Debian/Ubuntu `apt install libsqlite3-0`, Alpine `apk add sqlite-libs`). macOS has it pre-installed; CI runs Ubuntu and installs nothing extra because it's pre-baked into the runner image.

## Tooling notes

- **CodeGraph** is available (`.codegraph/`). Use `codegraph_explore` for "how does X work" — most answers return in one call with source + call paths. Manual `grep`/`Read` loops repeat work the index already did.
- No `.opencode/opencode.json`, no pre-commit, no codegen pipeline beyond the seeders.
- Coverage uploaded to Codecov from both runtimes; ruby flag = `ruby`, ts flag = `typescript`. Tokens live in CI secrets.
- `vite/vitest`: coverage provider `v8`, output in `coverage/{ts,ruby}`.
- `typedoc` gera `docs/typedoc/` (`npm run docs`; `typedoc.json` → `out: "docs/typedoc"`), **não** `docs/ts/**` — as páginas de `docs/{ts,ruby}/` são escritas à mão. O YARD aponta para `docs/ruby/` (`.yardopts`) mas não roda no CI; a referência Ruby publicada é o rubydoc.info. Deploy to GitHub Pages is `deploy-docs.yml` (path-filtered on `src/ts/**`, `typedoc.json`, `docs/**`, README).
- Publishing: `publish-gem.yml` for Ruby, `publish-npm.yml` for npm. Both run on tag releases. `npm version ${tag}` is run by CI.

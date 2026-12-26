# Knowledge Query — Auditoria, linha de base e estado das Etapas

> Documento vivo. **Status:** linha de base verde após Etapa 0 (inspeção, correção
> do gap `livros` em `db/seeds.rb`, criação de fixtures de avaliação) **e**
> limpeza do drift conhecido (9 lanes em 3 rounds, ver §0.1 abaixo);
> Etapa 1 (modelo de resultado e resolução de fontes) registrada em §11,
> Etapa 2 (API de busca programática) em §13 — gate humano fechado em
> 2026-10-28 —, Etapa 3 (busca de regras e índice remissivo) em §14,
> gate humano fechado em 2026-10-28, Etapa 4 (busca de efeitos) em §15 e
> Etapa 5 (servidor MCP) em §16, ambas com gate humano fechado em
> 2026-10-28, e Etapa 6 (qualidade, avaliação e release) em §17 —
> implementada, aguardando validação humana.
>
> **Escopo confirmado**: este projeto **não vai adicionar `criaturas`** (Etapa 0.5
> do SPEC está descartada — sem tabela, schema, model ou JSON para monstros/NPCs
> de Ameaças de Arton). A base atual (Livro Básico + Ameaças como livro
> registrado/índice remissivo/racas/magias/acessorios/regras adicionais) é o
> escopo fechado da API de busca.

Esta página registra o que existe hoje no repositório em termos de estrutura
de dados, modelo de referências bibliográficas, fluxo de build e lacunas
conhecidas — tudo o que as Etapas 1–7 do
[`SPEC-tormenta20-knowledge-ai.md`](../SPEC-tormenta20-knowledge-ai.md)
precisam assumir como verdade.

A intenção é **não criar uma segunda representação manual de páginas ou
fontes**: tudo o que puder ser resolvido a partir do JSON canônico e da
tabela `indice_remissivo` deve ser resolvido a partir deles. Onde houver
lacuna, ela é registrada aqui como lacuna — não como dado inventado.

## 0.1 Histórico de drift cleanup (Etapa 0+)

Dois rounds de limpeza, **antes** de construir a API de busca em cima.
Estado final:

### Round 1 (4 lanes)

| Item                                | Antes                                  | Depois                                                  | Verificado por                                  |
|-------------------------------------|----------------------------------------|---------------------------------------------------------|-------------------------------------------------|
| `armas.properties` (TS ≠ Ruby)      | TS: `a.habilidades`; Ruby: `[hab, esp]` | ambos: `[a.habilidades, a.especial].flat().filter(Boolean)` | `adaga.properties` idêntico em ambos os DBs + `spec/ts/seeder.test.ts` |
| `itens.effects` (dropa `efeito`)   | ambos seeders liam só `effects`        | ambos: `effects ?? efeito ?? {}` via helper compartilhado `Tormenta20::Seeds.build_item_effects` | `batata_valkariana.effects` populada + `spec/ruby/db/seeds_itens_spec.rb` + `spec/ts/seeder.test.ts` |
| `melhorias.effects` (TS lê só `effects`, Ruby `efeito \|\| effects`) | TS perdia 35/37 melhorias | ambos: `efeito ?? effects ?? {}` | `spec/ts/seeder.test.ts`; seeders produzem DB idêntico |
| `TS bookReference` ignora `tabela`  | WHERE só `registro_id`                 | `getBookReferenceFor(registroId, tabela)` filtra ambos   | `spec/ts/concerns/book_referenceable.test.ts` distingue `bola_de_fogo` em `magias` (p188) vs `pocoes` (p347) |
| `TS bookReference` em 10/21 modelos | só 10 modelos expunham                 | 19 modelos (todos exceto `Livro`, que é o próprio sourcebook) | `spec/ts/concerns/book_referenceable.test.ts` smoke-tests para cada |
| `racas.livro_id` sem FK             | coluna órfã                           | `livro_id TEXT REFERENCES livros(id)`                   | `.schema racas` + `spec/ruby/db/schema_spec.rb` (FK listada + insert órfão rejeitado com `PRAGMA foreign_keys = ON`) |

### Round 2 (3 lanes)

| Item                                | Antes                                  | Depois                                                  | Verificado por                                  |
|-------------------------------------|----------------------------------------|---------------------------------------------------------|-------------------------------------------------|
| `db/seeds.rb` cobria 11/21 tabelas  | faltavam 10 importers                 | cobre todas 21 (incl. `IndiceRemissivo`, `Raca`, `Condicao`, `Pericia`, `Tabela`, `Pocao`, `AcessorioMagico`, `Encantamento`, habilidades_de_classe/raca) | `spec/ruby/db/seeds_spec.rb` cobre os transforms puros + wiring de `import_all`/`clear_all`/`print_summary` |
| Cobertura de `page` em `indice_remissivo` (TS ≠ Ruby) | TS só lia `indice_remissivo/*.json` (2063 rows); Ruby auto-registrava de `data["page"]` (2085) | TS agora chama `registerIndiceRemissivo(db, data, table)` após cada insert (2085 rows, paridade) | `npm run seed` em DB limpo produz exatamente 2085; `comm <(sqlite3 db1) <(sqlite3 db2)` zero diff |
| `Encantamento.armadurasEscudos` categoria | Ruby `"armadura_escudo"` (zero rows); TS `"armadura"` (25 rows) | ambos `"armadura"` (TS estava correto; Ruby corrigido) | DB: `armadura=25, arma=28`; spec `encantamento_spec.rb`/`.test.ts` assert count > 0 |
| `Pocao.medias` categoria | TS `"media"` (zero rows); Ruby `"medio"` (15 rows) | ambos `"medio"` (Ruby estava correto; TS corrigido) | DB: `menor=18, medio=15, maior=5`; specs assertam contagens |
| `Poder` sub-type scopes em Ruby | 4 scopes só em TS (`poderesCombate/poderesDestino/poderesMagia/habilidadesDeRaca`) | adicionados a Ruby (`poderes_combate/poderes_destino/poderes_magia/habilidades_de_raca`) | specs Ruby+TS contam rows por tipo |
| `Arma.melee` empty-string handling | Ruby só `range IS NULL`; TS `range IS NULL OR range = ''` | Ruby alinhado ao TS (`range IS NULL OR range = ''`); 56 armas, 35 NULL, 0 empty, 21 ranged | specs assertam contagens iguais nos dois lados |

Cobertura de testes:

| Suíte   | Baseline (Phase 0) | Após Round 1 | Após Round 2 | Após Round 3 | Δ total |
|---------|-------------------:|-------------:|-------------:|-------------:|--------:|
| Ruby    | 270                | 282          | 320          | 324          | +54     |
| TS      | 136                | 158          | 171          | 178          | +42     |
| **Total** | **406**          | **440**      | **491**      | **502**      | **+96** |

### Round 3 (2 lanes — últimos detritos)

| Item                                | Antes                                  | Depois                                                  | Verificado por                                  |
|-------------------------------------|----------------------------------------|---------------------------------------------------------|-------------------------------------------------|
| Typo `dimention` em todas as camadas | `magias.effect_dimention` ↔ JSON `effect_details.dimention` (51 arquivos) | renomeado atomicamente: JSON (51), JSON Schema, `db/schema.sql`, ambos os seeders, modelos Ruby+TS, AGENTS.md; coluna DB `effect_dimension` populada | `grep -ri dimention` retorna 0; `PRAGMA table_info(magias)` mostra `effect_dimension TEXT`; specs 324/178 |
| Comentário stale `db/schema.sql:316` | `-- 'arma' \| 'armadura_escudo'` (mas DB só tem `arma`/`armadura`) | `-- 'arma' \| 'armadura'` (28 encantamentos de arma, 25 de armadura) | diff visual |
| Multi-fonte explícita por entidade | `bookReference()` retorna uma única página; sem helper plural | TS: `getBookReferencesFor(registroId, tabela)` retorna `BookReference[]` ordenado por `(livro_id, pagina)`; 19 modelos ganham `bookReferences()`. Ruby: `#book_references` memoizado; `#book_reference` agora retorna `book_references.first&.dig(:formatted)` | `spec/ts/concerns/book_referenceable.test.ts` cobre `bola_de_fogo` (1 row cada tabela) e `espinhosa` (2 rows: Ameaças p401 + EJA p171); mesmo em Ruby. `docs/knowledge-query.md` §2.3, §6 e §10 #1 atualizados |

Cobertura de drift remanescente:
- ~~**Multi-fonte explícita por entidade**~~ **Resolvido (Round 3)** —
  sem tabela de junção (mantido), mas o helper plural
  `getBookReferencesFor(registroId, tabela)` em TS e `book_references`
  em Ruby expõem **explicitamente** todas as fontes (livro + página)
  de uma entidade. Sem inferência a partir de nome.
- ~~**`encode_dimention` (sic)**~~ **Resolvido (Round 3)** — renomeado
  `dimention` → `dimension` de forma atômica em todas as camadas
  (JSON, JSON Schema, `db/schema.sql`, ambos os seeders, modelos e docs)
  — ver §4 G.
- ~~**`db/seeds.rb` segue fora do CI**~~ **Resolvido (Etapa B da revisão
  de integrações)** — o arquivo foi removido. As verificações de dado dos
  specs dele foram para `spec/ruby/integration/build_db_spec.rb`, sobre o
  banco gerado pelo `bin/build_db`.
- ~~**`db/schema.sql:316` comentário stale**~~ **Resolvido (Round 3)** —
  corrigido para `-- 'arma' | 'armadura'` (28 encantamentos de arma,
  25 de armadura).

**Restrição residual conhecida** (histórica): `db/seeds.rb` cobria as 21
tabelas mas não era executável em runtime. Removido na Etapa B da revisão de
integrações; hoje há exatamente dois seeders, `bin/build_db` e
`src/ts/seeder.ts`, ambos cobertos pela paridade.

---

## 1. Tabelas, views e contagens (estado pós-build)

O banco é gerado por `bin/build_db` (caminho Ruby usado por CI) e/ou
`src/ts/seeder.ts` (caminho TypeScript usado por `npm run seed`,
`prepublishOnly` e CI TS). O arquivo `db/tormenta20.sqlite3` é ignorado
pelo git — é artefato.

| # | Tabela                 | Registros¹ | Colunas relevantes para referência               |
|---|------------------------|-----------:|---------------------------------------------------|
| 1 | `racas`                | 47         | `page INTEGER`, `livro_id TEXT` (sem FK)          |
| 2 | `origens`              | 35         | sem `page`/`livro_id` (dropado pelo seeder)       |
| 3 | `poderes`              | 752        | sem `page`/`livro_id`                            |
| 4 | `divindades`           | 21         | sem `page`/`livro_id`                            |
| 5 | `classes`              | 14         | sem `page`/`livro_id`                            |
| 6 | `magias`               | 205        | sem `page`/`livro_id`                            |
| 7 | `armas`                | 56         | sem `page`/`livro_id`                            |
| 8 | `armaduras`            | 13         | sem `page`/`livro_id`                            |
| 9 | `escudos`              | 3          | sem `page`/`livro_id`                            |
| 10| `itens`                | 165        | sem `page`/`livro_id`                            |
| 11| `materiais_especiais`  | 28         | sem `page`/`livro_id`                            |
| 12| `melhorias`            | 37         | sem `page`/`livro_id`                            |
| 13| `encantamentos`        | 53         | sem `page`/`livro_id`                            |
| 14| `pocoes`               | 38         | sem `page`/`livro_id`                            |
| 15| `acessorios_magicos`   | 73         | sem `page`/`livro_id`                            |
| 16| `pericias`             | 29         | sem `page`/`livro_id`                            |
| 17| `condicoes`            | 35         | sem `page`/`livro_id`                            |
| 18| `regras`               | 28         | `data JSON` contém `page`/`livro_id` quando o JSON os traz |
| 19| `tabelas`              | 1          | n/a                                              |
| 20| `livros`               | 2          | é a fonte — `id`, `nome`, `nome_curto`           |
| 21| `indice_remissivo`     | 2 086      | `livro_id` (FK), `termo`, `pagina`, `tabela`, `registro_id` |

¹ Contagens obtidas após `bundle exec rake build_db` em ambiente limpo
(commit `6b7973c` "Adding ameaças de arton" + fix de `db/seeds.rb`).

**Views** (`db/schema.sql:580–607`):
- `magias_summary` — id, name, type, circle, school, execution, range, duration
- `poderes_por_tipo` — `type, count, GROUP_CONCAT(names)`
- `divindades_resumo` — id, name, title, energy, `json_array_length(granted_powers)`

Única chave estrangeira declarada em todo o schema:
`indice_remissivo.livro_id → livros(id)`. Demais `livro_id` (em
`racas.livro_id`) e referências lógicas (`registro_id` em
`indice_remissivo`, `spell_id` em `pocoes`, `class_id`/`origin_id` em
`poderes`) **não têm constraint**.

---

## 2. Modelo de referências bibliográficas

### 2.1 Como cada tipo de entidade carrega livro/página

O JSON fonte usa convenções por diretório (ver tabela em `AGENTS.md`).
A coluna de "page" na tabela DB existe **apenas para `racas`**.

| Entidade (dir JSON)              | Tabela DB               | `livro_id` na linha? | `page` na linha? | Onde fica, então? |
|----------------------------------|-------------------------|:---:|:---:|---|
| `racas/`                         | `racas`                 | ✓  | ✓  | primeira classe (`page INT`, `livro_id TEXT`) |
| `regras/`                        | `regras`                | —  | —  | dentro do blob `data JSON` |
| `armas/`, `armaduras/`, `escudos/` | …                    | —  | —  | via `indice_remissivo(tabela, registro_id)` |
| `equipamentos/itens/**`          | `itens`                 | —  | —  | via `indice_remissivo` |
| `itens_magicos/pocoes`           | `pocoes`                | —  | —  | via `indice_remissivo` |
| `itens_magicos/acessorios`       | `acessorios_magicos`    | —  | —  | via `indice_remissivo` |
| `itens_superiores/**`            | `materiais`/`melhorias`/`encantamentos` | — | — | via `indice_remissivo` |
| `poderes/**`                     | `poderes`               | —  | —  | via `indice_remissivo` |
| `magias/`                        | `magias`                | —  | —  | via `indice_remissivo` |
| `pericias/`                      | `pericias`              | —  | —  | via `indice_remissivo` |
| `classes/`, `origens/`, `deuses/`| `classes`/`origens`/`divindades` | — | — | via `indice_remissivo` |
| `condicoes/`                     | `condicoes`             | —  | —  | via `indice_remissivo` |
| `tabelas/`                       | `tabelas`               | —  | —  | via `indice_remissivo` (JSON não traz `page`) |
| `livros/`                        | `livros`                | (é a chave) | — | é a fonte dos livros |

### 2.2 Fontes múltiplas por entidade

**Suporte: parcial.**

- **Multi-fonte explícito por linha:** apenas `racas` (`livro_id` + `page`).
- **`regras`:** `page`/`livro_id` sobrevivem como chaves livres dentro do
  blob `regras.data` (5 arquivos os trazem; ex.: `regras_adicionais_de_ameacas.json`
  → `livro_id:"ameacas_de_arton"`, `page:376`). Não há coluna nem índice
  na build TS.
- **Tudo o mais:** uma entidade só pode estar ligada a mais de um livro
  via múltiplas linhas em `indice_remissivo` (cada uma com seu próprio
  `livro_id`). **Não há tabela de junção** e nenhuma entidade guarda um
  array de fontes.

### 2.3 Páginas múltiplas por entidade

**Representação: sim (no índice), exposição: parcial.**

Schema de `indice_remissivo` (`db/schema.sql:453–473`):

```sql
CREATE TABLE indice_remissivo (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  livro_id    TEXT    NOT NULL REFERENCES livros(id),
  termo       TEXT    NOT NULL,
  pagina      INTEGER NOT NULL,
  tabela      TEXT,
  registro_id TEXT,
  created_at, updated_at
);
CREATE INDEX idx_indice_termo    ON indice_remissivo(termo);
CREATE INDEX idx_indice_livro    ON indice_remissivo(livro_id);
CREATE INDEX idx_indice_registro ON indice_remissivo(tabela, registro_id);
CREATE UNIQUE INDEX idx_indice_livro_termo_pagina
  ON indice_remissivo(livro_id, termo, pagina);
```

- A chave única é `(livro_id, termo, pagina)` — o mesmo termo em páginas
  diferentes vira **linhas distintas**. O mesmo `registro_id` pode
  aparecer em várias páginas e em várias tabelas.
- Exemplos reais:
  - `Adaga` → `(t20_eja, 152, armas, adaga)`
  - `Bola de Fogo` → `(t20_eja, 188, magias)` **e** `(t20_eja, 347, pocoes)` — duas linhas, tabelas diferentes.
  - `Abençoado` → `(t20_eja, 82, NULL, NULL)` **e** `(t20_eja, 344, encantamentos)` — termo "órfão" coexistindo com a versão ligada.
- **Exposição:** o método público retorna **uma única** página.
  - Ruby `BookReferenceable#book_reference` filtra por
    `tabela=self.class.table_name, registro_id=id` e devolve só a
    primeira ocorrência (`spec/ruby/concerns/book_referenceable_spec.rb`
    trave esse comportamento).
  - TS `getBookReferenceFor(registroId, tabela)` (em
    `src/ts/models/concerns/book_referenceable.ts`) filtra por ambos
    `tabela` e `registro_id` e devolve a primeira ocorrência (via
    `getBookReferencesFor(...)[0]`) — paridade com Ruby.
    Diferenças: Ruby memoiza, TS não.
- **Multi-fonte explícita (adicionado nesta fase):** os dois lados agora
  expõem a lista completa de fontes de uma entidade, sem inferir nada.
  - TS: `getBookReferencesFor(registroId, tabela)` em
    `src/ts/models/concerns/book_referenceable.ts` (sem `LIMIT`, ordenado
    por `livro_id, pagina`); cada um dos 19 modelos com `bookReference()`
    também expõe `bookReferences(): BookReference[]` (array vazio se não
    indexado).
  - Ruby: `BookReferenceable#book_references` em
    `src/ruby/tormenta20/concerns/book_referenceable.rb` (ordena por
    `livro_id, pagina`, array vazio se não indexado). `#book_reference`
    passa a ser `book_references.first` — a assinatura singular não mudou.

### 2.4 Como o índice remissivo associa livro, termo, página e entidade

- **`livro_id` é coluna obrigatória na linha** (`NOT NULL`, FK para
  `livros(id)`). Sem FK row → índice remissivo rejeita.
- O seeder TS (`src/ts/seeder.ts:441–470`) deriva `livro_id` do **nome
  do arquivo** em `src/json/indice_remissivo/<livro_id>.json`.
- O seeder Ruby (`bin/build_db:566–580` + `:582–610`) faz o mesmo e,
  adicionalmente, faz **auto-registro**: para cada entidade importada
  cujo JSON traga `page` ou `pagina`, insere
  `(livro_id = data["livro_id"] || "t20_eja", termo = name, pagina, tabela, registro_id)`
  em `indice_remissivo`. Isso **amplia** a cobertura do índice quando
  uma entidade tem `page` no JSON mas não tem entrada manual no índice
  remissivo.

---

## 3. Texto livre vs dados estruturados

| Tabela               | Coluna(s) JSON | Forma do JSON (amostra) | Estruturado? |
|----------------------|----------------|--------------------------|---|
| `poderes`            | `effects` (array), `costs`, `prerequisites` | ex.: `ataque_poderoso.json` → `[{type:"attack_penalty", value:-2, duration:"instantanea"}, {type:"damage_improvement", value:5}]` | sim — objetos |
| `magias`             | `effects` (array), `enhancements` (array) | ex.: `bola_de_fogo.json` → `[{type:"dano", attribute:"pv", amount:"6d6", resistance_requirement:"reflexos"}]`; `enhancements:[{cost,type,description,extra_details}]` | sim — objetos |
| `itens`              | `effects` (objeto) | `elefante.json` → `{parceiro:{tipo, porte, pagina_criatura, patamar:{…}}, besta_de_carga:{…}}` (bloco de parceiro animal). Itens com `efeito` próprio (`batata_valkariana.json` → `{bonus:"+1d6", aplicacao:"...", duracao:"..."}`) agora chegam ao DB via fallback `effects ?? efeito ?? {}` (resolvido na limpeza de drift). | sim — parcial (parceiros + `efeito` opcional) |
| `materiais_especiais` | `effects` (objeto) | `adamante.json` → `{arma:{aumento_dano:"um_passo"}, armadura_leve:{reducao_dano:2}, …}` | sim — chaveado por tipo de item |
| `encantamentos`      | `efeito` (objeto) | `flamejante.json` → `{dano_extra:"1d6", tipo_dano_extra:"fogo", descricao_curta:"…"}` | sim |
| `melhorias`          | `effects` (objeto) | `envenenada.json` → `{doses_veneno_armazenadas:1, acao_aplicacao:"livre"}`. Seeder agora lê `efeito ?? effects ?? {}` (resolvido) | sim |
| `acessorios_magicos` | `efeito` (objeto) | `anel_da_protecao.json` → `{bonus_defesa:2}` | sim |
| `condicoes`          | `effects` (array) | `abalado.json` → `["-2 em testes de perícia"]` | **texto livre** |
| `regras`             | `data` (objeto) | `alcances.json` → `{categorias:[…], regras:{…}, page:149}`; `critico.json` → `{formato, valores_padrao, interpretacao, margens:[…]}`. Schema livre, regra a regra | **forma própria** |
| `tabelas`            | `headers` (array), `rows` (array) | `jogatina_resultados.json` → tabela plana | n/a |
| `racas`              | `attribute_bonuses`, `skill_bonuses`, `racial_abilities`, `available_chosen_abilities` | ex.: `hynne.json` → `attribute_bonuses:{destreza:2, …}`; `racial_abilities:["arremessador", …]` | sim — mas **`racial_abilities` é array de strings (slug de poder)**, não estruturado |

> Implicação para busca de efeitos (Etapa 4):
> - `poderes.effects`, `magias.effects`, `materiais_especiais.effects`,
>   `encantamentos.efeito`, `acessorios_magicos.efeito` e `racas` oferecem
>   estrutura utilizável. **São a prioridade** para a busca estruturada.
> - `condicoes.effects`, `regras.data` e `*.description` são texto livre.
>   Busca neles é **descoberta**, não prova.

---

## 4. Drift entre JSON, schema, DB gerado e modelos públicos

> Itens A–E foram resolvidos na limpeza de drift (ver §0.1).
> Itens F–H permanecem. Itens A–E abaixo descrevem **o que era**;
> a tabela em §0.1 mostra **o que ficou**.

A. ~~**TS `getBookReference` ignora `tabela`** (`book_referenceable.ts:27`):
   `registro_id="bola_de_fogo"` casa tanto em `magias` (p188) quanto em
   `pocoes` (p347). TS devolve `LIMIT 1` arbitrário; Ruby filtra por
   `tabela=self.class.table_name`.~~ **Resolvido**: a função foi
   renomeada para `getBookReferenceFor(registroId, tabela)` e filtra por
   ambos. Coberto por `spec/ts/concerns/book_referenceable.test.ts`.

B. ~~**TS expõe `bookReference` em apenas 10 dos 21 modelos**: arma, armadura,
   classe, divindade, escudo, item, magia, origem, poder, raca. **Faltam**:
   acessorio_magico, condicao, encantamento, livro, material_especial,
   melhoria, pericia, pocao, regra, tabela.~~ **Resolvido**: 19 modelos
   agora expõem (todos exceto `Livro`, que é o próprio sourcebook).

C. ~~**`armas.properties` diverge entre Ruby e TS**:
   - TS (`seeder.ts:284`) → `properties = data["habilidades"]` (só uma chave).
   - Ruby (`bin/build_db:336`) → `properties = [data["habilidades"], data["especial"]].flatten.compact` (merge das duas).~~ **Resolvido**:
   ambos agora produzem `[a.habilidades, a.especial].flat().filter(Boolean)`
   (TS extraído para `mapArma` puro + testado em
   `spec/ts/seeder.test.ts`).

D. ~~**Itens: `efeito` é dropado em massa**. 88 arquivos em
   `equipamentos/itens/**` usam `efeito`; **0** usam `effects`. Ambos
   seeders (`seeder.ts:320`, `bin/build_db:374`, `seeds.rb:323`) leem
   apenas `effects`.~~ **Resolvido**: ambos agora leem
   `effects ?? efeito ?? {}` (TS via `mapItem`; Ruby via
   `Tormenta20::Seeds.build_item_effects` extraído para
   `db/seeds_helpers.rb` e compartilhado entre `bin/build_db` e
   `db/seeds.rb`). Verificado: `batata_valkariana.effects` populada
   com `{"bonus":"+1d6","aplicacao":"...","duracao":"..."}`.

E. ~~**Melhorias: 35/37 arquivos usam `efeito`, 2 usam `effects`**. O seeder
   lê `efeito || effects` em `bin/build_db` e `seeds.rb`, mas só `effects`
   em `seeder.ts`.~~ **Resolvido**: TS agora lê `efeito ?? effects ?? {}`
   (via `mapMelhoria` puro); produz DB idêntico ao Ruby.

F. ~~**`db/seeds.rb` vs `bin/build_db`**~~ **Resolvido**:
   `db/seeds.rb` agora cobre as 21 tabelas (incluindo
   `IndiceRemissivo`, `Raca`, `Condicao`, `Pericia`, `Tabela`, `Pocao`,
   `AcessorioMagico`, `Encantamento`, habilidades_de_classe/raca).
   Continuam as duas ressalvas: (a) **fora do CI** — nenhum workflow
   invoca o script; o caminho real é `bundle exec rake build_db` →
   `bin/build_db`. (b) **Não executa em runtime** — `Models::Base#readonly?`
   faz `save!` levantar `ActiveRecord::ReadOnlyRecord`. A lógica pura é
   testada via `spec/ruby/db/seeds_spec.rb`; as escritas end-to-end
   permanecem não-verificadas. Política: manter em sincronia por
   "JSON é fonte da verdade", não por uso.
   **Atualização (Etapa B da revisão de integrações):** `db/seeds.rb` e
   seus specs foram removidos; o que eles afirmavam sobre o dado é
   conferido em `spec/ruby/integration/build_db_spec.rb`.

G. ~~**`encode_dimention` (sic)**: nome de coluna herdado com typo
   (`magias.effect_dimention` ↔ JSON `effect_details.dimention`). Não
   corrigir sem alinhar com o seeder.~~ **Resolvido**: renomeado
   `dimention` → `dimension` atomicamente nas 51 magias em
   `src/json/magias/`, em `src/schema/magia.schema.json`,
   `db/schema.sql`, `bin/build_db`, `db/seeds.rb`,
   `src/ruby/tormenta20/seeder.rb`, `src/ruby/tormenta20/models/magia.rb`,
   `src/ts/seeder.ts` e `docs/ruby/magias.md`.

H. ~~**Cobertura de índice remissivo por seeder**~~ **Resolvido**:
   TS `src/ts/seeder.ts` agora chama `registerIndiceRemissivo(db, data, table)`
   após cada insert, replicando `bin/build_db#register_indice_remissivo`.
   DB limpo via `npm run seed` produz exatamente 2085 rows em
   `indice_remissivo`, com paridade exata (via `comm`) com o caminho
   Ruby. Exemplo: `Rompedor da Realidade` →
   `(ameacas_de_arton, acessorios_magicos, p403, rompedor_da_realidade)`
   foi auto-registrado a partir do `page` do JSON.
   **Exceção documentada**: `regras` não é auto-registrado pelo TS
   porque Ruby também não (o `seed_regras` transforma o JSON e remove
   `page`); manter paridade > simetria mecânica.

---

## 5. Build, seed e determinismo

**Três caminhos de build**, com semânticas diferentes:

| Caminho                         | Chamado por                                       | Estratégia |
|---------------------------------|---------------------------------------------------|------------|
| `bundle exec rake build_db` → `bin/build_db` | `bin/test`, `bin/ci`, `Rakefile`, gem packaging | **deleta** o `.sqlite3`, recria do zero |
| `npm run seed` → `src/ts/seeder.ts` | `prepublishOnly`, CI TS, docs deploy | abre o DB existente, `INSERT OR REPLACE`, deixa sobras |
| `ruby db/seeds.rb` (legado)     | só execução direta (não chamado em CI)            | `find_or_initialize_by` (upsert) |

**Determinismo lógico (dados):** SIM — ambos seeders chaveiam por PK
e usam upserts; ordem de `Dir.glob`/`readdirSync` não afeta o conteúdo
da linha.

**Determinismo binário (byte-a-byte):** NÃO.

- `created_at`/`updated_at` usam `DATETIME DEFAULT CURRENT_TIMESTAMP` e
  trigger `AFTER UPDATE`. Nenhum seeder os seta; rebuilds diferem.
- `indice_remissivo.id` é `INTEGER PRIMARY KEY AUTOINCREMENT` e nenhum
  seeder o fornece → IDs dependem da ordem de inserção.
- `readdirSync`/`Dir.glob` **sem `.sort`** em ambos seeders
  (`seeder.ts:31–36`, `:441–470`; `bin/build_db:653`; `seeds.rb:455`).
  Mitigação: PK-upsert. Mas o ID do índice remissivo e o layout WAL
  variam.
- Sem `Math.random`/`Date.now`/`rand`/`shuffle` em nenhum seeder.

> Implicação para Etapa 6 (qualidade/avaliação): o conjunto de
> perguntas/respostas é avaliado contra **dados determinísticos** (por
> PK), nunca contra o hash do arquivo. Toda comparação de "build
> reproduzível" deve se dar por linha, não por arquivo.

---

## 6. `bookReference` hoje (Ruby e TS)

| Aspecto                            | Ruby (`book_referenceable.rb`) | TS (`book_referenceable.ts`) |
|------------------------------------|--------------------------------|------------------------------|
| Incluso em quais modelos?          | todos os 21 (via `Base`)       | 19 (todos exceto `Livro`, que é o sourcebook) |
| Função de lookup                   | `BookReferenceable#_indice_entry` (escopo AR) | `getBookReferenceFor(registroId, tabela)` |
| Filtro na consulta                 | `tabela = self.class.table_name AND registro_id = id` | `tabela = ? AND registro_id = ?` (paridade com Ruby) |
| `LIMIT`                            | `find_by` (1ª ocorrência)      | `LIMIT 1` (agora correto, mesmo filtro) |
| Eager-load                         | sim (`includes(:livro)`)       | JOIN explícito |
| Memoização                         | sim (`@_indice_entry`)         | não |
| Retorno                            | string `"T20 - EJA, p. 56"`    | objeto `{livro, pagina, formatted}` |
| Acesso granular                    | `book_reference`, `page`, `book`, `full_book` | um único `bookReference()` |
| Coberto por teste                  | `spec/ruby/concerns/book_referenceable_spec.rb` (com mocks + caso sem entrada) | `spec/ts/concerns/book_referenceable.test.ts` (filtro por `tabela`, ausência, shape, smoke de 9 modelos) |

Ausência de referência é tratada: ambos retornam `nil` (Ruby) / `null`
(TS) sem lançar.

> **Há helper para a lista completa de fontes** em ambos os lados:
> `getBookReferencesFor`/`bookReferences()` no TS e
> `BookReferenceable#book_references` no Ruby — ver §2.3. Os helpers
> singulares (`bookReference`/`book_reference`) continuam retornando
> apenas a primeira ocorrência. O plural é o pré-requisito da Etapa 4
> (`searchEffects`) para distinguir "mencionado em uma fonte" de
> "apoiado por múltiplas fontes".

---

## 7. Gap conhecido — `db/seeds.rb` não importava `livros`

**Sintoma:** o schema define `livros(id, nome, nome_curto)`, `src/json/livros/`
tem 2 arquivos (`t20_eja.json`, `ameacas_de_arton.json`) e ambos os
seeders canônicos (`bin/build_db`, `src/ts/seeder.ts`) já os importam.
Mas o seeder legado ActiveRecord (`db/seeds.rb`) não tinha nenhum
`import_livros`, omitia `Models::Livro` do `clear_all` e da
`print_summary`. Consequência: `db/seeds.rb` deixava a tabela `livros`
vazia se invocado diretamente — e qualquer `book_reference` ou join
`indice_remissivo → livros` feito por modelos AR a partir dele falhava
em silêncio (a tabela existia, o registro não).

**Correção aplicada nesta Fase 0** (`db/seeds.rb`):
- novo `import_livros` no início de `import_all` (lê
  `src/json/livros/*.json`, faz `find_or_initialize_by(id:)` e grava
  `nome`/`nome_curto`);
- `Models::Livro` adicionado a `clear_all`;
- `Livros: N` exibido em `print_summary`.

**Verificação:** `bundle exec ruby db/seeds.rb` agora importa 2 livros,
correspondendo aos 2 arquivos em `src/json/livros/`. O caminho canônico
`bin/build_db` permanece inalterado (já estava correto) e a linha de
base verde se mantém.

> Nota: `db/seeds.rb` continua sendo legado (não é invocado por nenhum
> workflow CI). Mantê-lo alinhado com `bin/build_db` é, ainda assim,
> parte do contrato "JSON é fonte da verdade, dois seeders devem
> concordar" declarado em `AGENTS.md`.

---

## 8. Linha de base (commit `6b7973c` + Fase 0)

| Verificação              | Resultado                                                                                  |
|--------------------------|--------------------------------------------------------------------------------------------|
| Ruby specs               | `bundle exec rspec` → **320 examples, 0 failures** (`spec/ruby/`; +50 vs baseline 270)   |
| Ruby lint (tocados)      | `bundle exec rubocop db/seeds.rb db/seeds_helpers.rb bin/build_db spec/ruby/db/` → **no offenses** |
| TS specs                 | `npm test` → **171 tests passed, 26 files** (`spec/ts/`; +35 vs baseline 136)             |
| TS typecheck             | `npx tsc --noEmit` → **clean**                                                             |
| Build Ruby               | `bundle exec rake build_db` → **OK**, `livros: 2`, `indice_remissivo: 2085`               |
| Build TS                 | `npm run seed` em DB limpo → **OK**, `indice_remissivo: 2085` (paridade exata com Ruby)  |
| FK enforcement           | `PRAGMA foreign_keys = ON; INSERT INTO racas VALUES (..., 'livro_inexistente')` → **FOREIGN KEY constraint failed (19)** |
| `bola_de_fogo` lookup    | `tabela=magias → p188`, `tabela=pocoes → p347` (distintos, filtro de `tabela` ativo)      |
| DB file                  | `db/tormenta20.sqlite3` — **gitignored** (gerado); regerado a cada `rake build_db`        |

---

## 9. Avaliação — fixtures de perguntas reais

Conjunto inicial de perguntas, ancoradas em dados reais do banco. Serão
usadas como fixtures de teste nas Etapas 2, 3, 4 e 6. Cada item lista
o **resultado esperado** (o que esperamos que apareça) e o **resultado
proibido** (o que esperamos que **não** apareça). Atualizar após cada
etapa conforme a busca revelar limites.

> Não preencher a coluna "resultado esperado" significa "ainda a
> definir" — registrar explicitamente essa indefinição é parte da
> auditoria.

| #  | Pergunta (PT-BR)                                          | Esperado aparece                                                                 | Proibido aparecer                         | Status |
|----|-----------------------------------------------------------|----------------------------------------------------------------------------------|-------------------------------------------|--------|
| 1  | Quais itens dão bônus em Intimidação?                     | itens cuja `description` ou `effects` mencione Intimidação **e** bônus numérico  | itens só com menção incidental             | coberto (Etapa 2) |
| 2  | Quais poderes melhoram Intimidação?                       | poderes em `poderes_conciledidos`/`poderes_gerais` com `effects` referindo Intimidação | magia `Bola de Fogo`                     | coberto (Etapa 2) |
| 3  | Quais magias mencionam Intimidação?                       | magias com `description`/`effects` mencionando Intimidação                       | regras genéricas                          | coberto (Etapa 2) — base vazia |
| 4  | Onde a regra de Intimidação é explicada?                   | `regras`/`pericias` que descrevam a perícia + entradas em `indice_remissivo`     | —                                         | coberto (Etapa 2) |
| 5  | Quais efeitos dão +2 ou mais?                              | entradas com `effects[].value ≥ 2` em `poderes`/`magias`/`encantamentos`        | efeitos sem `value` numérico              | parcial (Etapa 2; classificação por alvo é Etapa 4) |
| 6  | Buscar entidade "Adaga" pelo nome exato                   | `armas(id="adaga")`                                                              | outros itens/armas                        | determinístico (id) |
| 7  | Onde aparece "Allihanna"?                                 | `divindades(id="allihanna")` + entradas em `indice_remissivo(tabela="divindades")` | —                                       | determinístico (id) |
| 8  | Quais requisitos o poder X tem?                            | `poderes(id=X).prerequisites` (JSON)                                              | —                                         | determinístico (id) |
| 9  | Buscar com acentos diferentes ("Intimidacao")              | mesmas entidades da #1                                                          | —                                         | coberto (Etapa 2) |
| 10 | Buscar "xyzzy123" (não existe)                             | `results: []`                                                            | nada                                      | determinístico |
| 11 | Criaturas de ND ≥ 5 no livro Ameaças de Arton              | — | — | **fora de escopo** (Etapa 0.5 descartada) |
| 12 | Quais monstros são mortos-vivos?                          | — | — | **fora de escopo** (Etapa 0.5 descartada) |
| 13 | Criaturas com resistência a fogo                           | — | — | **fora de escopo** (Etapa 0.5 descartada) |
| 14 | Onde o monstro X aparece em Ameaças de Arton?              | — | — | **fora de escopo** (Etapa 0.5 descartada) |

### Amostras reais atualmente verificáveis (sem precisar de `criaturas`)

Para ganhar confiança antes de automatizar, abaixo estão 3 amostras
executadas contra o DB atual (válidas já na linha de base).

```text
# 6 — busca por nome exato "Adaga"
sqlite> SELECT id, name, category FROM armas WHERE id = 'adaga';
adaga|Adaga|simples

# 7 — onde aparece "Allihanna"
sqlite> SELECT ir.pagina, l.nome_curto, ir.tabela
        FROM indice_remissivo ir JOIN livros l ON ir.livro_id = l.id
        WHERE ir.registro_id = 'allihanna';
103|T20 - EJA|divindades

# 10 — "xyzzy123" não existe
sqlite> SELECT * FROM armas WHERE id = 'xyzzy123';
(empty)
```

---

## 10. Riscos e decisões registradas nesta fase

> Após Round 1 (4 itens resolvidos), Round 2 (3 itens resolvidos) e
> Round 3 (multi-fonte explícita), todos os itens desta fase estão
> resolvidos.

1. ~~**Resolução multi-fonte.**~~ **Resolvido (Round 3)** — sem tabela
   de junção, multi-fonte existe como múltiplas linhas em
   `indice_remissivo` e agora é exposto explicitamente por
   `getBookReferencesFor` + `bookReferences()` (TS) e
   `BookReferenceable#book_references` (Ruby), ordenados por
   `livro_id, pagina`; array vazio quando não indexado. Ver §2.3.
2. ~~**Drift TS vs Ruby nas mesmas entradas.**~~ **Resolvido
   (Round 1)** — `armas.properties`, `itens.effects` e
   `melhorias.effects` agora idênticos nos dois seeders.
3. ~~**`db/seeds.rb` legado.**~~ **Resolvido (Round 2)** — agora
   cobre as 21 tabelas. Continua fora do CI por design, e a
   transformação só é exercitada via testes de unidade
   (`Models::Base#readonly?` bloqueia runtime).
4. ~~**Cobertura de `page`.**~~ **Resolvido (Round 2)** —
   `npm run seed` em DB limpo produz 2085 rows em `indice_remissivo`,
   paridade exata com Ruby.
5. ~~**Sem FK em `racas.livro_id`.**~~ **Resolvido (Round 1)** —
   FK adicionada; enforcement verificado por `spec/ruby/db/schema_spec.rb`.
6. ~~**TS `bookReference` ignora `tabela`.**~~ **Resolvido (Round 1)** —
   `getBookReferenceFor(registroId, tabela)` filtra por ambos; 19
   modelos expõem o método.

---

## 11. Estado da Etapa 1 — modelo de resultado e resolução de fontes

> **Implementada e verificada.** Todos os itens do SPEC §11/Etapa 1 estão
> entregues. Duas pendências detectadas na revisão desta etapa foram fechadas
> aqui: o subpath público `tormenta20/knowledge` (§11.2) e esta seção de
> registro.

### 11.1 O que foi entregue

| Arquivo | Papel |
|---|---|
| `src/ts/knowledge/types.ts` | `EntityType` (21 valores), `SourceReference`, `MatchChannel`, `SearchResult`, `SearchOptions`, `SearchResponse`, `GetEntityOptions` |
| `src/ts/knowledge/sources.ts` | `toSourceReference(ref)` / `toSourceReferences(refs)` — adapter `BookReference` (interno, campos PT) → `SourceReference` (público, campos EN) |
| `src/ts/knowledge/entity.ts` | `TABLE_TO_ENTITY_TYPE` (19 tabelas), `entityTypeFor(table)` (recusa `indice_remissivo`/`livros`), `toSearchResult(model, table)` |
| `src/ts/knowledge/index.ts` | barrel do módulo (`@packageDocumentation` com exemplo) |
| `src/ts/index.ts:68` | `export * as Knowledge from "./knowledge/index.js"` |
| `spec/ts/knowledge/{types,sources,entity}.test.ts` | 27 specs |
| `scripts/validate-etapa1.ts` | validação end-to-end contra o DB real |

Os tipos `criatura` e `npc` existem em `EntityType` como reservados
(Etapa 0.5 cancelada — §12) e não são produzidos por nenhum adapter hoje.

### 11.2 Entrada pública

Duas formas, mesmo código:

```ts
import { Knowledge } from "tormenta20"                  // namespace no root
import { toSearchResult } from "tormenta20/knowledge"   // subpath dedicado
```

O subpath `./knowledge` foi adicionado ao `exports` de `package.json`
(`./dist/knowledge/index.js` + `.d.ts`), alinhando o pacote distribuído com o
exemplo já documentado no JSDoc de `src/ts/knowledge/index.ts`. O export map
passou a expor também `./package.json` (exigido por alguns resolvers de
workspace). O Typedoc continua com um único entrypoint
(`src/ts/index.ts`): o namespace `Knowledge` é o que aparece na documentação
publicada.

### 11.3 Decisões registradas

1. **Namespace no root em vez de flat.** `SearchResult`, `SourceReference` e
   `BookReference` colidiriam com símbolos já exportados pelo pacote.
   `Knowledge.*` evita colisão sem renomear nada existente — compatibilidade
   exigida pelo SPEC §1.6.
2. **21 valores em `EntityType`, 19 em `TABLE_TO_ENTITY_TYPE`.** A diferença é
   intencional: `criatura`/`npc` são reservados e `indice_remissivo`/`livros`
   são metadata — nunca entidades adaptáveis.
3. **Ausência é representada, não preenchida.** `sources: []` quando a entidade
   não tem entrada no índice remissivo; `description` **omitida** (nunca `""`)
   quando ausente ou vazia. `toSourceReference` copia o `BookReference` sem
   completar campos por dedução.
4. **`matchedBy` sempre vazio; `score`/`evidence` sempre ausentes.** São
   responsabilidades da Etapa 2 — os adapters não simulam ranking nem
   relevância.
5. **Escopo por tabela.** `bookReferences()` já filtra por `tabela`, o que
   desambigua ids homônimos (`bola_de_fogo` em `magias` p. 188 vs `pocoes`
   p. 347).

### 11.4 Validação

| Verificação | Comando | Resultado |
|---|---|---|
| Specs da Etapa 1 | `npx vitest run spec/ts/knowledge/` | **27 passed** (3 arquivos) |
| Script de validação | `npx tsx scripts/validate-etapa1.ts` | OK — 6 blocos, incluindo refusals e colisão de `tabela` |
| Typecheck | `npx tsc --noEmit` | **clean** |
| Build | `npm run build` | `dist/knowledge/{index,entity,sources,types}.{js,d.ts}` gerados |
| Subpath publicado | consumidor temporário com symlink em `node_modules/tormenta20` | `import("tormenta20/knowledge")` e `Knowledge.*` resolvem os mesmos 5 símbolos |
| Baseline TS | `npm test` | **205 passed** (29 arquivos) |
| Baseline Ruby | `bundle exec rspec` | **328 examples, 0 failures** |
| Lint Ruby | `bundle exec rubocop` | 71 arquivos, **no offenses detected** (offense pré-existente de `tormenta20.gemspec:46` — `irb` antes de `yard` — corrigido em 2026-10-21) |

> **Gate do humano fechado em 2026-10-21:** `scripts/validate-etapa1.ts` e
> `npx vitest run spec/ts/knowledge/` executados e aprovados pelo maintainer.
> A Etapa 1 está encerrada; o próximo incremento é a Etapa 2.

### 11.5 Casos cobertos pelo script de validação

- Fonte singular: `adaga` (armas, p. 152), `allihanna` (divindades, p. 103).
- Multi-fonte: `espinhosa` (melhorias, p. 401 `ameacas_de_arton` + p. 171
  `t20_eja`), `amuleto_da_robustez` (acessorios_magicos).
- Colisão de `tabela`: `bola_de_fogo` em `magias` (p. 188) vs `pocoes` (p. 347).
- Recusa de metadata: `entityTypeFor("indice_remissivo")`,
  `entityTypeFor("livros")` e `entityTypeFor("unknown_table")` → `null`;
  `toSearchResult(..., "indice_remissivo")` lança `TypeError`.
- `description`: presente quando existe, omitida quando não.

### 11.6 Pendências deixadas para a Etapa 2

- `matchedBy`, `score` e `evidence` nunca são preenchidos — os adapters não
  sabem o que casou com a consulta.
- Não existem `searchKnowledge` nem `getEntity`; só `toSearchResult` por
  tabela.
- Nenhuma normalização de texto (acentos/caixa/sinônimos): os adapters não
  comparam strings, só resolvem fontes.

---

## 12. O que a Etapa 0 **não** faz (escopo das Etapas 2+)

- **Não cria busca.** `searchKnowledge`, `getEntity`, `searchRules` e
  `searchEffects` são Etapas 2–4. A Etapa 1 entrega apenas adapters
  (`toSearchResult`, `toSourceReferences`).
- Não cria normalização de texto (sem acentos, caixa, sinônimos) — Etapa 2.
- **Não cria `criaturas` (Ameaças de Arton) — Etapa 0.5 descartada.** Sem
  tabela, schema, model ou JSON para monstros/NPCs. As perguntas 11–14 da
  §9 ficam fora do escopo da API de busca.
- Não cria o servidor MCP — Etapa 5.
- Não cria camada de LLM interpretativa — Etapa 7 (mediante uso real).

---

*Próxima revisão: revisão humana da Etapa 2 — `searchKnowledge`/`getEntity`
com normalização de texto, resultados reais da §9 e pendências para as
Etapas 3+.*

---

## 13. Estado da Etapa 2 — API de busca programática

> **Implementada em 2026-10-21; gate humano fechado em 2026-10-28.** Os itens do
> SPEC §11/Etapa 2 estão entregues e verdes. `scripts/validate-etapa2.ts` foi
> executado pelo maintainer (9 fixtures da §9, exit 0) e os specs da etapa
> foram verificados verdes (`npx vitest run spec/ts/knowledge/` → 67 passed).
> A Etapa está marcada como ✓ no `SPEC-tormenta20-knowledge-ai.md`.

### 13.1 O que foi entregue

| Arquivo | Papel |
|---|---|
| `src/ts/knowledge/normalize.ts` | `normalize`, `stripAccents`, `tokenize`, `toIdCandidate` — NFD + remoção de marcas combinantes, minúsculas, pontuação como separador, `+` preservado para modificadores |
| `src/ts/knowledge/search.ts` | `searchKnowledge` (SPEC §5.2) e `getEntity` (SPEC §5.3); ranking determinístico de 7 níveis, dedupe por `(type, id)`, filtros `types`/`bookIds`, `includeIndex` |
| `src/ts/knowledge/index.ts` | Barrel do `tormenta20/knowledge`: exporta os dois módulos novos |
| `src/ts/index.ts` | `Knowledge.*` já existente passa a expor `searchKnowledge`, `getEntity` e os helpers de normalização |
| `spec/ts/knowledge/normalize.test.ts` | **13 specs** — acentos, cedilha, caixa, pontuação, `+`, tokens, slug de ID |
| `spec/ts/knowledge/search.test.ts` | **27 specs** — validação, SQL injection, vazio, acentos, dedupe, filtro de tipo, filtro de livro, determinismo, colisão de tabela, índice |
| `scripts/validate-etapa2.ts` | Validação end-to-end contra o DB real; 9 fixtures da §9 + CLI `search`/`get`/`normalize` |

Nenhum tipo público novo foi necessário: `SearchOptions`, `SearchResponse` e
`GetEntityOptions` já existiam desde a Etapa 1. `score` e `evidence`
continuam **ausentes** dos resultados.

### 13.2 Fixtures da §9 cobertas nesta etapa

Execução real em 2026-10-21 (`npx tsx scripts/validate-etapa2.ts`):

| # | Pergunta | Resultado real | Status |
|---|---|---|---|
| 1 | Itens com bônus em Intimidação | `itens`: `bandana` (p. 165; `matchedBy=description,effect`; `effects: { bonus_intimidacao: 1 }`). Menção incidental (`rinoceronte`, "chifre intimidador") não casa com `intimidacao`. | coberto |
| 2 | Poderes que melhoram Intimidação | 18 poderes, incluindo `voz_poderosa`, `autoridade_eclesiastica`, `integrante_de_guilda`, `olhos_vermelhos`. Nenhuma magia vazou. | coberto |
| 3 | Magias que mencionam Intimidação | **4** (2026-12-26): `voz_da_razao`, `paixao_de_marah`, `toque_de_megalokk`, `distracao_fugaz`, todas de Deuses de Arton. Na base da Etapa 2 eram **0** (ausência de dado, não falha da API). | coberto |
| 4 | Onde a regra de Intimidação é explicada | `pericias/intimidacao` (p. 126; `matchedBy=name,description,effect,structured,index`) | coberto |
| 5 | Efeitos com +2 ou mais | Aproximação lexical: 7 resultados de `intimidacao` têm valor numérico ≥ 2 em `effects`/`efeito`/`properties` (`macabra`, `macabro`, `materia_vermelha`, `autoridade_eclesiastica`, `envolto_em_misterio`, `integrante_de_guilda`, `voz_poderosa`). Classificar bônus **por alvo** é Etapa 4. | parcial |
| 6 | Nome exato "Adaga" | `searchKnowledge({query:"Adaga", types:["arma"], limit:1})` → `armas/adaga` p. 152; `getEntity` confirma. Sem `limit`, `mordida_do_diabo` aparece abaixo (match de descrição, tier inferior). | coberto |
| 7 | Onde aparece "Allihanna" | `divindades/allihanna` (p. 103; `matchedBy` inclui `index` e `name`) + `poder/armadura_de_allihanna` p. 136 + raças com `devotos` contendo `allihanna`. | coberto |
| 8 | Requisitos do poder X | Fora do contrato de `SearchResult`; `prerequisites` continua acessível pelo modelo (`Poder.prerequisites`), mas não é serializado na busca. | inalterado (Etapa 4) |
| 9 | Busca sem acento | `"intimidacao"` e `"Intimidação"` retornam os mesmos 36 resultados, na mesma ordem; `SearchResult.name` preserva "Intimidação". | coberto |
| 10 | "xyzzy123" | `searchKnowledge` → `results: []`, `total: 0`; `getEntity` → `null`. | coberto |

### 13.3 Decisões registradas

1. **Ranking em 7 tiers, determinístico.** `0` ID exato (inclui query
   slugificada, ex.: `"Bola de Fogo"` → `bola_de_fogo`), `1` nome
   normalizado inteiro, `2` nome normalizado como substring, `3` campo
   estruturado (tipo/categoria/escola/lista de perícias), `4` descrição,
   `5` efeitos/campos mecânicos, `6` índice remissivo. Empates: ordem
   canônica de `TABLE_TO_ENTITY_TYPE` e depois `id` — nunca `localeCompare`,
   para não variar entre ambientes/ICU.
2. **Normalização é interna.** A query é normalizada para comparação; o
   `SearchResult` sempre devolve `name`/`description` na grafia original.
   Nenhum campo normalizado vaza para o contrato público.
3. **Aliases/sinônimos ficam para depois.** O SPEC §6.2 menciona dicionário
   extensível de sinônimos; a Etapa 2 entrega apenas acento/caixa/pontuação.
4. **`+` é preservado na normalização.** Tormenta20 escreve modificadores
   como `+2`; remover o sinal perderia a distinção entre `+2` e `2`.
5. **Chaves de JSON de efeito entram no canal `effect`.** `effects` como
   `{"bonus_intimidacao": 1}` carrega significado na chave; só os valores
   deixariam `bandana`/`macabra`/`osso_de_megalokk` invisíveis ao termo
   "Intimidação". O extrator inclui chaves e valores de `effects`, `efeito`,
   `properties`, `benefits`, `uses`, `abilities`, etc.
6. **`structured` cobre listas de perícias.** As classes casam com
   "Intimidação" porque `Classe.skills.choose_from` lista a perícia. É o canal
   estruturado, não o textual.
7. **`getEntity` não ranqueia e deixa `matchedBy: []`.** É lookup por ID, não
   busca. Com `type` omitido, a primeira tabela na ordem canônica vence
   (determinístico; ex.: `bola_de_fogo` resolveria `pocoes` antes de `magias`).
   A forma tipada (`type: "magia"`/`"pocao"`) continua sendo o caminho
   recomendado para IDs homônimos.
8. **`limit`:** default 10; maior que 50 é **capado silenciosamente** para
   50 (SPEC §5.2: "validar e limitar o máximo"); negativo, fracionário,
   `NaN`/`Infinity` lançam `RangeError`.
9. **`query` vazia/só espaços lança `RangeError`.** Query só de pontuação
   (`"!!!"`) normaliza para `""` e retorna lista vazia — não deve casar com
   tudo nem lançar erro.
10. **`bookIds` filtra resultados, não fontes.** Se a entidade tem ao menos
    uma `source` do livro pedido, ela entra; `sources` continua com **todas**
    as referências (multi-fonte preservada). Entidade sem fonte no livro é
    excluída.
11. **`total` é a contagem deduplicada depois dos filtros e antes do
    `limit`.** `results.length ≤ limit ≤ 50`.
12. **`includeIndex` default `true`.** O índice remissivo é canal de
    descoberta (tier 6); `includeIndex: false` desliga só esse canal.
13. **SQL 100% parametrizado.** O módulo de busca não interpola a query em
    SQL. Entidades são lidas pela camada de modelos (`all()`/`find()` e
    getters/`toH()`); `indice_remissivo` é lido via `IndiceRemissivo.all()`.
    O teste de injeção (`"'; DROP TABLE armas; --"`) retorna `[]` e a tabela
    continua intacta.
14. **19 tabelas, nunca metadata.** `indice_remissivo` e `livros` não são
    `SearchResult.type`; `criatura`/`npc` continuam reservados e sem tabela.
15. **Sem `score`/`evidence`.** A Etapa 2 preenche apenas `matchedBy`
    (ordem fixa: `name`, `description`, `effect`, `structured`, `index`).
16. **Fixture #3 era vazia na base da Etapa 2 (hoje tem 4 magias); fixture #5 é parcial.** Registrado
    aqui em vez de fabricar resultados ou declarar cobertura total. O script
    falha se uma fixture esperada sumir, mas aceita explicitamente esses dois
    casos documentados.

### 13.4 Validação

| Verificação | Comando | Resultado |
|---|---|---|
| Specs da Etapa 2 | `npx vitest run spec/ts/knowledge/` | **67 passed** (5 arquivos; 40 novos: 13 normalize + 27 search) |
| Typecheck | `npx tsc --noEmit` | **clean** |
| Build | `npm run build` | `dist/knowledge/{normalize,search}.{js,d.ts}` + maps gerados |
| Script de validação | `npx tsx scripts/validate-etapa2.ts` | OK — 9 fixtures, 0 falhas, exit 0 |
| Baseline TS | `npm test` | **245 passed** (31 arquivos) |
| Baseline Ruby | `bundle exec rspec` | **328 examples, 0 failures** (nenhum arquivo Ruby/Python alterado) |

### 13.5 Casos cobertos pelo script de validação

- `#1` itens: `bandana`, canais `description`/`effect`, sem vazamento de magia.
- `#2` poderes: 18 resultados, todos `type: "poder"`, `Bola de Fogo` excluída.
- `#3` magias: 0 resultados, explicitamente rotulado como base vazia.
- `#4` perícia `intimidacao` p. 126 com canal `index`.
- `#5` valores numéricos ≥ 2 em efeitos (com nota de que a classificação por
  alvo é Etapa 4).
- `#6` primeiro resultado de `"Adaga"` é `armas/adaga` p. 152; `getEntity`
  confirma; match de descrição inferior documentado.
- `#7` `divindades/allihanna` p. 103 com canal `index`.
- `#9` `"intimidacao"` e `"Intimidação"` produzem a mesma lista/ordem.
- `#10` `xyzzy123` → `[]` e `getEntity` → `null`.

### 13.6 O que fica para as Etapas 3+

- **Etapa 3 — `searchRules` e API dedicada do índice remissivo.** A Etapa 2
  usa o índice só como canal de descoberta; ainda não há busca de regras
  retornando termos/páginas associados como contrato próprio.
- **Etapa 4 — `searchEffects`.** A fixture #5 só foi aproximada
  lexicalmente; classificação `structured`/`text_match`/`unclassified`,
  operação (`bonus`/`penalty`) e `minValue`/`maxValue` são Etapa 4.
- **`score` e `evidence`.** Continuam reservados; nenhum valor é simulado.
- **Etapa 5 — MCP.** `searchKnowledge`/`getEntity` já são funções puras
  reutilizáveis pelos handlers, mas o servidor MCP não existe.
- **Etapa 7 — embeddings/LLM.** Fora do MVP; a busca é 100% lexical.
- **Cobertura de #3 depende de dados.** Se magias passarem a mencionar
  Intimidação, `validate-etapa2.ts` já reporta a contagem; nenhuma mudança de
  código é necessária.

---
## 14. Estado da Etapa 3 — busca de regras e índice remissivo

> **Implementada em 2026-10-28; gate humano fechado em 2026-10-28.** Os itens do
> SPEC §11/Etapa 3 estão entregues e verdes. `scripts/validate-etapa3.ts` foi
> executado pelo maintainer (39 checks ✓, 0 ✗, exit 0) e os specs da etapa
> foram verificados verdes (`npx vitest run spec/ts/knowledge/` → 102 passed,
> sendo 67 da Etapa 2 intactas). A Etapa está marcada como ✓ no
> `SPEC-tormenta20-knowledge-ai.md`.

### 14.1 O que foi entregue

| Arquivo | Papel |
|---|---|
| `src/ts/knowledge/rules.ts` | `searchRules` sobre `regras`, `pericias` e `tabelas` + índice remissivo; `RuleMatchKind`, `RuleIndexTerm`, `RuleSearchResult`, `RuleSearchOptions`, `RuleSearchResponse` |
| `src/ts/knowledge/validation.ts` | `DEFAULT_LIMIT`, `MAX_LIMIT`, `validateQuery(query, fnName)`, `resolveLimit` — extraídos de `search.ts` sem mudança de comportamento |
| `src/ts/knowledge/text.ts` | `CHANNEL_ORDER`, `STRUCTURED_KEYS`, `EFFECT_KEYS`, `collectText`, `collectKeys`, `textsFor`, `ModelTexts` — extraídos de `search.ts` sem mudança de comportamento |
| `src/ts/knowledge/search.ts` | Passa a importar `validation.ts`/`text.ts`; continua exportando `DEFAULT_LIMIT`/`MAX_LIMIT` do mesmo caminho |
| `src/ts/knowledge/index.ts` | Reexporta `searchRules` e os tipos novos (`RuleEntityType` incluído) |
| `src/ts/index.ts` | Nenhuma alteração necessária: `export * as Knowledge` já expõe `Knowledge.searchRules` |
| `spec/ts/knowledge/rules.test.ts` | **35 specs** — validação, conteúdo, ranking de 7 tiers, acentos, índice, filtros, multi-página (fallback), determinismo, injeção, dedupe e invariantes do contrato |
| `scripts/validate-etapa3.ts` | Validação end-to-end contra o DB real; 9 blocos de fixtures + CLI `search`/`occurrences`/`get` |

Nenhum tipo da Etapa 2 mudou de assinatura. `SearchResponse.total` continua
opcional; `RuleSearchResponse.total` é obrigatório (ver decisão 12).

### 14.2 Contrato público implementado

```ts
export type RuleMatchKind = "content" | "index";
export type RuleEntityType = Extract<EntityType, "regra" | "tabela" | "pericia">;

export interface RuleIndexTerm extends SourceReference {
  term: string;
  page: number;
  table?: string;
  recordId?: string;
  entityType?: EntityType;
}

export interface RuleSearchResult extends SearchResult {
  type: RuleEntityType;
  matchKind: RuleMatchKind;
  indexTerms: RuleIndexTerm[];
}

export interface RuleSearchOptions {
  query: string;
  types?: RuleEntityType[];
  limit?: number;
  bookIds?: string[];
  includeIndex?: boolean;
}

export interface RuleSearchResponse {
  query: string;
  results: RuleSearchResult[];
  total: number;
  indexOccurrences: RuleIndexTerm[];
  indexOccurrencesTruncated: boolean;
}

export function searchRules(options: RuleSearchOptions): RuleSearchResponse;
```

### 14.3 Decisões registradas

1. **Sem `pages` no resultado.** A lista de páginas soltas era lossy (perdia o
   livro em entidades multi-livro, ex.: `espinhosa` em Ameaças p401 + EJA
   p171) e redundante com `sources`. A atribuição de livro fica em
   `sources[]` (`bookId`, `page`, `formatted`) e em `indexTerms[]`. Não foi
   substituída por `Array<{bookId, page}>`: `sources` já cobre esse caso.
2. **`matchKind` vale `"content" | "index"`, não `"text"`.** "text" seria
   incorreto: o tier 0 é match de ID e o tier 5 casa chaves de `data`, `rows`
   e `headers` de tabela. Invariante documentado e testado:
   `matchKind === "index"` ⇔ `matchedBy` é exatamente `["index"]`.
3. **`RuleIndexTerm` estende `SourceReference`.** Herda `bookId`, `bookName`,
   `bookAbbreviation`, `formatted`; `page` é estreitado para obrigatório e
   `formatted` é preenchido (`"T20 - EJA, p. 152"`) — é o que um consumidor de
   citação precisa. `bookName`/`bookAbbreviation` são sempre populados a partir
   de `Livro.find(entry.livroId)` (`livro_id` é NOT NULL/FK para `livros`); o
   teste fixa isso.
4. **`entityType` nos termos de índice.** Quando a entrada é associada,
   `entityType = entityTypeFor(tabela)`, permitindo
   `getEntity({ id: recordId, type: entityType })` sem o consumidor conhecer
   nomes de tabela. `table` e `recordId` continuam expostos.
5. **`pericias` está no escopo; `condicoes` não.** A fixture #4 do SPEC §9
   ("onde a regra de Intimidação é explicada?") e a query de vitrine do §7
   ("como funciona intimidar") não são respondíveis só com `regras`+`tabelas`.
   `searchRules` cobre `regras`, `pericias` e `tabelas`; `condicoes` fica para
   a Etapa 4 (`searchEffects`). `types?: Array<"regra" | "tabela" | "pericia">`
   filtra como `SearchOptions.types`.
6. **Ranking de 7 tiers, idêntico ao `searchKnowledge`.** `0` ID exato
   (inclui query slugificada), `1` nome normalizado inteiro, `2` nome como
   substring, `3` estruturado, `4` descrição, `5` `data`/`headers`/`rows`
   (canal `effect`), `6` índice-only. Empates: ordem canônica das tabelas
   (`regras`, `pericias`, `tabelas`) e depois `id` com comparação crua — nunca
   `localeCompare`.
7. **Canais reutilizados, não reinventados.** `name`/`description`/`effect`/
   `structured`/`index` e a ordem `matchedBy` vêm de `text.ts` +
   `CHANNEL_ORDER`, os mesmos usados por `searchKnowledge`. `data`, `headers`
   e `rows` caem em `effect` porque já estão em `EFFECT_KEYS`.
8. **`indexOccurrences` é superset.** Contém **toda** entrada de índice que
   casa a query, incluindo órfãs (`table`/`recordId` ausentes) e entradas de
   entidades excluídas por `types`, `bookIds` ou `limit`. Por isso
   `results[].indexTerms ⊆ indexOccurrences`, e o response expõe
   `indexOccurrencesTruncated` para sinalizar quando o teto de 50 cortou.
   Ordem determinística do corte: `(bookId, page, term, table, recordId)`.
9. **`indexTerms` é o subconjunto que casa a query.** Não é o índice completo da
   entidade: entrada cujo `termo` não casa a query não entra. Teste fixa o caso
   em que a entidade casou pelo texto mas seu termo de índice não casou
   (`critico` para a query `"dano"` → `indexTerms: []`).
10. **Índice é descoberta, não confirmação (SPEC §6.3).** Entidade index-only
    (quando existir) vem com `matchKind: "index"`, sem `evidence` — citar o
    índice como prova fabricaria confirmação semântica.
11. **`evidence` com grafia original.** Até 5 trechos; o matcher compara sobre
    haystacks normalizados, mas o recorte é sempre feito na string **original**
    (janelas de palavras), nunca no texto normalizado. Formato de citação do
    índice: `"<bookAbbreviation>, p. <page> — <termo>"`. Quando nenhum trecho
    pode ser isolado, `evidence` é omitido (nunca inventado).
12. **`includeIndex: false` desliga o canal por completo.** Sem entidades
    index-only (e fora do `total`), `indexTerms: []`, `indexOccurrences: []`,
    `indexOccurrencesTruncated: false`.
13. **`bookIds` filtra resultados, `indexTerms` e `indexOccurrences`.** Os três
    são filtrados por `bookId`; `sources` continua com todas as referências da
    entidade que passou no filtro.
14. **Paridade de erros com `searchKnowledge`.** `RangeError` para query
    vazia/só espaços (mensagem nomeia `searchRules`) e para `limit`
    negativo/não inteiro; `limit > 50` é capado silenciosamente; query só de
    pontuação normaliza para `""` e devolve tudo vazio sem lançar.
15. **`SearchResponse.total` intocado.** A divergência (`total` opcional na
    Etapa 2, obrigatório na Etapa 3) fica registrada como tarefa nomeada de
    alinhamento na **Etapa 6**; nenhuma assinatura da Etapa 2 foi alterada.
16. **Refactor sem mudança de comportamento.** `validation.ts` e `text.ts`
    foram extraídos mecanicamente; `search.ts` reexporta `DEFAULT_LIMIT`/
    `MAX_LIMIT` do mesmo caminho e as 67 specs da Etapa 2 continuam verdes,
    sem edição.
17. **Sem `score`, sem embeddings, sem rede.** A Etapa 3 é 100% lexical +
    índice; nenhuma dependência nova.

### 14.4 Validação

| Verificação | Comando | Resultado |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | **clean** |
| Specs de knowledge | `npx vitest run spec/ts/knowledge/` | **102 passed** (6 arquivos; 35 novas em `rules.test.ts`, 67 da Etapa 2 intactas) |
| Script de validação | `npx tsx scripts/validate-etapa3.ts` | **39 checks ✓, 0 ✗, exit 0** |
| Baseline TS | `npm test` | **280 passed** (32 arquivos) |
| Build | `npm run build` | **clean** (`dist/` gerado, gitignored) |

### 14.5 Cobertura do script de validação

- `#4` Intimidação: `pericia:intimidacao` p. 126, `matchKind: "content"`,
  canais `name,description,effect,structured,index`; a ocorrência órfã
  `"Intimidação (perícia)"` p. 120 aparece em `indexOccurrences` sem virar
  entidade.
- Regra real: `regra:critico` ("Acerto Crítico") p. 148, invariante
  `matchKind ⇔ matchedBy` verificada em todos os resultados.
- Tabela real: `tabela:jogatina_resultados` casada por `rows` (canal `effect`);
  `sources` vazio porque a tabela não tem linha no índice.
- Ocorrência de índice sem confirmação: `"acertos críticos"` p. 230 (órfã) —
  aparece em `indexOccurrences`, não fabrica entidade.
- Multi-página (fallback documentado): termo `"dano"` da regra `tipos_dano`
  em p. 143, 149, 229, 230 e 236; `sources` de `tipos_dano` segue apenas
  p. 236.
- Acentos/caixa: `"acerto critico"` e `"ACERTO CRÍTICO"` com mesmos ids/ordem
  e grafia original preservada.
- Filtros: `types` restringe entidades sem esvaziar `indexOccurrences`;
  `bookIds` filtra resultado, `indexTerms` e `indexOccurrences`.
- `xyzzy123` → `results: []`, `total: 0`, `indexOccurrences: []`.
- Injeção `"'; DROP TABLE regras; --"` → sem exceção, `[]`, `regras` com 27
  linhas depois.

### 14.6 Coberto vs. parcial (limitações de dados, não de contrato)

- **Coberto:** busca textual em `regras`/`pericias`/`tabelas`, ranking de 7
  tiers, fusão de termos de índice nas entidades associadas, ocorrências
  órfãs, `indexOccurrencesTruncated`, filtros de tipo/livro, evidência,
  determinismo, validação e injeção de SQL.
- **Parcial — `matchKind: "index"` não é alcançável nesta base.** Todos os
  termos associados em `regras`, `pericias` e `tabelas` são idênticos ao
  `name` do registro (verificado por SQL), então toda entidade indexada casa
  primeiro pelo próprio nome. O caminho existe, está documentado e coberto
  pelo teste de invariante; nenhum dado foi fabricado para forçá-lo.
- **Parcial — `sources.length > 1` não é alcançável para essas tabelas.**
  Nenhum registro de `regras`/`pericias`/`tabelas` tem mais de uma linha em
  `indice_remissivo`. A asserção multi-página usa o fallback previsto no
  briefing (termo da regra em várias páginas) e o formato de `sources` é
  testado com a entidade de uma página só.
- **Fixture #4 respondida por `pericias`.** O SPEC fala em "regra"; na base
  atual a explicação de Intimidação está em `pericias/intimidacao` p. 126, não
  em uma tabela `regras`.

### 14.7 O que fica para as Etapas 4+

- **Etapa 4 — `searchEffects` e `condicoes`.** Classificação
  `structured`/`text_match`/`unclassified`, operação `bonus`/`penalty`,
  `minValue`/`maxValue` e evidência de efeito por alvo. `condicoes` fica fora
  de `searchRules` de propósito.
- **Etapa 5 — MCP.** `searchRules` já é função pura reutilizável pelo handler
  `search_rules`, incluindo `indexOccurrences` e `indexOccurrencesTruncated`.
- **Etapa 6 — alinhamento de tipos e avaliação.** Tornar
  `SearchResponse.total` obrigatório (ou documentar a assimetria de vez),
  montar o conjunto versionado de perguntas e revisar a cobertura das
  fixtures.
- **Etapa 7 — embeddings/LLM.** Fora do MVP; nada aqui depende de rede.

---

## 15. Estado da Etapa 4 — busca de efeitos

> **Implementada em 2026-10-28; gate humano fechado em 2026-10-28.** Os itens do
> SPEC §11/Etapa 4 estão entregues e verdes na suíte TypeScript
> (`npx vitest run spec/ts/knowledge/` → **164 passed**, sendo 102 das
> Etapas 2–3 intactas) e no script de validação
> (`npx tsx scripts/validate-etapa4.ts` → **71 checks ✓, 0 ✗, exit 0**).
> A Etapa está marcada como ✓ no `SPEC-tormenta20-knowledge-ai.md`.
>
> **Revisão por emenda 3 (2026-10-28):** o portão de tipo corrigiu um bug real
> de "+N" falso (`set_carisma: 20`, `cura: 200`, `outro`/CD 10 eram lidos como
> modificadores). As contagens de fixture #5 **caíram** em relação à entrega
> inicial (que estava inflada por esses casos): hoje são **309** sem escopo e
> **83** no recorte de equipamento; specs 55→**62** e checks 60→**71**.
> Detalhes na decisão 15 e em 15.6.

### 15.1 O que foi entregue

| Arquivo | Papel |
|---|---|
| `src/ts/knowledge/effects.ts` | `searchEffects` (SPEC §5.4): caminhada dos payloads polimórficos, resolução de alvo, **portão de tipo do item de array** (modificador vs. total/CD/contagem), classificação `structured`/`text_match`/`unclassified`, polaridade (`bonus`/`penalty`/`neutral`), filtros e ordenação determinística |
| `src/ts/knowledge/index.ts` | Reexporta `searchEffects` + `EffectClassification`, `EffectOperation`, `EffectEvidence`, `EffectSearchResult`, `EffectSearchOptions`, `EffectSearchResponse` |
| `src/ts/index.ts` | Nenhuma alteração necessária: `export * as Knowledge` já expõe `Knowledge.searchEffects` |
| `spec/ts/knowledge/effects.test.ts` | **62 specs** — validação de entrada, extração estruturada, guardas de valor (dado/taxa/`en dash`), polaridade, resolução de alvo (incluindo near-miss), **portão de tipo (7 specs, incl. `set_carisma`/`cura`/`outro`/`amount_targets` e a regressão de `skill_improvement`)**, hedge, montagem do resultado, ordenação, filtros, determinismo, injeção de SQL |
| `scripts/validate-etapa4.ts` | Validação end-to-end contra o DB real (71 checks), com payload cru impresso ao lado de cada evidência; CLI `search`/`values`/`payload` |

Nenhum tipo das Etapas 1–3 mudou de assinatura. `SearchResult.evidence` passa a
ser preenchido (como já acontecia em `searchRules`); `SearchResult.score`
continua ausente.

### 15.2 Contrato público implementado

> Inalterado pela emenda 3: o portão de tipo muda **o que é preenchido**
> (`value` de itens não-modificadores), não a forma do contrato.

```ts
export type EffectClassification = "structured" | "text_match" | "unclassified";
export type EffectOperation = "bonus" | "penalty" | "neutral";

export interface EffectEvidence {
  text: string;            // grafia ORIGINAL, nunca normalizada
  value?: number;          // só quando extraído de um campo de dado
  operation?: EffectOperation;
  target?: string;         // slug resolvido, ex.: "intimidacao"
  classification: EffectClassification;
  source?: string;         // ex.: "itens.effects.bonus_intimidacao" (campo aditivo)
}

export interface EffectSearchResult extends SearchResult {
  effectEvidence: EffectEvidence[];
}

export interface EffectSearchOptions {
  target?: string;
  operation?: "bonus" | "penalty" | "any";
  entityTypes?: EntityType[];
  minValue?: number;
  maxValue?: number;
  limit?: number;
  bookIds?: string[];
}

export interface EffectSearchResponse {
  query: string;           // o `target` pedido, na grafia original; "" sem target
  results: EffectSearchResult[];
  total: number;           // depois dos filtros, ANTES do limit
}

export function searchEffects(options?: EffectSearchOptions): EffectSearchResponse;
```

### 15.3 Decisões registradas

1. **Envelope, não array (desvio deliberado do SPEC §5.4).** O SPEC devolve
   `EffectSearchResult[]`; devolvemos `{ query, results, total }` porque o
   handler MCP da Etapa 5 precisa enxergar truncamento (`total` vs
   `results.length`), exatamente como `searchKnowledge`/`searchRules`. O SPEC
   §5 autoriza ajustar a proposta às convenções do pacote. Todos os nomes do
   SPEC foram mantidos (`effectEvidence`, `classification`, `operation`,
   `target`, `value`, `text`); `source` é aditivo.
2. **`query` = o `target` pedido.** Sem `target`, `query: ""` — não inventamos
   uma string de consulta.
3. **Payload polimórfico, um único caminhador.** Cada coluna pode ser objeto,
   array, texto ou booleano (`poderes.effects`: 312 objeto / 317 array / 69
   texto; `armas.properties`: array misto). Todo payload é achatado em folhas
   `{ path, chave, valor, texto }` e cada folha é classificada sozinha. O
   `path` vira `source` (`melhorias.effects.intimidacao_bonus`,
   `magias.effects[0].amount`, `itens.effects.parceiro.patamares.iniciante.skill_bonus[1].value`).
4. **Chaves do MODELO, não do JSON.** `Encantamento.efeito` e
   `AcessorioMagico.efeito` continuam `efeito`; `Item`/`Melhoria` são `effects`.
   Ler o JSON por engano perderia 105 itens/53 encantamentos/48 acessórios.
5. **Escopo: 12 tabelas, 15 colunas.** `itens`, `melhorias`, `encantamentos`,
   `materiais_especiais`, `acessorios_magicos`, `magias` (`effects` +
   `enhancements`), `poderes`, `condicoes`, `armas`/`armaduras`/`escudos`
   (`properties`) e `racas` (`attribute_bonuses` + `skill_bonuses`).
   **Fora, com motivo:** `classes.abilities` é array plano de slugs e
   `classes.skills` é lista de escolhas — nenhum valor de modificador pode ser
   provado; `origens.benefits` é sempre `{skills:[...], powers:[...]}`, nomes
   sem valor; `pericias.uses` descreve *quando* a perícia é usada;
   `poderes.prerequisites` são requisitos, não modificadores; `pocoes`,
   `divindades`, `regras` e `tabelas` não têm payload de efeito.
   `racas.skill_bonuses` está vazio neste DB: o mapeamento existe e não
   produz nada (registrado, não removido).
6. **Vocabulário de alvo em runtime.** `Pericia.all()` fornece os 29 ids e
   nomes; nada é hardcoded. Comparações usam `normalizeKey` (sem acento,
   minúsculas, **preservando `_`**), porque `normalize()` transforma `_` em
   espaço e quebraria `todos_os_testes` e `bonus_de_<perícia>`. Aliases de
   atributo: `forca/destreza/constituicao/inteligencia/sabedoria/carisma`,
   `for/des/con/int/sab/car`, `pv`, `pm`, `def`, `todos_os_testes` (sem o typo
   `cos`).
7. **Alvo só por regra estrutural exata.** `bonus_<perícia>`,
   `penalidade_<perícia>`, `resistencia_<perícia>`, `aumento_<perícia>`,
   `bonus_de_<perícia>`, `<perícia>_bonus`, chave exatamente igual a
   perícia/alias (`skill_bonus.diplomacia`, `bonus_atributo.destreza`,
   `attribute_bonuses.sabedoria`) e, em elementos de array, os campos `skill`
   e `attribute` (tokens separados por vírgula/espaço). Sem fuzzy matching,
   sem correção de typo (`nobraza`, `resintencia` ficam sem alvo de propósito).
8. **Guarda de near-miss.** `bonus_cura_por_dado` **não** é a perícia Cura: o
   resto da chave não é exatamente um id de perícia. Fica `text_match` com o
   valor real (1), sem `target`. Mesmo raciocínio para
   `bonus_sobrevivencia_acampar` (`text_match`, valor 2 preservado),
   `isento_restricao_cavalgar_combate` e `furtividade_em_terreno`.
9. **Contexto de elemento de array.** `type`/`skill`/`attribute` de um
   elemento (`{"skill":"misticismo","value":2}`) valem para as folhas **que
   carregam modificador** (`value`, `amount`, `bonus`, chaves de modificador).
   Sem esse limite, `resistance_requirement: "vontade"` seria apresentado como
   "+2 Vontade", o que seria falso.
10. **O alvo é resolvido sem consulta (desvio do briefing).** O briefing dizia
   "sem `target` pedido, o alvo é indefinido para todo item". Resolvemos
   estruturalmente sempre e emitimos `target` quando há resolução, porque
   (a) o SPEC §5.4 define `structured` como "alvo e modificador podem ser
   demonstrados pelos campos de dados" — independe da consulta — e (b) a
   fixture #5 (`minValue: 2`, sem target) precisa mostrar alvo+valor para ser
   auditável. O `target` pedido filtra, não habilita a resolução.
11. **`operation` é polaridade (ajuda/prejudica), não a palavra da chave.**
   Regras ordenadas, primeira que casa: (1) `reducao_`/`evita_`/`ignore_`/
   `ignora_`/`imune`/`removes_`/`damage_reduction` → `bonus` (reduzir uma
   desvantagem é benefício); (2) `aumento_`/`aumenta` → `bonus`, **exceto** se
   o resto nomeia penalidade (`aumento_penalidade_armadura` → `penalty`);
   (3) `penalidade_`/`penalty` → `penalty`; (4) `bonus` (inclui `bonus_`,
   `_bonus`, `bônus` e a chave nua `bonus`) → `bonus`; (5) `type` do elemento
   de array (`penalty`/`attack_penalty` → `penalty`; `bonus`/`bônus`/`aumenta`
   → `bonus`; `dano`/`outro`/`controle`/`condiçao`/`truque`/`muda` →
   `neutral`); (6) sinal do valor (`<0` → `penalty`, `>0` → `bonus`);
   (7) omitido. **Pressuposto registrado:** neste DB `reducao_*` sempre reduz
   uma desvantagem; se aparecer um `reducao_*` que reduza um bônus, a regra
   precisa ser revisitada.
12. **Booleano nunca recebe operação.** `ignore_armor_movement_penalty: true`
   não é "bônus" nem "penalidade" — é uma bandeira. `operation` fica omitido.
13. **`neutral` é valor real.** Significa "modifica, mas nem ajuda nem
   prejudica" (`dano`, `outro`, `controle`, `truque`). Filtros
   `operation: "bonus"|"penalty"` descartam `neutral` **e** os itens sem
   operação: não podemos afirmar que são bônus.
14. **Extração de valor tem limites explícitos.** Vira número: valor JSON
   numérico, string que é inteiro com sinal (`"+10"`, `"-2"`, `"5"`) e — por
   emenda — string que **começa** com inteiro com sinal seguido de espaço/fim
   (`"-5 em testes de perícia"`). **Nunca** viram número: dados (`d1`–`d20`,
   inclusive dentro de `+2d8`, e `dado`/`dados`), taxas por unidade
   (`por nível`, `por uso`, `por rodada`), listas com vírgula (`"5,1"`,
   `"4,18,5"`, `"pv,pm"`), intervalos (`"+2-2"`), unidades (`"+3m"`) e
   booleanos. O `en dash` (`–2`, U+2013) das descrições também não é sinal
   aceito: essas frases ficam sem valor numérico (limitação de dado,
   registrada em 15.6).
15. **O `type` do item governa se o número é um modificador ou um total
    (emenda 3).** Em payload de **array** (magias e poderes), o `type` do
    elemento é a semântica do número: o mesmo inteiro pode significar coisas
    opostas. Três contra-exemplos reais do DB, todos já corrigidos:
    `magia.aparencia_perfeita` → `{"type":"set_carisma","attribute":"car",
    "value":"20"}` define Carisma **como** 20 (não é "+20 Carisma");
    `magia.segunda_chance` → `{"type":"cura","attribute":"pv","amount":"200"}`
    traz o **total** curado (não é "+200 PV"); `magia.area_escorregadia` →
    `{"type":"outro","attribute":"cd","skill":"acrobacia","amount":"10"}` traz
    a **CD** do efeito (não é um modificador concedido a Acrobacia).
    Regra: `MODIFIER_TYPES` libera a extração — magias
    `bônus`/`bonus`/`aumenta`/`penalidade`/`penalidade_cumulativa` (mais a
    grafia `penalidade_culmulativa`, que é a que o DB usa em `requiem`), poderes
    `*_improvement` (incluindo o typo `skill_improvment`), `PM_improvement`,
    `PV_improvement`, `CD_improvement`, `reduce_PM_cost` e `attack_penalty`;
    `NON_MODIFIER_TYPES` bloqueia (`outro`, `dano`, `cura`, `regenera`,
    `set_*`, `controle`, `condição`, `veja_texto`, `proteção`, `muda`,
    `resistência`, `amount_targets`, `extra_attack`, `learn_magic`,
    `switch_skill_attr`, …). Prefixo `acc_*` é acúmulo e conta como
    modificador (`acc_carisma: 4` → "+4"); `set_*` nunca conta. Item bloqueado
    **mantém** `text`, `source` e `target`, mas perde `value`, vira
    `unclassified` e recebe `operation: "neutral"` — polaridade não se aplica
    a um total. **O vocabulário de `type` é aberto** (62 grafias só em
    `magias.effects`, 100+ em `poderes`, mais compostos como
    `"aumenta|muda|outro"`, `"bonus,penalidade"` e typos): **tipo desconhecido
    não gera valor** — ver o custo em 15.6. Elementos **sem** `type`
    (`armas`/`armaduras.properties`, registros de `skill_bonuses`, payloads de
    objeto) não são portados: continuam guiados por chave, senão perderíamos
    modificadores reais como `armas.rede` (`penalidade_defesa: -2`).
16. **Hedge (emenda 2 §2).** `não`/`nao`, `sem`, `exceto`, `salvo`, `apenas`,
   `menos` e `uma vez` → `unclassified` **e valor zerado** (não afirmamos
   "+N" de uma regra negada). `enquanto`/`durante` **não** são hedge: são
   condição de duração e não invertem polaridade — a condição continua
   visível no `text`.
17. **Prosa é descoberta, não prova.** Frases de `description` que mencionam o
   alvo entram como `text_match` (ou `unclassified` se tiverem hedge), com
   `source: "<tabela>.description"`, **sem** `target` (nenhuma resolução
   estrutural aconteceu) e no máximo 3 frases por entidade.
18. **`structured` exige alvo exato + valor numérico.** Chave qualificada,
   menção textual ou prosa nunca promovem para `structured` — é a diferença
   entre "encontrado" e "inferido" do SPEC §1.5.
19. **Filtro de valor descarta itens sem número.** Com `minValue`/`maxValue`,
   item sem valor comprovado é removido (não afirmamos "+N" que não podemos
   provar); `minValue > maxValue` e limites não finitos lançam `RangeError`.
20. **Validação de entrada.** `target` presente e vazio/só espaços (ou não
   string) → `RangeError`; `operation` fora de `bonus|penalty|any` →
   `RangeError`; `limit` negativo/fracionário/`NaN`/`Infinity` → `RangeError`,
   `> 50` capado em silêncio (mesmo `resolveLimit` das Etapas 2–3). Alvo só
   de pontuação (`"!!!"`) não lança: devolve envelope vazio.
21. **Ordenação determinística.** (1) melhor classificação
   (`structured` > `text_match` > `unclassified`); (2) entidades com valor
   antes das sem valor; (3) **|valor| decrescente** (uma penalidade de −5 vem
   antes de −2; +5 antes de +2); (4) ordem canônica de tabela
   (`TABLE_TO_ENTITY_TYPE`); (5) `id` com comparação crua de string — nunca
   `localeCompare`.
22. **Sem `score`; com `evidence`.** `effectEvidence` carrega até 10 itens por
   resultado (classificação, depois `source` ascendente). `SearchResult.evidence`
   espelha até 5 `text` (mesmo teto de `searchRules`). `score` fica **sempre**
   ausente: é sinal interno e não deve ser lido como probabilidade no output
   do MCP (Etapa 5).
23. **`matchedBy` honesto.** `effect` quando há item `structured`/`text_match`;
   `description` quando há evidência de prosa; `name`/`structured`/`index`
   quando o alvo também casa esses canais via `textsFor()` + índice remissivo.
   Se **toda** a evidência for `unclassified`, `matchedBy` fica `[]` — nenhum
   canal é fabricado (ex.: `melhoria:atroz`, `bonus_dano: 2` sem alvo).
24. **Sem `target`, só folhas com modificador.** Uma consulta sem alvo não
   devolve todas as folhas do JSON: exige valor numérico ou chave de
   modificador, e há uma **deny-list de números contábeis** (`pagina`,
   `pagina_criatura`, `price`, `cost`/`custo`, `weight`, `roll_min/max`,
   `circle`, `level`, `movement`, `target.amount`, `id`) para que uma página
   120 nunca seja lida como "+120". O `parent` da folha também é checado
   (`movement[0].value` é rejeitado).
25. **Filtros de tipo e livro.** `entityTypes` mapeia tabela → `EntityType`
   (não existe tipo fora das 12 tabelas de efeito). `bookIds` exige ao menos
   uma `source` no livro pedido e **não** poda `sources` — paridade com as
   Etapas 2–3.
26. **SQL 100% parametrizado.** O módulo lê entidades pela camada de modelos
   (`all()`/`toH()`/`bookReferences()`) e o índice por `IndiceRemissivo.all()`;
   o `target` nunca entra em SQL. Teste de injeção
   (`"'; DROP TABLE itens; --"`) → sem exceção, `[]`, `itens` com 165 linhas.

### 15.4 Validação

| Verificação | Comando | Resultado |
|---|---|---|
| Typecheck | `npx tsc --noEmit` | **clean** |
| Specs de knowledge | `npx vitest run spec/ts/knowledge/` | **164 passed** (7 arquivos; 62 em `effects.test.ts` — 55 da entrega inicial + 7 do portão de tipo da emenda 3 — e 102 das Etapas 2–3 intactas) |
| Script de validação | `npx tsx scripts/validate-etapa4.ts` | **71 checks ✓, 0 ✗, exit 0** |
| Baseline TS | `npm test` | **342 passed** (33 arquivos) |
| Build | `npm run build` | **clean** (`dist/knowledge/effects.{js,d.ts}` gerados, `dist/` gitignored) |
| Ruby | — | **não executado** por não haver nenhuma alteração Ruby/Python (`git status` só lista arquivos TS + docs) |

> Revisão por emenda 3 (portão de tipo): as specs e o script foram
> reexecutados depois da correção; os números acima já são os pós-correção.

### 15.5 Cobertura do script de validação

- **Fixture #5 (SPEC §9) sem escopo**: `searchEffects({ minValue: 2, limit: 50 })`
  → **309 entidades** (contagem pós-portão de tipo; a anterior estava inflada
  por totais de magia lidos como "+N"), com quebra por tipo impressa
  (`poder`, `acessorio_magico`, `magia`, `item`, `melhoria`, `armadura`,
  `material_especial`, `raca`) e a nota de que a resposta crua mistura bônus
  de magia/poder com bônus raciais e de equipamento (totais de magia já não
  entram — portão de tipo).
- **Fixture #5 recorte de equipamento** (`item`, `melhoria`, `encantamento`,
  `acessorio_magico`) → **83 entidades** (pós-portão); cada uma
  com evidência e valor. Âncoras verificadas contra o DB: `item:luneta`
  (`bonus_percepcao` 5), `melhoria:banhado_a_ouro` (`bonus_diplomacia` 2),
  `acessorio_magico:amuleto_da_robustez` (`bonus_atributo.constituicao` 2),
  `melhoria:macabra` (`intimidacao_bonus` 2).
- **Fixture #1**: `searchEffects({ target: "Intimidação" })` → **21 entidades**
  começando por `melhoria:macabra`, `melhoria:macabro`,
  `material_especial:osso_de_megalokk`, `armadura:armadura_de_ossos`,
  `item:bandana` (p. 165, `matchedBy=description,effect`); sem acento devolve
  os mesmos ids na mesma ordem.
- **structured × text_match × unclassified**, cada um com o payload cru
  impresso: `poderes.luz_sagrada` (objeto aninhado),
  `itens.barraca` (chave qualificada), `encantamentos.acrobatico`
  (`"+5 em Acrobacia"` em prosa → `text_match`, nunca `structured`),
  `melhorias.atroz` (`bonus_dano: 2` sem alvo → `unclassified`,
  `matchedBy: []`), `condicoes.apavorado` (prosa `-5 em testes de perícia` →
  `text_match`, valor −5).
- **Portão de tipo (emenda 3), com payload cru**: `aparencia_perfeita`
  (`set_carisma` 20 → sem valor, `acc_carisma` 4 → `structured`),
  `segunda_chance` (`cura` 200 → nenhuma evidência com valor) e
  `area_escorregadia` (`outro`/CD 10 → sem valor); nenhuma evidência dos três
  recortes afirma `+20`/`+200`/`+10`. Regressão verificada no mesmo bloco:
  `poderes.vitalidade` (`skill_improvement`, `value: 2`) continua
  `structured` com alvo `fortitude`.
- **Near-miss**: `itens.ramo_verdejante` (`bonus_cura_por_dado: 1`) →
  `text_match` com valor, **sem** `target`, e nenhum item do recorte tem
  `target: "cura"` estruturado.
- **Guarda de valores**: `"1d6 perfuração"` e `"+1 por nível"` sem número;
  varredura ampla de 32 trechos com dado e de todas as taxas `por nível/uso/
  rodada` sem nenhum valor.
- **Hedge**: descrição de `itens.farrapos_de_ermitao` ("não parece muito
  civilizada…") → `unclassified` sem valor, enquanto o campo estruturado
  `penalidade_diplomacia: -2` da mesma entidade continua `structured`.
- **Operação**: `any=8`, `bonus=4`, `penalty=3`; `reducao_penalidade_armadura`
  → `bonus`, `aumento_penalidade_armadura` → `penalty`, bandeiras booleanas
  sem operação.
- **Filtros**: `minValue=2 maxValue=3` em melhorias, `RangeError` de faixa,
  `entityTypes=["item"]`, `bookIds` excluindo o item T20 em Ameaças e
  preservando `sources`, `limit` fracionário e `limit=999` capado em 50.
- **Invariantes**: ≤10 itens de `effectEvidence`, ordem
  classificação→`source` (e `|valor|` entre resultados), `evidence` ≤5 e
  sempre subconjunto dos textos, `score` ausente, nenhum valor vindo de
  `description`, envelope vazio para `xyzzy123`.
- **Determinismo** (duas consultas idênticas, duas chamadas por vez) e
  **injeção de SQL** (`itens` com 165 linhas depois).

### 15.6 Coberto vs. parcial (limitações de dados, não de contrato)

- **Coberto:** as 12 tabelas de efeito, as três classificações, a polaridade
  com as sete regras ordenadas, resolução de alvo por regra estrutural
  (com near-miss e chaves qualificadas), contexto de elemento de array,
  portão de tipo do elemento de array (modificador vs. total/CD/contagem),
  extração de valor com guardas de dado/taxa/lista, hedge, filtros
  `target`/`operation`/`minValue`/`maxValue`/`entityTypes`/`bookIds`/`limit`,
  ordenação por magnitude, `evidence` + `effectEvidence`, determinismo e
  injeção de SQL.
- **Corrigido na emenda 3 — "+N" falso de totais de magia.** A entrega inicial
  lia `amount: 200` (`type: "cura"`) como "+200 PV" e `set_carisma: 20` como
  "+20 Carisma"; a contagem de `minValue: 2` estava inflada por esses casos.
  Com o portão de tipo ela passou a **309** sem escopo e **83** no recorte de
  equipamento — as entidades que saíram eram exatamente as que afirmavam um
  total como modificador.
- **Parcial — fixture #5 sem escopo continua pouco acionável.** 309 entidades,
  com bônus de magia (`+20 Furtividade`, `+10 Diplomacia`) e bônus raciais no
  topo porque a ordenação é por |valor|. O recorte de equipamento (83) é a
  resposta útil; a versão sem escopo é reportada com quebra por tipo em vez de
  escondida.
- **Parcial — vocabulário de `type` é aberto: tipos desconhecidos perdem o
  número.** O portão só libera `MODIFIER_TYPES`/`acc_*`; qualquer outra grafia
  fica sem valor (decisão 15). Custo medido no DB: `poderes.finta_aprimorada`
  (`maneuver_skill_test`, `value: 2` em Enganação) e `poderes.saque_rapido`
  (`expertise_improvement`, `value: 2` em Iniciativa) são provavelmente
  modificadores reais e hoje aparecem como `unclassified` sem número. Também
  caem grafias compostas (`magias` usam `"aumenta|muda|outro"`,
  `"bonus,penalidade"`, `"bonus_temporario"`, `"dano_de_essencia"`) e os
  `*_improvment`/`attr_improvment` de `poderes`. Preferimos perder o número a
  inventar um: basta acrescentar a grafia ao vocabulário quando ela for
  revisada.
- **Parcial — elementos de array sem `type` não são portados.** Objetos de
  `armas.properties`/`armaduras.properties` e registros de `skill_bonuses` não
  têm `type`; portá-los (regra literal de "type ausente ⇒ não-modificador")
  apagaria modificadores reais como `armas.rede` (`penalidade_defesa: -2`) e
  `armaduras.armadura_de_ossos` (`intimidacao_bonus: 1`). Ficam guiados por
  chave, como os payloads de objeto.
- **Parcial — `en dash` em prosa.** Descrições usam `–2` (U+2013), que não é
  sinal aceito: `condicoes.description` fica sem valor, embora
  `condicoes.effects[0]` (`"-2 em testes de perícia"`) traga `value: -2`. Não
  normalizamos o traço para não inventar equivalência.
- **Parcial — `bonus_defesa`/`defesa` não resolvem para `def`.** O alias de
  atributo é `def`, mas as chaves do dado são `bonus_defesa` (`item`) e
  `defesa` (`materiais_especiais`), então esses itens ficam `unclassified`
  com valor (aparecem em `minValue`, não em `target: "def"`). Não foi
  adicionado alias `defesa` para não reabrir a regra de alvo exato.
- **Parcial — `racas.skill_bonuses` vazio.** A coluna existe no escopo e não
  produz nada neste DB (verificado: 0 linhas não vazias).
- **Parcial — 69 `poderes.effects` em texto puro** são `"ver_texto"`: a
  folha existe, não gera evidência nem número.
- **Parcial — canal `index` raramente dispara** em `searchEffects`: os termos
  do índice remissivo são nomes de entidade, não nomes de perícia. O canal
  existe (reuso de `textsFor`/índice) e é testado pela via de
  `searchKnowledge`; aqui ele praticamente não acrescenta.
- **Parcial — `matchedBy: []` é possível.** Quando toda a evidência é
  `unclassified`, o resultado volta com `matchedBy` vazio em vez de um canal
  fabricado (decisão 23).
- **Fora:** `classes.abilities`, `origens.benefits`, `pericias.uses` e
  `poderes.prerequisites` (motivos na decisão 5); `criaturas`/`npc` seguem
  placeholders (Etapa 0.5 cancelada).

### 15.7 O que fica para as Etapas 5+

- **Etapa 5 — MCP.** `searchEffects` já é função pura: o handler
  `search_effects` pode devolver `total`, `results[].effectEvidence` e
  `results[].evidence` sem recalcular nada. `score` ausente é intencional.
- **Etapa 6 — avaliação e alinhamento.** Montar o conjunto versionado de
  perguntas (incluindo #5 nas duas escalas), decidir se a ordenação por
  |valor| deve ser por classificação+alvo em vez de magnitude bruta, revisitar
  o pressuposto de que todo `reducao_*` reduz desvantagem e **revisar o
  vocabulário de `type`** do portão (candidatos medidos:
  `maneuver_skill_test`, `expertise_improvement`, `damage_bonus`,
  `PV_recovery`, `move_improvement` e as grafias compostas de `magias`).
- **Etapa 7 — embeddings/LLM.** Fora do MVP; esta etapa é 100% dados + texto,
  sem rede e sem dependência nova.

## 16. Estado da Etapa 5 — servidor MCP

> **Implementada em 2026-10-28; gate humano fechado em 2026-10-28.** Os itens do
> SPEC §11/Etapa 5 estão entregues: SDK instalado como peer opcional, entry
> point executável e documentado, as quatro ferramentas expostas, o protocolo
> stdio testado (schema, saída JSON, erros, pureza do stdout) e exemplos de
> configuração de cliente. Verde em `npx vitest run spec/ts/mcp/` →
> **47 passed** e `npx tsx scripts/validate-etapa5.ts` → **76 checks ✓, 0 ✗,
> exit 0**. A Etapa está marcada como ✓ no
> `SPEC-tormenta20-knowledge-ai.md`.
>
> **Troca de SDK registrada em 2026-10-28 (decisão 1):** a entrega inicial usou
> `@modelcontextprotocol/sdk` (linha v1, legada); a versão final usa a linha
> atual, `@modelcontextprotocol/server` + `@modelcontextprotocol/client` (v2).
> Isso mudou a API de transporte (`serveStdio`), o formato do `inputSchema`
> (JSON Schema completo via `fromJsonSchema`, sem zod no nosso código), o piso
> de Node (20+) e a contagem de dependências do peer (17 → 2).

### 16.1 O que foi entregue

| Arquivo | Papel |
|---|---|
| `src/ts/mcp/tools/index.ts` | **Contrato puro, sem SDK**: `TOOL_NAMES`, `TOOL_DEFINITIONS` (nome, título, descrição PT-BR, JSON Schema), `callTool(name, args)` — o despachante que a Etapa 6 vai usar no conjunto de avaliação |
| `src/ts/mcp/tools/search-knowledge.ts` | `search_knowledge`: valida args → `searchKnowledge` → envelope |
| `src/ts/mcp/tools/get-entity.ts` | `get_entity`: valida args → `getEntity` → entidade completa / `found: false` |
| `src/ts/mcp/tools/search-effects.ts` | `search_effects`: valida args → `searchEffects` → envelope com `effectEvidence` |
| `src/ts/mcp/tools/search-rules.ts` | `search_rules`: valida args → `searchRules` → envelope com `matchKind` + `indexOccurrences` |
| `src/ts/mcp/format.ts` | Formatação compacto/verbose, caps e flags de truncamento, notas PT-BR, envelope de erro |
| `src/ts/mcp/validate.ts` | Validação de argumentos (PT-BR), lista canônica dos 19 `EntityType`, `InvalidInputError` |
| `src/ts/mcp/server.ts` | **Único arquivo que importa o SDK**: `createMcpServer()` registra as 4 tools com `fromJsonSchema` e anotações somente-leitura |
| `src/ts/mcp/index.ts` | Barrel do subpath `tormenta20/mcp` (fábrica + contrato + tipos) |
| `src/ts/mcp/cli.ts` | Binário `tormenta20-mcp`: shebang, `--db`/`--help`/`--version`, validação do banco, `serveStdio`, SIGINT/SIGTERM, log de startup em stderr |
| `spec/ts/mcp/mcp-server.test.ts` | **47 specs**: catálogo/schemas, 4 chamadas reais, compacto × verbose, equivalência de acentos, falhas, injeção, envelope dourado, stdio real (processo filho + `StdioClientTransport`), `--db` e modo do banco |
| `scripts/validate-etapa5.ts` | Validação end-to-end contra o DB real (**76 checks**), com payload e evidência crua impressos; CLI `tools`/`call`/`search`/`entity`/`effects`/`rules`/`stdio`/`db` |
| `tsconfig.check.json` | Typecheck de `spec/ts/mcp/**` e `scripts/validate-etapa5.ts` (o `tsconfig.json` só cobre `src/ts/**`) |
| `docs/mcp.md`, `docs/examples/mcp-client-config.json` | Documentação e config pronta de cliente |
| `package.json` | `bin`, `exports["./mcp"]`, `exports["./mcp/tools"]`, peer opcional, `engines: node >= 20`, `postbuild` que dá `+x` no binário |
| `.github/workflows/main.yml` | Passo `npx tsc --noEmit -p tsconfig.check.json` no job `test-ts` |
| `.github/workflows/deploy-docs.yml` | `docs/*.md` e `docs/examples/**` no filtro de `paths` |
| `README.md` | Seção "Servidor MCP" apontando para `docs/mcp.md`; pré-requisito Node 20+ |

Nenhum arquivo de `src/ts/knowledge/**` mudou. As 164 specs das Etapas 2–4
continuam passando sem edição.

### 16.2 Contrato das ferramentas (nomes congelados)

| Ferramenta | Entrada (JSON Schema publicada) | Núcleo |
|---|---|---|
| `search_knowledge` | `query` (obrigatório, ≥1) · `types?` enum(19) · `limit?` int ≥0 (default 10) · `bookIds?` string[] · `includeIndex?` bool (default true) · `verbose?` bool (default false) | `Knowledge.searchKnowledge` |
| `get_entity` | `id` (obrigatório, ≥1) · `type?` enum(19) — **sem `verbose`** | `Knowledge.getEntity` |
| `search_effects` | `target?` · `operation?` `bonus\|penalty\|any` · `entityTypes?` enum(19) · `minValue?` number · `maxValue?` number · `limit?` · `bookIds?` · `verbose?` | `Knowledge.searchEffects` |
| `search_rules` | `query` (obrigatório) · `types?` enum(3: `regra\|tabela\|pericia`) · `limit?` · `bookIds?` · `includeIndex?` · `verbose?` | `Knowledge.searchRules` |

Todos com `additionalProperties: false`, `annotations { readOnlyHint: true,
destructiveHint: false, idempotentHint: true, openWorldHint: false }` e
descrição em PT-BR que carrega a interpretação (o que é `matchKind: "index"`,
o que cada `classification` significa, que vazio é dado, que `found: false` é
ausência).

**Envelope compacto** (as 3 buscas): `{ query, total, returned, results,
note? }`; `search_rules` acrescenta `indexOccurrences` e
`indexOccurrencesTruncated`. **Resultado**: `id, type, name, description?,
sources, sourcesTruncated?, matchedBy, evidence?` (+ `matchKind`/`indexTerms`/
`indexTermsTruncated?` nas regras; + `effectEvidence`/`effectEvidenceTruncated?`
nos efeitos). **`get_entity`**: `{ found: true, entity }` ou
`{ found: false, note }`.

### 16.3 Decisões registradas

1. **SDK v2 (`@modelcontextprotocol/server` 2.4.0), peer OPCIONAL.** A linha v1
   (`@modelcontextprotocol/sdk`) foi descartada: 17 dependências de runtime
   (express 5, hono, jose, ajv, cors…), spec ≤ 2025-11-25 e manutenção. A v2
   traz **2** dependências (`zod` + `@modelcontextprotocol/core`), a spec
   2026-07-28 e é a linha corrente. **Custo:** o peer deixou de ser trivial de
   instalar (é um passo explícito) e o piso de Node subiu de 18 para 20 — Node 18
   está EOL desde abril/2025, então o custo real é baixo. `@modelcontextprotocol/client`
   é **só** devDependency: quem consome o pacote não precisa de cliente MCP.
2. **A camada de tools não importa o SDK.** `tools/*.ts` e `format.ts` declaram
   localmente `ToolResult` e não tocam em `@modelcontextprotocol/*`. Ganho: o
   contrato é testável e reutilizável **sem o peer instalado** (verificado:
   movendo `node_modules/@modelcontextprotocol` de lado, `tormenta20`,
   `tormenta20/mcp/tools` e `callTool` continuam funcionando), o conjunto de
   avaliação da Etapa 6 roda fixture → tool → payload sem transporte, e um host
   pode embutir o contrato sem MCP. `exports["./mcp/tools"]` existe exatamente
   para isso.
3. **O barrel principal (`src/ts/index.ts`) NÃO importa o código MCP.** Se
   importasse, todo consumidor da biblioteca de dados passaria a precisar do SDK
   (peer opcional) só para ler `Magia.arcanas()`. O MCP é alcançável apenas por
   `tormenta20/mcp` e pelo binário. Verificado por grep em `dist/`: nenhum
   `@modelcontextprotocol` no grafo de `dist/index.js`.
4. **`fromJsonSchema` com JSON Schema escrito à mão, sem zod no nosso código.**
   O schema publicado é exatamente o que escrevemos (controle total do contrato
   com a IA) e a camada MCP não ganha dependência direta de zod. Sem
   `outputSchema`: o `structuredContent` não é validado em resultados `isError`,
   então o JSON vai no bloco `text`.
5. **`serveStdio(factory)` no lugar de `new StdioServerTransport()` +
   `connect()`.** É a entrada stdio da v2 (dono único do stdout, escolha de era
   por conexão, `close()` no handle). A ligação manual com transport subsiste só
   para os testes in-process (`InMemoryTransport`), que exercitam o handshake
   legado — suficiente, e é o mesmo caminho que um cliente real percorre.
6. **Compacto por padrão; `verbose` é opt-in.** Uma sessão de suporte faz
   dezenas de buscas e lê uma entidade: pagar 3–4 KB de descrição por resultado em
   toda busca é desperdício de contexto. O default corta descrição (200),
   `sources` (3), `effectEvidence` (5) e índice (10); `verbose: true` abre tudo.
7. **`get_entity` é sempre completo, sem `verbose`.** É o passo "pague o detalhe
   só na entidade que importa": truncar ali derrotaria o próprio motivo de a
   ferramenta existir.
8. **Cortes nunca são silenciosos.** `sourcesTruncated`,
   `effectEvidenceTruncated`, `indexTermsTruncated` e `indexOccurrencesTruncated`
   aparecem quando o cap corta algo — mesma razão do
   `indexOccurrencesTruncated` da Etapa 4: silêncio é uma mentira sobre
   completude, e a IA diria "são todas as fontes".
9. **Campos que a IA não pode perder, preservados verbatim:** `id`, `type`,
   `name`, `matchedBy`, `sources`, `total`, `returned`, `matchKind`,
   `effectEvidence[].{classification,value,operation,target,text}`, `evidence`,
   `indexOccurrencesTruncated`. `total` separado de `returned` impede "são todos
   esses" quando são 309 e o limite era 10; `classification` separando
   `structured` de `text_match` impede transformar "+2 comprovado em
   `itens.effects.bonus_intimidacao`" em "+2 talvez".
10. **`score` nunca sai.** Não é só omitir quando ausente: o payload é montado
    campo a campo (nunca por spread do resultado da lib), então um `score`
    futuro na biblioteca não vaza para o contrato. Teste varre o JSON inteiro
    atrás da chave.
11. **Vazio é dado, não erro.** `total: 0` + `note` PT-BR. Uma IA que recebe
    erro tende a tentar outra coisa ou a inventar; uma que recebe "a base não
    registra isso" para de inventar. Mesma lógica para `found: false`.
12. **Erro é `isError: true` com corpo JSON `{ error, message, hint }`.** Códigos
    `INVALID_INPUT`, `UNKNOWN_TOOL`, `INTERNAL_ERROR`. Nunca stack trace no
    texto destinado ao modelo: o detalhe vai para stderr. O JSON (em vez de texto
    solto) dá ao host algo parseável e ao modelo uma dica acionável.
13. **Validação em duas camadas.** O JSON Schema publicado recusa o óbvio
    (query vazia, tipo fora do enum, `limit` negativo) — mensagem do validador do
    SDK, em inglês, sem stack. A validação semântica é nossa e em PT-BR (tipo
    desconhecido, `minValue > maxValue`, `limit` fracionário, listas vazias),
    rodando também no `callTool` puro, que não tem schema por perto. Custo
    registrado: algumas mensagens de schema vêm em inglês.
14. **Nenhuma lógica de negócio no handler.** Cada tool chama **uma** função
    `Knowledge.*` e formata. Não há SQL, ranking, deduplicação nem filtro
    duplicado. É o que mantém "o mesmo núcleo" (SPEC §13) verdadeiro e permite
    REST/in-process depois sem reimplementar nada.
15. **Filtros só por `EntityType` e id de livro.** `criatura` e `npc` são
    recusados com mensagem clara (não existem na base). Nenhum argumento aceita
    nome de tabela, SQL ou caminho de arquivo; `additionalProperties: false` no
    schema e um `asArgumentRecord` que ignora chaves desconhecidas.
16. **Caminho do banco só pelo servidor.** `--db <path>` (ou
    `TORMENTA20_DB_MODE=path` + `TORMENTA20_DB_PATH`) validado **antes** da
    primeira consulta: existe, é arquivo regular, é legível e começa com
    `SQLite format 3\0`. Erro → stderr + `exit 1`, nunca stack trace. Depois
    disso, `TORMENTA20_DB_MODE=path` **e** `TORMENTA20_DB_PATH` são aplicados
    juntos (só a variável de caminho não basta: `database.ts` resolve o padrão
    relativo à raiz do pacote) e a biblioteca é importada dinamicamente depois.
17. **Modo gravável é recusado.** `TORMENTA20_DB_MODE=create_on_build` abria o
    banco para escrita; o servidor é somente leitura por definição e sai com
    erro em vez de abrir um handle gravável (amendment 4 §6). Na Etapa B da
    revisão de integrações o modo foi removido da biblioteca (gem e npm): ele
    agora é erro em qualquer lugar, e a conexão da biblioteca é sempre
    somente leitura.
18. **Valores de ambiente vazios são tratados como ausentes.** Hosts costumam
    repassar o bloco `env` inteiro com strings vazias; sem isso,
    `TORMENTA20_DB_MODE=""` viraria um modo inválido (`database.mode` usa
    checagem de nulo). Bug encontrado na validação e corrigido no CLI.
19. **stdout é protocolo, exclusivamente.** Todo log vai para stderr, inclusive
    o relatório de startup. Teste com processo filho real afirma, linha a linha,
    que cada linha de stdout é JSON-RPC 2.0, que não há `[tormenta20-mcp]` nem
    banner ali, e que stderr pode conter logs.
20. **Log de startup (stderr, uma linha) + aviso de banco velho.** Versão do
    pacote, modo e caminho resolvido do banco; e um aviso quando o arquivo do
    banco é mais antigo que o `package.json` do pacote. O banco é artefato
    gerado e um host MCP mantém o processo vivo — dado velho continua servindo
    até o cliente reiniciar, então isso precisa ser divulgável, não silencioso.
    Não há hot-swap.
21. **Envelope dourado.** Um teste afirma o **conjunto exato de chaves** do
    envelope e de um resultado (nas quatro ferramentas). Qualquer campo
    novo/renomeado quebra o teste e força uma decisão explícita — mudar o output
    em silêncio quebraria todo prompt já construído em cima dele.
22. **Binário com shebang e `+x`.** `tsc` preserva o shebang; o bit de execução
    vem de um `postbuild` (`node -e chmodSync(...)`, portátil) porque `tsc` não
    mexe em modo de arquivo. Verificado: `dist/mcp/cli.js` → `-rwxr-xr-x`,
    primeira linha `#!/usr/bin/env node`.
23. **Peer ausente falha com instrução, não com stack.** O import do
    `@modelcontextprotocol/server/stdio` é dinâmico e cercado: se o pacote não
    existir, o CLI imprime "instale `@modelcontextprotocol/server`" e sai 1.
24. **`engines: node >= 20`.** Exigência da v2; CI usa Node 22 no `test-ts`.
    O README foi ajustado (antes dizia 18).

### 16.4 Validação

| Verificação | Comando | Resultado |
|---|---|---|
| Typecheck (biblioteca) | `npx tsc --noEmit` | **clean** |
| Typecheck (specs MCP + script) | `npx tsc --noEmit -p tsconfig.check.json` | **clean** |
| Specs do MCP | `npx vitest run spec/ts/mcp/` | **47 passed** (1 arquivo) |
| Specs de knowledge intactas | `npx vitest run spec/ts/knowledge/` | **164 passed** (7 arquivos, sem edição) |
| Baseline TS | `npm test` | **389 passed** (34 arquivos; 342 antes da Etapa) |
| Script de validação | `npx tsx scripts/validate-etapa5.ts` | **76 checks ✓, 0 ✗, exit 0** |
| Build | `npm run build` | **clean**; `dist/mcp/cli.js` com shebang e `-rwxr-xr-x` |
| Binário compilado | `printf '…initialize…tools/list…' \| ./dist/mcp/cli.js` | responde `tools/list` (4 tools) e `tools/call`; stdout puro, exit 0 |
| Sem o peer instalado | `node dist/mcp/cli.js` com `node_modules/@modelcontextprotocol` movido | **exit 1** + mensagem de instalação em stderr; stdout vazio. `import("tormenta20")` e `callTool` continuam funcionando |
| Ruby/Python | — | **não executado** por não haver alteração Ruby/Python (`git status` lista só TS, docs, workflows e `package.json`) |

### 16.5 Cobertura do script de validação

- **Catálogo**: as 4 ferramentas na ordem canônica, JSON Schema de objeto com
  `additionalProperties: false`, `required` correto por ferramenta, enum de 19
  `EntityType` (sem `criatura`/`npc`), enum de 3 em `search_rules`, enum de
  `operation`, ausência de `verbose` em `get_entity`, anotações somente-leitura.
  O schema de `search_effects` é impresso como o cliente o vê.
- **`search_knowledge`**: `query: "intimidacao"` → **total 36**, 5 exibidos,
  primeiro `pericia:intimidacao` em T20 - EJA p. 126; todo resultado com
  `id/type/name/matchedBy/sources`, descrição ≤200, ≤3 fontes com
  `bookId`+`page`+`formatted`, nenhum `score`.
- **Compacto × verbose**: `adaga` compacto corta em 200 caracteres e o verbose
  devolve a descrição inteira (idêntica a `Knowledge.getEntity`) com `bookName` e
  `bookAbbreviation`; em `search_effects({ target: "dano" })` o compacto mostra
  ≤5 evidências com `effectEvidenceTruncated: true` exatamente nos resultados
  cortados, e o verbose ≤10.
- **`get_entity`**: `adaga` → `found: true`, T20 - EJA p. 152, descrição não
  truncada, `matchedBy: []`; `xyzzy123` → `found: false` com nota PT-BR e **sem**
  `isError`.
- **`search_effects`**: `target: "Intimidação"` → **21 entidades**, primeiro
  `melhoria:macabra` (`structured`, `value 2`, `operation bonus`,
  `target intimidacao`, `source melhorias.effects.intimidacao_bonus`);
  `minValue: 2` → todo item devolvido tem `value ≥ 2` (itens sem valor não são
  apresentados); toda evidência tem `classification` e `source` na forma
  `tabela.coluna.caminho`.
- **`search_rules`**: `intimidacao` → 2 resultados com `matchKind: "content"` e
  índice p. 126; resultado `index`-only não carrega `evidence`;
  `indexOccurrences ≤ 10` com flag no compacto; `condicao` → **10 no compacto
  (truncado=true) × 14 no verbose**, provando que o corte é anunciado.
- **Semântica de falha**: vazio (`xyzzy-inexistente`) → `total 0` + nota, sem
  erro; injeção `'; DROP TABLE itens; --` → sem exceção, `total 0` e a base
  íntegra depois; 7 entradas inválidas (query vazia, `limit -1`, tipo
  `criatura`, id vazio, `minValue > maxValue`, `operation "talvez"`, tipo `arma`
  em regras) → `INVALID_INPUT` com mensagem PT-BR e **sem** stack trace; tool
  desconhecida → `UNKNOWN_TOOL`.
- **Mesmo núcleo**: as 4 ferramentas comparadas com `Knowledge.*` (ids, ordem,
  `matchKind`, `total`, descrição de `adaga`); acentos/caixa não mudam ids nem
  ordem.
- **stdio real**: processo filho (`node --import tsx src/ts/mcp/cli.ts`),
  4 mensagens, **3 linhas de stdout todas JSON-RPC**, nenhum `[tormenta20-mcp]`
  em stdout, relatório de startup com modo e caminho no stderr, `tools/list` com
  4 tools, `tools/call` devolvendo `adaga`, **exit 0** ao fechar o stdin.
- **`--db` e modo**: banco real serve e sai 0 com o caminho no stderr;
  caminho inexistente → exit 1 + "banco de dados não encontrado" + sem stack +
  stdout vazio; arquivo não-SQLite → recusado pelos magic bytes;
  `create_on_build` → recusado como gravável; `path` sem `TORMENTA20_DB_PATH` →
  recusado.

### 16.6 Coberto vs. parcial

- **Coberto:** as 4 ferramentas com contrato congelado; envelope compacto e
  verbose com caps e flags; `get_entity` sempre completo; semântica de falha
  (vazio/ausente = dado, inválido = erro `isError` sem stack); stdio por
  processo real com pureza de stdout; `--db` validado; recusa do modo gravável;
  log de startup e aviso de banco antigo; ausência do SDK no barrel principal e
  na camada de tools; reuso por `tormenta20/mcp` e `tormenta20/mcp/tools`.
- **Parcial — mensagens do validador de schema vêm do SDK, em inglês.** A
  fronteira é explícita: `minLength`/`enum`/`minimum` violados são recusados
  antes do handler, com texto do validador ("Input validation error: …"); a
  validação semântica é PT-BR. Nenhuma das duas vaza stack trace.
- **Parcial — `get_entity` devolve o contrato de `SearchResult`.** Colunas
  mecânicas cruas (dano, preço, espaços, alcance) não estão nesse contrato; a
  descrição as traz em texto quando o livro traz. Expor o payload estruturado
  exigiria uma função nova em `Knowledge` (que esta Etapa não podia tocar).
- **Parcial — `source` da evidência é o caminho interno do dado**
  (`itens.effects.bonus_intimidacao`). É ótimo para auditoria e para a IA
  justificar a afirmação, mas acopla o output ao formato do JSON de origem; se o
  seeder renomear uma coluna, o caminho muda.
- **Fora:** `criatura`/`npc` (Etapa 0.5 cancelada); transporte HTTP (Etapa 7);
  interpretação de linguagem natural (Etapa 7); escrita no banco (não existe por
  decisão de produto).

### 16.7 O que fica para as Etapas 6–7

- **Etapa 6 — avaliação e release.** Usar `tormenta20/mcp/tools` +
  `callTool` para o conjunto versionado de perguntas (§12, fixtures 1–10) sem
  transporte MCP; congelar os envelopes dourados como baseline; revisar o
  vocabulário de `type` do portão da Etapa 4; **alargar o typecheck de CI para o
  resto de `spec/**` e `scripts/**`** — nesta Etapa o `tsconfig.check.json` só
  cobre `spec/ts/mcp/**` e `scripts/validate-etapa5.ts` (escopo deliberado; as
  outras specs e scripts continuam fora do `tsc --noEmit`); revisar tamanho do
  pacote e processo de publicação (o `bin` agora é parte da entrega).
- **Etapa 7 — REST/LLM.** O mesmo `callTool` é o ponto de delegação natural para
  um REST fino: o contrato de entrada/saída já está congelado e não depende de
  MCP.

---

## 17. Estado da Etapa 6 — qualidade, avaliação e release

> **Implementada em 2026-10-28; aguardando validação humana.** Os itens do
> SPEC §11/Etapa 6 estão entregues: conjunto versionado de perguntas e
> resultados esperados, avaliação de precisão/recall, revisão de documentação,
> compatibilidade, tamanho da dependência e processo de publicação, e
> changelog. A Etapa **não** foi marcada como ✓ no
> `SPEC-tormenta20-knowledge-ai.md`: só o maintainer fecha esse gate.
>
> **Achado de release que mudou o escopo:** a revisão de publicação descobriu
> que **os dois seeders divergiam** — o artefato npm (construído pelo seeder TS)
> era mais pobre que o do gem (seeder Ruby). Isso é um defeito de dados
> publicado, não de documentação, e consumiu a maior parte desta etapa.

### 17.1 O que foi entregue

| Arquivo | Papel |
|---|---|
| `eval/cases/knowledge-eval.json` | Conjunto versionado (v2) com 22 casos de referência, derivados das fixtures do SPEC §9 e das superfícies públicas |
| `eval/README.md` | Como rodar, como revisar, como adicionar caso; definição das métricas e das lacunas conhecidas |
| `scripts/eval-knowledge.ts` | Runner + relatório (precisão/recall por caso e agregado; `--json`, `--case`, `--only-pending`, `--only-reviewed`, `--verbose`) |
| `spec/ts/eval/knowledge-eval.test.ts` | Gate de regressão em CI: 30 testes, um `it()` por caso |
| `scripts/check-seeder-parity.ts` | Constrói os dois bancos e compara **todas** linhas de todas as tabelas |
| `spec/ts/seeder_parity.test.ts` | 28 testes unitários dos contratos de mapeamento (sem construir banco) |
| `spec/ts/poder_ids.test.ts` | Ids de poder únicos e referências entre poderes resolvendo (allow-list fechada) |
| `spec/ts/seeder_reseed.test.ts` | Re-seed remove linhas obsoletas (paridade com o `FileUtils.rm_f` do Ruby) |
| `spec/ts/public_api.test.ts`, `spec/ts/seeder_journal_mode.test.ts` | `seed` fora da API pública; artefato em rollback-journal |
| `src/ts/seeder.ts` | Mappers alinhados ao seeder Ruby (referência) |
| `bin/build_db` | Ganhou `TORMENTA20_DB_PATH` (override do caminho de saída); comportamento padrão intacto |
| `.github/workflows/main.yml` | Job `seeder-parity`; passo de typecheck de `spec/`+`scripts/` |
| `tsconfig.check.json` | Passa a cobrir `src/ts/**`, `spec/ts/**` e `scripts/**` |
| `src/ts/knowledge/effects.ts` | Alvos de atributo simétricos; chaves de contabilidade nunca viram valor |
| `README.md`, `docs/nav.js`, `docs/mcp.md`, `docs/examples/` | Contagens reais, navegação, invocação `npx` correta, ESM-only e Node 20+ |
| `docs/ts/*.md`, `docs/ruby/*.md` | 10 referências por modelo novas (5 modelos × 2 linguagens) |
| `CHANGELOG.md`, `docs/release.md` | Histórico, limitações, política de versão e checklist de release |

### 17.2 O conjunto de avaliação

- **22 casos**, `version: 2`, todos derivados do **contrato que um agente usa**
  (`callTool` do servidor MCP — não atalhos internos). Um caso prova a paridade
  entre a resposta da tool e `Knowledge.*` direto.
- Cada caso declara `mustInclude` / `mustExclude` / `minCount` / `fields`
  (caminhos como `sources[0].page`), além de `exhaustive` e `reviewed`.
- **Precisão só onde é provável:** com `exhaustive: true` (conjunto esperado
  fechado), a precisão sai como número. Sem ele, `precision: null` e o runner
  lista os **extras** para revisão humana — uma lista não-exaustiva não
  sustenta um número de precisão, e medir assim seria teatro.
- **Todo caso nasce `reviewed: false`.** O runner informa quantos estão
  pendentes (hoje: 22 de 22) e o `eval/README.md` diz que só depois do aval do
  maintainer o caso vira gate de release. Um golden set não revisado é uma
  tautologia.
- Cobertura: as fixtures #1, #2, #3, #4, #5, #6, #7, #9 e #10 do SPEC §9; as 4
  tools; entidade multi-livro (`espinhosa` — Ameaças p401 + T20 EJA p171);
  as distinções epistêmicas (`matchKind`, `classification`); o portão de valor
  da Etapa 4 (total e valor absoluto **não** viram modificador); semântica de
  ausência e de erro; equivalência de acento/caixa; e a paridade tool ×
  biblioteca. A #8 é um gap de contrato (requisitos não estão no contrato
  público) e as #11–#14 estão fora de escopo — as duas coisas estão
  documentadas, não disfarçadas de caso.

### 17.3 Decisões registradas

1. **O defeito de paridade dos seeders foi corrigido antes do release.** O
   artefato npm era construído por um seeder que lia chaves inexistentes no
   JSON (`category` em vez de `categoria`, `penalidade` em vez de
   `penalidade_armadura`) e produzia 3.668 linhas com conteúdo divergente do
   banco do gem: itens sem categoria, armaduras sem penalidade, magias sem
   campos de efeito, melhorias com `applicable_to` vazio, raças com `devotos`
   `[]` em vez de `null`. **O seeder Ruby é a referência** (é o que o CI
   `test-ruby` constrói e o que o gem publica) e o JSON é a verdade; quando os
   dois divergiam, o TS lia a chave errada. Corrigido item a item: 0 divergências
   em 21 tabelas.
2. **A paridade virou gate permanente, não correção pontual.**
   `scripts/check-seeder-parity.ts` constrói os dois bancos e compara todas as
   linhas; `null`, `[]`, `0` e `""` são valores **distintos** (não há
   normalização que esconda diferença). Job novo no CI.
3. **Ordem de inserção e ordem de diretório importam.** 33 ids de `poderes` são
   duplicados e a linha vencedora depende da ordem de leitura do diretório — o
   seeder TS passou a usar a mesma ordem do Ruby (`opendirSync`, sem
   ordenação) para que os dois concordem. Limitação registrada em 17.6.
4. **Números em colunas TEXT são gravados sem o `.0` do better-sqlite3.** O
   driver Ruby grava `Integer` (`"1"`); o better-sqlite3 gravava `REAL`
   (`"1.0"`). A diferença era invisível no SQL e real no arquivo.
5. **O conjunto de avaliação só vira gate de release com aval humano**
   (`reviewed: true`). O runner reporta o balanço de pendentes.
6. **Precisão só em casos exaustivos** (ver 17.2); nos demais, extras para
   revisão.
7. **O banco publicado sai em modo rollback-journal.** O artefato em WAL não
   abria em diretório somente-leitura (`attempt to write a readonly
   database`); o caminho do gem já era rollback. Agora os dois coincidem, com
   spec que prova `journal_mode = delete` e a ausência de `-wal`/`-shm`.
8. **`seed` saiu da exportação pública.** Ele resolve `src/json/**` e
   `db/schema.sql`, que não são publicados — era inútil (e quebrado) para o
   consumidor. `database.schemaPath` agora falha com mensagem explícita.
9. **`SearchResponse.total` passou a ser obrigatório**, alinhando com
   `RuleSearchResponse.total` e `EffectSearchResponse.total`. A assimetria
   existia desde a Etapa 2 e estava registrada como pendência da Etapa 6; nada
   publicado dependia dela.
10. **O typecheck passou a cobrir `spec/` e `scripts/`.** O `tsconfig.json`
    inclui só `src/ts/**`, então o CI nunca checou tipos fora do código de
    produção — e foi exatamente ali que apareceram 4 erros de tipo
    pré-existentes (corrigidos, sem `any` e sem afrouxar a config).
11. **Alvos de atributo passaram a ser grupos de equivalência.** O dado grava
    atributo em duas formas (nome completo `carisma`, abreviatura `car`) e a
    comparação era estrita: `target: "Carisma"` não encontrava nada. Agora
    `"Carisma" == "car"`, por token exato — `"intel"` não casa
    `"inteligencia"`. O `target` reportado continua sendo a grafia **do dado**.
12. **Preço, custo e duração nunca são modificadores.** `custo_adaptacao: 200`
    (preço) e `duracao_rodadas: 3` (duração) saíram como valor; o texto cru
    continua na evidência, sem o número. A auditoria do dado confirmou que
    nenhum `duracao_*` é modificador real — não havia bônus por duração para
    perder. A fixture #5 caiu 309 → 307 → **302** entidades com `minValue: 2`:
    cada queda era uma alegação falsa que saía.
13. **O changelog documenta o que existe, inclusive o que falta.** As versões
    entre `0.1.0` e `1.0.1` (7 no npm, 24 no gem) nunca tiveram changelog; em
    vez de inventar entradas, o registro diz isso explicitamente e recomeça
    limpo.
14. **O release precisa ser nomeado em semver.** O CI usa o **nome** do GitHub
    Release, não a tag; a convenção de tags do repositório
    (`v20261020-071700`) **não é publicável** (o npm aborta; o gem viraria
    `20261020.pre.071700`). O procedimento está em `docs/release.md`.
15. **A revisão de publicação mediu o pacote de verdade:** tarball 0,59 MiB,
    descompactado 2,30 MiB (151 arquivos), banco 1,91 MiB; instalação do
    consumidor ~12,9 MiB sem o MCP e ~26,8 MiB com o peer opcional.
16. **Os ids de poder passaram a ser únicos por poder** (decisão do
    maintainer). 33 ids eram usados por 2–14 arquivos diferentes — o mesmo
    nome de poder em classes/raças distintas — e o banco, que guarda uma
    linha por id, perdia o conteúdo de todos menos um: **51 poderes sumiram**
    e 4 deles citavam páginas que pertenciam a outro poder de mesmo nome
    (ex.: `mordida` do trog com a página do gnoll). O esquema adotado é
    `<id>_<classe>` / `<id>_<raca>` (`devoto_clerigo`, `mordida_trog`,
    `aumento_de_atributo_arcanista`), com `poderes_gerais/` e
    `habilidades_unicas_de_origem/` mantendo o id cru quando há colisão. Isso
    **quebra compatibilidade** (`Poder.find("devoto")` deixa de achar) e por
    isso o próximo release é **2.0.0**. Efeito colateral positivo: a ordem
    de inserção deixou de depender da ordem de leitura do disco (agora é
    ordenada por id nos dois seeders) e 51 poderes voltaram — 18 deles com
    modificador numérico comprovado. Um spec novo
    (`spec/ts/poder_ids.test.ts`) impede a regressão.

### 17.4 Validação

| Verificação | Comando | Resultado |
|---|---|---|
| Typecheck (produção) | `npx tsc --noEmit` | **clean** |
| Typecheck (specs + scripts) | `npx tsc --noEmit -p tsconfig.check.json` | **clean** |
| Paridade dos seeders | `npx tsx scripts/check-seeder-parity.ts` | **0 divergente(s)** em 3.719 linhas / 21 tabelas, exit 0 |
| Conjunto de avaliação | `npx tsx scripts/eval-knowledge.ts` | **22/22 ok**, recall 1.000, precisão 1.000 (4 casos exaustivos), exit 0 |
| Gate do conjunto | `npx vitest run spec/ts/eval/` | **30 passed** |
| Specs de conhecimento | `npx vitest run spec/ts/knowledge/` | **174 passed** |
| Specs de MCP | `npx vitest run spec/ts/mcp/` | **47 passed** |
| Specs de ids de poder | `npx vitest run spec/ts/poder_ids.test.ts` | ids únicos + referências resolvem (allow-list fechada) |
| Suíte TS completa | `npm test` | **479 passed** (40 arquivos) |
| Suíte Ruby | `bundle exec rake` | **328 examples, 0 failures**; rubocop 71 arquivos, sem offenses |
| Build | `npm run build` | **clean** (`dist/mcp/cli.js` com shebang e 0755) |
| Modo do banco | `sqlite3 db/tormenta20.sqlite3 "PRAGMA journal_mode;"` | **delete** (sem `-wal`/`-shm`) |

### 17.5 Métricas do conjunto de avaliação

- 22 casos, **22 ok**, recall médio **1.000**, precisão média **1.000** sobre os
  4 casos exaustivos (`get_entity` de `adaga`, de `allihanna`, multi-fonte de
  `espinhosa` e o portão de valor de `cura: 200`).
- 0 casos revisados / 22 pendentes — o conjunto ainda **não** é gate de release.
- Distribuição da fixture #5 (`minValue: 2`, 302 entidades): `poder` 137,
  `raca` 36, `item` 27, `material_especial` 24, `acessorio_magico` 22, `magia`
  16, `melhoria` 14, `encantamento` 14, `arma` 9, `armadura` 2, `condicao` 1.
  A resposta crua é dominada por bônus raciais e de poder — para "equipamento",
  o recorte é `[item, melhoria, encantamento, acessorio_magico]`.

### 17.6 Coberto vs. parcial (limitações reais, não de contrato)

- **A numeração de páginas do livro básico é o número do PDF**, 6 acima do
  folio impresso (`adaga` sai como p. 152; o impresso é 146). O `AGENTS.md`
  descreve isso como "convert on touch" e nunca foi convertido. Os PDFs de
  origem estão em `books/`, então a conversão é verificável — mas toca ~1.000
  arquivos JSON e é tarefa própria, revisada.
- **`classes.spellcasting` é vazio nas 14 linhas** — o JSON de `classes` não tem
  a chave. `conjuradores()` devolve zero por **falta de dato**, não por bug.
- **`matchKind: "index"` é inalcançável** com os dados atuais: nenhuma das 43
  entradas de índice ligadas a `regras`/`pericias`/`tabelas` tem termo diferente
  do nome do registro. O caso alcançável é a ocorrência órfã (44% do índice).
- **`sources.length > 1` é inalcançável** para `regras`/`pericias`/`tabelas`.
- **33 ids de `poderes` eram duplicados** (o mesmo id em poderes de
  classes/racas diferentes) — **corrigido** na Etapa 6: os ids passaram a ser
  únicos por poder (`devoto_clerigo`/`devoto_druida`, `mordida_gnoll`/
  `mordida_trog`), os 51 poderes perdidos voltaram e a ordem de inserção
  deixou de depender da ordem de disco. Restam **5 entradas de índice**
  apontando para o id antigo (as que não dá para resolver sem o PDF) e as
  **3 colisões** de `(livro_id, termo, pagina)` listadas abaixo.
- **A chave única do índice remissivo é `(livro_id, termo, pagina)`** — dois
  poderes com o mesmo nome **e** a mesma página não cabem, e um perde a
  entrada (fica sem `bookReference()`). Depois de os ids ficarem únicos por
  poder, restam exatamente **3** colisões desse tipo na base atual:
  `Ambidestria` @ EJA p.143, `Devoto` @ EJA p.133 e `Valentão` @ EJA p.140.
  As duas primeiras provavelmente desaparecem quando as páginas herdadas dos
  JSONs irmãos forem corrigidas (o índice do livro tem `Ambidestria` em 131 e
  143, e `Devoto` em 130 e 133 — páginas que nenhum JSON reivindica).
  `Valentão` parece genuína: as duas habilidades de classe estão na mesma
  página. As saídas possíveis, em ordem de custo: manter a perda de uma
  entrada (3 poderes de 702 sem citação), qualificar o termo no índice
  ("Valentão (Guerreiro)", ao custo de desviar do termo impresso no livro), ou
  mudar a chave do schema para incluir `registro_id` — o reparo correto, mas
  é mudança de schema nos dois seeders, nos modelos e na camada de
  conhecimento.
- **O `page` do JSON bate com o índice remissivo em todas as entidades**
  (1.121 entidades comparadas, 0 divergências). O que existe são **33 ids de
  poder duplicados** — o mesmo id em poderes de classes/racas diferentes
  (`aumento_de_atributo` em 14 classes, `devocao` em 4 raças, `devoto` em
  clérigo e druida, `mordida` em gnoll e trog). Como o banco guarda **uma
  linha por id**, o conteúdo de um dos arquivos é perdido, e em 4 casos a
  citação fica contaminada: a linha sobrevivente cita páginas que pertencem a
  outro poder de mesmo id (`devoto` → 130 e 133; `ambidestria` → 131 e 143;
  `empunhadura_poderosa` → 79, 131 e 162; `mordida` → 115 em Ameaças e 141 na
  EJA). No `mordida`, por exemplo, a linha que sobreviveu é a do **trog**
  (arma natural 1d6, p. 141) e a do **gnoll** (p. 115, sem efeitos) foi
  perdida — mas a citação aponta para as duas páginas.
- **`poderes.costs` e `escudos.especial`/`ataque` são descartados pelo
  seeder Ruby** (e portanto agora também pelo TS). Decisão de produto/dado.
- ~~**O gem não publica `exe/**`**~~ — o CLI `exe/tormenta20` foi removido
  (Etapa B da revisão de integrações); o gem não tem executável.
- **O pacote é ESM-only** (`require("tormenta20")` lança
  `ERR_PACKAGE_PATH_NOT_EXPORTED`) e exige **Node 20+**.
- **Base desatualizada em host de longa duração:** um cliente MCP que mantém o
  processo vivo continua servindo a base antiga até reiniciar. O servidor avisa
  no log de startup — é divulgação, não hot-swap.

### 17.7 O que fica para a Etapa 7 / pós-release

- **Etapa 7 — REST/LLM.** O `callTool` é o ponto de delegação natural: um
  shell HTTP fino sobre o mesmo contrato, sem duplicar lógica.
- **Pós-release, priorizado:** (1) converter a numeração de páginas do livro
  básico para o folio impresso (verificável contra `books/`); (2) decidir os
  33 ids duplicados de `poderes` de forma determinística e independente da
  ordem de disco; (3) revisar `poderes.costs` e `escudos.especial`/`ataque`;
  (4) resolver o gap de `classes.spellcasting` a partir do PDF, se valer a
  pena.
- **Para o próximo incremento:** a avaliação da Etapa 6 dá a base para medir a
  qualidade de um agente sobre a base: as fixtures do SPEC §9 são o golden set,
  e o `callTool` puro é o ponto de chamada sem cliente MCP.

---

### 17.8 Fechamento da Etapa 6 (2026-12-26)

O maintainer fechou a Etapa 6 depois de revisar o conjunto ampliado (§21) e
marcar os 33 casos como `reviewed: true`. No fechamento: 33/33 casos passam,
recall médio 1.000, precisão 1.000 nos 12 exaustivos, `npm test` com 998
testes e `bundle exec rspec` com 506 exemplos, todos verdes. A dívida técnica
de §21.4 segue aberta e não bloqueia o release 2.0.0.

## 18. Estado da Etapa 7 — REST e a medição do gap semântico

> **Implementada em 2026-10-29; aguardando validação do maintainer.** A Etapa 7
> do SPEC ("REST, embeddings e LLM — somente mediante necessidade") foi
> escopada pela evidência, não por palpite: o SPEC §6.5 só permite índice
> vetorial **depois** de demonstrar que a busca lexical falha em perguntas
> semânticas. A medição foi feita e **o gate não se satisfaz** — o gargalo
> não é semântico. Detalhes abaixo.

### 18.1 O que foi entregue

| Arquivo | Papel |
|---|---|
| `src/ts/rest/server.ts` | Servidor HTTP (`node:http`, **sem dependência nova**) que delega ao `callTool()` |
| `src/ts/rest/cli.ts` | Bin `tormenta20-rest` (`--port`, `--host`, `--db`), log só em stderr |
| `src/ts/rest/index.ts` | Barrel `tormenta20/rest` |
| `spec/ts/rest/rest-server.test.ts` | 25 specs com processo real, incluindo **paridade deep-equal** entre o payload HTTP e o do `callTool` nas 4 tools |
| `docs/rest.md` | Rotas, semântica de status, relação REST↔MCP, limitações |

**REST e MCP são o mesmo contrato com dois transportes.** Toda rota delega a
`callTool()` (camada sem SDK) e devolve o payload verbatim; o teste de
aceitação é `payload HTTP ≡ payload do callTool`. O REST **não** importa o
SDK do MCP: `tormenta20/rest` funciona sem o peer opcional instalado.

### 18.2 Decisões registradas

17. **REST entrou; embeddings não.** O SPEC §8 descreve o REST como "quando
    houver necessidade de consumo remoto" — o caso do maintainer (IA de
    suporte em outro processo/máquina/linguagem). Embeddings ficaram de fora
    porque a medição (18.4) mostrou que **não são o gargalo**.
18. **O REST não ganhou dependência.** `node:http` nativo; o pacote segue com
    **uma** dep de runtime (`better-sqlite3`).
19. **Sem LLM no repositório.** A IA vive no cliente; o SPEC proíbe LLM dentro
    do servidor, e `callTool` é o ponto de chamada sem MCP nem HTTP.
20. **Status HTTP semântico de SearchResult.** Vazio → **200** com `total: 0`;
    entidade ausente → **200** com `found: false`; entrada inválida → **400**
    com `{error, message, hint}`; rota/método → 404/405; corpo > 1 MiB → 413.

### 18.3 Validação

| Verificação | Comando | Resultado |
|---|---|---|
| Typecheck | `npx tsc --noEmit` e `-p tsconfig.check.json` | **clean** |
| Specs do REST | `npx vitest run spec/ts/rest/` | **25 passed** (paridade deep-equal nas 4 tools) |
| Specs de MCP | `npx vitest run spec/ts/mcp/` | **47 passed** |
| Specs de conhecimento | `npx vitest run spec/ts/knowledge/` | **174 passed** |
| Suíte TS completa | `npm test` | **504 passed** (41 arquivos) |
| Smoke do bin construído | `node dist/rest/cli.js --port 0` | `/health` 200, `/v1/entities/arma/adaga` 200, stdout limpo |

### 18.4 A medição: onde a busca lexical falha

15 perguntas em linguagem natural (sem o nome da entidade), cada uma rodada
pelas 3 tools como um host MCP faria.

| cenário | resultado |
|---|---|
| pergunta literal | **1/15** hits (0/14 se excluirmos a que é só um termo) |
| com reescrita guiada (palavra-chave + tool certa, como um LLM faria) | **13/15** |
| resposta **extraível do payload** retornado | **7/15** plenas, 3 parciais, 5 impossíveis |

**Causa raiz 1 — não há tokenização.** O motor compara a frase inteira
normalizada como substring. `"bola de fogo"` → 7 hits; `"o que é bola de fogo"`
→ 0; `"intimidação"` → 37; `"como funciona intimidar"` → **0** — que é o
exemplo do próprio SPEC §9. Qualquer palavra conversacional quebra a busca.
Em 45 chamadas, **41 voltaram vazias**.

**Causa raiz 2 — o payload descarta dado que o banco tem.** `shapeBase`
devolve só `id, type, name, description, sources, matchedBy`; ficam de fora
`Poder.classId`, `Classe.progression`, `Raca.vision`, `Regra.data`,
`Classe.hit_points` — que existem no DB. Por isso, mesmo com retrieval
perfeito, 6 das 15 perguntas continuam sem resposta.

**Veredito sobre embeddings — o gate do SPEC §6.5 NÃO se satisfaz.** Dos 14
misses, **11–13 são falha de tokenização/roteamento/contrato**, não
semântica. Um embedding sobre o mesmo dado não recuperaria as respostas de
`progression`, `hit_points`, `vision` (não são texto), nem inventaria a
regra de penalidade de armadura (que não existe na base). Onde o embedding
poderia ajudar, a alternativa determinística (sinônimo + tokenização) é mais
barata e auditável. **Adicionar embeddings agora seria otimizar o gargalo
errado** — a decisão do SPEC se mantém, agora com medição em vez de intuição.

**Onde nenhuma chamada lexical adianta (5 perguntas):** "como funciona a
penalidade de armadura?" (a regra **não existe** na base — só um booleano em
3 perícias), "o que o bárbaro ganha por nível?", "quais perícias a druida é
obrigada a treinar?", "quanto de vida o bárbaro tem no nível 1?" (o dado
existe mas não sai no payload) e "qual poder de guerreiro aumenta ataque e
dano?" (multi-hop: exige `class_id` + dois alvos + paginação).

### 18.5 O próximo incremento, definido pela evidência

1. **Tokenizar a consulta** (stopwords + casamento por token, mantendo a
   frase exata como tier 0). Sozinho leva o retrieval bruto de 1/15 para
   ~10/15.
2. **Interpretador determinístico** (o `QueryInterpreter` que o SPEC §9 já
   prevê): `"bônus de X"` → `search_effects(target=X)`, `"como funciona X"` →
   `search_rules(X)`, `"o que <classe> ganha por nível"` → `get_entity(classe)`.
   Cobre 12–13 das 15 sem nenhum modelo.
3. **Expor os campos estruturados no payload** (`hit_points`, `skills`,
   `progression`, `attribute_bonuses`, `vision`, `class_id`, `data` da regra).
   Sem isso, 6/15 ficam sem resposta mesmo com retrieval perfeito.
4. **Dicionário de sinônimos versionado** (`assustar→intimidação`,
   `atk→ataque`, `perícia de X→X`).
5. **`search_effects`**: pesquisar também o `name`, entender os `type` em
   inglês, aceitar filtro por `class_id`, e ter paginação (hoje `target:"ataque"`
   tem 149 candidatos e o alvo fica além do cap de 50, sem `offset`).
6. **Camada NL→tool no conjunto de avaliação**: os 22 casos atuais passam
   argumentos já interpretados (`{"query":"Adaga"}`), ou seja, medem "dado um
   interpretador perfeito" — não a experiência do usuário. As 15 perguntas
   desta seção entram como casos com a pergunta crua.
7. **A regra que falta**: `penalidade_de_armadura` (e, se fizer sentido,
   `visao_no_escuro`).
8. **Embeddings** só se, depois de 1–3, ainda houver pergunta semântica
   falhando — medindo contra esse novo baseline.

---

## 19. Estado da Etapa 8 — busca em linguagem natural

> **Implementada em 2026-10-29; aguardando validação do maintainer.** A Etapa 8
> não estava no plano original: ela nasceu da medição da Etapa 7 (§18.4), que
> mostrou que o gargalo do motor **não era semântico** e sim mecânico
> (frase inteira como substring) e de contrato (payload sem os campos que a
> resposta exige). Tudo aqui foi decidido por medição, não por intuição.

### 19.1 O que foi entregue

| Arquivo | Papel |
|---|---|
| `src/ts/knowledge/normalize.ts` | `STOPWORDS` (lista explícita e agrupada) e `tokenizeQuery` |
| `src/ts/knowledge/query.ts` | Slots de consulta (frase + tokens + alternativas), vocabulário do dado, `contentSlots` |
| `src/ts/knowledge/synonyms.ts` | Dicionário versionado (`SYNONYMS_VERSION = "1.0.0"`), `expandToken`/`expandTokens` |
| `src/ts/knowledge/interpreter.ts` | `interpretQuestion` — roteador determinístico (regras R1–R7, versionado) |
| `src/ts/knowledge/{search,rules}.ts` | Casamento por token, vocabulário do dado, tiers 0–10 |
| `src/ts/knowledge/effects.ts` | `offset`, busca por `name`, tipos em inglês, `classId` |
| `src/ts/knowledge/entity.ts` | `SearchResult.fields` curado para **18 tipos**, caps e flags de truncamento |
| `src/ts/knowledge/types.ts` | `SearchResult.fields` no contrato público |
| `src/ts/mcp/format.ts` | `fields` no payload (MCP e REST), `compactFields` (cortes no compacto) |
| `src/ts/models/poder.ts`, `src/ruby/.../poder.rb` | Tipo real da coluna JSON (`PoderJsonValue`), YARD do Ruby corrigido |
| `src/ts/models/melhoria.ts` | `price` preserva NULL (não coerce mais para 0) |
| `src/json/regras/penalidade_de_armadura.json` | Regra extraída do livro (texto verbatim + tabelas) |
| `eval/cases/nl-eval.json`, `scripts/eval-nl.ts`, `spec/ts/eval/nl-eval.test.ts` | Camada NL→tool: 15 perguntas cruas, a rota esperada e a resposta |

### 19.2 Decisões registradas

21. **A consulta passa a ser casada por token**, com a frase exata mantida
    como tier mais forte. Tiers 0–10 (id exato → nome exato → nome com todos
    os tokens → nome com algum → estruturado → descrição → efeitos → índice),
    desempate por cobertura de tokens e depois pela ordem canônica e `id`.
22. **Palavras que invertem sentido não são stopwords.** `não`, `exceto`,
    `apenas`, `salvo`, `só`, `menos`, `sem`, `enquanto` e `durante` continuam
    sendo conteúdo: o SPEC §6.2 avisa que elas podem inverter o significado
    de uma regra.
23. **Token que não existe no dado é descartado**, e token puramente numérico
    também (é número de página, preço ou dado, não o termo procurado) — mas
    **só nas APIs de texto livre**: em `searchEffects` o alvo é um conceito
    e `target: "200"` é legítimo.
24. **Sinônimos só para o que não existe na base**, em dicionário versionado
    e auditável (`atk`→`ataque`, `vida`→`pv`, `assustar`→`intimidacao`…).
    A justificativa de cada entrada está no código.
25. **O payload passou a expor os campos que a resposta exige**, curados por
    tipo (18 tipos), com caps e com `fields.truncated` anunciando todo corte.
    Ausência ≠ `null` ≠ `[]`: campo sem valor simplesmente não vem.
26. **Valor ausente não é publicado como valor.** `melhorias.price` é NULL nas
    37 linhas e o getter coercionava para `0` — publicar 0 seria declarar um
    preço inexistente. O NULL passou a ser preservado e o campo omitido.
27. **`searchEffects` passou a pesquisar o `name`, a entender os `type` em
    inglês e a paginar** (`offset`), porque `target: "ataque"` tem 153
    candidatos e o alvo ficava atrás do cap.
28. **A regra que faltava foi extraída do livro**, não inventada:
    `penalidade_de_armadura` (texto verbatim do impresso p.153, tabela de
    armaduras leves/pesadas e escudos, e as observações correlatas das
    páginas 114, 141 e 152).
29. **"Visão no escuro" NÃO virou regra.** No livro ela aparece como
    habilidade de raça ("Você recebe visão no escuro") e como linha de ficha de
    criatura, mas **não existe regra geral** que a defina — autorá-la seria
    inventar conteúdo. A lacuna fica registrada.
30. **O golden set ganhou uma camada NL→tool**: 15 perguntas cruas, a rota
    que cada uma deve acionar e as entidades que a rota precisa devolver.
    Três estágios: **R1** (pergunta crua, medição), **R2** (rota esperada,
    gate) e **R3** (cobertura de payload, relatório). Só R2 reprova — o R1 é
    medido e não fixado, para a suíte não travar quando o motor melhorar.
31. **O interpretador é determinístico e versionado** (`INTERPRETER_VERSION`),
    com regras explícitas sobre a pergunta normalizada. Ele **não** resolve
    magias para um nome de magia: a base tem `explosao_de_chamas`, mas a
    resposta certa para "explosão de fogo" é `bola_de_fogo` (cuja descrição
    fala em "poderosa explosão") — resolver pegaria a magia errada. Poções,
    ao contrário, resolvem para a magia que almacenam.
32. **`classId` entrou em `searchEffects`**, porque o caso multi-hop do
    guerreiro exige `class_id` e 153 candidatos de "ataque" escondiam o poder
    certo atrás do cap. `originId` é o irmão natural, adicionado depois
    (§19.8).
33. **Embeddings continuam fora**, e agora por evidência: com tokenização,
    sinônimos, payload estruturado e interpretador, o que resta são 3
    perguntas — nenhuma delas é falha semântica (§19.7). O gate do
    SPEC §6.5 continua não satisfeito, e o baseline para reavaliar é o
    conjunto NL→tool (R1 = 12/15 medido; ver a correção em §19.7).
34. **A numeração de páginas ficou temporariamente mista**: a regra nova
    usa o **folio impresso** (153, conforme a convenção para arquivo novo ou
    tocado), enquanto o resto do livro básico ainda carrega número de PDF.
    A conversão completa é tarefa própria e revisada (≈1.130 arquivos).

### 19.3 Validação

| Verificação | Comando | Resultado |
|---|---|---|
| Typecheck | `npx tsc --noEmit` e `-p tsconfig.check.json` | **clean** |
| Specs de conhecimento | `npx vitest run spec/ts/knowledge/` | **301 passed** (interpretador 50) |
| Specs de MCP | `npx vitest run spec/ts/mcp/` | **57 passed** |
| Specs de REST | `npx vitest run spec/ts/rest/` | **30 passed** |
| Specs de avaliação | `npx vitest run spec/ts/eval/` | **52 passed** |
| Suíte TS completa | `npm test` | **668 passed** (44 arquivos) |
| Suíte Ruby | `bundle exec rspec` | **328 examples, 0 failures**; rubocop 71 arquivos, sem offenses |
| Golden NL→tool | `npx tsx scripts/eval-nl.ts` | **exit 0** — R2 15/15, R3 27/27 |
| Golden de conhecimento | `npx tsx scripts/eval-knowledge.ts` | **exit 0** — 22/22, recall 1.000 |
| Paridade dos seeders | `npx tsx scripts/check-seeder-parity.ts` | **0 divergente(s)** em 3.721 linhas / 21 tabelas |
| Interpretador vs. golden | 15 perguntas | **15/15** casam em tool + argumento decisivo |

### 19.4 A medição, antes e depois

| cenário | antes (§18.4) | agora |
|---|---|---|
| pergunta **crua** na `search_knowledge` | **1/15** | **12/15** |
| pergunta **roteada** (tool + alvo certos) | 13/15 | **15/15** |
| resposta extraível do payload | 7/15 plenas | **15/15** (R3 27/27 campos) |
| perguntas de regra sem entidade | 1 (penalidade de armadura) | **0** — a regra foi extraída do livro |

> **Correção (remedido em §19.7).** O número original desta tabela era
> **13/15** para a pergunta crua. O `eval-nl` versionado reporta **12/15**:
> a terceira pergunta que falha é a 11 ("qual raça tem visão no escuro e mais
> destreza?"), cujas raças certas aparecem em ranks 28, 31 e 34 — além do
> limite de 20 do R1. Contar como hit o que só aparece fora do limite foi a
> provável origem do 13. O número reproduzível é **12/15**.

As 3 que falham na pergunta crua são: "destreza bonus" (é `search_effects`
com alvo "Destreza"), "poder de guerreiro que aumenta ataque e dano"
(`search_effects` com `classId`) e "raça com visão no escuro e mais destreza"
(`search_effects` com `entityTypes: ["raca"]`) — exatamente o que o
interpretador resolve (§19.7).

### 19.5 Coberto vs. parcial

- **Coberto**: perguntas em linguagem natural com a tool certa; vocabulário de
  sinônimos extensível; payload com os campos que a resposta exige; citação
  com livro e página; distinção prova × menção preservada; paginação.
- **Parcial**: `matchKind: "index"` continua inalcançável (limitação de
  dados); `sources.length > 1` inalcançável para `regras`/`pericias`/`tabelas`;
  a numeração de páginas do livro básico ainda é número de PDF; 5 entradas de
  índice apontam para ids antigos (aguardando validação no PDF); a
  interpretação determinística não resolve multi-hop (ela escolhe a tool e o
  alvo; cruzar dois alvos continua sendo trabalho do agente).

### 19.6 O que fica depois

1. ~~**Reavaliar embeddings contra o novo baseline** (o gate do SPEC §6.5).~~
   **Feito — veredito em §19.7:** o gate continua não satisfeito.
2. **Conversão da numeração de páginas** do livro básico para o folio impresso.
3. **Resolver as 5 entradas de índice** com o PDF em mãos.
4. ~~**`originId`** como irmão de `classId` em `searchEffects`.~~ **Feito —
   ver §19.8.**
5. **Ampliar o golden NL** com perguntas novas — hoje são 15, e ele é o
   instrumento que dirá se a próxima melhoria (embeddings? mais sinônimos?)
   compensa.

### 19.7 Reavaliação de embeddings contra o baseline da Etapa 8

Item 1 do §19.6. Comando: `npx tsx scripts/eval-nl.ts` (exit 0).

| estágio | resultado |
|---|---|
| R1 — pergunta crua na `search_knowledge` (limite 20) | **12/15** |
| R2 — rota esperada (gate) | **15/15** |
| R3 — cobertura de payload (relatório) | **27/27** |

As 3 perguntas que falham no R1, uma a uma:

| pergunta | o que o R1 devolve | por que falha | rota do interpretador |
|---|---|---|---|
| `nl-9` "destreza bonus" | 395 hits, **0 raças** | `bonus` existe na base, então vira token de conteúdo; o caminho do dado da raça é `attribute_bonuses.destreza` — não tem o token `bonus` | `search_effects { target: "Destreza", entityTypes: ["raca"] }` → goblin, hynne, kobolds, sulfure, tengu |
| `nl-10` "qual poder de guerreiro aumenta atk e dano?" | 995 hits; `valentao_guerreiro` **ausente até o rank 500** | `atk`→`ataque` já é expandido, mas os demais tokens (poder/guerreiro/aumenta) dominam o ranking por cobertura | `search_effects { target: "ataque", entityTypes: ["poder"], classId: "guerreiro" }` → `valentao_guerreiro` |
| `nl-11` "qual raça tem visão no escuro e mais destreza?" | 296 hits; raças certas em **ranks 28, 31 e 34** | entidades encontradas, mas fora do limite de 20 do R1 (ordenação por cobertura de tokens) | `search_effects { target: "Destreza", entityTypes: ["raca"] }` → goblin, kobolds, sulfure |

**Veredito — o gate do SPEC §6.5 continua NÃO satisfeito.** Os três misses
restantes não são falta de semântica:

- **nl-9 e nl-10** têm a entidade certa alcançável por busca lexical exata
  quando o alvo é roteado para `searchEffects` (valor estruturado), como o R2
  prova; o que faltou foi **rota**, não vocabulário.
- **nl-11** já devolve as entidades certas — o problema é **ordenação/limite**,
  não recuperação.
- O interpretador determinístico já acerta a rota e o argumento decisivo nas
  três (verificado por `interpretQuestion`: `search_effects` com `target`
  "Destreza"/"ataque", `entityTypes` e `classId`). Embeddings não substituem
  esse roteamento e acrescentariam uma camada opaca e não auditável para
  resolver um problema que o interpretador resolve de forma exata.

Os embeddings só voltam à mesa quando uma pergunta **roteada** falhar por
ausência de evidência lexical — e o instrumento para isso é o item 5 do §19.6
(ampliar o golden NL). O baseline a bater passou a ser: **R1 12/15, R2 15/15,
R3 27/27**.

### 19.8 `originId` em `searchEffects`

Item 4 do §19.6. `poderes.origin_id` já existia no schema (35 linhas) e no
`fields.origin_id` do `get_entity`; faltava o filtro.

| Arquivo | Mudança |
|---|---|
| `src/ts/knowledge/effects.ts` | `EffectSearchOptions.originId`; `validateClassId` virou o helper compartilhado `validateIdFilter(value, name)`; `scanEntities` recebe `{ classId, originId }` e aplica os dois como AND |
| `src/ts/mcp/tools/search-effects.ts` | `originId` parseado com `optionalText` |
| `src/ts/mcp/tools/index.ts` | `originId` no `inputSchema` de `search_effects` e na descrição |
| `spec/ts/knowledge/effects.test.ts` | 8 specs do filtro (match exato, trim, origem inexistente → envelope vazio, inválido → `RangeError`, AND com `classId`, demais tipos fora) |
| `spec/ts/mcp/mcp-server.test.ts`, `spec/ts/rest/rest-server.test.ts` | schema + filtro via MCP e paridade HTTP↔`callTool` |

Contrato: igual ao `classId` — match exato no id da coluna (após trim); só
`poderes` tem a coluna, então com `originId` os demais tipos saem; `classId` e
`originId` combinam como AND; origem inexistente devolve página vazia, não
erro. O REST não mudou: a rota `/v1/effects/search` delega a `callTool`.

Validação: `npx tsc --noEmit` e `tsconfig.check.json` clean;
`npm test` **680 passed** (44 arquivos); `npx vitest run spec/ts/knowledge/effects.test.ts`
verde; `eval-knowledge` exit 0; paridade dos seeders 0 divergentes.

## 20. Mescla com o upstream (2026-12)

**Aguardando validação do mantenedor.**

Entraram 2.875 registros do upstream (`0123a64f`) e 13 tabelas. As seções
anteriores descrevem a base de antes e ficam como histórico: onde elas dizem
"19 tipos" ou "21 tabelas", hoje são 32 e 34.

### 20.1 O que mudou na busca

| Ponto | Antes | Agora |
|---|---|---|
| Tipos em `searchKnowledge`/`getEntity` | 19 | 32 |
| Tipos em `searchEffects` | 12 | 22 |
| `criatura` | reservado, recusado | tabela `ameacas` (criaturas e NPCs) |
| Registro sem índice remissivo | `sources: []` | o livro de `livro_id`, sem `page` |
| Payload de `melhorias` | `effects` | `efeito`, ou `effects` quando ele é vazio |

### 20.2 Decisões

1. **`livro_id = "t20_eja"` sem índice não vira fonte.** É também o valor padrão
   da coluna, então não distingue "é do livro básico" de "ninguém informou".
2. **`efeito` e `effects` nunca são somados.** Descrevem o mesmo efeito; ler os
   dois duplicaria a evidência.
3. **Tipos com prefixo são modificadores**: `bonus_*`, `penalidade_*`,
   `reducao_*` e `aumento_*` provam o número. Ficam de fora `bonus_inimigo` (ajuda
   o oponente) e `bonus_temporario*` (é total, não acréscimo).
4. **PV, RD e CD do próprio objeto não são bônus.** Os 30 PV de um escudo e a CD
   para escapar da rede descrevem o objeto.
5. **`ameacas` fica fora de `searchEffects`.** A ficha traz totais, não
   modificadores.
6. **`searchRules` reserva uma evidência para o índice**, senão uma regra com
   muito texto perderia a citação de página.

### 20.3 O que fica depois

- Índice remissivo de Heróis, Deuses e Atlas, e páginas das criaturas.
- Conferir os registros listados em `upstream/README.md`.

## 21. Avaliação ampliada para o conteúdo novo (2026-12)

**Aguardando validação do mantenedor.** Só medição: nenhuma mudança de busca.
Roteiro de revisão em `docs/validacao-etapas-6-e-8.md`.

### 21.1 O que entrou

| Conjunto | Antes | Agora |
|---|---|---|
| `eval/cases/knowledge-eval.json` | 22 casos | 33 (criaturas, complicações, distinções, origens regionais, itens litúrgicos) |
| `eval/cases/nl-eval.json` | 15 perguntas | 20 (5 do conteúdo novo, com as rotas que o interpretador já tem) |
| `eval/cases/nl-vagas.json` | — | 21 perguntas vagas, só medição |

Os fixtures de criaturas do SPEC §12 (#11–#14) deixaram de estar fora de
escopo com a tabela `ameacas`: #12, #13 e #14 ganharam caso; #11 (ND ≥ 5) é
lacuna de contrato, porque nenhuma ferramenta filtra por número da ficha.

### 21.2 A medição

| Medida | Resultado |
|---|---|
| golden de conhecimento | 33/33 ok, recall 1.000, precisão 1.000 em 13 casos exaustivos |
| golden NL, R2 | 20/20 |
| golden NL, R1 (pergunta crua) | 16/20 |
| perguntas vagas, crua com tipo (top 10) | 8/21 |
| perguntas vagas, interpretador de ponta a ponta | 2/21 |
| perguntas vagas, reformulada com tipo | 20/21 |

Nas 20 perguntas da análise de embeddings, a crua e a reformulada reproduzem a
análise (7/20 e 19/20). A coluna nova é a do interpretador: a pergunta vaga não
nomeia o tipo, o interpretador cai na busca livre e acha a resposta em 2 de 21.

### 21.3 Achados para a próxima rodada de busca

1. A busca "morto-vivo" acha 49 dos 53 mortos-vivos entre os 50 primeiros e
   põe à frente extras que casam por "vivo" no nome.
2. "resistência a fogo" acha 3 das 13 criaturas com `resistencias.fogo` entre
   as 50 primeiras; criaturas ficam fora de `search_effects` (§20.2, item 5).
3. `item_liturgico` não tem aliases no registro, então "item litúrgico de X"
   não chega ao tipo.
4. Em `complicacoes`, o alvo casa em `effects[].categoria` e a evidência sai
   `text_match`, embora o `value: -5` esteja no mesmo objeto.
5. `s9-6-get-entity-adaga` espera a página 152, que é o número de PDF; a
   impressa é 146. É a conversão pendente do §19.6, não erro do caso.

### 21.4 Dívida técnica registrada na revisão de 2026-12-26

O mantenedor revisou cinco casos da amostra: aprovou quatro e recusou um. O
que a revisão deixou para depois:

1. **Índice de páginas das criaturas.** `ameacas` não tem coluna `page` e o
   índice remissivo não tem linhas de criaturas, então `get_entity` devolve o
   livro sem página (caso `s12-14-onde-aparece-mimico`, aprovado assim). Quando
   o índice entrar, a expectativa do caso muda para a página impressa.
2. **Página da adaga.** `s9-6-get-entity-adaga` cita a p. 152, que é o número de
   PDF; a impressa é 146. Faz parte da conversão do livro básico (§19.6, item
   2). O caso foi aprovado com essa ressalva e muda para 146 com a conversão.
3. **O –5 do Covarde como número.** Em `complicacoes`, `search_effects` casa o
   alvo em `effects[].categoria` e devolve `text_match` sem valor, embora o
   objeto tenha `value: -5`. O mantenedor recusou `complicacao-efeito-medo` por
   isso: a evidência precisa sair `structured`, com `value: -5` e `operation:
   "penalty"`. Em 2026-12-26 o mantenedor marcou todos os casos como
   revisados, este incluído; a expectativa muda junto quando a busca mudar.

Também saiu da revisão uma correção que já entrou: `s9-1` filtrava itens sem
`operation`, e a Tonsura (–5) aparecia como resposta a "quais itens dão
bônus". O caso agora filtra `operation: "bonus"` e exclui a Tonsura.

## 22. Busca para perguntas vagas e filtros de criatura (2026-12)

**Aguardando validação do mantenedor.** Pedido: ajustar as perguntas vagas e o
entregável 8 do roadmap (desempate por nome, plural/singular, erro de
digitação, filtros de criatura), sem embeddings e sem LLM.

### 22.1 O diagnóstico

O ranking era uma escada de camadas: qualquer palavra da pergunta no **nome**
vencia uma descrição que casava a pergunta inteira. "Monstro que deixa as
pessoas virarem estátua" devolvia `ossos_de_monstro` e `ovo_de_monstro_frito`
antes de qualquer criatura. Além disso, a pergunta vaga quase nunca nomeia o
tipo, e o interpretador mandava a frase inteira para todos os tipos.

### 22.2 O que mudou

| Mudança | Onde |
|---|---|
| Relevância: cada palavra casada soma `idf × peso do campo` (nome 3, campos estruturados 2, descrição 1,5, efeitos 1). As camadas 0–2 (id, nome exato, nome com todas as palavras) continuam na frente | `search.ts` |
| Desempate por nome: começa com o termo, depois o nome mais curto | `search.ts` |
| Plural/singular regular (`zumbis` → `zumbi`, `dragões` → `dragão`) | `query.ts` |
| Erro de digitação de uma letra, fora do fim da palavra, só para palavra que não existe no dado (`furtivdade` → `furtividade`; `intimida` e `intel` continuam sem resultado) | `query.ts` |
| Filtros `ndMin`, `ndMax`, `creatureType`, `movement` no `search_knowledge` (biblioteca, MCP, REST); com filtro, `query: ""` lista as fichas por ND | `creature.ts` |
| Interpretador 1.1.0: pergunta com criatura vira `types: ["criatura"]` + filtros ("monstro que voa", "nd 5 ou mais", "morto-vivo"); a busca livre usa o tipo nomeado em qualquer posição ("ferramenta para…", "item litúrgico de…") | `interpreter.ts` |
| Sinônimos 2.0.0: vocabulário coloquial das perguntas de ajuste | `synonyms.ts` |
| `item_liturgico` ganhou os aliases `liturgico`/`liturgicos` | `tabelas.json` |

### 22.3 A medição

Top 10, posição da primeira resposta certa (`npx tsx scripts/eval-nl-vagas.ts`):

| Grupo | Coluna | Antes | Depois |
|---|---|---|---|
| ajuste (21) | interpretador, de ponta a ponta | 2 | 12 |
| ajuste (21) | crua, com tipo | 8 | 17 |
| controle (17) | interpretador, de ponta a ponta | 1 | 4 |
| controle (17) | crua, com tipo | 6 | 9 |

Goldens: conhecimento 33/33; NL→tool R2 20/20 e R1 16/20 → 17/20; `npm test`
995 passed. O controle foi escrito antes do ajuste e não guiou nenhuma regra.

### 22.4 O que mudou nos goldens

- Quatro casos de Intimidação e `s9-6-nome-exato-adaga` tinham a ordem fixada
  pelo desempate antigo (tabela + id). A ordem nova vem do desempate por nome;
  o conjunto é o mesmo.
- `busca-amazona-tres-tipos` ganhou um 4º resultado, a Biga de Guerra, cuja
  descrição fala de "nações amazonas" (plural). Os três com o nome continuam
  nos três primeiros. O caso voltou para revisão e foi aprovado de novo pelo mantenedor.
- `nl-19-criatura-morto-vivo` passou a usar o filtro `creatureType` em vez da
  busca textual.

### 22.5 Limites

- "acima de N" e "N ou mais" viram o mesmo `ndMin: N` (inclusivo).
- Pergunta vaga sem tipo e sem palavra do dicionário continua difícil:
  "personagem que fala demais" não chega a Falastrão, porque nada liga "fala
  demais" a "quieto". É o caso que um dicionário maior, ou embeddings, teria
  de resolver; o controle mede isso.
- `searchRules` e `searchEffects` não mudaram de ranking.

### 22.6 Fechamento da Etapa 8 (2026-12-26)

O maintainer fechou a Etapa 8 com a busca como está: sem embeddings, não há
melhora grande à vista nas perguntas vagas. Números do fechamento:

| Medição | Resultado |
|---|---|
| NL→tool R2 (gate) | 20/20 |
| Interpretador escolhe a rota (gate) | 20/20 |
| NL→tool R1, pergunta crua | 17/20 |
| Vagas, ajuste, de ponta a ponta | 12/21 |
| Vagas, controle, de ponta a ponta | 4/17 |

O controle fica como **limite registrado**, não como meta: são perguntas vagas
escritas antes do ajuste, sem tipo nomeado e sem palavra do dicionário. Elas
são o baseline para reabrir embeddings (SPEC §6.5) se jogadores passarem a
buscar direto, sem uma IA reformulando a pergunta.

## 23. Fontes de bônus por perícia (2026-12)

`search_effects` responde, para as 29 perícias e os 6 atributos, de onde vem o
bônus e se um personagem pode pegar cada fonte. Desenho em
`docs/superpowers/specs/2026-12-26-fontes-por-pericia-design.md`. A Etapa 1
muda contrato e lógica sobre o dado que já existe; as Etapas 2–7 revisam o dado
em lotes por atributo (CAR, SAB, DES, INT, FOR, CON).

### 23.1 Etapa 1: contrato e elegibilidade

**Estado: implementada, aguardando a validação do mantenedor.** Nenhum lote de
dado começou.

#### O que entrou

- Tipos de pré-requisito normalizados nos dois seeders
  (`src/schema/prerequisitos.json`): aliases viram o tipo canônico, e
  `character_lvl` com nota "Nº nível de <classe>" vira `class_lvl`.
- Tabela `revisao_bonus` (`src/json/revisao_bonus/<alvo>.json`), com uma linha:
  Disfarce Ilusório é situacional em Enganação ("para disfarce").
- Ligação raça → habilidade racial (`grantedBy`), nas formas fixa, escolha e
  troca.
- `search_effects` (biblioteca, MCP, REST) aceita `character` e devolve
  `situational`, `condition`, `grantedBy`, `eligibility`, `unmetRequirements` e,
  no envelope, `keyAttribute`. `character` anota, não filtra.

#### Antes e depois (`target: "Enganação"`)

| Medida | Antes | Depois |
|---|---|---|
| Fontes | 71 | 71 |
| Com valor provado (`structured`) | 18 | 18 |
| Sem página | 55 | 55 |
| Registros sem livro (`sources` vazio) | — | 10 |
| Com `situational` revisado | 0 | 1 |
| Com `grantedBy` | 0 | 8 |
| Atributo-chave | ausente | Carisma |

Com o personagem de exemplo (meio-elfo, ladino 5, devoto de Hyninn): 16
`cumpre`, 29 `nao_cumpre`, 26 `nao_classificado`.

Valor e página não mudam de propósito: são trabalho do lote CAR. Nos 35 alvos,
`total` e a ordem da lista são os mesmos com e sem `character`.

#### Decisões e exceções

- **Requisitos de nível são 395** (386 `character_lvl` + 9 `class_lvl`), não os
  393 do plano: `lvl_de_personagem` e `level` também são nível de personagem.
- **Classe variante** cuja base é a classe exigida sai `nao_classificado`, não
  `nao_cumpre` nem `cumpre`: a variante pode trocar a habilidade.
- **Meio-elfo conta como elfo e meio-orc como orc** em requisito de raça (é o
  que dizem as habilidades `sangue_elfico` e `sangue_orc`). Não vale para habilidade racial.
- **Raças derivadas** (`golem_desperto`, `trog_anao`, `elfo_do_mar`) diante de
  requisito da raça base saem `nao_classificado`: o livro não foi conferido.
- **`character_lvl` em registro com `class_id` é nível naquela classe**
  ("No 7º nível" de Virar a Casaca é 7º de ladino), inclusive nos 23 marcados
  `soft`. Antes era comparado com o nível de personagem, e um ladino 1 /
  guerreiro 6 saía `cumpre`. Sem `classes` no personagem, o nível de personagem
  ainda nega (nenhum nível de classe passa dele). Registro sem `class_id`
  continua comparando com o nível de personagem.
- **Magias saem sempre `nao_classificado`**, um desvio da regra 5 do §7.4
  ("sem requisito nenhum → `cumpre`"): lançar a magia exige classe conjuradora
  e círculo, que o dado não liga ao personagem, e ela também pode vir de um
  item.
- **`character.nivel` menor que a soma de `classes[].nivel` é recusado**
  (`RangeError`; `INVALID_INPUT` no MCP e no REST).
- **Cômodos, construções de domínio, encantamentos e melhorias ainda saem
  `cumpre`** quando não têm requisito tipado: ter um domínio ou o item que os
  recebe não é modelado. Fica para o mantenedor decidir.
- **`sub_type: "soft"` é avaliado como `hard`.** São 282 requisitos. Falta o
  mantenedor dizer o que `soft` significa: se não for obrigatório, há
  `nao_cumpre` indevido.
- **A normalização de pré-requisitos cobre só `poderes`**; as outras tabelas
  ficam como vieram.
- **`devoto`, `devoto_de_deus_maior` e `magia`** ficaram fora da normalização
  (formato diferente do canônico) e saem `nao_classificado`.
- **Qualquer `note` em requisito de raça** impede o `cumpre`, mesmo quando a
  nota não restringe a raça do personagem.
- Carisma por Enganação aparece na lista de Enganação sem dar bônus em
  Enganação: é vocabulário da busca, a anotar no lote CAR.

#### O que o mantenedor valida

```bash
export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8
bundle exec rake build_db && npm test && bundle exec rspec
npx tsx scripts/check-seeder-parity.ts
npx tsx scripts/eval-knowledge.ts
npx tsx scripts/validate-fontes-etapa1.ts
npx tsx scripts/lista-revisao-bonus.ts --lote CAR
```

Decidir: (1) se `soft` deve continuar negando como `hard`; (2) se as raças
derivadas, a classe variante, as magias e os itens de domínio ou de melhoria
saem como o esperado; (3) se a lista do lote
CAR tem o que é preciso para a revisão. Só depois começa a Etapa 2.

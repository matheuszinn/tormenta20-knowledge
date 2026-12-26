# Conjunto de avaliação do Knowledge Engine

Perguntas de referência com resultado esperado, versionadas em JSON e
executáveis de três formas:

1. **gate de CI** — `spec/ts/eval/knowledge-eval.test.ts`, que falha quando uma
   resposta muda para pior;
2. **relatório qualitativo** — `scripts/eval-knowledge.ts`, que imprime
   recall/precisão caso a caso para uma pessoa ler antes do release;
3. **camada NL→tool** — `eval/cases/nl-eval.json`, `scripts/eval-nl.ts` e
   `spec/ts/eval/nl-eval.test.ts`, que partem da **pergunta crua** do usuário
   (as 15 de `docs/knowledge-query.md` §18.4 e 5 do conteúdo novo) e medem R1
   (busca literal), R2 (rota esperada, gate) e R3 (campos do payload);
4. **perguntas vagas** — `eval/cases/nl-vagas.json`, `scripts/eval-nl-vagas.ts`
   e `spec/ts/eval/nl-vagas.test.ts`, que **só medem**: as 20 perguntas da
   análise de embeddings e as lacunas de rota do conteúdo novo, em três
   colunas (crua, interpretador, reformulada). Nenhum número é gate.

O conjunto nasce da Etapa 6 do SPEC (`SPEC-tormenta20-knowledge-ai.md` §11 e
§12). Cada caso chama **exatamente o contrato que uma IA usa**:
`callTool(name, args)` de `src/ts/mcp/tools/index.ts`. Nenhum helper interno é
usado para montar a resposta. A única exceção deliberada é o caso de paridade
(`parity`), que compara o MCP com `Knowledge.*` para provar o critério do SPEC
§13 ("o mesmo núcleo é utilizado pela biblioteca e pelo MCP").

## Arquivos

| Arquivo | Papel |
|---|---|
| `eval/cases/knowledge-eval.json` | o conjunto versionado (dado, não código) |
| `scripts/eval-knowledge.ts` | runner + relatório, com CLI e métricas |
| `spec/ts/eval/knowledge-eval.test.ts` | gate de CI: um `it` por caso + formato + agregado |
| `eval/cases/nl-eval.json` | 20 perguntas cruas (15 de §18.4 + 5 do conteúdo novo) + rota esperada + entidades |
| `eval/cases/nl-vagas.json` | perguntas vagas + tipo + reformulação + respostas certas (medição) |
| `scripts/eval-nl-vagas.ts` | runner das perguntas vagas: posição da primeira resposta certa em três colunas |
| `spec/ts/eval/nl-vagas.test.ts` | formato das perguntas vagas + a medição roda; nenhum número fixo |
| `scripts/eval-nl.ts` | runner da camada NL→tool (R1 medição, R2 gate, R3 payload) |
| `spec/ts/eval/nl-eval.test.ts` | gate de CI da camada NL→tool: formato + R2 por pergunta |
| `eval/README.md` | este documento |

## Como rodar

```bash
# relatório completo (texto PT-BR) — exit 0 só se todos os casos passarem
npx tsx scripts/eval-knowledge.ts

# relatório legível por máquina (JSON no stdout)
npx tsx scripts/eval-knowledge.ts --json

# um caso, com o payload bruto
npx tsx scripts/eval-knowledge.ts --case s9-1-search-effects-itens-intimidacao --verbose

# fila de revisão
npx tsx scripts/eval-knowledge.ts --only-pending
npx tsx scripts/eval-knowledge.ts --only-reviewed

# camada NL→tool: pergunta crua × rota esperada
npx tsx scripts/eval-nl.ts
npx tsx scripts/eval-nl.ts --json
npx tsx scripts/eval-nl.ts --case nl-5-penalidade-de-armadura --verbose

# perguntas vagas: medição em três colunas, nunca gate
npx tsx scripts/eval-nl-vagas.ts
npx tsx scripts/eval-nl-vagas.ts --json

# gate de CI (os três conjuntos)
npx vitest run spec/ts/eval/
```

Flags: `--json`, `--case <id>`, `--only-pending`, `--only-reviewed`,
`--verbose`, `--help`. `--case` não combina com os filtros de revisão.

O runner da camada NL→tool aceita `--json`, `--case <id>`, `--verbose` e
`--help`. R1 e R3 sempre são impressos; só R2 muda o exit code.

O runner imprime, no topo, a versão do pacote e a data de modificação do banco —
um relatório sempre é atribuível a uma versão de dados. Se a versão do
`package.json` divergir de `dataVersion.package` no JSON, aparece um aviso (não
é falha: o número serve para atribuição, não para bloquear bump de versão).

Exit codes:

- `0` — todos os casos executados passaram (ou nenhum caso casou com o filtro);
- `1` — algum caso falhou, `--case` não encontrou o id, argumento inválido ou
  banco ausente.

O banco precisa existir antes (`npm run seed` ou `bundle exec rake build_db`),
como em qualquer spec do repositório.

## Revisão humana — leia antes de confiar no gate

**Todos os casos nascem com `reviewed: false`.** Quem marca `reviewed: true` é o
mantenedor, depois de conferir a pergunta, os ids esperados, as páginas e os
campos contra o livro e o payload real. A automação nunca altera esse campo.

- `reviewed: false` → **pendente**: o caso roda e protege contra regressão, mas
  ainda **não é gate de release**. O relatório lista os pendentes e o README não
  finge que estão revisados.
- `reviewed: true` → **gate de release**.

Para revisar: rode `--case <id> --verbose`, abra a página citada em
`sources[].page`, confirme que a evidência sustenta a afirmação e só então
troque o campo. Um caso com expectativa errada é informação — registre o motivo
na nota ou remova o caso, nunca afrouxe a expectativa para "passar".

## Métricas — sem precisão fabricada

Para cada caso o runner calcula:

- **recall** = `|mustInclude ∩ retornados| / |mustInclude|`. É sempre
  calculável; quando `mustInclude` é vazio, vale `1` por convenção (não havia
  nada a encontrar).
- **precisão** = `|mustInclude ∩ retornados| / |retornados|`, **somente quando
  `exhaustive: true`**. Um conjunto não exaustivo não sustenta número de
  precisão, então o relatório mostra `precision: null` e lista os ids a mais
  como `extras`, para julgamento humano.
- **status** = `ok` se todas as expectativas passam; `fail` caso contrário. Um
  caso que falha derruba o runner (exit 1) e o spec.

`exhaustive: true` só pode ser usado quando o conjunto esperado **enumera todos
os resultados corretos** e isso é demonstrável (conjunto pequeno e fechado). Os
casos exaustivos atuais:

- `s9-6-get-entity-adaga`, `s9-7-allihanna-get-entity`,
  `surface-get-entity-multifonte-espinhosa` — `get_entity` por id devolve no
  máximo uma entidade, então o conjunto é enumerável;
- `etapa4-value-gate-cura-200` — todas as magias cujo payload cita o token
  `200`, verificado por varredura do banco (`effects`/`enhancements`/
  `description`): são exatamente quatro.

Agregado reportado ao final: casos ok/falhas, recall médio, precisão média
**apenas sobre os casos exaustivos**, e as listas de revisados e pendentes.
Cada caso também imprime os ids efetivamente retornados, para que os extras
sejam julgados a olho.

Precisão não é "qualidade da busca": é aderência ao conjunto esperado. Recall 1
com precisão nula significa "achou tudo o que eu sei que deveria achar; o resto
eu ainda não julguei".

## Camada NL→tool — a pergunta crua também é dado

`knowledge-eval.json` mede "dado um interpretador perfeito, o retrieval e o
payload estão certos?": todos os casos passam argumentos já interpretados
(`{"query": "Adaga"}`, `{"target": "Intimidação"}`). Isso não diz nada sobre o
que o usuário digita. A medição de `docs/knowledge-query.md` §18.4 mostrou a
diferença: com a pergunta literal, **1/15** hits; depois da tokenização,
**12/15** (13/15 com a regra de Penalidade de Armadura). `nl-eval.json`
transforma essa medição em conjunto versionado.

Cada caso tem a pergunta no texto exato do usuário (`question`) e a chamada que
o motor **deveria** fazer (`expectedCall`). Quando a rota não é uma busca
livre — por exemplo, "qual armadura deixa o personagem mais assustador?" é uma
pergunta de modificador — `expectedCall.args.target` guarda a forma canônica
(`"Intimidação"`) e `question` continua crua. A `note` de cada caso diz qual
campo carrega o texto cru.

### Os três estágios (e por que só um é gate)

| Estágio | O que faz | Papel |
|---|---|---|
| **R1 — medição** | roda `question` em `search_knowledge` com `limit: 20`, sem interpretador | **mede** o baseline literal de §18.4. Não é afirmado a um número: o baseline se move quando o motor melhora, e fixá-lo tornaria a suíte frágil. O spec exige só que a medição seja produzida e que toda pergunta tenha sido executada. |
| **R2 — gate** | roda `expectedCall` e exige `expect.mustInclude` na resposta | **é o gate**. Falha ⇒ o runner sai com código 1 e o spec falha, um `it` por pergunta. Sem interpretador correto, a pergunta não chega à entidade certa. |
| **R3 — payload** | para cada entidade esperada, verifica os caminhos de `expect.payloadFields` | **reporta** presença/ausência (`fields.hit_points`, `fields.progression`, `fields.data`, `description`). Ausência **não** reprova: outra lane está expondo os campos estruturados no payload, e o runner precisa mostrar o buraco sem bloquear o gate de roteamento. |

Por que R2 é o gate e R1 não: R1 é a fotografia do estado atual. Se o motor
ganhar um sinônimo, R1 sobe sem que ninguém tenha de editar o conjunto — e o
número antigo não é uma promessa. R2 é a promessa: "esta pergunta DEVE rotear
para esta chamada e a resposta DEVE conter estas entidades". Um caso cujo
`mustInclude` não está no banco reprova o teste de formato; um caso cuja rota
não devolve o esperado reprova o `it` correspondente.

O agregado do runner imprime: hits em R1, ok/falhas em R2, cobertura de R3, a
lista de perguntas ainda fora da busca crua (com a causa medida) e os campos
de payload ausentes por caso.

### O interpretador determinístico (`interpretQuestion`)

A medição mostrou que o gargalo é o **roteamento**, não o retrieval: a mesma
pergunta acerta 12/15, a chamada roteada acerta 15/15. O interpretador fecha
essa distância sem LLM. Ele vive em `src/ts/knowledge/interpreter.ts`, é
exportado como `Knowledge.interpretQuestion` e devolve

```ts
{ tool: "search_effects", args: { target: "Intimidação", entityTypes: ["armadura"] } }
```

ou `null` quando a pergunta não tem conteúdo (vazia, só espaços, só
pontuação). As regras são **explícitas**, aplicadas na ordem da tabela abaixo
(primeira que casa vence), e versionadas por `INTERPRETER_VERSION` — como
`SYNONYMS_VERSION`, uma regra removida muda o roteamento em silêncio e precisa
aparecer no diff.

| # | padrão na pergunta normalizada | ferramenta | argumento decisivo |
|---|---|---|---|
| R1 | `o que acontece (quando\|se) … <condição>` | `get_entity` | `id` da condição |
| R2 | nome de classe **+** palavra de intenção (`ganha`, `nível`, `perícias`, `vida`/`pv`, `proficiências`, …) | `get_entity` | `id` da classe |
| R3 | `como funciona X`, `qual a regra de X`, `o que significa X` | `search_rules` | `query` = X |
| R4 | `magia`/`poção` + (`qual`/`que`/`tem`/`existe`/verbo de conjuração) | `search_knowledge` | `query` = núcleo nominal; `types` do escopo |
| R5 | `bônus (de\|em) X`, `X bônus`, `mais X`, verbo de modificador + X | `search_effects` | `target` canônico |
| R6 | `<tipo> de <termo>` (sem marcador interrogativo) | `search_knowledge` | `query` = termo; `types` do tipo |
| R7 | qualquer outra coisa | `search_knowledge` | `query` = pergunta original |

Três decisões que a tabela não mostra:

- **O alvo de efeito é canônico, nunca inventado.** R5 resolve a palavra em
  três degraus fixos: perícia impressa (`"assustador"` → sinônimo
  `intimidacao` → `"Intimidação"`), atributo (`"destreza"` → `"Destreza"`) e
  termo que existe nos payloads (`"atk"` → `"ataque"`). Não resolvendo, a
  pergunta cai para a regra seguinte — o interpretador não chuta alvo.
- **R4 trata magia e poção de forma diferente, por causa do dado.** Uma poção
  não tem payload de efeito: ela armazena uma magia (`pocoes.spell_id`), então
  "cura mais de 20 de vida" vira a consulta `"curar ferimentos"`. Já a pergunta
  de magia **descreve** um efeito: o dado tem duas magias com "Explosão" no
  nome e a resposta certa é `bola_de_fogo`, então resolver o nome seria escolher
  a magia no lugar do ranking — a consulta fica com o núcleo nominal
  (`"explosão"`).
- **A grafia do usuário é preservada** quando o texto vem da pergunta
  (`"explosão"`, `"Bola de Fogo"`); a forma canônica da tabela é usada quando o
  termo vem do dado (`"curar ferimentos"`, `"Intimidação"`).

**Como o golden mede o interpretador.** `spec/ts/knowledge/interpreter.test.ts`
roda as 15 perguntas de `nl-eval.json` pela função e exige a **ferramenta** e o
**argumento decisivo** (`query`/`target`/`id`) iguais aos de `expectedCall`.
Filtros opcionais do golden (`limit`, `entityTypes`) não são comparados: são
refinamentos que a pergunta não necessariamente nomeia ("destreza bonus" não
diz "raça"), e o gate de rota continua sendo R2, que roda o `expectedCall`
exato. Além do golden, o spec tem uma unidade por regra (caixa/acento, typo via
sinônimo, vazio → `null`, sem regra → baseline) e a prova de determinismo
(duas chamadas, mesmo resultado).

## Esquema do caso

```json
{
  "id": "s9-1-itens-bonus-intimidacao",
  "source": "SPEC §9 #1",
  "question": "Quais itens dão bônus em Intimidação?",
  "reviewed": false,
  "call": { "tool": "search_effects", "args": { "target": "Intimidação", "entityTypes": ["item"], "limit": 50, "verbose": true } },
  "expect": {
    "mustInclude": ["item:bandana"],
    "mustExclude": [],
    "exhaustive": false,
    "minCount": 1,
    "fields": {
      "total": 1,
      "item:bandana": { "sources[0].page": 165, "matchedBy": ["description", "effect"] }
    }
  },
  "notes": "por que a expectativa é essa",
  "parity": { "fn": "searchKnowledge" }
}
```

Obrigatórios: `id`, `source`, `question`, `reviewed`, `call`,
`expect.{mustInclude, mustExclude, exhaustive, minCount}`. Opcionais: `fields`,
`notes`, `parity`, e as extensões de erro `expect.isError` /
`expect.messageIncludes`.

- `mustInclude` / `mustExclude` usam `type:id` (`item:bandana`, `arma:adaga`).
  Um `type` fora da lista pública reprova o teste de formato.
- `minCount` é o número mínimo de **resultados devolvidos** (`returned`), não o
  `total` antes do limite.
- `isError: true` afirma que a chamada é entrada inválida: o runner exige
  `isError`, `error`, `message` não vazio, os fragmentos de `messageIncludes`, e
  rejeita qualquer stack trace ou caminho de arquivo no payload. Casos de erro
  exigem `mustInclude: []` e `minCount: 0`.
- `parity.fn` reexecuta os mesmos `args` em
  `Knowledge.searchKnowledge|getEntity|searchEffects|searchRules` e compara, na
  ordem: ids `type:id`, `matchedBy` e fontes `(bookId, page)`. Divergência =
  falha.

### Mini-sintaxe de `fields`

`fields` tem dois níveis:

- chave de envelope (`returned`, `total`, `note`, `indexOccurrences[0].page`) —
  caminho relativo ao payload;
- chave `type:id` (`item:bandana`) — o valor é um mapa de caminhos relativo
  àquele resultado (ou à `entity`, no `get_entity`).

Dentro de um caminho:

| Sintaxe | Significado |
|---|---|
| `a.b` | chave `b` do objeto `a` |
| `a[0]` | primeiro elemento do array `a` |
| `a[*]` | projeção: todos os elementos (`sources[*].page` → `[401, 171]`) |

Comparação é igualdade profunda (ordem de arrays importa; ordem de chaves de
objeto não). **`null` significa "campo ausente"**: índice fora do array, chave
inexistente ou campo opcional omitido resolvem para `null`. `"entity.sources[1]": null`
prova, por exemplo, que a entidade tem exatamente uma fonte.

`results` vazio pode ser afirmado como `"results": []`; `effectEvidence[*].value`
projeta todos os valores de evidência — é assim que os casos de value gate
provam que nenhum número foi promovido.

## Cobertura

### Fixtures do SPEC §9 / §12

| Fixture | Caso(s) | Observação |
|---|---|---|
| #1 itens com bônus em Intimidação | `s9-1-search-effects-itens-intimidacao`, `s9-1-search-knowledge-itens-intimidacao` | três itens com +1 comprovado (`operation: "bonus"`); a `tonsura` (–5) é excluída. Revisado |
| #2 poderes que melhoram Intimidação | `s9-2-search-effects-poderes-intimidacao`, `s9-2-search-knowledge-poderes-intimidacao` | 15 por efeito, 18 por menção; a diferença é pré-requisito |
| #3 magias que mencionam Intimidação | `s9-3-magias-intimidacao` | quatro magias citam a perícia (duas dão +5); o caso lista exatamente essas quatro |
| #4 onde a regra de Intimidação é explicada | `s9-4-regra-intimidacao-pericia` | `matchKind: "content"` + ocorrência de índice órfã |
| #5 efeitos com bônus de +2 ou mais | `s9-5-efeitos-minvalue-2` | varredura aberta: 302 entidades, 50 devolvidas |
| #6 nome exato "Adaga" | `s9-6-nome-exato-adaga`, `s9-6-get-entity-adaga` | busca e lookup determinístico |
| #7 onde aparece "Allihanna" | `s9-7-allihanna-search`, `s9-7-allihanna-get-entity` | T20 EJA p. 103 |
| #8 requisitos do poder X | — | **lacuna conhecida** (ver abaixo) |
| #9 busca sem acento | `s9-9-acento-intimidacao` | mesmos ids/ordem do caso acentuado |
| #9 busca com caixa diferente | `s9-9-caixa-intimidacao` | idem, com `INTIMIDACAO` |
| #10 termo inexistente | `s9-10-termo-inexistente` | lista vazia + note, sem erro |
| #11 criaturas de ND ≥ 5 em Ameaças | — | **lacuna de contrato**: não há filtro por `nd` (ver abaixo) |
| #12 monstros mortos-vivos | `s12-12-criaturas-mortos-vivos` | busca textual; 49 dos 53 mortos-vivos entre os 50 primeiros |
| #13 criaturas com resistência a fogo | `s12-13-criatura-resistencia-fogo` | o dado chega por `get_entity`; `search_effects` não cobre criaturas por decisão |
| #14 onde o monstro X aparece | `s12-14-onde-aparece-mimico` | livro sem página: ainda não há índice de criaturas |

### Conteúdo novo do upstream (2026-12)

Casos acrescentados depois da mescla com o upstream (`docs/knowledge-query.md`
§20), um ou dois por tabela nova. Todos nascem `reviewed: false`.

| Tabela | Caso(s) | O que prova |
|---|---|---|
| `ameacas` (criaturas) | `s12-12`, `s12-13`, `s12-14`, `criatura-livro-basico-sem-fonte` | campos da ficha no payload; livro sem página inventada; `sources: []` para o livro básico sem índice |
| `complicacoes` | `complicacao-busca-covarde`, `complicacao-efeito-medo` | busca por tipo; efeito tipado alcançado por `search_effects` (conjunto fechado de 2) |
| `distincoes` | `distincao-get-entity-amazona`, `busca-amazona-tres-tipos` | campo curado `nivel_minimo`; mesmo nome em três tabelas e dois livros |
| `origens` regionais (Atlas) | `origem-regional-filtro-livro`, `origem-regional-sambur` | filtro `bookIds`; benefícios no payload curado |
| `itens_liturgicos` | `item-liturgico-sszzaas` | busca pela divindade; `fields.deities` |

### Superfícies e distinções epistêmicas

| Superfície | Caso(s) |
|---|---|
| as 4 ferramentas | `search_knowledge` (vários), `get_entity` (`s9-6-get-entity-adaga`, `s9-7-allihanna-get-entity`, `surface-get-entity-multifonte-espinhosa`, `surface-get-entity-ausente`), `search_effects` (`s9-1`, `s9-2`, `s9-5`, gates), `search_rules` (`s9-4`, `surface-search-rules-index-only`) |
| multi-fonte / multi-livro | `surface-get-entity-multifonte-espinhosa` — Ameaças p. 401 + T20 EJA p. 171 |
| `matchKind: "content"` | `s9-4-regra-intimidacao-pericia` |
| índice sem entidade inventada | `surface-search-rules-index-only` — ocorrência órfã p. 120 |
| evidência `structured` com número | `s9-1-search-effects-itens-intimidacao` (+1), `s9-2` (+1 de `olhos_vermelhos`) |
| prosa é `text_match`, sem valor | `surface-search-effects-prose-text-match` (+2 só na descrição) |
| value gate: total não é modificador | `etapa4-value-gate-cura-200` (`cura: 200`) |
| value gate: preço/custo não é modificador | `s9-5-efeitos-minvalue-2` (sem `custo_adaptacao`/`custo_pm`), `spec/ts/knowledge/effects.test.ts` |
| value gate: duração não é modificador | `s9-5-efeitos-minvalue-2` (venenos com `duracao_rodadas`), `spec/ts/knowledge/effects.test.ts` |
| value gate: `set_*` não é modificador | `etapa4-value-gate-set-carisma-20` (`set_carisma: 20`) |
| alvo por nome completo do atributo | `etapa4-value-gate-set-carisma-20` (`target: "Carisma"` acha `acc_carisma`, `target` do dado continua `"car"`) |
| ausência é dado | `surface-get-entity-ausente` (`found: false`) |
| entrada inválida é erro | `surface-erro-query-vazia` (`isError` sem stack) |
| paridade MCP × biblioteca | `parity-search-intimidacao-itens` |

### Camada NL→tool — as 15 perguntas de §18.4 e 5 do conteúdo novo

Pergunta crua, rota que o motor DEVE tomar e entidades que a resposta precisa.
R1 é a medição literal; R2 é o gate. A tabela abaixo é a fonte humana; o golden
executável é `eval/cases/nl-eval.json`.

| # | Pergunta (texto do usuário) | Rota esperada | Entidades exigidas (R2) |
|---|---|---|---|
| 1 | como faço minha personagem assustar alguém? | `search_knowledge` (pergunta crua) | `pericia:intimidacao` |
| 2 | qual armadura deixa o personagem mais assustador? | `search_effects target="Intimidação" entityTypes=["armadura"]` | `armadura:armadura_de_ossos` |
| 3 | o que o bárbaro ganha a cada nível? | `get_entity id="barbaro" type="classe"` | `classe:barbaro` |
| 4 | tem alguma poção que cura mais de 20 de vida de uma vez? | `search_knowledge query="curar ferimentos" types=["pocao"]` | `pocao:curar_ferimentos_maior`, `pocao:curar_ferimentos_maior2` |
| 5 | como funciona a penalidade de armadura? | `search_rules query="penalidade de armadura"` | `regra:penalidade_de_armadura` |
| 6 | quais perícias a druida é obrigada a treinar? | `get_entity id="druida" type="classe"` | `classe:druida` |
| 7 | intimidacao | `search_knowledge query="intimidacao"` | `pericia:intimidacao` |
| 8 | pericia de furtividade | `search_knowledge query="furtividade" types=["pericia"]` | `pericia:furtividade` |
| 9 | destreza bonus | `search_effects target="Destreza" entityTypes=["raca"]` | `raca:goblin`, `raca:hynne`, `raca:kobolds`, `raca:sulfure`, `raca:tengu` |
| 10 | qual poder de guerreiro aumenta atk e dano? | `search_effects target="ataque" entityTypes=["poder"]` | `poder:valentao_guerreiro` |
| 11 | qual raça tem visão no escuro e mais destreza? | `search_effects target="Destreza" entityTypes=["raca"]` | `raca:goblin`, `raca:kobolds`, `raca:sulfure` |
| 12 | como funciona o acerto crítico? | `search_rules query="acerto crítico"` | `regra:critico` |
| 13 | o que acontece quando fico abalado? | `get_entity id="abalado" type="condicao"` | `condicao:abalado` |
| 14 | quanto de vida o bárbaro tem no nível 1? | `get_entity id="barbaro" type="classe"` | `classe:barbaro` |
| 15 | qual magia faz uma explosão de fogo? | `search_knowledge query="explosão" types=["magia"]` | `magia:bola_de_fogo` |
| 16 | complicação de covarde | `search_knowledge query="covarde" types=["complicacao"]` | `complicacao:covarde` |
| 17 | distinção de amazona | `search_knowledge query="amazona" types=["distincao"]` | `distincao:amazona` |
| 18 | origem de sambur | `search_knowledge query="sambur" types=["origem"]` | `origem:agricultor_sambur` |
| 19 | criatura de morto-vivo | `search_knowledge query="morto-vivo" types=["criatura"]` | `criatura:carnical`, `criatura:alma_acorrentada` |
| 20 | qual o ND do mímico? | `search_knowledge` (pergunta crua) | `criatura:mimico` |

Observações de autoria:

- As perguntas 16–20 não vêm de usuário: foram escritas para cobrir as
  tabelas novas com as rotas que o interpretador já tem. São proteção contra
  regressão, não medição de qualidade. A medição do conteúdo novo com
  perguntas vagas está em `nl-vagas.json` (seção abaixo).
- O `interpretQuestion` reproduz 20/20 destas rotas (ver a seção acima); o
  comparador do spec olha ferramenta + argumento decisivo, não `limit`/filtros.
- O caso 7 é o controle da medição: não é linguagem natural, é um termo digitado
  como o usuário digitaria. Foi o único hit literal de §18.4.
- O caso 11 tinha `raca:tengu` na medição original, mas o dado registra
  `visao_na_penumbra` (não `visao_no_escuro`); o caso exige só as três raças com
  visão no escuro. `search_effects` não filtra por visão — daí o multihop.
- O caso 10 precisa de `class_id` + dois alvos (`ataque` e `dano`) + paginação;
  a rota registrada usa um dos alvos e exige `fields.class_id`/`fields.effects`
  para que a resposta possa aplicar o segundo filtro.
- O caso 4 exige as duas poções maiores: ambas curam acima de 20 PV e o número
  está na `description` (o payload de poção não expõe campo numérico).
- R3 registra os campos que a resposta precisa (`fields.hit_points`,
  `fields.progression`, `fields.data`, `fields.vision`, `description`, …) e
  **não reprova** quando falta — a cobertura é reportada para a lane de payload.

### Perguntas vagas — só medição

`nl-vagas.json` guarda as 20 perguntas da análise de embeddings de
2026-12-26 (as respostas certas e as reformulações são as da análise) e as
lacunas de rota do conteúdo novo. Cada pergunta é medida em três colunas,
contando a posição da primeira resposta certa entre os 10 primeiros:

| Coluna | Chamada | O que diz |
|---|---|---|
| crua | `search_knowledge` com a pergunta e o filtro de tipo | o mesmo desenho da análise, para comparar |
| interpretador | `interpretQuestion(pergunta)` e a chamada que ele escolhe | o que o motor faz hoje de ponta a ponta |
| reformulada | `search_knowledge` com as palavras do livro e o tipo | teto otimista da busca lexical |

Desde a melhoria de busca de 2026-12-26 o conjunto tem dois grupos:

- **ajuste** (21): as 20 da análise de embeddings e a lacuna do item
  litúrgico. Guiaram a melhoria, inclusive o vocabulário coloquial de
  `src/ts/knowledge/synonyms.ts`.
- **controle** (17): escritas **antes** de qualquer mudança, com as respostas
  escolhidas pelo nome do registro, sem rodar a busca. Nenhuma regra nem
  sinônimo foi escrito para elas. É o grupo que diz se a melhoria generaliza.

| Grupo | Coluna | Antes | Depois |
|---|---|---|---|
| ajuste | crua, com tipo | 8/21 | 17/21 |
| ajuste | **interpretador, de ponta a ponta** | **2/21** | **12/21** |
| ajuste | reformulada, com tipo | 20/21 | 20/21 |
| controle | crua, com tipo | 6/17 | 9/17 |
| controle | **interpretador, de ponta a ponta** | **1/17** | **4/17** |
| controle | reformulada, com tipo | 15/17 | 16/17 |

Leitura honesta: no ajuste a melhoria é grande porque o vocabulário foi escrito
para essas perguntas. O controle mostra o que generaliza, que é o ranking, o
tipo inferido da pergunta e os filtros de criatura: de 1 para 4. O que falta no
controle é vocabulário ("sumir" → invisível, "fala demais" → quieto) e
perguntas que não dizem o tipo. O detalhe está em `docs/knowledge-query.md` §22.

O spec não afirma nenhum desses números. Ele exige formato, que toda resposta
certa exista no banco e que a medição rode nas três colunas.

## Lacunas conhecidas e decisões de autoria

1. **#8 (requisitos do poder) não tem caso.** O contrato público não expõe
   `prerequisites`: `get_entity` devolve a entidade, mas o payload de
   `search_knowledge`/`search_rules` não inclui os requisitos e não há
   ferramenta para perguntá-los. Um caso aqui teria de chamar model internals,
   o que violaria "exercitar o contrato da IA". Fica registrado como lacuna de
   contrato, não como caso falso.
2. **Não existe filtro `operation: "neutral"`.** `EffectOperation` inclui
   `neutral`, mas `search_effects` aceita só `bonus | penalty | any` (schema
   publicado e validação da biblioteca). "Quais evidências são neutras?" não é
   perguntável hoje.
3. **`search_effects` não filtra por id.** Para provar um dado específico
   (o `cura: 200`), o caso consulta o literal `"200"` restrito a magias. O
   conjunto é fechado e verificável, mas o caminho é lexical, não estrutural.
4. **Campos de escrituração não são modificadores — resolvido.** Preço, custo em
   PM, peso, espaço, página, `roll_min`/`roll_max` e duração nunca viram
   `value`. A regra vale para o campo exato (`custo`, `preco`, …) e para o campo
   com qualificador (`custo_adaptacao: 200` em armadura completa, `custo_pm: 2`
   em botas aladas, `preco_base`, `espaco_ocupado`, `duracao_rodadas: 3` nos
   venenos). É prefixo ancorado no início da chave, então modificadores que
   apenas *contêm* a palavra continuam valendo (`reducao_custo_pm`,
   `reducao_custo_pm_magia`, `reducao_custo_pm_habilidade`,
   `reducao_penalidade_armadura`); no dado atual, nenhum `duracao_*`/`duration_*`
   é modificador. O texto do campo continua visível como evidência
   `unclassified` — só o número é descartado. Efeito nas varreduras sem alvo:
   `armadura_completa` e `botas_aladas` saíram por preço/custo, e os cinco
   venenos cujo único número era `duracao_rodadas` saíram por duração; a
   varredura `minValue: 2` caiu de 309 para 302 entidades.
5. **`search_knowledge` conta menções em pré-requisitos.** `brado_assustador`
   aparece em "poderes que citam Intimidação" (18), mas não em "poderes que a
   melhoram por efeito" (15) — `poderes.prerequisites` está fora do escopo de
   efeitos por decisão da Etapa 4. As duas perguntas são diferentes e os dois
   casos existem para isso.
6. **Páginas são as impressas.** Todas as expectativas de `sources[].page` vêm
   do índice remissivo já resolvido, nunca de offset de PDF.
7. **Nome completo e apelido de atributo são equivalentes — resolvido.** O dado
   escreve o alvo de duas formas: nome completo (`sabedoria`, `carisma`, em
   `racas.attribute_bonuses`/`bonus_atributo`) e apelido curto (`sab`, `car`, em
   `magias.effects[].attribute`). `search_effects` compara os dois como o mesmo
   atributo, por token inteiro: `target: "Carisma"` acha o `acc_carisma` (+4) e
   `target: "car"` acha o `bonus_atributo.carisma`; o mesmo vale para
   Força/`for`, Destreza/`des`, Constituição/`con`, Inteligência/`int`,
   Sabedoria/`sab`. O `target` da evidência continua sendo a grafia do DADO
   (`"car"` permanece `"car"`) — só a comparação é ampliada, nunca o texto. A
   ampliação é por grupo de apelidos, não por substring: `"int"` casa
   `inteligencia` como membro do grupo, enquanto `"intel"` não casa nada.

8. **SPEC §12 #11 (criaturas de ND ≥ 5) não tem caso.** O payload traz
   `fields.nd`, mas nenhuma ferramenta filtra por número de ficha: a pergunta
   só seria respondida lendo todas as criaturas do livro. Lacuna de contrato,
   como o #8.
9. **Criaturas ficam fora de `search_effects` por decisão** (§20.2, item 5 do
   registro de auditoria): a ficha traz totais, não modificadores. Por isso o
   #13 é provado por `get_entity`, e a busca textual "resistência a fogo" acha
   3 das 13 criaturas com `resistencias.fogo` entre as 50 primeiras.
10. **A busca por "morto-vivo" depende do texto.** Não há filtro por `tipo` de
    criatura; aparecem extras que casam por "vivo" no nome (`dejeto_vivo`) e
    faltam 4 dos 53 mortos-vivos entre os 50 primeiros.
11. **`item_liturgico` não tem aliases no registro.** "item litúrgico de
    sszzaas" não é roteado para o tipo e a resposta não aparece entre os 10
    primeiros; com o tipo filtrado, aparece em 2º. Medido em `nl-vagas.json`.
12. **Heróis, Deuses e Atlas ainda não têm índice remissivo.** Os casos do
    conteúdo novo afirmam o livro (`sources[0].bookId`) e, onde importa,
    `sources[0].page: null`. Quando o índice entrar, essas expectativas mudam
    de propósito.

## Como adicionar um caso

1. Faça a chamada real, sem inventar:
   `npx tsx scripts/validate-etapa5.ts call <tool> '<json>'` (ou um script
   temporário) e leia o payload.
2. Confira livro/página na fonte citada. Se a expectativa não bater com o
   payload, entenda o motivo antes de escrever o caso.
3. Acrescente o objeto em `eval/cases/knowledge-eval.json` com
   `reviewed: false`, `mustInclude`/`mustExclude`/`exhaustive`/`minCount` e, se
   ajudar a prova, `fields`.
4. Rode `npx tsx scripts/eval-knowledge.ts --case <id> --verbose` até ficar
   verde **sem afrouxar** a expectativa.
5. Rode `npx vitest run spec/ts/eval/` e `npx tsc --noEmit -p tsconfig.check.json`.
6. Atualize `updatedAt`; incremente `version` se o significado das expectativas
   mudou (não para acrescentar um caso isolado). Um caso só se torna gate de
   release depois da revisão humana.

## Como adicionar uma pergunta NL→tool

1. Escreva o texto **exato** do usuário em `question`. Não “conserte” a
   pergunta: o typo e a paráfrase são o dado.
2. Faça a chamada real e leia o payload (um script temporário com `callTool` ou
   `npx tsx scripts/eval-nl.ts --case <id> --verbose`). Descubra qual
   `expectedCall` (ferramenta + argumentos canônicos) devolve a entidade que
   responde, e qual é a causa do gap na busca crua (`cause`).
3. Preencha `expect.mustInclude` com `type:id` que existem no banco (o spec de
   formato verifica cada um com `get_entity`). `mustExclude` só quando a
   ausência for parte da resposta.
4. Declare em `expect.payloadFields` os caminhos que a resposta precisa. Eles
   são reportados por R3, não gateados.
5. Na `note`, diga qual campo carrega o texto cru quando `expectedCall.args` usa
   a forma canônica.
6. Rode `npx tsx scripts/eval-nl.ts --case <id> --verbose` até R2 ficar verde
   **sem afrouxar** a expectativa, depois `npx vitest run spec/ts/eval/` e
   `npx tsc --noEmit -p tsconfig.check.json`.
7. Atualize `updatedAt`; incremente `version` só se o significado das
   expectativas mudar.

Não fixe o resultado de R1 no spec nem no runner: ele é medido e reportado. Se
uma pergunta nova nascer já coberta pela busca crua, isso é informação — não é
motivo para ajustar um número.

## Limites

O conjunto é lexical e determinístico, como o motor. Ele prova presença,
ausência, páginas e a distinção entre dado estruturado e menção textual; não
mede "utilidade". Criaturas entraram com a mescla do upstream; os filtros por
número de ficha (ND, PV) ainda não existem no contrato. Uma resposta
plausível que não esteja em nenhuma expectativa não é detectada — por isso os
`extras` existem e por isso a revisão humana continua sendo o gate.

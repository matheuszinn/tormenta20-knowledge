# Conjunto de avaliação do Knowledge Engine

Perguntas de referência com resultado esperado, versionadas em JSON e
executáveis de duas formas:

1. **gate de CI** — `spec/ts/eval/knowledge-eval.test.ts`, que falha quando uma
   resposta muda para pior;
2. **relatório qualitativo** — `scripts/eval-knowledge.ts`, que imprime
   recall/precisão caso a caso para uma pessoa ler antes do release.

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

# gate de CI
npx vitest run spec/ts/eval/
```

Flags: `--json`, `--case <id>`, `--only-pending`, `--only-reviewed`,
`--verbose`, `--help`. `--case` não combina com os filtros de revisão.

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
| #1 itens com bônus em Intimidação | `s9-1-search-effects-itens-intimidacao`, `s9-1-search-knowledge-itens-intimidacao` | `bandana` é o único item com bônus comprovado |
| #2 poderes que melhoram Intimidação | `s9-2-search-effects-poderes-intimidacao`, `s9-2-search-knowledge-poderes-intimidacao` | 15 por efeito, 18 por menção; a diferença é pré-requisito |
| #3 magias que mencionam Intimidação | `s9-3-magias-intimidacao-vazio` | base tem ZERO; o caso afirma o vazio, não inventa |
| #4 onde a regra de Intimidação é explicada | `s9-4-regra-intimidacao-pericia` | `matchKind: "content"` + ocorrência de índice órfã |
| #5 efeitos com bônus de +2 ou mais | `s9-5-efeitos-minvalue-2` | varredura aberta: 302 entidades, 50 devolvidas |
| #6 nome exato "Adaga" | `s9-6-nome-exato-adaga`, `s9-6-get-entity-adaga` | busca e lookup determinístico |
| #7 onde aparece "Allihanna" | `s9-7-allihanna-search`, `s9-7-allihanna-get-entity` | T20 EJA p. 103 |
| #8 requisitos do poder X | — | **lacuna conhecida** (ver abaixo) |
| #9 busca sem acento | `s9-9-acento-intimidacao` | mesmos ids/ordem do caso acentuado |
| #9 busca com caixa diferente | `s9-9-caixa-intimidacao` | idem, com `INTIMIDACAO` |
| #10 termo inexistente | `s9-10-termo-inexistente` | lista vazia + note, sem erro |
| #11–#14 criaturas/NPC | — | **fora de escopo** (Etapa 0.5 cancelada; não há tabela `criaturas`) |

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

## Limites

O conjunto é lexical e determinístico, como o motor. Ele prova presença,
ausência, páginas e a distinção entre dado estruturado e menção textual; não
mede "utilidade" nem cobre criaturas/NPC (fora de escopo). Uma resposta
plausível que não esteja em nenhuma expectativa não é detectada — por isso os
`extras` existem e por isso a revisão humana continua sendo o gate.

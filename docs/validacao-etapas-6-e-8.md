# Roteiro de validação das Etapas 6 e 8

As duas Etapas estão implementadas e aguardam o mantenedor. Este roteiro junta
o que precisa ser conferido num caminho curto: um comando de resumo, a suíte,
uma revisão por amostra e as duas decisões que só o mantenedor toma. Nada aqui
marca Etapa como ✓; isso continua sendo feito à mão no SPEC depois da revisão.

Medição de 2026-12-26, na base de 4.503 registros (depois da mescla com o
upstream, `docs/knowledge-query.md` §20).

## 1. Preparar o banco

```bash
npm run seed
```

```bash
bundle exec rake build_db
```

## 2. Um comando de resumo

```bash
npx tsx scripts/validate-etapa6-8.ts
```

Saída esperada (exit 0):

| Etapa | Verificação | Resultado | Papel |
|---|---|---|---|
| 6 | golden de conhecimento | 33/33 ok, recall 1.000, precisão 1.000 em 13 casos exaustivos | gate |
| 6 | casos revisados por humano | 33/33 | decisão do mantenedor |
| 8 | R2, rota esperada → entidades | 20/20 | gate |
| 8 | interpretador escolhe a rota do golden | 20/20 | gate |
| 8 | R1, pergunta crua na busca | 17/20 | medição |
| 8 | R3, campos do payload | 37/37 | medição |
| 8 | perguntas vagas (ajuste), crua / interpretador / reformulada | 17/21 · 12/21 · 20/21 | medição |
| 8 | perguntas vagas (controle), crua / interpretador / reformulada | 9/17 · 4/17 · 16/17 | medição |

Os números de medição podem subir quando a busca melhorar; isso não é falha.

## 3. A suíte (baseline)

```bash
npm test
```

```bash
bundle exec rspec
```

```bash
npx tsx scripts/check-seeder-parity.ts
```

Em 2026-12-26, `npm test` deu 938 passed em 71 arquivos. A suíte Ruby e a
paridade não rodaram nesta máquina de trabalho (sem Ruby 3.3 instalado); esta
mudança não toca em Ruby, seeders nem schema, mas vale rodar as duas.

## 4. Revisão por amostra (a parte humana)

O gate de release do conjunto é `reviewed: true` (`docs/release.md` §5).

**Resultado da revisão de 2026-12-26:** 1, 2, 3 e 5 aprovados e marcados
`reviewed: true`. No 1, a aprovação foi para corrigir o caso: a chamada passou a
filtrar `operation: "bonus"` e a Tonsura (–5) virou `mustExclude`. O 4 foi
recusado: o –5 do Covarde precisa vir como número, então o caso segue
pendente. As pendências viraram dívida técnica em `docs/knowledge-query.md`
§21.4.

**Depois, ainda em 2026-12-26:** o mantenedor revisou os casos restantes num
cartão por vez e decidiu marcar **todos os 33** como `reviewed: true`,
`complicacao-efeito-medo` incluído; a dívida do –5 do Covarde continua em
§21.4. Não é preciso revisar os 33 de uma vez: estes cinco
cobrem as distinções que mais importam. Para cada um, rode o comando, leia o
payload e, se concordar, troque `reviewed` para `true` no
`eval/cases/knowledge-eval.json`.

| Caso | O que conferir |
|---|---|
| `s9-1-search-effects-itens-intimidacao` | a bandana dá +1 em Intimidação, e o número vem de campo estruturado |
| `s9-6-get-entity-adaga` | a página citada. Atenção: o livro básico ainda usa número de PDF (adaga 152 = impressa 146) |
| `s12-14-onde-aparece-mimico` | o livro é Ameaças de Arton e a página fica ausente, sem chute |
| `complicacao-efeito-medo` | Covarde e Temeroso são as únicas complicações com medo. O `-5` do Covarde aparece como `text_match`, sem valor: decidir se está certo |
| `busca-amazona-tres-tipos` | distinção, origem e poder com o mesmo nome, cada um com seu livro |

```bash
npx tsx scripts/eval-knowledge.ts --case s9-1-search-effects-itens-intimidacao --verbose
```

Para a Etapa 8, leia a tabela das perguntas vagas e três perguntas do golden NL:

```bash
npx tsx scripts/eval-nl-vagas.ts
```

```bash
npx tsx scripts/eval-nl.ts --case nl-2-armadura-assustadora --verbose
```

## 5. As decisões do mantenedor

**Etapa 6.** Os entregáveis estão verdes e os 33 casos estão revisados
(2026-12-26). Falta o mantenedor decidir o fechamento da Etapa.

**Etapa 8.** As perguntas que nomeiam o que procuram funcionam: o golden NL tem
rota e resposta certas em 20/20. Para as vagas, o mantenedor decidiu melhorar a
busca antes de fechar (2026-12-26). Depois da melhoria (`docs/knowledge-query.md`
§22), de ponta a ponta: 12/21 no grupo de ajuste e 4/17 no controle, que não
guiou nenhuma regra.

**Fechada em 2026-12-26.** O mantenedor decidiu fechar a Etapa 8 com esses
números, com o controle registrado como limite da busca lexical
(`docs/knowledge-query.md` §22.6).

## 6. Lacunas conhecidas (não bloqueiam os gates)

Detalhes em `eval/README.md`, "Lacunas conhecidas".

- Não há filtro por ND, PV ou `tipo` de criatura (SPEC §12 #11 sem caso).
- Criaturas ficam fora de `search_effects` por decisão (§20.2, item 5).
- `item_liturgico` não tem aliases, então o interpretador não roteia para ele.
- Heróis, Deuses e Atlas não têm índice remissivo: livro sem página.
- As perguntas vagas e suas respostas foram escritas pela mesma pessoa que viu
  os dados; a coluna reformulada é otimista.

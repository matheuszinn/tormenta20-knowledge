# Fontes de bônus por perícia, filtradas pelo personagem — design

Data: 2026-12-26. Origem: brainstorm com o mantenedor depois do release 2.0.0.
Concretiza os itens A e B do SPEC §16 ("Depois do 2.0") para as perícias e os atributos.

## 1. Intenção

O mantenedor monta personagens com uma IA ligada ao MCP. O caso real que
puxou o trabalho foi "montar um boneco com muito bônus em Enganação": raça e
classe já escolhidas, e a pergunta era **tudo que eu posso pegar para subir
essa perícia**. Ele mesmo escolhe as opções; a soma automática ("+14 no nível
10") fica para depois.

**Escopo confirmado em 2026-12-26: as 29 perícias e os 6 atributos numa
entrega só** ("todas", "primeira logo", "isso, todas"). Enganação foi o caso
que puxou a conversa, não o limite.

O diferencial frente ao Fichas de Nimb (levantamento de 2026-12-26, commit
`d008c14`): o Nimb já filtra poderes por pré-requisito, mas conta requisito em
texto como cumprido, não tem API e não cita livro/página, e só soma bônus de
uma ficha montada. Aqui a resposta é consultável por uma IA, cada fonte cita
livro e página e o que não dá para verificar é dito como tal.

## 2. Estado de hoje (medido em 2026-12-26)

`searchEffects({ target: "Enganação" })` devolve 71 fontes:

- só 18 com valor numérico (`structured`); o maior é Disfarce Ilusório (+10,
  só para disfarce);
- 55 sem página (Heróis, Deuses e Atlas não têm índice; Pequeno e
  Rechonchudo e Sombras Profanas saem sem fonte);
- Carisma (atributo da perícia) não aparece;
- bônus fixo e situacional vêm misturados.

Estrutura relevante:

- Habilidades raciais são linhas de `poderes` (`type = habilidade_de_raca`,
  262) sem coluna de raça; a ligação é inversa, por `racas.racial_abilities`
  (lista de ids). `racas.skill_bonuses` está vazio nas 52 raças.
- `poderes_de_raca` (77) usam pré-requisito tipado `{"type":"race",…}`.
- `poder_concedido` liga à divindade por `deities`; `poder_classe` por
  `class_id`; nível por pré-requisito tipado `character_lvl`/`character_level`.
- Pré-requisitos em `poderes`: 867 em lista tipada, 320 só texto, 725 vazios.
  O vocabulário tipado tem erros (`fearute_actived`, `character_lvl` ×
  `character_level`, `skill_training` × `trained_skill`).
- `searchEffects` já aceita `classId` e `originId` como filtro (não como
  anotação).

## 3. Objetivos

0. Os alvos são as **29 perícias** de `pericias` e os **6 atributos**.
1. Para uma perícia-alvo, uma consulta devolve **todas** as fontes, inclusive
   habilidades raciais (identificadas pela raça) e o atributo-chave da perícia.
2. Cada fonte traz livro e página (`sources`) e a classe de evidência atual.
3. Cada fonte diz se o bônus é **fixo** ou **situacional**, com o texto da
   condição quando houver ("para disfarce").
4. Com um personagem informado (`raca`, `classe`, `nivel`, `divindade`), cada
   fonte diz **pode pegar**, **não pode** (com o motivo) ou **não classificado**.
   Nada é escondido por não ter sido verificado.
5. O mesmo resultado sai pela biblioteca, pelo MCP e pelo REST (`callTool`,
   payload idêntico, como hoje).

## 4. Não-objetivos

- Somar o total do personagem e as regras de acúmulo.
- Comparar combinações de raça/classe ("qual raça dá mais Enganação").
- Revisar registros que não aparecem em nenhum dos 35 alvos (Defesa, PV,
  ataque, dano etc. ficam para depois).
- Embeddings, LLM no repositório.
- Contêiner/pipeline (item C), que segue separado.

## 5. Anti-objetivos (falha mesmo funcionando)

- Promover prosa a número: um `+N` sem campo numérico conferido no livro.
- Esconder uma fonte porque o pré-requisito não foi entendido.
- Inventar página. Sem página conferida, a fonte cita só o livro (regra atual).
- Um seeder divergir do outro (paridade tem de seguir zerada).

## 6. Abordagens consideradas

1. **Dado primeiro, tudo de uma vez**: estruturar os 1.201 bônus em prosa, os
   bônus raciais e as páginas de Heróis/Deuses antes de mexer na busca.
   Base sólida, mas semanas sem resultado visível.
2. **Uma perícia de cada vez, de ponta a ponta** — escolhida primeiro pelo
   mantenedor em 2026-12-26 e depois **ampliada para todas as perícias numa
   entrega só**. Fica o jeito de trabalhar (cada lote validado antes do
   próximo), não o tamanho da entrega. Cada perícia corrige só os seus registros,
   ganha o contrato novo e fecha com avaliação revisada. A cobertura cresce
   aos poucos; a primeira resposta boa sai logo, e cada fatia é uma etapa
   validável (AGENTS.md).
3. **Filtro primeiro, sobre o dado de hoje**: rápido, mas a resposta seguiria
   sem raças, sem Carisma e com 55/71 sem página.

## 7. O desenho

### 7.1 Escopo e etapas

Medido em 2026-12-26 com `searchEffects` nos 35 alvos: **1.520 registros
distintos** (2.447 pares alvo×registro), **323 com valor numérico** e
**1.067 sem página**. É o tamanho do trabalho de dado.

Uma entrega, em etapas validadas uma a uma (AGENTS.md):

1. **Contrato e elegibilidade** (7.3, 7.4), ligação raça → habilidade e
   conserto do vocabulário tipado. Funciona para os 35 alvos com o dado de
   hoje; o que não estiver revisado sai `situational: null` e
   `nao_classificado` onde couber.
2. **Revisão de dado em lotes por atributo**: Carisma (o atributo e as suas
   perícias, começando por Enganação), depois Sabedoria, Destreza,
   Inteligência, Força e Constituição. Cada lote revisa valor, condição,
   página e pré-requisito dos registros que aparecem nos seus alvos, e fecha
   com os casos de avaliação do lote revisados pelo mantenedor.
3. **Release** quando os seis lotes estiverem validados.

Carisma entra completo no primeiro lote, então o boneco de Enganação sai
respondido por inteiro. Um registro que aparece em vários alvos é revisado uma
vez, no primeiro lote em que aparece.

### 7.2 Dado, por lote

Para cada registro que aparece (ou deveria aparecer) na busca de um alvo do lote:

- **Valor**: quando o livro dá um número, ele vai para o campo estruturado do
  JSON (na convenção da pasta, AGENTS.md), conferido no PDF de `books/`.
- **Condição**: o bônus situacional ganha um campo com o texto da condição; o
  nome e a forma do campo seguem a convenção de efeitos já existente da
  tabela (decisão do builder, ver §9).
- **Página**: conferida no PDF, em folio impresso, via `indice_remissivo`
  (abrindo o arquivo de índice de Heróis/Deuses quando ainda não existir).
  Página de livro básico ainda em número de PDF é convertida ao tocar
  (regra do AGENTS.md). Atlas de Arton não tem PDF em `books/`: suas fontes
  citam só o livro até haver acesso.
- **Fontes que faltam**: o que o livro dá e a busca não acha (raças, itens) é
  acrescentado.
- **Pré-requisitos** desses registros: normalizados para a lista tipada; o que
  for prosa de verdade fica marcado como não normalizável.

Na etapa 1, também: o conserto do vocabulário tipado (unificar
`character_lvl`/`character_level`, `skill_training`/`trained_skill`, corrigir
`fearute_*` etc.) **na tabela inteira, no seeder** (os dois, com paridade),
para não mexer em centenas de JSON vindos do upstream e não inflar as
divergências do sync. *(Decisão do redator.)*

Ligação raça → habilidade racial: vale toda forma que o dado já tem —
`racas.racial_abilities` (fixa), `available_chosen_abilities` (escolha),
`ability_swap.options` (troca, ex. as `heranca_de_*` de aggelus e sulfure) e
a pasta `poderes/habilidades_de_raca/<raca>/` (ex.
`nagah/carisma_por_enganacao.json`). Hoje 85 das 262 habilidades raciais não
estão em nenhum `racial_abilities`. *(Decisão do redator.)*

### 7.3 Contrato

`search_effects` (biblioteca, MCP, REST) ganha:

- **argumento** `character?: { raca?, divindade?, nivel?, classes?: [{ id, nivel }] }`
  (ids; `nivel` é o nível de personagem; `classes` é lista para não quebrar o
  contrato com multiclasse, e um personagem de uma classe só manda uma
  entrada). Requisito de nível de classe que hoje só está em `note`
  ("5º nível de frade") vira requisito tipado de nível de classe.
  *(Decisão do redator.)*
- **por resultado**:
  - `situational: true | false | null` e `condition?: string`. `null` quer
    dizer **não revisado**: todo registro ainda não revisado por um lote sai
    `null`, nunca `false` por omissão. *(Decisão do redator.)*
  - `grantedBy?` para habilidades raciais: `{ raca, forma: "fixa" | "escolha" | "troca" }`;
  - com `character`: `eligibility: "cumpre" | "nao_cumpre" | "nao_classificado"`
    e `unmetRequirements[]` (cada um com o requisito e o motivo legível);
- **o atributo-chave** da perícia (de `pericias.atributo`) como entrada no
  resultado, apontando para as fontes de bônus daquele atributo (como o
  `search_effects` de atributo já devolve hoje).

`character` **anota, não filtra**. `classId`/`originId` continuam como estão.
A descrição da ferramenta no MCP explica os três estados.

### 7.4 Avaliação de elegibilidade

Ordem de verificação por fonte:

1. Habilidade racial: cumpre se a `raca` do personagem a concede em qualquer
   forma (fixa, escolha ou troca; a forma vem em `grantedBy`, então "cumpre,
   se escolhida" fica visível sem um quarto estado); não cumpre se nenhuma
   ligação aponta para a raça do personagem.
2. `class_id`, `deities`, `origin_id`, `distincao_id` presentes: comparam
   com o personagem; origem e distinção sem campo no personagem →
   `nao_classificado`.
3. Pré-requisitos tipados de raça, classe, nível de personagem, nível de
   classe e divindade: comparam.
4. Qualquer outro requisito (poder, atributo, perícia treinada, magia) ou
   requisito em texto → `nao_classificado`, com o requisito listado.
5. Sem requisito nenhum → `cumpre`.

Um único requisito não cumprido torna a fonte `nao_cumpre`; senão, um único
não classificado a torna `nao_classificado`.

### 7.5 Pronto quando (por lote)

- Um caso de avaliação por alvo do lote em `eval/` com as fontes esperadas,
  revisado pelo mantenedor (35 casos ao todo); ao menos um personagem de
  exemplo por lote com elegibilidade esperada.
- Toda fonte dos alvos do lote com `sources`; página quando conferida.
- `scripts/validate-<lote>.ts` contra o banco real; suites e paridade verdes;
  payload igual em biblioteca, MCP e REST.
- Estado e exceções em `docs/knowledge-query.md`, numa seção nova.

## 8. Restrições

- JSON é a fonte da verdade; os dois seeders mudam juntos; paridade zerada.
- Classes de evidência e regra de proveniência (AGENTS.md) não mudam.
- `needs_review` bloqueia o build: não usar para marcar trabalho em andamento.
- Uma etapa por vez; nada marcado ✓ no SPEC antes da validação.

## 9. Fica com o builder

- Onde guardar `situational`/`condition` no JSON e no banco, dentro da
  convenção de cada pasta.
- Se o vocabulário tipado é corrigido no JSON ou no seeder.
- A forma exata de `unmetRequirements` e os nomes finais dos campos,
  desde que sigam o resto do contrato.
- Como resolver o atributo-chave dentro do resultado (entrada própria ou
  campo no envelope).

## 10. Separado deste design

Um 2.0.1 com consertos pequenos, independente dos lotes: o Ruby abrir o
banco distribuído em WAL (`src/ruby/tormenta20/database.rb:130`), os
workflows de publicação sem testes, e "Defesa"/"def" darem resultados
disjuntos (`src/ts/knowledge/effects.ts:245-256`).

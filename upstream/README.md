# Acompanhar o upstream sem deixar de ser nosso

Este projeto nasceu de [YggdrasilGeekNetwork/tormenta20](https://github.com/YggdrasilGeekNetwork/tormenta20)
e continua recebendo o que sai de lá. O nosso é a base: o que corrigimos aqui
não volta atrás, e o que só existe aqui não some.

| Arquivo | O que é | Quem edita |
|---|---|---|
| `sync.json` | endereço do upstream e o último commit que já incorporamos | o script |
| `regras.json` | exceções: caminhos, nomes de campo, valores e quem vence | você |
| `DIVERGENCIAS.md` | tudo em que os dois lados discordaram na última rodada | o script |

## Como a mescla decide

A comparação é campo a campo, com três versões: o upstream que já tínhamos (a
base), o nosso de hoje e o upstream novo.

| Situação | Resultado |
|---|---|
| só o upstream mudou o campo | entra o do upstream |
| só nós mudamos o campo | fica o nosso |
| o campo está vazio aqui | entra o do upstream |
| o upstream esvaziou um campo que não mexemos | fica vazio |
| o campo não existe lá | fica o nosso |
| os dois mudaram | fica o nosso, e o caso vai para `DIVERGENCIAS.md` |
| os dois criaram o mesmo registro | entra o do upstream, preservando `id`, `page`, `livro_id` e os campos que só nós temos |
| o upstream apagou | fica o nosso, e o caso vai para `DIVERGENCIAS.md` |

## Só ver o que há de novo

```bash
git remote add upstream https://github.com/YggdrasilGeekNetwork/tormenta20.git  # só na primeira vez
git fetch upstream
npm run sync:upstream
```

Sem `--aplicar`, nada é escrito.

## Trazer dados e código

```bash
git switch -c integra-upstream
git merge --no-commit --no-ff upstream/main

# Os dados não usam a mescla de texto do git: volte ao nosso e rode o script.
git rm -rfq src/json
git checkout HEAD -- src/json
npm run sync:upstream -- --aplicar
git checkout upstream/main -- src/json/tabelas/README.md
git add src/json upstream

# Resolva os conflitos de código (schema, seeders, modelos, docs) e confira.
rm -f db/tormenta20.sqlite3 && npm run seed
npx tsx scripts/check-seeder-parity.ts
npm test
bundle exec rspec
git commit
```

Leia `DIVERGENCIAS.md` antes do commit. Quando o upstream estiver certo, não
corrija o JSON à mão: registre a exceção em `regras.json` e rode de novo.

## Regras

- `caminhos`: arquivo ou pasta com outro nome aqui (`racas/kobold.json` → `racas/kobolds.json`).
- `chaves`: campo com outro nome aqui (`devocao` → `devotos`).
- `ortografia`: grafia corrigida em nomes de campo (`resistence` → `resistance`).
- `valores`: vocabulário nosso para um valor (`penumbra` → `baixa_luminosidade`).
- `sempreNosso`: campos que nunca vêm de lá quando já preenchidos.
- `preferirUpstream` e `preferirNosso`: quem vence num registro ou pasta. Sempre com `motivo`.

Tabela nova no upstream entra nos dados sozinha (a pasta nova chega em
`src/json`), mas só vai ao banco depois de declarada. Os testes avisam:
`seeder_cobertura_pastas` e `registro.test.ts` falham com uma pasta de JSON sem
tabela. Os passos:

1. `db/schema.sql`: a tabela. Para uma tabela no formato do upstream (chave do
   JSON = nome da coluna), cada chave vira uma coluna.
2. `src/schema/tabelas.json`: uma entrada com `seed: "simples"` e `colunas`
   (coluna → valor quando o JSON omite). Os dois seeders, a busca, o
   `search_effects` (se houver `colunasDeEfeito`), o interpretador (`aliases`) e
   as descrições do MCP passam a ver a tabela sem outra edição.
3. O tipo em `EntityType` (`src/ts/knowledge/types.ts`) e em `UNION_SEM_NPC`
   (`spec/ts/registro.test.ts`).
4. Os modelos: TS (`src/ts/models/`, `src/ts/index.ts`, `TABLE_TO_MODEL` em
   `search.ts` e, com efeito, em `effects.ts`) e Ruby (`src/ruby/tormenta20/models/`,
   acessor em `src/ruby/tormenta20.rb`).

Se o formato pedir transformação, a entrada é `seed: "proprio"` e a função de
seed vai nos dois seeders. A lista completa está em "Adding a table", no
`AGENTS.md`.

## Registros nossos a conferir

Existem só aqui. Uma busca pelo nome no texto do PDF de Ameaças de Arton e no do
livro básico não achou os primeiros. Nada foi apagado: a decisão é de quem
mantém os dados.

- **Sem ocorrência nos livros.** Materiais: `casca_de_carapaca`,
  `concha_do_dragao_marinho`, `coral_de_namalkah`, `escamas_de_wyrm`,
  `fio_de_seda_monstro`, `madeira_de_tronco_de_ferro`, `metal_meteorico`,
  `osso_de_megalokk`, `prata_draconica`. Melhorias: `anatomia_monstruosa`,
  `camuflada`, `sedenta`.
- **Aparece só como regra de fabricação, não como material:** `couro_de_lendas`.
- **Não confirmados.** Materiais: `marfim_de_mamute`, `obsidiana_de_doherimm`,
  `pederneira_vulcanica`. Melhorias: `envenenada`, `improvavel`.
- **Repetida:** a melhoria `macabra` é a `macabro` do livro básico em versão
  resumida, sem a penalidade de –2 em Diplomacia.
- **Habilidades raciais que parecem sobra de extração:** `tesouro_metade_*`,
  `devocao_*`, `metade`, `wynna`, `vegetal`, `equipamento_katana`.

# Índice Remissivo — TypeScript

```ts
import { IndiceRemissivo } from 'biblioteca-de-tanna-toh'
```

## Atributos

| Propriedade | Tipo | Descrição |
|-------------|------|-----------|
| `id` | `string` | Chave primária |
| `livroId` | `string` | FK para `Livro` |
| `termo` | `string` | Termo como aparece no índice |
| `pagina` | `number` | Número da página |
| `tabela` | `string \| null` | Tabela do registro vinculado |
| `registroId` | `string \| null` | ID do registro vinculado |
| `associado` | `boolean` | `true` se tem registro vinculado |

## Queries

```ts
IndiceRemissivo.all()
IndiceRemissivo.doLivro("t20_eja").all()
IndiceRemissivo.paraTabela("classes").all()
IndiceRemissivo.associados().all()
IndiceRemissivo.naoAssociados().all()
IndiceRemissivo.buscarTermo("espada").all()
IndiceRemissivo.count()

// combinado via Query builder
IndiceRemissivo.query()
  .where("livro_id = ?", "t20_eja")
  .where("tabela = ?", "classes")
  .order("pagina")
  .all()
```

## BookReference via modelos

Todos os modelos expõem `bookReference()` que consulta este índice internamente:

```ts
import { Classe, Magia, Raca, Tabela } from 'biblioteca-de-tanna-toh'

Classe.find("guerreiro")?.bookReference()
// => { livro: "Tormenta 20 - Edição Jogo do Ano", pagina: 70, formatted: "T20 - EJA, p. 70", … }

Magia.find("bola_de_fogo")?.bookReference()
// => { ..., pagina: 188, formatted: "T20 - EJA, p. 188", … }

Raca.find("elfo")?.bookReference()
// => { ..., pagina: 28, formatted: "T20 - EJA, p. 28", … }

Tabela.find("jogatina_resultados")?.bookReference()
// => null  (a tabela existe, mas não tem entrada no índice remissivo)
```

## Exemplos

```ts
// Páginas de todas as classes indexadas
IndiceRemissivo.query()
  .where("tabela = ?", "classes")
  .order("pagina")
  .all()
  .forEach(e => console.log(`${e.registroId}: p. ${e.pagina}`))

// Termos gerais (sem registro vinculado) sobre combate
IndiceRemissivo.naoAssociados()
  .where("termo LIKE ?", "%combate%")
  .all()
  .forEach(e => console.log(`${e.termo}: p. ${e.pagina}`))
```

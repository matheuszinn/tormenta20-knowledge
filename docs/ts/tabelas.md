# Tabelas — TypeScript

```ts
import { Tabela } from 'biblioteca-de-tanna-toh'
```

Tabelas de referência do livro (resultados de teste, listas de rolagem, progressão). **1 registro** na base (`tabelas`): `jogatina_resultados`.

## Atributos

| Propriedade | Tipo | Descrição |
|-------------|------|-----------|
| `id` | `string` | Identificador único |
| `name` | `string` | Nome da tabela |
| `description` | `string \| null` | Para que a tabela serve |
| `headers` | `string[]` | Rótulos das colunas |
| `rows` | `unknown[][]` | Linhas da tabela |
| `data` | `Record<string, unknown>` | Campos do JSON sem coluna própria (`{}` quando não há) |
| `livroId` | `string` | Livro de origem (`t20_eja`, `ameacas_de_arton`, `herois_de_arton`, `deuses_de_arton`, `atlas_de_arton`) |

## Queries

```ts
Tabela.all()
Tabela.find("jogatina_resultados")
Tabela.first()
Tabela.last()
Tabela.count()

// via Query builder
Tabela.query()
  .where("name LIKE ?", "%Jogatina%")
  .all()
```

## Métodos de Instância

```ts
const tabela = Tabela.find("jogatina_resultados")!

tabela.name        // => "Resultados de Jogatina"
tabela.description // => "Resultados de um teste de Jogatina para o uso Apostar."
tabela.headers     // => ["Teste", "Ganho"]
tabela.rows        // => [{ Teste: "9 ou menos", Ganho: "Nenhum" }, …]

tabela.bookReference()  // => null neste registro (a tabela não está no índice remissivo)
```

## Exemplos

```ts
// Imprimir a tabela como texto
const tabela = Tabela.find("jogatina_resultados")!
console.log(tabela.headers.join(" | "))
tabela.rows.forEach(row => console.log(Object.values(row as Record<string, string>).join(" | ")))
```

## Notas

- O tipo declarado de `rows` é `unknown[][]`, mas o dado atual é uma **lista de objetos indexados pelo header** (`{ "Teste": "9 ou menos", "Ganho": "Nenhum" }`). Trate como `Record<string, string>[]` ao consumir este registro; não assuma a forma de array posicional.
- `bookReference()` / `bookReferences()` existem em todos os models, mas só devolvem valor quando há entrada em `indice_remissivo` — hoje `tabelas` não tem nenhuma.

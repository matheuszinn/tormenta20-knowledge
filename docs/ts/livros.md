# Livros — TypeScript

```ts
import { Livro } from 'biblioteca-de-tanna-toh'
```

## Atributos

| Propriedade | Tipo | Descrição |
|-------------|------|-----------|
| `id` | `string` | Identificador único (ex: `"t20_eja"`) |
| `name` | `string` | Nome completo |
| `nomeCurto` | `string` | Abreviação (ex: `"T20 - EJA"`) |

## Queries

```ts
Livro.all()
Livro.find("t20_eja")
Livro.count()
```

## Livros Disponíveis

| ID | `name` | `nomeCurto` | Entradas no índice |
|----|--------|-------------|--------------------|
| `ameacas_de_arton` | Tormenta 20 - Ameaças de Arton | T20 - Ameaças | 292 |
| `atlas_de_arton` | Atlas de Arton | T20 - Atlas | 0 |
| `deuses_de_arton` | Deuses de Arton | T20 - Deuses | 0 |
| `herois_de_arton` | Heróis de Arton | T20 - Heróis | 0 |
| `t20_eja` | Tormenta 20 - Edição Jogo do Ano | T20 - EJA | 1802 |

Total: 5 livros e 2094 entradas em `IndiceRemissivo`.

Heróis, Deuses e Atlas ainda não têm índice remissivo: `bookReference()` é `null` nesses registros, e o livro vem de `livroId`.

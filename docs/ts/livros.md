# Livros — TypeScript

```ts
import { Livro } from 'tormenta20'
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
| `ameacas_de_arton` | Tormenta 20 - Ameaças de Arton | T20 - Ameaças | 289 |
| `t20_eja` | Tormenta 20 - Edição Jogo do Ano | T20 - EJA | 1796 |

Total: 2 livros e 2085 entradas em `IndiceRemissivo`.

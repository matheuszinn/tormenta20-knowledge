# Perícias — TypeScript

```ts
import { Pericia, type PericiaAtributo } from 'biblioteca-de-tanna-toh'
```

Perícias do sistema: atributo governante, exigência de treinamento, penalidade de armadura e usos descritos. **29 registros** na base (`pericias`).

## Atributos

| Propriedade | Tipo | Descrição |
|-------------|------|-----------|
| `id` | `string` | Identificador único |
| `name` | `string` | Nome da perícia |
| `atributo` | `PericiaAtributo` | Atributo governante |
| `trainedOnly` | `boolean` | `true` se só pode ser usada treinada |
| `armorPenalty` | `boolean` | `true` se sofre penalidade de armadura |
| `resistanceSkill` | `boolean` | `true` se é usada como teste de resistência |
| `description` | `string \| null` | Descrição da perícia |
| `uses` | `unknown[]` | Usos, cada um com `name`, `cd`, `trained_only` e `description` |
| `data` | `Record<string, unknown>` | Campos do JSON sem coluna própria (`{}` quando não há) |
| `livroId` | `string` | Livro de origem (`t20_eja`, `ameacas_de_arton`, `herois_de_arton`, `deuses_de_arton`, `atlas_de_arton`) |

## Tipos (`PericiaAtributo`)

`"FOR"` · `"DES"` · `"CON"` · `"INT"` · `"SAB"` · `"CAR"`

## Queries

```ts
Pericia.all()
Pericia.byAtributo("CAR").all()
Pericia.trainedOnlySkills().all()
Pericia.withArmorPenalty().all()
Pericia.resistanceSkills().all()

// combinando filtros
Pericia.query()
  .where("atributo = ?", "DES")
  .where("trained_only = ?", 1)
  .order("name")
  .all()

Pericia.find("diplomacia")
Pericia.count()
```

## Métodos de Instância

```ts
const pericia = Pericia.find("diplomacia")!

pericia.atributo        // => "CAR"
pericia.trainedOnly     // => false
pericia.armorPenalty    // => false
pericia.resistanceSkill // => false

pericia.uses            // => [{ name: "Barganha", cd: null, trained_only: false, description: "…" }, …]

pericia.bookReference()
// => { livro: "Tormenta 20 - Edição Jogo do Ano", pagina: 124, formatted: "T20 - EJA, p. 124", … }
```

## Exemplos

```ts
// Perícias de Carisma
Pericia.byAtributo("CAR").all().forEach(p => console.log(p.name))

// Quais perícias um personagem sem treinamento não pode usar
Pericia.trainedOnlySkills().all().forEach(p => console.log(p.name))

// Testes de resistência
Pericia.resistanceSkills().all().forEach(p => console.log(p.name))
```

## Notas

- `uses` é uma lista de objetos, não de strings — cada uso tem `name`, `cd` (pode ser `null`), `trained_only` e `description`.
- `trainedOnly`, `armorPenalty` e `resistanceSkill` vêm de colunas `INTEGER` (0/1) convertidas para `boolean` na leitura.

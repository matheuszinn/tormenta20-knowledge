# Classes — TypeScript

```ts
import { Classe } from 'biblioteca-de-tanna-toh'
```

## Atributos

| Propriedade | Tipo | Descrição |
|-------------|------|-----------|
| `id` | `string` | Identificador único |
| `name` | `string` | Nome da classe |
| `initialHp` | `number` | PV inicial (nível 1) |
| `hpPerLevel` | `number` | PV por nível |
| `mpPerLevel` | `number` | PM por nível |
| `isConjurador` | `boolean` | `true` se a classe conjura magias |
| `spellcasting` | `Record<string,unknown> \| null` | Dados de conjuração, ou `null` |
| `mandatorySkills` | `unknown[]` | Perícias obrigatórias |
| `chooseSkillsAmount` | `number` | Quantidade de perícias a escolher |
| `availableSkills` | `unknown[]` | Pool de perícias para escolha |
| `weaponProficiencies` | `string[]` | Categorias de armas |
| `armorProficiencies` | `string[]` | Categorias de armaduras |
| `shieldProficiency` | `boolean` | Proficiência em escudos |
| `abilities` | `unknown[]` | Habilidades de classe por nível |
| `powers` | `unknown[]` | Poderes desbloqueáveis |
| `progression` | `unknown[]` | Tabela de progressão |
| `data` | `Record<string, unknown>` | Campos do JSON sem coluna própria (`{}` quando não há) |
| `livroId` | `string` | Livro de origem (`t20_eja`, `ameacas_de_arton`, `herois_de_arton`, `deuses_de_arton`, `atlas_de_arton`) |

## Queries

```ts
Classe.all()
Classe.conjuradores().all()   // ver nota abaixo: hoje devolve 0 linhas
Classe.find("guerreiro")
Classe.count()
```

> **Lacuna de dado:** `classes.spellcasting` é `NULL` nas 16 classes, porque
> os JSONs em `src/json/classes/` não têm essa chave. Por isso
> `Classe.conjuradores()` **não devolve nenhuma linha** — é falta de dado na
> fonte, não bug de código. `mana_points` não serve de substituto, porque toda
> classe ganha PM por nível.

## Exemplos

```ts
const guerreiro = Classe.find("guerreiro")!
guerreiro.initialHp          // 20
guerreiro.hpPerLevel         // 5
guerreiro.isConjurador       // false

// Classes conjuradoras com PM/nível
// (hoje vazio — `spellcasting` é NULL nas 16 classes; ver a nota de lacuna)
Classe.conjuradores().all().forEach(c => {
  console.log(`${c.name}: ${c.mpPerLevel} PM/nível`)
})

// Classes com proficiência em armadura pesada
Classe.all()
  .filter(c => c.armorProficiencies.includes("pesadas"))
  .forEach(c => console.log(c.name))

// Ordenar por PV inicial
Classe.all()
  .sort((a, b) => b.initialHp - a.initialHp)
  .forEach(c => console.log(`${c.name}: ${c.initialHp} PV`))
```

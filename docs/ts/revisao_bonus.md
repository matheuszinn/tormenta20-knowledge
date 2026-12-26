# Revisão de Bônus — TypeScript

```ts
import { RevisaoBonus } from 'biblioteca-de-tanna-toh'
```

Metadado que diz, para um alvo (perícia ou atributo), se o bônus que um registro
dá a ele é fixo ou situacional. Sem linha, o bônus ainda não foi revisado. A
fonte é `src/json/revisao_bonus/<alvo>.json`.

## Atributos

| Propriedade | Tipo | Descrição |
|-------------|------|-----------|
| `alvo` | `string` | Slug da perícia ou do atributo |
| `tabela` | `string` | Tabela do registro revisado |
| `registroId` | `string` | ID do registro |
| `situacional` | `boolean` | `true` se o bônus só vale em certa condição |
| `condicao` | `string \| null` | A condição; obrigatória quando `situacional` |

## Queries

```ts
RevisaoBonus.forAlvo("enganacao")   // ordenado por tabela e registro
RevisaoBonus.all()
RevisaoBonus.count()
RevisaoBonus.query().where("tabela = ?", "magias").all()
```

A tabela não tem coluna `id`: não há `find`.

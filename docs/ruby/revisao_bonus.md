# Revisão de Bônus — Ruby

```ruby
Tormenta20.revisao_bonus # => Tormenta20::Models::RevisaoBonus
```

Metadado que diz, para um alvo (perícia ou atributo), se o bônus que um registro
dá a ele é fixo ou situacional. Sem linha, o bônus ainda não foi revisado. A
fonte é `src/json/revisao_bonus/<alvo>.json`.

## Atributos

| Atributo | Tipo | Descrição |
|----------|------|-----------|
| `alvo` | `String` | Slug da perícia ou do atributo |
| `tabela` | `String` | Tabela do registro revisado |
| `registro_id` | `String` | ID do registro |
| `situacional` | `Boolean` | `true` se o bônus só vale em certa condição |
| `condicao` | `String`, `nil` | A condição; obrigatória quando `situacional` |

## Queries

```ruby
Tormenta20.revisao_bonus.for_alvo("enganacao") # ordenado por tabela e registro
Tormenta20.revisao_bonus.where(tabela: "magias")
Tormenta20.revisao_bonus.count
```

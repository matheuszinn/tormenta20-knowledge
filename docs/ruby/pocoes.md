# Poções

Acesso: `Tormenta20.pocoes`

Itens mágicos consumíveis que replicam o efeito de uma magia: poções, óleos e granadas. **38 registros** na base (`pocoes`) — 26 poções, 8 óleos e 4 granadas.

## Atributos

| Atributo | Tipo | Descrição |
|----------|------|-----------|
| `id` | String | Identificador único |
| `name` | String | Nome do item |
| `subtipo` | String | `"pocao"`, `"oleo"` ou `"granada"` |
| `spell_id` | String | ID da magia replicada |
| `pm_cost` | Integer | Custo em PM do efeito replicado |
| `categoria` | String | `"menor"`, `"medio"` ou `"maior"` |
| `preco` | Integer / nil | Preço em tibares |
| `roll_min` | Integer / nil | Menor rolagem na tabela de tesouro |
| `roll_max` | Integer / nil | Maior rolagem na tabela de tesouro |
| `aprimoramento` | String / nil | Identificador do aprimoramento |
| `description` | String / nil | Descrição do item |
| `data` | Hash | Campos do JSON sem coluna própria (`{}` quando não há) |
| `livro_id` | String | Livro de origem (`t20_eja`, `ameacas_de_arton`, `herois_de_arton`, `deuses_de_arton`, `atlas_de_arton`) |

## Scopes (Filtros)

### Por Subtipo

```ruby
Tormenta20.pocoes.pocoes     # Só poções
Tormenta20.pocoes.oleos      # Só óleos
Tormenta20.pocoes.granadas   # Só granadas
```

### Por Categoria

```ruby
Tormenta20.pocoes.menores
Tormenta20.pocoes.medias
Tormenta20.pocoes.maiores
```

### Combinando Filtros

```ruby
# Óleos menores
Tormenta20.pocoes.oleos.menores

# Granadas maiores ordenadas por preço
Tormenta20.pocoes.granadas.maiores.order(:preco)
```

## Métodos de Instância

```ruby
item = Tormenta20.pocoes.find("arma_magica")

item.subtipo    # => "oleo"
item.spell_id   # => "arma_magica"
item.categoria  # => "menor"
item.pm_cost    # => 1
item.preco      # Preço em tibares

item.book_reference  # => "T20 - EJA, p. 347"   (nil se não indexado)
item.page            # => 347
```

## Exemplos

```ruby
# Tudo que replica uma magia específica
Tormenta20.pocoes.where(spell_id: "cura_ferimentos").each { |p| puts p.name }

# Granada mais barata de cada categoria
Tormenta20.pocoes.granadas.order(:preco).each do |g|
  puts "#{g.name} — #{g.categoria} — T$ #{g.preco}"
end

# Contar por subtipo
Tormenta20.pocoes.group(:subtipo).count
# => { "pocao" => 26, "oleo" => 8, "granada" => 4 }
```

## Notas

- `spell_id` aponta para um `id` de `Tormenta20.magias`, mas **não** há associação automática — resolva com `Tormenta20.magias.find(item.spell_id)`.
- O mesmo `id` pode existir em `magias` e em `pocoes` com páginas diferentes; `book_reference` filtra por tabela para não devolver a página errada (ex.: `arma_magica` é magia e óleo).

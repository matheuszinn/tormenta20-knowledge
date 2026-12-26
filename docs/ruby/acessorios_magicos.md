# Acessórios Mágicos

Acesso: `Tormenta20.acessorios`

Anéis, amuletos, capas e outros acessórios mágicos com efeitos passivos ou ativos. **137 registros** na base (`acessorios_magicos`): 44 menores, 54 médios e 39 maiores.

## Atributos

| Atributo | Tipo | Descrição |
|----------|------|-----------|
| `id` | String | Identificador único |
| `name` | String | Nome do acessório |
| `categoria` | String | Categoria de poder: `"menor"`, `"medio"` ou `"maior"` |
| `preco` | Integer / nil | Preço em tibares |
| `roll_min` | Integer / nil | Menor rolagem na tabela de tesouro |
| `roll_max` | Integer / nil | Maior rolagem na tabela de tesouro |
| `description` | String / nil | Descrição do item |
| `efeito` | Hash | Efeitos mecânicos estruturados |
| `data` | Hash | Campos do JSON sem coluna própria (`{}` quando não há) |
| `livro_id` | String | Livro de origem (`t20_eja`, `ameacas_de_arton`, `herois_de_arton`, `deuses_de_arton`, `atlas_de_arton`) |

## Scopes (Filtros)

```ruby
Tormenta20.acessorios.menores
Tormenta20.acessorios.medios
Tormenta20.acessorios.maiores

```

Combinando filtros:

```ruby
# Maiores ordenados por preço
Tormenta20.acessorios.maiores.order(:preco)
```

## Métodos de Instância

```ruby
anel = Tormenta20.acessorios.find("anel_da_protecao")

anel.categoria   # => "menor"
anel.preco       # => 9000
anel.efeito      # => { "bonus_defesa" => 2 }

anel.book_reference  # => "T20 - EJA, p. 348"   (nil se não indexado)
anel.page            # => 348
```

## Exemplos

```ruby
# Acessórios que dão bônus de defesa
Tormenta20.acessorios.all.select { |a| a.efeito.key?("bonus_defesa") }.each do |a|
  puts "#{a.name}: +#{a.efeito['bonus_defesa']}"
end

# Mais caros de cada categoria
Tormenta20.acessorios.maiores.order(preco: :desc).limit(5).each do |a|
  puts "#{a.name} — T$ #{a.preco}"
end

# Contar por categoria
Tormenta20.acessorios.group(:categoria).count
# => { "menor" => 44, "medio" => 54, "maior" => 39 }
```

## Notas

- `categoria` é a **faixa de poder** do acessório (menor/médio/maior), não o tipo físico do objeto. O tipo (anel, amuleto, capa) não é uma coluna — está no nome.
- `efeito` é lido como Hash: aceita tanto JSON cru quanto hash já parseado, e devolve `{}` quando o campo está vazio ou inválido — não levanta exceção.

## `efeito` e `effects`

São duas colunas, e uma nunca é copiada para a outra:

- `efeito`: objeto com chaves em português, a forma deste projeto.
- `effects`: lista tipada (`[{ "type": "bonus_defesa", "value": 2 }]`), a forma do upstream.

Um registro pode trazer só uma delas. A busca usa `efeito` e recorre a `effects` quando ele está vazio.

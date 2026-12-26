# Tabelas

Acesso: `Tormenta20.tabelas`

Tabelas de referência do livro (resultados de teste, listas de rolagem, progressão). **1 registro** na base (`tabelas`): `jogatina_resultados`.

## Atributos

| Atributo | Tipo | Descrição |
|----------|------|-----------|
| `id` | String | Identificador único |
| `name` | String | Nome da tabela |
| `description` | String / nil | Para que a tabela serve |
| `headers` | Array | Rótulos das colunas |
| `rows` | Array | Linhas da tabela |
| `data` | Hash | Campos do JSON sem coluna própria (`{}` quando não há) |
| `livro_id` | String | Livro de origem (`t20_eja`, `ameacas_de_arton`, `herois_de_arton`, `deuses_de_arton`, `atlas_de_arton`) |

O model não define scopes próprios: use os métodos do ActiveRecord.

## Métodos de Instância

```ruby
tabela = Tormenta20.tabelas.find("jogatina_resultados")

tabela.name        # => "Resultados de Jogatina"
tabela.description # => "Resultados de um teste de Jogatina para o uso Apostar."
tabela.headers     # => ["Teste", "Ganho"]
tabela.rows        # => [{ "Teste" => "9 ou menos", "Ganho" => "Nenhum" }, …]

tabela.book_reference  # => nil neste registro (a tabela não está no índice remissivo)

tabela.to_h        # Hash completo (headers/rows sempre arrays)
```

## Exemplos

```ruby
# Imprimir a tabela como texto
tabela = Tormenta20.tabelas.find("jogatina_resultados")
puts tabela.headers.join(" | ")
tabela.rows.each { |row| puts row.values.join(" | ") }

# Procurar tabela por nome
Tormenta20.tabelas.where("name LIKE ?", "%Jogatina%").each do |t|
  puts "#{t.id}: #{t.name}"
end
```

## Notas

- `rows` é uma **lista de objetos indexados pelo header** (`{ "Teste" => "9 ou menos", "Ganho" => "Nenhum" }`), não uma lista de arrays posicionais.
- `book_reference` existe em todos os models, mas só devolve valor quando há entrada em `indice_remissivo` — hoje `tabelas` não tem nenhuma.

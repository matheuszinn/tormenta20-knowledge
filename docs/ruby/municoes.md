# Munições

Pacotes de munição (flechas, virotes, balas…). Cada registro é um pacote, com o preço, a quantidade e as armas que o disparam. A arma aponta de volta pela coluna `ammunition`.

Acesso: `Tormenta20.municoes` (`Tormenta20::Models::Municao`)

## Atributos

| Atributo | Tipo | Descrição |
|----------|------|-----------|
| `id` | String | Identificador único |
| `name` | String | Nome |
| `preco` | Float | Preço do pacote em T$ |
| `quantidade` | Integer | Unidades por pacote |
| `espacos` | Float | Espaços |
| `armas_compativeis` | Array | Ids em `armas` |
| `especial` | Hash | Regras especiais (ex.: `{"recarregar" => "acao_livre"}`) |
| `description` | String | Descrição |
| `data` | Hash | Campos do JSON sem coluna própria (`{}` quando não há) |
| `livro_id` | String | Livro de origem (`t20_eja`, `herois_de_arton`, `deuses_de_arton`, `ameacas_de_arton`, `atlas_de_arton`) |

## Scopes

| Scope | Descrição |
|-------|-----------|
| `do_livro(livro_id)` | Registros de um livro |
| `para_arma(arma_id)` | Munições que a arma dispara |

## Métodos de instância

| Método | Descrição |
|--------|-----------|
| `page / book / full_book` | Página, nome curto e nome completo do livro, ou `nil` |
| `livro` | Registro `Livro` associado |
| `to_h` | Hash com os campos (sem `nil`) |

## Exemplos

```ruby
Tormenta20.municoes.para_arma("arco_longo").pluck(:id)
Tormenta20.municoes.find("flechas").quantidade  # 20
```

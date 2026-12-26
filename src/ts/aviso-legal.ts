/**
 * Atribuição curta do conteúdo de jogo, repetida pelos servidores MCP e REST.
 *
 * Fica fora de `mcp/` para que o REST a use sem tocar no SDK do MCP. Não entra
 * no payload das tools: aparece nas `instructions` do servidor MCP e nos logs
 * de inicialização (stderr) dos dois CLIs. O texto completo está em
 * `AVISO_LEGAL.md`.
 */
export const AVISO_LEGAL =
  "Projeto de fã não oficial, sem afiliação com a Jambô Editora. Tormenta20, Arton e o conteúdo dos livros " +
  "são da Jambô Editora e de seus autores, todos os direitos reservados; a licença MIT cobre só o código. " +
  "Os dados são referência e não substituem os livros: compre-os em https://jamboeditora.com.br."

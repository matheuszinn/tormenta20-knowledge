/**
 * @packageDocumentation
 *
 * HTTP/REST server for the Tormenta20 knowledge base (SPEC §8).
 *
 * Entry point of the `biblioteca-de-tanna-toh/rest` subpath. It is a thin transport adapter
 * over `biblioteca-de-tanna-toh/mcp/tools`: every route delegates to `callTool` and returns
 * the tool's JSON payload verbatim. Because of that, REST and MCP share a
 * single contract and a single validation/compression path.
 *
 * The MCP SDK is **not** required — this subpath imports only `node:http`,
 * `node:url` and the SDK-free tool layer.
 *
 * @example
 * ```ts
 * import { createRestServer } from "biblioteca-de-tanna-toh/rest"
 *
 * const rest = createRestServer({ host: "127.0.0.1", port: 3000 })
 * const { url } = await rest.listen()
 *
 * // Shutting down also closes the database connection:
 * await rest.close()
 * ```
 */

export {
  createRestServer,
  handleRequest,
  DEFAULT_HOST,
  DEFAULT_PORT,
  MAX_BODY_BYTES,
  SERVICE_NAME,
} from "./server.js"

export type {
  HealthPayload,
  RestServer,
  RestServerAddress,
  RestServerOptions,
} from "./server.js"

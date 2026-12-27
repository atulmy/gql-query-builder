/**
 * AWS AppSync flavored query adapter. Wraps the selection in `nodes { ... }`
 * and names the operation after the capitalized root field.
 * Use via `query(options, adapters.DefaultAppSyncQueryAdapter)`.
 */
import type { DocumentLayout } from "../document";
import { renderBatch, renderSingle } from "../document";
import { renderFields } from "../selection";
import type {
  AdapterConfig,
  OperationResult,
  QueryBuilderOptions,
} from "../types";
import type { QueryAdapter } from "./types";

const LAYOUT: DocumentLayout = {
  keyword: "query",
  multiline: false,
  selection: (fields) =>
    fields && fields.length > 0 ? `{ nodes { ${renderFields(fields)} } }` : "",
  namedAfterOperation: true,
};

export class DefaultAppSyncQueryAdapter implements QueryAdapter {
  readonly #options: QueryBuilderOptions | QueryBuilderOptions[];
  readonly #config: AdapterConfig | undefined;

  constructor(
    options: QueryBuilderOptions | QueryBuilderOptions[],
    configuration?: AdapterConfig
  ) {
    this.#options = options;
    this.#config = configuration;
  }

  /** Builds the document for the single operation passed to the constructor. */
  public queryBuilder(): OperationResult {
    return renderSingle(
      LAYOUT,
      this.#options as QueryBuilderOptions,
      this.#config
    );
  }

  /** Builds one document combining several query operations. */
  public queriesBuilder(queries: QueryBuilderOptions[]): OperationResult {
    return renderBatch(LAYOUT, queries.filter(Boolean), this.#config);
  }
}

/**
 * Default adapter for `query()`. Renders one or more query operations into a
 * single GraphQL document. Pass your own class implementing {@link QueryAdapter}
 * as the second argument of `query()` to customize the output.
 */
import type { DocumentLayout } from "../document";
import { renderBatch, renderSingle } from "../document";
import { renderFields } from "../selection";
import type {
  AdapterConfig,
  OperationResult,
  QueryBuilderOptions,
} from "../types";
import type { Variables } from "../variables";
import { mergeVariables } from "../variables";
import type { QueryAdapter } from "./types";

const LAYOUT: DocumentLayout = {
  keyword: "query",
  multiline: false,
  selection: (fields) =>
    fields && fields.length > 0 ? `{ ${renderFields(fields)} }` : "",
  nestedVariablesFirst: true,
};

export class DefaultQueryAdapter implements QueryAdapter {
  readonly #options: QueryBuilderOptions | QueryBuilderOptions[];
  readonly #variables: Variables | undefined;
  readonly #config: AdapterConfig | undefined;

  constructor(
    options: QueryBuilderOptions | QueryBuilderOptions[],
    configuration?: AdapterConfig
  ) {
    this.#options = options;
    // Taken from the constructor's options even for several operations, so
    // subclasses can adjust variables, such as their types, before `super()`.
    this.#variables = Array.isArray(options)
      ? mergeVariables(options.filter(Boolean))
      : options.variables;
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
    const present = queries.filter(Boolean);
    // The constructor's declarations win, and variables that only `queries`
    // has, such as those added by a subclass, come after them.
    const variables =
      queries === this.#options
        ? this.#variables
        : {
            ...this.#variables,
            ...mergeVariables(present),
            ...this.#variables,
          };
    return renderBatch(LAYOUT, present, this.#config, variables);
  }
}

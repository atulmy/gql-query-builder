/**
 * Default adapter for `mutation()`. Renders one or more mutation operations into
 * a single GraphQL document. Pass your own class implementing {@link MutationAdapter}
 * as the second argument of `mutation()` to customize the output.
 */
import type { DocumentLayout } from "../document";
import { renderBatch, renderSingle } from "../document";
import { renderFields } from "../selection";
import type {
  AdapterConfig,
  OperationResult,
  QueryBuilderOptions,
} from "../types";
import type { MutationAdapter } from "./types";

const LAYOUT: DocumentLayout = {
  keyword: "mutation",
  multiline: true,
  selection: (fields) =>
    fields && fields.length > 0 ? `{\n    ${renderFields(fields)}\n  }` : "",
  nestedVariablesFirst: true,
};

export class DefaultMutationAdapter implements MutationAdapter {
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
  public mutationBuilder(): OperationResult {
    return renderSingle(
      LAYOUT,
      this.#options as QueryBuilderOptions,
      this.#config
    );
  }

  /** Builds one document combining several mutation operations. */
  public mutationsBuilder(mutations: QueryBuilderOptions[]): OperationResult {
    return renderBatch(LAYOUT, mutations, this.#config);
  }
}

/**
 * Default adapter for `subscription()`. Renders one or more subscription
 * operations into a single GraphQL document. Pass your own class implementing
 * {@link SubscriptionAdapter} as the second argument of `subscription()` to
 * customize the output.
 */
import type { DocumentLayout } from "../document";
import { renderBatch, renderSingle } from "../document";
import { renderFields } from "../selection";
import type {
  AdapterConfig,
  OperationResult,
  QueryBuilderOptions,
} from "../types";
import type { SubscriptionAdapter } from "./types";

const LAYOUT: DocumentLayout = {
  keyword: "subscription",
  multiline: true,
  selection: (fields) =>
    fields && fields.length > 0 ? `{\n    ${renderFields(fields)}\n  }` : "",
};

export class DefaultSubscriptionAdapter implements SubscriptionAdapter {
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
  public subscriptionBuilder(): OperationResult {
    return renderSingle(
      LAYOUT,
      this.#options as QueryBuilderOptions,
      this.#config
    );
  }

  /** Builds one document combining several subscription operations. */
  public subscriptionsBuilder(
    subscriptions: QueryBuilderOptions[]
  ): OperationResult {
    return renderBatch(LAYOUT, subscriptions, this.#config);
  }
}

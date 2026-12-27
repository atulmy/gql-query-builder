/**
 * Renders whole documents. The bundled adapters share this code and differ
 * only in their {@link DocumentLayout}.
 */
import { renderFragments, renderOperationName } from "./selection";
import type {
  AdapterConfig,
  Fields,
  OperationResult,
  OperationType,
  QueryBuilderOptions,
} from "./types";
import type { Variables } from "./variables";
import {
  combineVariables,
  mergeVariables,
  NO_VARIABLES,
  nestedVariables,
  renderArguments,
  renderDefinitions,
  variableValues,
} from "./variables";

/** What distinguishes the documents of one adapter from those of another. */
export interface DocumentLayout {
  /** Keyword the document starts with. */
  keyword: OperationType;
  /** Puts each operation on its own line instead of all on one. */
  multiline: boolean;
  /** Renders the selection set of an operation, braces included. */
  selection(fields: Fields | undefined): string;
  /** Names the document after its last operation, e.g. `query Users`, as AppSync expects. */
  namedAfterOperation?: boolean;
  /**
   * Declares every nested variable, ahead of the operation's own. Otherwise
   * only those that the document uses are declared, after the operation's own.
   */
  nestedVariablesFirst?: boolean;
}

/** Renders a document with one operation. */
export function renderSingle(
  layout: DocumentLayout,
  options: QueryBuilderOptions,
  config?: AdapterConfig
): OperationResult {
  const { variables, fields } = options;
  const content = renderOperation(layout, options);
  const nested = layout.nestedVariablesFirst
    ? nestedVariables(typeof fields === "object" ? fields : [])
    : usedNestedVariables(content, fields, config);
  if (nested === NO_VARIABLES) {
    return renderDocument(layout, content, options, config, variables);
  }
  // For duplicate keys, the operation's own declaration wins.
  const declared = combineVariables([nested, variables]);
  const ownFirst = { ...variables, ...declared };
  return renderDocument(
    layout,
    content,
    options,
    config,
    layout.nestedVariablesFirst ? declared : ownFirst,
    ownFirst
  );
}

/**
 * Renders one document combining several operations.
 *
 * @param variables - All variables to declare, when not those of `operations`.
 */
export function renderBatch(
  layout: DocumentLayout,
  operations: QueryBuilderOptions[],
  config?: AdapterConfig,
  variables: Variables = mergeVariables(operations)
): OperationResult {
  const content = operations
    .map((options) => renderOperation(layout, options))
    .join(layout.multiline ? "\n  " : " ");
  const last = operations[operations.length - 1];
  return renderDocument(
    layout,
    content,
    last,
    config,
    // Those nested in the last operation are already in `variables`, and only move ahead.
    layout.nestedVariablesFirst && typeof last?.fields === "object"
      ? { ...nestedVariables(last.fields), ...variables }
      : variables,
    variables
  );
}

function renderOperation(
  layout: DocumentLayout,
  { operation, variables, fields }: QueryBuilderOptions
): string {
  return `${renderOperationName(operation)} ${renderArguments(variables)} ${layout.selection(fields)}`;
}

/**
 * @param last - Operation that names the document, if the layout wants that.
 * @param sent - The declared variables in the order in which to send them.
 */
function renderDocument(
  layout: DocumentLayout,
  content: string,
  last: QueryBuilderOptions,
  config: AdapterConfig | undefined,
  declared: Variables | undefined,
  sent = declared
): OperationResult {
  const name = layout.namedAfterOperation
    ? capitalizedName(last.operation)
    : config?.operationName;
  const body = layout.multiline ? `{\n  ${content}\n}` : `{ ${content} }`;

  return {
    query: `${layout.keyword}${name ? ` ${name}` : ""} ${renderDefinitions(declared)} ${body}`,
    variables: variableValues(sent),
  };
}

/** Block strings, strings and comments, which cannot use variables, or else a variable. */
const VARIABLE =
  /"""(?:\\"""|[\s\S])*?"""|"(?:\\.|[^"\\\n])*"|#.*|\$([_A-Za-z][_0-9A-Za-z]*)/g;

/**
 * Collects the nested variables that the document uses, in order of appearance.
 * Those of an inline fragment may be unused, or only used by a named fragment.
 */
function usedNestedVariables(
  content: string,
  fields: Fields | undefined,
  config: AdapterConfig | undefined
): Variables {
  const nested = nestedVariables(fields, NO_VARIABLES, true);
  if (nested === NO_VARIABLES) {
    return NO_VARIABLES;
  }
  const document = content + renderFragments(config?.fragments);
  const used: Array<[string, unknown]> = [];
  for (const [, key] of document.matchAll(VARIABLE)) {
    if (key && Object.hasOwn(nested, key)) {
      used.push([key, nested[key]]);
    }
  }
  return used.length > 0 ? Object.fromEntries(used) : NO_VARIABLES;
}

function capitalizedName(operation: QueryBuilderOptions["operation"]): string {
  const name = typeof operation === "string" ? operation : operation.name;
  return name.charAt(0).toUpperCase() + name.slice(1);
}

/**
 * Selection sets: fields, nested operations, and inline and named fragments.
 */
import type {
  Fields,
  FragmentDefinition,
  NestedField,
  QueryBuilderOptions,
} from "./types";
import { isNestedField } from "./types";
import { renderArguments } from "./variables";

/** Renders the content of a selection set, e.g. `id, name, user { email }`. */
export function renderFields(fields?: Fields): string {
  if (!fields) {
    return "";
  }
  // Hot path: appending is measurably faster than `map().join()` here.
  let content = "";
  fields.forEach((field, index) => {
    content += index > 0 ? `, ${renderField(field)}` : renderField(field);
  });
  return content;
}

/** Renders an operation as `name` or `alias: name`. */
export function renderOperationName(
  operation: QueryBuilderOptions["operation"]
): string {
  return typeof operation === "string"
    ? operation
    : `${operation.alias}: ${operation.name}`;
}

/** Renders named fragment definitions to append to a document. */
export function renderFragments(fragments?: FragmentDefinition[]): string {
  return fragments
    ? fragments
        .map(
          ({ name, on, fields }) =>
            `\n\nfragment ${name} on ${on} { ${renderFields(fields)} }`
        )
        .join("")
    : "";
}

function renderField(field: Fields[number]): string {
  if (typeof field !== "object") {
    return `${field}`;
  }
  if (isNestedField(field)) {
    return renderNestedField(field);
  }
  return Object.entries<Fields>(field as Record<string, Fields>)
    .map(([name, fields]) => `${name} ${renderBlock(fields)}`)
    .join(", ");
}

/** Renders a nested operation with its arguments, or an inline fragment. */
function renderNestedField(field: NestedField): string {
  const { operation, variables, fields } = field;
  const head =
    field.fragment === true
      ? `... on ${operation} `
      : `${renderOperationName(operation)} ${renderArguments(variables)}`;
  return `${head} ${renderBlock(fields)}`;
}

function renderBlock(fields: Fields): string {
  return fields.length > 0 ? `{ ${renderFields(fields)} }` : "";
}

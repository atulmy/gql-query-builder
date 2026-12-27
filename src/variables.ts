/**
 * Variables of an operation: how they are declared, passed as arguments,
 * collected from nested operations, and sent alongside the document.
 */
import {
  assertGraphQLName,
  assertGraphQLType,
  toGraphQLLiteral,
} from "./syntax";
import type { Fields, QueryBuilderOptions, VariableOptions } from "./types";
import { isNestedField } from "./types";

/**
 * Variables by key: plain values or descriptor objects. A plain array is short
 * for `{ value: array, list: true }`.
 */
export type Variables = Record<string, any>;

/** Shared empty result, so callers can tell "nothing found" by identity. */
export const NO_VARIABLES: Variables = Object.freeze({});

/** Renders the arguments of an operation, e.g. `(id: $id)`. */
export function renderArguments(variables?: VariableOptions): string {
  return renderList(
    variables,
    (key, variable) =>
      `${assertGraphQLName(variable?.name || key)}: $${assertGraphQLName(key)}`
  );
}

/** Renders the variable definitions of a document, e.g. `($id: ID!, $first: Int = 10)`. */
export function renderDefinitions(variables?: Variables): string {
  return renderList(
    variables,
    (key, variable) => `$${assertGraphQLName(key)}: ${renderType(variable)}`
  );
}

function renderList(
  variables: Variables | undefined,
  render: (key: string, variable: any) => string
): string {
  if (!variables) {
    return "";
  }
  let list = "";
  for (const key of Object.keys(variables)) {
    const variable = variables[key];
    assertVariable(key, variable);
    list += `${list && ", "}${render(key, variable)}`;
  }
  return list && `(${list})`;
}

const DESCRIPTOR_OPTIONS = new Set([
  "type",
  "name",
  "list",
  "required",
  "default",
]);

/** Refuses plain objects and dates: they are read as descriptors, so their data would be lost. */
function assertVariable(key: string, variable: unknown): void {
  if (!isObject(variable) || Array.isArray(variable) || "value" in variable) {
    return;
  }
  const options = Object.keys(variable);
  if (
    options.length === 0 ||
    options.some((option) => !DESCRIPTOR_OPTIONS.has(option))
  ) {
    throw new TypeError(
      `Variable ${JSON.stringify(key)} is an object without a \`value\`. To send the object itself, wrap it: { value: ..., type: "..." }`
    );
  }
}

/** Renders the type of a variable, honoring its `type`, `list`, `required` and `default` options. */
function renderType(variable: any): string {
  if (Array.isArray(variable)) {
    return `[${inferType(variable)}]`;
  }
  const options = isObject(variable) ? variable : undefined;
  let type =
    variable?.type == null
      ? inferType(options ? options.value : variable)
      : assertGraphQLType(variable.type);

  if (!options) {
    return type;
  }
  if (options.list === true) {
    type = `[${type}]`;
  } else if (Array.isArray(options.list)) {
    type = `[${type}${options.list[0] ? "!" : ""}]`;
  }
  if (options.required) {
    type += "!";
  }
  return options.default === undefined
    ? type
    : `${type} = ${toGraphQLLiteral(options.default)}`;
}

/** Infers a type from a value, or from the items of a list. */
function inferType(value: unknown): string {
  const sample = Array.isArray(value) ? sampleItem(value) : value;
  switch (typeof sample) {
    case "boolean":
      return "Boolean";
    case "number":
      return Number.isInteger(sample) ? "Int" : "Float";
    case "object":
      return sample === null ? "String" : "Object";
    default:
      return "String";
  }
}

/** The first item that is not null, or the first fraction in a list of numbers. */
function sampleItem(items: unknown[]): unknown {
  const first = items.find((item) => item != null);
  return typeof first === "number"
    ? (items.find(
        (item) => typeof item === "number" && !Number.isInteger(item)
      ) ?? first)
    : first;
}

/** Extracts the values to send, e.g. `{ id: 1, name: "Jon Doe" }`. */
export function variableValues(variables?: Variables): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  if (variables) {
    for (const key of Object.keys(variables)) {
      setKey(values, key, sentValue(variables[key]));
    }
  }
  return values;
}

/** Assigns a key, also if it is "__proto__", which would replace the prototype otherwise. */
function setKey(target: Variables, key: string, value: unknown): void {
  if (key === "__proto__") {
    Object.defineProperty(target, key, {
      value,
      configurable: true,
      enumerable: true,
      writable: true,
    });
  } else {
    target[key] = value;
  }
}

function sentValue(variable: unknown): unknown {
  return isObject(variable) && !Array.isArray(variable)
    ? variable.value
    : variable;
}

/**
 * Merges variables. Keys keep the order in which they first appear; for
 * duplicate keys, the last declaration wins. A key has one value per document,
 * so two different values for it throw a `TypeError`.
 */
export function combineVariables(
  sources: Array<Variables | undefined>
): Variables {
  const combined: Variables = {};
  for (const source of sources) {
    if (source) {
      for (const key of Object.keys(source)) {
        const variable = source[key];
        setKey(
          combined,
          key,
          Object.hasOwn(combined, key)
            ? combineVariable(key, combined[key], variable)
            : variable
        );
      }
    }
  }
  return combined;
}

/**
 * Declares a variable as `last` does. Without a value, `last` only refers to
 * `earlier`: its value is used, and its declaration too unless `last` has a type.
 */
function combineVariable(key: string, earlier: any, last: any): unknown {
  const value = sentValue(earlier);
  const lastValue = sentValue(last);
  if (earlier === last || value === undefined) {
    return last;
  }
  if (lastValue === undefined) {
    return last?.type == null ? earlier : { ...last, value };
  }
  if (!isSameValue(value, lastValue)) {
    throw new TypeError(
      `Variable ${JSON.stringify(key)} has two different values. Rename one of them and set its argument with \`name\`: { other: { value: ..., name: ${JSON.stringify(key)} } }`
    );
  }
  return last;
}

/** Compares lists and plain objects by content, dates by time, and anything else by identity. */
function isSameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) {
    return true;
  }
  if (!isObject(a) || !isObject(b)) {
    return false;
  }
  if (a instanceof Date) {
    return b instanceof Date && Object.is(a.getTime(), b.getTime());
  }
  const prototype = Object.getPrototypeOf(a);
  if (
    prototype !== Object.getPrototypeOf(b) ||
    (prototype !== null &&
      prototype !== Object.prototype &&
      prototype !== Array.prototype)
  ) {
    return false;
  }
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && isSameValue(a[key], b[key]))
  );
}

/**
 * Collects the variables of nested operations, at any depth, on top of `found`.
 *
 * The key order shows in the generated document, so it is part of the output:
 * a field's own variables go before those already found, and those from deeper
 * levels after them. For duplicate keys, the first declaration found wins,
 * deepest first; see {@link combineVariables} for their values.
 *
 * @param lenient - Skips selections that are not arrays, such as `{ name: true }`,
 * instead of throwing.
 */
export function nestedVariables(
  fields: Fields | undefined,
  found: Variables = NO_VARIABLES,
  lenient = false
): Variables {
  if (lenient && !Array.isArray(fields)) {
    return found;
  }
  let collected = found;
  fields?.forEach((field) => {
    if (typeof field !== "object") {
      return;
    }
    if (!isNestedField(field)) {
      for (const selection of Object.values(field)) {
        collected = nestedVariables(selection, collected, lenient);
      }
      return;
    }
    const deeper = field.fields
      ? nestedVariables(field.fields, collected, lenient)
      : collected;
    if (deeper !== collected || hasKeys(field.variables)) {
      collected = combineVariables([
        field.variables,
        collected,
        deeper === collected ? undefined : deeper,
      ]);
    }
  });
  return collected;
}

/** Merges the variables of several operations, including those of their nested operations. */
export function mergeVariables(operations: QueryBuilderOptions[]): Variables {
  return combineVariables(
    operations.flatMap(({ variables, fields }) => [
      variables,
      fields && nestedVariables(fields),
    ])
  );
}

function isObject(value: unknown): value is Record<string, any> {
  return typeof value === "object" && value !== null;
}

function hasKeys(value: object | undefined): boolean {
  return value != null && Object.keys(value).length > 0;
}

/**
 * GraphQL tokens and literals: validation of names and types that are written
 * into the document as they are, and serialization of default values.
 */

const NAME = /^[_A-Za-z][_0-9A-Za-z]*$/;
const TYPE_REFERENCE =
  /^\s*(?:\[\s*)*[_A-Za-z][_0-9A-Za-z]*\s*(?:!\s*)?(?:\]\s*(?:!\s*)?)*$/;

/** Returns `name` if it is a GraphQL name, throws a `TypeError` otherwise. */
export function assertGraphQLName(name: unknown): string {
  if (typeof name !== "string" || !NAME.test(name)) {
    throw new TypeError(`Invalid GraphQL name: ${JSON.stringify(name)}`);
  }
  return name;
}

/** The same for type references such as `ID`, `[String!]` or `[[Int]]!`. */
export function assertGraphQLType(type: unknown): string {
  if (typeof type !== "string" || !TYPE_REFERENCE.test(type)) {
    throw new TypeError(
      `Invalid GraphQL type: ${JSON.stringify(type)}. Expected a type reference such as "ID" or "[String!]!"; set default values with \`default\``
    );
  }
  return type;
}

/**
 * Registry-scoped brand so raw values survive crossing the dual CJS/ESM builds:
 * `instanceof` fails when the class is duplicated per bundle, `Symbol.for` does not.
 */
const GRAPHQL_RAW: unique symbol = Symbol.for("gql-query-builder.raw");

/** A raw GraphQL snippet inserted verbatim into the document. Create with {@link rawGraphQL}. */
export class GraphQLRaw {
  readonly [GRAPHQL_RAW] = true;
  constructor(readonly value: string) {}
}

function isGraphQLRaw(value: object): value is GraphQLRaw {
  return (value as Partial<GraphQLRaw>)[GRAPHQL_RAW] === true;
}

/**
 * Marks a string to be inserted into the document verbatim, without quoting.
 * Needed for enum literals, e.g. `default: rawGraphQL("JEDI")` emits `= JEDI`.
 */
export function rawGraphQL(value: string): GraphQLRaw {
  return new GraphQLRaw(value);
}

/**
 * Serializes a JavaScript value as a GraphQL literal: strings are quoted,
 * input object keys are unquoted, and {@link GraphQLRaw} values pass through.
 * Objects with a `toJSON` method, such as dates, are written as what it returns.
 * Throws a `TypeError` for values that GraphQL has no literal for.
 */
export function toGraphQLLiteral(value: unknown): string {
  switch (typeof value) {
    case "string":
      return JSON.stringify(value);
    case "number":
      // `NaN` and `Infinity` would be read as enum names.
      if (!Number.isFinite(value)) {
        throw new TypeError(`Cannot serialize ${value} as a GraphQL literal`);
      }
      return String(value);
    case "boolean":
      return String(value);
    case "object":
      return value === null ? "null" : objectLiteral(value);
    default:
      throw new TypeError(
        `Cannot serialize ${typeof value} as a GraphQL literal`
      );
  }
}

function objectLiteral(value: object): string {
  if (isGraphQLRaw(value)) {
    return String(value.value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(toGraphQLLiteral).join(", ")}]`;
  }
  if ("toJSON" in value && typeof value.toJSON === "function") {
    return toGraphQLLiteral(value.toJSON());
  }
  // A Map, Set or the like has no keys of its own and would become `{}`.
  const tag = Object.prototype.toString.call(value).slice(8, -1);
  if (tag !== "Object") {
    throw new TypeError(`Cannot serialize ${tag} as a GraphQL literal`);
  }
  const entries = Object.entries(value).map(
    ([key, entry]) => `${assertGraphQLName(key)}: ${toGraphQLLiteral(entry)}`
  );
  return `{${entries.join(", ")}}`;
}

# gql-query-builder

## 5.0.0

### Major Changes

- Throw a `TypeError` for variable keys, argument names, types and `default` keys that are not GraphQL names or type references, instead of writing them into the document.
  
  If you set a default value through `type` (`{ type: "Int = 10" }`), use the `default` option instead: `{ type: "Int", default: 10 }`.

- Throw a `TypeError` where data was lost or replaced without notice:

  - One variable key with two different values, such as `posts` with `{ first: 1 }` next to `comments` with `{ first: 2 }`. Only one value was sent, for both. Use another key and set the argument with `name`: `{ firstComments: { value: 2, name: "first" } }`.
  - Plain objects and dates as variables, which were sent as `undefined`. Wrap them: `{ review: { value: { stars: 5 }, type: "ReviewInput" } }`.
  - `NaN`, `Infinity`, `Map` and `Set` in `default`, which have no GraphQL literal.

- `NestedField.variables` is now typed as `VariableOptions` and optional. It was `QueryBuilderOptions[]`, which did not match what the library accepts.

### Patch Changes

- Rewrite the internals around one shared document renderer. Small documents build 1.1 to 1.7 times faster than in 4.0.1, large ones 2 to 3 times. `query()` now skips `null` and other falsy entries in an array of operations instead of throwing.
- Build with tsdown (tsup is no longer maintained) and update development tooling: TypeScript 7, Vitest 5 and Biome 2.6. Changesets is no longer used for releases. The published file names and exports are unchanged.
- Fix documents that servers rejected:

  - `subscription()` and the AppSync adapters now declare and send the variables of nested operations, as `query()` and `mutation()` already did. This includes variables of an inline fragment that only a named fragment uses.
  - Plain arrays are now sent, and declared as lists: `variables: { ids: [1, 2] }` gives `$ids: [Int]`. Before, it gave `$ids: String` and sent `undefined`.
  - The type of a list no longer depends on its first item only: `[1, 2.5]` is `[Float]` and `[null, 1]` is `[Int]`.
  - `subscription()` and the AppSync adapters no longer write an empty selection for operations without `fields`.
  - Dates in `default` are written as ISO strings instead of `{}`.

- Nested operations no longer need a `variables` key. Without one, they threw `fields.forEach is not a function`.
- Variables that a custom query adapter adds in `queriesBuilder()` are now declared and sent.
- A variable with the key `__proto__` is sent like any other. Before, it replaced the prototype of the returned `variables` object.

## 4.0.1

### Patch Changes

- Bump development tooling (Biome, Changesets, publint) and add an AI disclosure note to the README. No changes to the published library's runtime code or public API.

## 4.0.0

### Major Changes

- 0e52a43: Full modernization of the toolchain and package format.

  **Breaking changes:**

  - Node.js >= 22 is now required (`engines` field enforced).
  - The package now ships both ESM and CJS builds with an `exports` map. Deep imports into `build/` no longer work (output moved to `dist/` and only the package root is exported).
  - Build target is now ES2022 instead of ES5.
  - Fixed mutation output indentation regression introduced in 3.8.0: generated mutation strings are indented consistently with queries and subscriptions again (2 spaces, closing brace at column 0).
  - Fixed a crash when calling `subscription()` without `variables`.
  - Fixed a crash on `null` variable values (`variables: { id: null }` now emits `$id: String` and keeps the `null` in the variables map).
  - Fixed a crash in the AppSync mutation adapter when called without variables.
  - Subscriptions now render nested operations, inline fragments, and the `name` variable descriptor exactly like queries/mutations (previously crashed or were silently ignored).
  - AppSync adapters now honor `list` and `default` variable descriptors, declare every operation's variables in multi-operation documents (previously only the last operation's), and work with `config.fragments` — fragment definitions are appended by the dispatch layer, so they work with any adapter.
  - `rawGraphQL()` values are recognized across the dual CJS/ESM builds (registry-symbol brand instead of `instanceof`).
  - Sourcemaps are no longer shipped to npm (~100KB of a ~190KB payload).

  **New GraphQL spec features:**

  - Variable default values: `{ value, type, default }` descriptors emit `$var: Type = <literal>`. Strings are quoted and input objects use unquoted keys; the new `rawGraphQL()` helper inserts enum literals verbatim (`default: rawGraphQL("JEDI")` -> `= JEDI`). `toGraphQLLiteral()` is exported too.
  - Named fragments: `config.fragments` (`{ name, on, fields }[]`) appends `fragment ... on ... { ... }` definitions to the document; spread them with plain `"...name"` field strings. Supported by query, mutation, and subscription.
  - `subscription()` now accepts a third `config` argument supporting `operationName` and `fragments`, matching query/mutation.
  - Field-level directives (`@include`/`@skip`/`@defer`), field aliases, and meta fields (`__typename`) via string passthrough are now covered by tests and documented.

  **Other changes:**

  - Migrated npm -> pnpm, TSLint/Prettier -> Biome, Jest -> Vitest, tsc build -> tsup.
  - Source fully rewritten with a modern structure: kebab-case modules, named exports, consolidated `src/types.ts`, native `#private` class fields, string-union `OperationType` instead of an enum.
  - The package root now exports all public types (`QueryBuilderOptions`, `Operation`, `Fields`, `NestedField`, `VariableOptions`, `OperationResult`, `AdapterConfig`), the adapter contracts (`QueryAdapter`, `MutationAdapter`, `SubscriptionAdapter` — old `I*` names remain as deprecated aliases), the adapter constructor types, and the default adapter classes for reuse/extension.
  - Custom adapters are now properly typed as constructor parameters; removed all `@ts-ignore`s.
  - Releases are automated with Changesets and published to npm via OIDC trusted publishing (no `NPM_TOKEN` secret), with provenance attestations generated automatically.

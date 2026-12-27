import type { NestedField } from "../index";
import * as queryBuilder from "../index";
import { adapters, toGraphQLLiteral } from "../index";

describe("null variable values", () => {
  test("query with a null variable emits String type and keeps the null value", () => {
    const query = queryBuilder.query({
      operation: "user",
      variables: { id: null },
      fields: ["name"],
    });

    expect(query).toEqual({
      query: `query ($id: String) { user (id: $id) { name } }`,
      variables: { id: null },
    });
  });
});

describe("operationName robustness", () => {
  test("explicitly undefined operationName is not stringified into the document", () => {
    const query = queryBuilder.query(
      { operation: "thoughts", fields: ["id"] },
      null,
      { operationName: undefined }
    );

    expect(query).toEqual({
      query: `query  { thoughts  { id } }`,
      variables: {},
    });
  });
});

describe("subscription parity with query/mutation", () => {
  test("nested operation fields render instead of crashing", () => {
    const query = queryBuilder.subscription({
      operation: "onX",
      fields: [{ operation: "user", variables: {}, fields: ["id"] }],
    });

    expect(query).toEqual({
      query: `subscription  {
  onX  {
    user  { id }
  }
}`,
      variables: {},
    });
  });

  test("variable name descriptor renames the argument", () => {
    const query = queryBuilder.subscription({
      operation: "sub",
      variables: { id2: { value: 1, name: "id" } },
      fields: ["x"],
    });

    expect(query).toEqual({
      query: `subscription ($id2: Int) {
  sub (id: $id2) {
    x
  }
}`,
      variables: { id2: 1 },
    });
  });
});

describe("AppSync adapters", () => {
  test("mutation without variables does not crash", () => {
    const query = queryBuilder.mutation(
      { operation: "ping", fields: ["ok"] },
      adapters.DefaultAppSyncMutationAdapter
    );

    expect(query).toEqual({
      query: `mutation Ping  {
  ping  {
    ok
  }
}`,
      variables: {},
    });
  });

  test("multi-operation query declares every operation's variables", () => {
    const query = queryBuilder.query(
      [
        { operation: "a", variables: { x: 1 }, fields: ["id"] },
        { operation: "b", variables: { y: 2 }, fields: ["id"] },
      ],
      adapters.DefaultAppSyncQueryAdapter
    );

    expect(query).toEqual({
      query: `query B ($x: Int, $y: Int) { a (x: $x) { nodes { id } } b (y: $y) { nodes { id } } }`,
      variables: { x: 1, y: 2 },
    });
  });

  test("list and default variable descriptors are honored", () => {
    const query = queryBuilder.query(
      {
        operation: "users",
        variables: {
          ids: { value: [1], type: "Int", list: [true], required: true },
        },
        fields: ["id"],
      },
      adapters.DefaultAppSyncQueryAdapter
    );

    expect(query).toEqual({
      query: `query Users ($ids: [Int!]!) { users (ids: $ids) { nodes { id } } }`,
      variables: { ids: [1] },
    });
  });

  test("config.fragments works with AppSync (and any custom) adapter", () => {
    const query = queryBuilder.query(
      { operation: "users", fields: ["...userFields"] },
      adapters.DefaultAppSyncQueryAdapter,
      { fragments: [{ name: "userFields", on: "User", fields: ["id"] }] }
    );

    expect(query).toEqual({
      query: `query Users  { users  { nodes { ...userFields } } }

fragment userFields on User { id }`,
      variables: {},
    });
  });
});

describe("rawGraphQL across module copies", () => {
  test("brand check accepts a raw value built by another copy of the library", () => {
    const foreignRaw = {
      [Symbol.for("gql-query-builder.raw")]: true,
      value: "JEDI",
    };

    expect(toGraphQLLiteral(foreignRaw)).toBe("JEDI");
  });
});

describe("names and types that are not GraphQL tokens are refused", () => {
  const text = ") { other } x(y: ";
  const run = (variables: any) =>
    queryBuilder.mutation({ operation: "op", variables, fields: ["id"] });

  test.each([
    ["variable key", { [text]: "v" }],
    ["argument name", { a: { value: 1, name: text } }],
    ["type", { a: { value: 1, type: `String${text}` } }],
    ["key in default", { a: { type: "In", default: { [text]: 1 } } }],
    ["type that is not a string", { a: { value: 1, type: ["String"] } }],
    ["long type", { a: { value: 1, type: `A${"] ".repeat(5000)}x` } }],
  ])("%s", (_label, variables) => {
    expect(() => run(variables)).toThrow(TypeError);
  });

  test.each([
    ["query", queryBuilder.query, undefined],
    ["mutation", queryBuilder.mutation, undefined],
    ["subscription", queryBuilder.subscription, undefined],
    ["AppSync query", queryBuilder.query, adapters.DefaultAppSyncQueryAdapter],
    [
      "AppSync mutation",
      queryBuilder.mutation,
      adapters.DefaultAppSyncMutationAdapter,
    ],
  ])("variable key, %s", (_label, build, adapter) => {
    const options = { operation: "op", variables: { [text]: "v" }, fields: [] };
    expect(() => (build as any)(options, adapter)).toThrow(TypeError);
  });

  test("key of a variable on an inline fragment", () => {
    expect(() =>
      queryBuilder.query({
        operation: "op",
        fields: [
          {
            operation: "T",
            fragment: true,
            variables: { [text]: "v" },
            fields: ["id"],
          },
        ],
      })
    ).toThrow(TypeError);
  });

  test("a default value inside type points to the default option", () => {
    expect(() => run({ first: { value: 1, type: "Int = 10" } })).toThrow(
      /set default values with `default`/
    );
    expect(
      run({ first: { value: 1, type: "Int", default: 10 } }).query
    ).toContain("$first: Int = 10");
  });

  test("ordinary type references are still accepted", () => {
    for (const type of [
      "ID",
      "[ID!]!",
      "[[Int]!]",
      "PhoneNumber",
      " [ String ] ",
    ]) {
      expect(run({ a: { value: [], type } }).query).toContain(`$a: ${type}`);
    }
  });
});

describe("variables of nested operations are declared and sent", () => {
  const options = {
    operation: "post",
    variables: { id: { value: 1, type: "ID", required: true } },
    fields: [
      "title",
      { operation: "comments", variables: { first: 10 }, fields: ["text"] },
    ],
  };
  const variables = { id: 1, first: 10 };

  test("subscription", () => {
    expect(queryBuilder.subscription(options)).toEqual({
      query: `subscription ($id: ID!, $first: Int) {
  post (id: $id) {
    title, comments (first: $first) { text }
  }
}`,
      variables,
    });
  });

  test("AppSync query", () => {
    expect(
      queryBuilder.query(options, adapters.DefaultAppSyncQueryAdapter)
    ).toEqual({
      query:
        "query Post ($id: ID!, $first: Int) { post (id: $id) { nodes { title, comments (first: $first) { text } } } }",
      variables,
    });
  });

  test("AppSync mutation", () => {
    expect(
      queryBuilder.mutation(options, adapters.DefaultAppSyncMutationAdapter)
    ).toEqual({
      query: `mutation Post ($id: ID!, $first: Int) {
  post (id: $id) {
    title, comments (first: $first) { text }
  }
}`,
      variables,
    });
  });

  test("at any depth, and without variables on the operation itself", () => {
    const result = queryBuilder.subscription({
      operation: "op",
      fields: [
        {
          user: [
            {
              operation: "posts",
              variables: { n: { value: 1, name: "first" } },
              fields: [
                { operation: "tags", variables: { t: "x" }, fields: ["id"] },
              ],
            },
          ],
        },
      ],
    });

    expect(result.query).toContain("subscription ($n: Int, $t: String) {");
    expect(result.variables).toEqual({ n: 1, t: "x" });
  });

  test("on an inline fragment, when its fields use them", () => {
    const build = (field: string) =>
      queryBuilder.subscription({
        operation: "op",
        fields: [
          {
            operation: "User",
            fragment: true,
            variables: { size: 5 },
            fields: [field],
          },
        ],
      });

    expect(build("avatar(size: $size)")).toMatchObject({
      query: expect.stringContaining("subscription ($size: Int) {"),
      variables: { size: 5 },
    });
    // Declaring a variable that is not used would make the document invalid.
    expect(build("avatar")).toMatchObject({
      query: expect.stringContaining("subscription  {"),
      variables: {},
    });
  });

  test("a variable the operation declares itself is left as it is", () => {
    const result = queryBuilder.subscription({
      operation: "op",
      variables: { a: 1, id: { value: 1, type: "ID" } },
      fields: [{ operation: "n", variables: { id: 1 }, fields: ["id"] }],
    });

    expect(result.query).toContain("subscription ($a: Int, $id: ID) {");
    expect(result.variables).toEqual({ a: 1, id: 1 });
  });

  test("fields given as `{ name: true }` still render", () => {
    const result = queryBuilder.subscription({
      operation: "op",
      fields: [
        { name: true },
        { operation: "n", variables: { x: 1 }, fields: ["id"] },
      ],
    });

    expect(result.query).toBe(
      "subscription ($x: Int) {\n  op  {\n    name , n (x: $x) { id }\n  }\n}"
    );
  });
});

describe("plain arrays as variables", () => {
  test.each([
    ["Int", [1, 2]],
    ["Float", [1.5]],
    ["Boolean", [true]],
    ["String", ["a", "b"]],
    ["String", []],
  ])("[%s] is declared for %j", (type, ids) => {
    expect(
      queryBuilder.query({
        operation: "users",
        variables: { ids },
        fields: ["id"],
      })
    ).toEqual({
      query: `query ($ids: [${type}]) { users (ids: $ids) { id } }`,
      variables: { ids },
    });
  });

  test("are sent by every builder, from nested operations too", () => {
    const options = {
      operation: "op",
      variables: { ids: [1, 2] },
      fields: [{ operation: "n", variables: { tags: ["a"] }, fields: ["id"] }],
    };
    const { query, mutation, subscription } = queryBuilder;

    for (const result of [
      query(options),
      mutation(options),
      subscription(options),
      query(options, adapters.DefaultAppSyncQueryAdapter),
      mutation(options, adapters.DefaultAppSyncMutationAdapter),
      query([options]),
      mutation([options]),
      subscription([options]),
    ]) {
      expect(result.query).toContain("$ids: [Int]");
      expect(result.query).toContain("$tags: [String]");
      expect(result.variables).toEqual({ ids: [1, 2], tags: ["a"] });
    }
  });

  test("the `{ value }` form is unchanged", () => {
    expect(
      queryBuilder.query({
        operation: "users",
        variables: { ids: { value: [1, 2] } },
        fields: ["id"],
      })
    ).toEqual({
      query: "query ($ids: Int) { users (ids: $ids) { id } }",
      variables: { ids: [1, 2] },
    });
  });
});

describe("types of plain arrays", () => {
  test.each([
    ["Float", [1, 2.5]],
    ["Float", [2.5, 1]],
    ["Int", [null, 1]],
    ["Boolean", [undefined, false]],
    ["String", [null]],
  ])("[%s] is declared for %j, whatever the order", (type, ids) => {
    const build = (value: unknown) =>
      queryBuilder.query({ operation: "op", variables: { ids: value } });

    expect(build(ids).query).toContain(`$ids: [${type}]`);
    expect(build({ value: ids, list: true }).query).toContain(
      `$ids: [${type}]`
    );
    expect(build(ids).variables).toEqual({ ids });
  });
});

describe("two different values for one variable are refused", () => {
  const nested = (operation: string, value: unknown) => ({
    operation,
    variables: { first: value },
    fields: ["id"],
  });
  const { query, mutation, subscription } = queryBuilder;
  const builders = [
    ["query", (options: any) => query(options)],
    ["mutation", (options: any) => mutation(options)],
    ["subscription", (options: any) => subscription(options)],
    [
      "AppSync query",
      (options: any) => query(options, adapters.DefaultAppSyncQueryAdapter),
    ],
    [
      "AppSync mutation",
      (options: any) =>
        mutation(options, adapters.DefaultAppSyncMutationAdapter),
    ],
  ] as const;

  test.each(builders)("%s", (_label, build) => {
    const siblings = {
      operation: "op",
      fields: [nested("posts", 1), nested("comments", 2)],
    };
    const ownAndNested = { ...nested("op", 1), fields: [nested("posts", 2)] };
    const message = /Variable "first" has two different values/;

    expect(() => build(siblings)).toThrow(message);
    expect(() => build([siblings])).toThrow(message);
    expect(() => build(ownAndNested)).toThrow(message);
    expect(() => build([ownAndNested])).toThrow(message);
    expect(() => build([nested("a", 1), nested("b", 2)])).toThrow(message);
  });

  test.each(builders)("%s: the same value may be repeated", (_label, build) => {
    for (const value of [
      () => 1,
      () => null,
      () => Number.NaN,
      () => ["a", "b"],
      () => ({ value: { a: [1, { b: 2 }] }, type: "In" }),
      () => ({ value: new Date(0), type: "DateTime" }),
    ]) {
      const { query, variables } = build({
        operation: "op",
        fields: [nested("posts", value()), nested("comments", value())],
      });

      expect(query).toContain("posts (first: $first)");
      expect(query).toContain("comments (first: $first)");
      expect(Object.keys(variables)).toEqual(["first"]);
    }
  });

  test.each([
    ["null and a value", null, 1],
    ["lists", [1], [1, 2]],
    ["a list and an object", { value: [] }, { value: {} }],
    ["objects", { value: { a: 1 } }, { value: { b: 1 } }],
    ["dates", { value: new Date(0) }, { value: new Date(1) }],
    ["instances", { value: new Map([[1, 1]]) }, { value: new Map([[1, 2]]) }],
  ])("%s", (_label, one, other) => {
    expect(() => query([nested("a", one), nested("b", other)])).toThrow(
      /two different values/
    );
  });

  test("a declaration without a value uses the value given elsewhere", () => {
    const id = { value: 7, type: "ID", required: true };
    const own = { operation: "op", variables: { id } };
    const reference = { operation: "n", variables: { id: { name: "ref" } } };
    const expected = {
      query: "query ($id: ID!) { op (id: $id) { n (ref: $id) { x } } }",
      variables: { id: 7 },
    };

    expect(
      query({ ...own, fields: [{ ...reference, fields: ["x"] }] })
    ).toEqual(expected);
    expect(
      query([{ ...own, fields: [{ ...reference, fields: ["x"] }] }])
    ).toEqual(expected);
    expect(
      query([
        { operation: "a", variables: { ids: [1] } },
        {
          operation: "b",
          variables: { ids: { type: "[ID!]", required: true } },
        },
      ])
    ).toMatchObject({
      query: expect.stringContaining("query ($ids: [ID!]!) {"),
      variables: { ids: [1] },
    });
  });

  test("a declaration without a value and type changes nothing", () => {
    const id = { value: 7, type: "ID!" };

    expect(
      query([
        { operation: "a", variables: { id } },
        { operation: "b", variables: { id: { required: true, list: true } } },
      ])
    ).toEqual({
      query: "query ($id: ID!) { a (id: $id)  b (id: $id)  }",
      variables: { id: 7 },
    });
  });

  test("`name` lets both values be sent", () => {
    expect(
      query({
        operation: "op",
        fields: [
          nested("posts", 1),
          {
            operation: "comments",
            variables: { firstComments: { value: 2, name: "first" } },
            fields: ["id"],
          },
        ],
      })
    ).toMatchObject({
      query: expect.stringContaining("comments (first: $firstComments)"),
      variables: { first: 1, firstComments: 2 },
    });
  });
});

describe("objects that are not descriptors are refused as variables", () => {
  test.each([
    ["an object", { stars: 5 }],
    ["an object with a key that is also an option", { name: "Jon", age: 3 }],
    ["an empty object", {}],
    ["a date", new Date(0)],
  ])("%s", (_label, review) => {
    const options = { operation: "op", variables: { review }, fields: ["id"] };
    const message = /Variable "review" is an object without a `value`/;

    expect(() => queryBuilder.query(options)).toThrow(message);
    expect(() => queryBuilder.subscription([options])).toThrow(message);
    expect(() =>
      queryBuilder.mutation({ operation: "op", fields: [options] })
    ).toThrow(message);
  });

  test("they are sent when wrapped, and descriptors need no value", () => {
    const review = { stars: 5 };

    expect(
      queryBuilder.query({
        operation: "op",
        variables: {
          review: { value: review, type: "ReviewInput" },
          first: { type: "Int", default: 10 },
        },
      })
    ).toEqual({
      query:
        "query ($review: ReviewInput, $first: Int = 10) { op (review: $review, first: $first)  }",
      variables: { review, first: undefined },
    });
  });
});

describe("nested operations without variables", () => {
  test.each([
    ["a name", "user", "user"],
    ["an alias", { name: "user", alias: "me" }, "me: user"],
  ])("with %s", (_label, operation, rendered) => {
    const options = {
      operation: "op",
      fields: [
        {
          operation,
          fields: [{ operation: "n", variables: { x: 1 }, fields: ["id"] }],
        },
      ],
    };

    expect(queryBuilder.query(options)).toEqual({
      query: `query ($x: Int) { op  { ${rendered}  { n (x: $x) { id } } } }`,
      variables: { x: 1 },
    });
  });

  test("a field that is called `operation` is still a field", () => {
    expect(
      queryBuilder.query({
        operation: "op",
        fields: [{ operation: ["id"], fields: ["name"] }],
      }).query
    ).toBe("query  { op  { operation { id }, fields { name } } }");
  });

  test("are accepted by the NestedField type", () => {
    const fields: NestedField[] = [
      { operation: "a", variables: { first: 10 }, fields: ["id"] },
      { operation: "b", fields: ["id"] },
      { operation: "T", fragment: true, fields: ["id"] },
    ];

    expect(queryBuilder.query({ operation: "op", fields }).query).toBe(
      "query ($first: Int) { op  { a (first: $first) { id }, b  { id }, ... on T  { id } } }"
    );
  });
});

describe("operations without fields have no selection", () => {
  test.each([[undefined], [[]]])("fields: %j", (fields) => {
    const options = { operation: "ping", fields };
    const { query, mutation, subscription } = queryBuilder;

    expect(subscription(options).query).toBe("subscription  {\n  ping  \n}");
    expect(
      mutation(options, adapters.DefaultAppSyncMutationAdapter).query
    ).toBe("mutation Ping  {\n  ping  \n}");
    expect(query(options, adapters.DefaultAppSyncQueryAdapter).query).toBe(
      "query Ping  { ping   }"
    );
  });
});

describe("variables of inline fragments", () => {
  const { query, mutation, subscription } = queryBuilder;
  const builders = [
    [
      "subscription",
      (options: any, config?: any) => subscription(options, null, config),
    ],
    [
      "AppSync query",
      (options: any, config?: any) =>
        query(options, adapters.DefaultAppSyncQueryAdapter, config),
    ],
    [
      "AppSync mutation",
      (options: any, config?: any) =>
        mutation(options, adapters.DefaultAppSyncMutationAdapter, config),
    ],
  ] as const;
  const withField = (field: string) => ({
    operation: "op",
    fields: [
      field,
      {
        operation: "T",
        fragment: true,
        variables: { size: 1 },
        fields: ["id"],
      },
    ],
  });

  test.each(builders)("%s ignores text and comments", (_label, build) => {
    for (const field of [
      'a(note: "pay $size now")',
      'a(note: "\\"$size")',
      'a(note: """say "$size" \\""" $size""")',
      'a(note: "", other: "$size")',
      "a # $size\n",
      "a(x: $sizes)",
    ]) {
      expect(build(withField(field)).variables).toEqual({});
      expect(build(withField(field)).query).not.toContain("$size: Int");
    }
  });

  test.each(builders)("%s finds uses next to text", (_label, build) => {
    for (const field of [
      'a(note: "x", size: $size)',
      'a(note: "", size: $size)',
      'a(note: "\\\\", size: $size)',
      'a(note: """"q" \\""" """, size: $size)',
      "a # it's\n b(size: $size)",
    ]) {
      expect(build(withField(field)).variables).toEqual({ size: 1 });
      expect(build(withField(field)).query).toContain("($size: Int)");
    }
  });

  test.each(builders)("%s finds uses in named fragments", (_label, build) => {
    const config = {
      fragments: [{ name: "F", on: "T", fields: ["pic(size: $size)"] }],
    };

    const result = build(withField("...F"), config);
    expect(result.query).toContain("($size: Int)");
    expect(result.query).toContain("fragment F on T { pic(size: $size) }");
    expect(result.variables).toEqual({ size: 1 });
    expect(build(withField("...F")).variables).toEqual({});
  });
});

describe("`__proto__` as a variable key", () => {
  test("is sent like any other key", () => {
    const variables = JSON.parse('{"__proto__": {"value": {"x": 1}}}');
    const { query, mutation, subscription } = queryBuilder;

    for (const build of [query, mutation, subscription]) {
      for (const options of [
        { operation: "op", variables },
        {
          operation: "op",
          fields: [{ operation: "n", variables, fields: [] }],
        },
      ]) {
        for (const result of [build(options), build([options])]) {
          expect(Object.keys(result.variables)).toEqual(["__proto__"]);
          expect(Object.getPrototypeOf(result.variables)).toBe(
            Object.prototype
          );
          expect(result.variables.x).toBeUndefined();
          expect(JSON.stringify(result.variables)).toBe(
            '{"__proto__":{"x":1}}'
          );
        }
      }
    }
  });
});

describe("default values without a GraphQL literal", () => {
  test.each([[Number.NaN], [Number.POSITIVE_INFINITY], [-Infinity]])(
    "%s is refused",
    (value) => {
      expect(() => toGraphQLLiteral(value)).toThrow(
        `Cannot serialize ${value} as a GraphQL literal`
      );
      expect(() => toGraphQLLiteral({ a: [value] })).toThrow(TypeError);
    }
  );

  test.each([
    ["Map", new Map([["a", 1]])],
    ["Set", new Set([1])],
    ["RegExp", /a/],
  ])("%s is refused", (name, value) => {
    expect(() => toGraphQLLiteral(value)).toThrow(
      `Cannot serialize ${name} as a GraphQL literal`
    );
  });

  test("dates, class instances and objects without a prototype are written", () => {
    class Filter {
      active = true;
    }

    expect(toGraphQLLiteral({ after: new Date(0) })).toBe(
      '{after: "1970-01-01T00:00:00.000Z"}'
    );
    expect(toGraphQLLiteral(new Filter())).toBe("{active: true}");
    expect(toGraphQLLiteral(Object.assign(Object.create(null), { a: 1 }))).toBe(
      "{a: 1}"
    );
  });
});

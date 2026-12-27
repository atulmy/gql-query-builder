import type { QueryBuilderOptions } from "../index";
import {
  adapters,
  DefaultQueryAdapter,
  mutation,
  query,
  subscription,
} from "../index";

const nested = (operation: string, variables: any, fields: any[] = ["id"]) => ({
  operation,
  variables,
  fields,
});

describe("order of variable definitions", () => {
  test("nested variables come before the operation's own", () => {
    const options = {
      operation: "op",
      variables: { own: 1 },
      fields: [
        nested("a", { a: 1 }, ["id", nested("deep", { deep: 1 })]),
        { group: [nested("b", { b: 1 })] },
      ],
    };
    const definitions = "($b: Int, $a: Int, $deep: Int, $own: Int)";

    expect(query(options).query).toContain(`query ${definitions} {`);
    expect(mutation(options).query).toContain(`mutation ${definitions} {`);
    expect(Object.keys(query(options).variables)).toEqual([
      "own",
      "b",
      "a",
      "deep",
    ]);
  });

  test("with several operations, those nested in the last one come first", () => {
    const options = [
      {
        operation: "a",
        variables: { x: 1 },
        fields: [nested("n", { nx: 1 })],
      },
      {
        operation: "b",
        variables: { y: 1 },
        fields: [nested("n", { ny: 1 })],
      },
    ];

    expect(query(options).query).toContain(
      "query ($ny: Int, $x: Int, $nx: Int, $y: Int) {"
    );
    expect(subscription(options).query).toContain(
      "subscription ($x: Int, $nx: Int, $y: Int, $ny: Int) {"
    );
  });
});

describe("a variable used by an operation and by one nested in it", () => {
  const options = {
    operation: "op",
    variables: { id: { value: 1, type: "ID" } },
    fields: [nested("n", { id: 1 })],
  };

  test("is declared as on the operation", () => {
    expect(query(options)).toEqual({
      query: "query ($id: ID) { op (id: $id) { n (id: $id) { id } } }",
      variables: { id: 1 },
    });
    expect(subscription(options).query).toContain("subscription ($id: ID) {");
  });

  test("is declared as on the nested one when passed in an array", () => {
    expect(query([options]).query).toContain("query ($id: Int) {");
  });

  test("is declared as on the deepest one when nested several times", () => {
    const deepest = nested("b", { v: { value: "x", type: "ID" } });

    expect(
      query({
        operation: "op",
        fields: [nested("a", { v: "x" }, [deepest])],
      })
    ).toMatchObject({
      query: expect.stringContaining("query ($v: ID) {"),
      variables: { v: "x" },
    });
  });
});

describe("arrays of operations", () => {
  test("an empty array gives an empty document", () => {
    expect(query([]).query).toBe("query  {  }");
    expect(mutation([]).query).toBe("mutation  {\n  \n}");
  });

  test("query skips falsy entries", () => {
    const options = [
      { operation: "a", fields: ["id"] },
      null,
    ] as QueryBuilderOptions[];

    expect(query(options).query).toBe("query  { a  { id } }");
    expect(query(options, adapters.DefaultAppSyncQueryAdapter).query).toBe(
      "query A  { a  { nodes { id } } }"
    );
  });
});

describe("fields that are not an array", () => {
  test.each([
    ["string", { user: "name" }],
    ["object", { user: { name: [] } }],
  ])("a %s throws instead of rendering a wrong selection", (_label, field) => {
    expect(() => query({ operation: "op", fields: [field] })).toThrow(
      TypeError
    );
  });
});

describe("adapters extending a default adapter", () => {
  test("can change the generated document", () => {
    class TaggedQueryAdapter extends DefaultQueryAdapter {
      queryBuilder() {
        const result = super.queryBuilder();
        return { ...result, query: `# web-app\n${result.query}` };
      }
    }

    expect(
      query({ operation: "thoughts", fields: ["id"] }, TaggedQueryAdapter).query
    ).toBe("# web-app\nquery  { thoughts  { id } }");
  });

  test("can set variable types in the constructor, for several operations too", () => {
    class IdQueryAdapter extends DefaultQueryAdapter {
      constructor(options: QueryBuilderOptions | QueryBuilderOptions[]) {
        const typed = (item: QueryBuilderOptions) => {
          const { id } = item.variables as Record<string, unknown>;
          return { ...item, variables: { id: { value: id, type: "ID" } } };
        };
        super(Array.isArray(options) ? options.map(typed) : typed(options));
      }
    }

    expect(
      query(
        [{ operation: "a", variables: { id: 1 }, fields: ["id"] }],
        IdQueryAdapter
      )
    ).toEqual({
      query: "query ($id: ID) { a (id: $id) { id } }",
      variables: { id: 1 },
    });
  });

  test("can add variables when building several operations", () => {
    const withTenant = (items: QueryBuilderOptions[]) =>
      items.map((item) => ({
        ...item,
        variables: { ...item.variables, tenant: "t" },
      }));
    class TenantQueryAdapter extends DefaultQueryAdapter {
      queriesBuilder(queries: QueryBuilderOptions[]) {
        return super.queriesBuilder(withTenant(queries));
      }
    }
    const options = [{ operation: "a", variables: { x: 1 }, fields: ["id"] }];

    expect(query(options, TenantQueryAdapter)).toEqual({
      query:
        "query ($x: Int, $tenant: String) { a (x: $x, tenant: $tenant) { id } }",
      variables: { x: 1, tenant: "t" },
    });
  });

  test("can change the values of variables in the constructor", () => {
    class TextIdQueryAdapter extends DefaultQueryAdapter {
      constructor(options: QueryBuilderOptions | QueryBuilderOptions[]) {
        super(
          [options].flat().map((item) => ({ ...item, variables: { id: "1" } }))
        );
      }
    }

    expect(
      query(
        [{ operation: "a", variables: { id: 1 }, fields: ["id"] }],
        TextIdQueryAdapter
      )
    ).toEqual({
      query: "query ($id: String) { a (id: $id) { id } }",
      variables: { id: "1" },
    });
  });
});

import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
const result = await build({
  entryPoints: ["src/debug/panel/ScAmounts.tsx"],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
  plugins: [
    {
      name: "field-controls",
      setup(build) {
        build.onResolve({ filter: /^\.\/controls$/ }, () => ({
          path: "controls",
          namespace: "test",
        }));
        build.onResolve({ filter: /shadcn\/button$/ }, () => ({
          path: "button",
          namespace: "test",
        }));
        build.onResolve({ filter: /^\.\/ListActions$/ }, () => ({
          path: "sort",
          namespace: "test",
        }));
        build.onLoad({ filter: /.*/, namespace: "test" }, ({ path }) => ({
          contents:
            path === "controls"
              ? 'export const Num="Num", Pick="Pick", t=(key)=>key;'
              : path === "button"
                ? 'export const Button="Button";'
                : 'export const SortHandle="SortHandle";',
          loader: "js",
        }));
      },
    },
  ],
});
const { ScAmounts } = await import(
  `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`
);
function nodes(element) {
  if (!element || typeof element !== "object") return [];
  return [element, ...[element.props?.children].flat(Infinity).flatMap(nodes)];
}
const amount = { id: "a", kind: "fixed", min: 30, max: 30, weight: 100 };
test("SC fixed and range rows render only applicable fields without placeholder cells", () => {
  for (const [kind, order, labels] of [
    ["fixed", "random", ["scPrice", "weight"]],
    ["range", "random", ["rangeFrom", "rangeTo", "weight"]],
    ["fixed", "sequential", ["scPrice"]],
    ["range", "sequential", ["rangeFrom", "rangeTo"]],
  ]) {
    const tree = ScAmounts({
      data: { scAmounts: [{ ...amount, kind }], scAmountOrder: order },
      onChange: () => {},
    });
    const row = nodes(tree).find((n) => n.props?.["data-sort-id"] === "a");
    assert.deepEqual(
      nodes(row)
        .filter((n) => n.type === "Num")
        .map((n) => n.props.label),
      labels,
    );
    assert.equal(
      nodes(row).some((n) => n.type === "span"),
      false,
    );
  }
});
test("SC two-yuan shortcut adds a real fixed candidate and preserves ordering", () => {
  let patch;
  const tree = ScAmounts({
    data: { scAmounts: [amount], scAmountOrder: "sequential" },
    onChange: (next) => (patch = next),
  });
  const shortcut = nodes(tree).find(
    (n) => n.type === "Button" && [n.props.children].flat().join("") === "+¥2",
  );
  assert.ok(shortcut);
  shortcut.props.onClick();
  assert.equal(patch.scAmountOrder, "sequential");
  assert.deepEqual(patch.scAmounts[0], amount);
  assert.deepEqual(
    { ...patch.scAmounts[1], id: "new" },
    { id: "new", kind: "fixed", min: 2, max: 2, weight: 100 },
  );
});

const test = require("node:test");
const assert = require("node:assert");
const Todo = require("../todo");

test("add puts a new todo at the end with the next id", () => {
  let list = Todo.add([], "milk");
  list = Todo.add(list, "eggs");
  assert.deepStrictEqual(list.map((t) => [t.id, t.text, t.done]), [[1, "milk", false], [2, "eggs", false]]);
});

test("add ignores empty text", () => {
  assert.deepStrictEqual(Todo.add([], "   "), []);
});

test("toggle flips done and flips it back", () => {
  let list = Todo.add([], "milk");
  list = Todo.toggle(list, 1);
  assert.strictEqual(list[0].done, true);
  list = Todo.toggle(list, 1);
  assert.strictEqual(list[0].done, false);
});

test("remove drops only that todo", () => {
  let list = Todo.add(Todo.add([], "a"), "b");
  list = Todo.remove(list, 1);
  assert.deepStrictEqual(list.map((t) => t.text), ["b"]);
});

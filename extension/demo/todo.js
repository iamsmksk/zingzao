// Pure todo logic. The page (index.html) only draws what these functions return.
function add(list, text) {
  const t = String(text || "").trim();
  if (!t) return list;
  return list.concat([{ id: list.reduce((m, x) => Math.max(m, x.id), 0) + 1, text: t, done: false }]);
}

function toggle(list, id) {
  return list.map((todo) => (todo.id === id ? { ...todo, done: !todo.done } : todo));
}

function remove(list, id) {
  return list.filter((todo) => todo.id !== id);
}

const api = { add, toggle, remove };
if (typeof module !== "undefined") module.exports = api; else window.Todo = api;

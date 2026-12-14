# What happens when a todo is ticked?

Scope: the click on a list item in `index.html`.

## Flow

1. The click handler on each `<li>` is set in `draw` (`index.html`, `li.onclick`). It calls `Todo.toggle(list, todo.id)`.
2. `toggle` (`todo.js:8-10`) walks the list and returns a new list in which only the item with that id has `done` flipped.
3. The page stores the new list in its `list` variable and calls `draw()` again, which rebuilds the `<ul>`.
4. An item with `done: true` gets the class `done`, which strikes it through (`index.html`, style `li.done`).

## Why it is built this way

`DEC-0001` in the trail: rules in `todo.js`, drawing in the page. That is what lets `tests/todo.test.js` check toggling without a browser.

## Not covered

Saving between reloads does not exist yet (`FUP-0001`).

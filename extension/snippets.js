// Short pieces of text you use again and again ("keep it simple, I am a beginner", "write a test first").
// They live in one small file in your home folder and are the same in every project. The agents never read this
// file by itself: a snippet only reaches them when you put it into a note or a task yourself.
const fs = require("fs");
const path = require("path");

const MAX = 30, NAME = 30, TEXT = 600;
const file = (home) => path.join(home, ".zingzao", "snippets.json");

function list(home) {
  try {
    const a = JSON.parse(fs.readFileSync(file(home), "utf8"));
    return (Array.isArray(a) ? a : []).filter((x) => x && typeof x.name === "string" && typeof x.text === "string").slice(0, MAX).map((x) => ({ name: x.name.slice(0, NAME), text: x.text.slice(0, TEXT) }));
  } catch (_) { return []; }
}

function write(home, items) {
  fs.mkdirSync(path.dirname(file(home)), { recursive: true });
  const tmp = file(home) + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(items, null, 1));
  fs.renameSync(tmp, file(home));
}

function add(home, name, text) {
  name = String(name == null ? "" : name).replace(/\s+/g, " ").trim();
  text = String(text == null ? "" : text).replace(/\r\n/g, "\n").trim();
  if (!name) throw new Error("Give the snippet a short name.");
  if (name.length > NAME) throw new Error("Keep the name to " + NAME + " letters or fewer.");
  if (!text) throw new Error("Write the text to save.");
  if (text.length > TEXT) throw new Error("Keep the text to " + TEXT + " letters or fewer (it is " + text.length + ").");
  const items = list(home), at = items.findIndex((x) => x.name.toLowerCase() === name.toLowerCase());
  if (at >= 0) items[at] = { name, text };
  else {
    if (items.length >= MAX) throw new Error("You already have " + MAX + " snippets. Remove one first.");
    items.push({ name, text });
  }
  write(home, items);
  return items;
}

function remove(home, name) {
  const items = list(home).filter((x) => x.name !== name);
  write(home, items);
  return items;
}

module.exports = { list, add, remove, MAX, NAME, TEXT };

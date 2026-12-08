// The learner's own multi-file projects, kept in <zing>/projects/<name>.
const fs = require("fs");
const path = require("path");

const PART = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;
const TYPES = /\.(py|md|txt|json|csv|html|css|js)$/i;
const LIMIT = 12000;

const home = (root) => path.join(root, "projects");
const slug = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

function safeFile(rel) {
  const parts = String(rel).replace(/\\/g, "/").split("/");
  const ok = parts.length <= 4 && parts.every((p) => PART.test(p) && !p.includes("..")) && TYPES.test(parts[parts.length - 1]);
  return ok ? parts.join("/") : null;
}

function folder(root, name) {
  if (!PART.test(name || "") || !fs.existsSync(path.join(home(root), name))) throw new Error("There is no such project.");
  return path.join(home(root), name);
}

function all(root) {
  if (!fs.existsSync(home(root))) return [];
  return fs.readdirSync(home(root), { withFileTypes: true }).filter((d) => d.isDirectory() && PART.test(d.name)).map((d) => d.name).sort();
}

function list(root, name) {
  const found = [];
  const walk = (dir, prefix, depth) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (found.length >= 100 || entry.name.startsWith(".") || entry.name === "__pycache__") continue;
      if (entry.isDirectory() && depth < 3) walk(path.join(dir, entry.name), prefix + entry.name + "/", depth + 1);
      else if (entry.isFile()) found.push(prefix + entry.name);
    }
  };
  walk(folder(root, name), "", 0);
  return found.sort();
}

function add(root, name, rel, text = "") {
  const dir = folder(root, name);
  const safe = safeFile(rel);
  if (!safe) throw new Error("Use a simple file name such as helpers.py or data/items.json.");
  const file = path.join(dir, safe);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file)) fs.writeFileSync(file, text, "utf8");
  return file;
}

// An ASCII map of the project: folders first, and the first comment line of each Python file beside it.
function tree(root, name) {
  const dir = folder(root, name);
  const top = {};
  for (const rel of list(root, name)) {
    const parts = rel.split("/");
    let node = top;
    for (const part of parts.slice(0, -1)) node = node[part] = node[part] || {};
    node[parts[parts.length - 1]] = rel;
  }
  const note = (rel) => {
    if (!rel.endsWith(".py")) return "";
    const first = fs.readFileSync(path.join(dir, rel), "utf8").split(/\r?\n/)[0];
    const words = first.startsWith("#") ? first.replace(/^#+\s*/, "") : "";
    return words.length > 28 ? words.slice(0, 28).replace(/\s+\S*$/, "") + "..." : words; // cut between words
  };
  const rows = [];
  const walk = (node, prefix) => {
    const isDir = (k) => typeof node[k] === "object";
    const keys = Object.keys(node).sort((a, b) => isDir(b) - isDir(a) || (a < b ? -1 : 1));
    keys.forEach((key, i) => {
      const last = i === keys.length - 1;
      const label = prefix + (last ? "`-- " : "|-- ") + key + (isDir(key) ? "/" : "");
      const about = isDir(key) ? "" : note(node[key]);
      rows.push(about ? `${label.padEnd(21)} # ${about}`.replace(/ +#/, (gap) => (label.length < 22 ? gap : "  #")) : label);
      if (isDir(key)) walk(node[key], prefix + (last ? "    " : "|   "));
    });
  };
  walk(top, "");
  return [name + "/", ...rows].join("\n");
}

// Plans from the AI become comments only: the learner writes the code.
const comment = (text) => String(text || "").split(/\r?\n/).map((l) => "# " + l.slice(0, 200)).join("\n") + "\n";

function create(root, title, plan = {}) {
  const name = slug(title);
  if (!name) throw new Error("Give the project a name with letters or numbers.");
  const dir = path.join(home(root), name);
  if (fs.existsSync(dir)) throw new Error(`A project called ${name} already exists.`);
  fs.mkdirSync(dir, { recursive: true });
  const files = (plan.files || []).map((f) => ({ path: safeFile(f.path), purpose: f.purpose })).filter((f) => f.path).slice(0, 15);
  const steps = (plan.steps || []).slice(0, 12).map((s, i) => `${i + 1}. ${String(s).replace(/\s+/g, " ")}`);
  add(root, name, "README.md", `# ${title}\n\n${plan.about || ""}\n\n## Steps\n\n${steps.join("\n") || "Write your own steps here."}\n\n## Files\n\n${files.map((f) => `- \`${f.path}\`: ${String(f.purpose || "").replace(/\s+/g, " ")}`).join("\n")}\n`);
  for (const f of files) {
    if (f.path.toLowerCase() === "readme.md") continue;
    add(root, name, f.path, f.path.endsWith(".py") ? comment(f.purpose) : "");
    // A folder of Python files needs __init__.py to be importable everywhere.
    if (f.path.endsWith(".py") && f.path.includes("/")) add(root, name, path.posix.join(path.posix.dirname(f.path), "__init__.py"));
  }
  add(root, name, "main.py", comment("Start here. Run project runs this file."));
  fs.appendFileSync(path.join(dir, "README.md"), `\n## Folder map\n\n\`\`\`\n${tree(root, name)}\n\`\`\`\n`);
  return { name };
}

function of(file, root) {
  const parts = path.relative(home(root), file).split(path.sep);
  return parts.length > 1 && parts[0] !== ".." && PART.test(parts[0]) ? parts[0] : null;
}

function context(root, name, open) {
  const files = list(root, name);
  let text = `Project "${name}". Files:\n${files.join("\n")}\n`;
  for (const rel of [...files].sort((a, b) => (b === open) - (a === open))) {
    const room = LIMIT - text.length;
    if (room < 200) break;
    const body = fs.readFileSync(path.join(folder(root, name), rel), "utf8");
    text += `\n--- ${rel}${rel === open ? " (open now)" : ""} ---\n${body.slice(0, Math.min(room, 4000))}\n`;
  }
  return text;
}

module.exports = { tree, safeFile, slug, all, list, add, create, of, context, folder };

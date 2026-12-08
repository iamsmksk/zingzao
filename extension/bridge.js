// Talks to the ZingZao practice server (zing/practice/server.py). No dependencies.
const cp = require("child_process");
const path = require("path");

async function probe(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
    const m = (await res.text()).match(/name="tutor-token" content="([^"]+)"/);
    return { url, token: m ? m[1] : null };
  } catch { return null; }
}

async function ensureServer(root, port = 8765, python = "python") {
  const revive = () => ensureServer(root, port, python);
  const url = `http://127.0.0.1:${port}`;
  let found = await probe(url);
  if (found) {
    if (!found.token) throw new Error(`Port ${port} is used by another program, not the ZingZao server.`);
    return { ...found, revive };
  }
  const child = cp.spawn(python, [path.join(root, "practice", "server.py"), "--port", String(port), "--no-open"],
    { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
  let failure = "", err = "";
  child.on("error", (e) => { failure = e.message; });
  child.on("exit", (code) => { failure = failure || `exit code ${code}: ${err.trim().split("\n").pop()}`; });
  child.stderr.on("data", (d) => { err = (err + d).slice(-2000); });
  for (let i = 0; i < 40 && !failure; i++) {
    await new Promise((r) => setTimeout(r, 250));
    found = await probe(url);
    if (found && found.token) return { ...found, child, revive };
  }
  child.kill();
  throw new Error(`Could not start the ZingZao server with Python ("${python}"): ${failure || "timed out"}`);
}

async function send(conn, route, body) {
  const opt = { headers: { "X-Tutor-Token": conn.token } };
  if (body !== undefined) {
    opt.method = "POST";
    opt.body = JSON.stringify(body);
    opt.headers["Content-Type"] = "application/json";
  }
  const res = await fetch(conn.url + route, opt);
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error || res.statusText), { status: res.status });
  return data;
}

// If the server died (low memory, a closed process) or was replaced, start or rejoin it and try once more.
async function api(conn, route, body) {
  try {
    return await send(conn, route, body);
  } catch (e) {
    const lost = e instanceof TypeError || e.status === 403;
    if (!lost || !conn.revive) throw e;
    conn.reviving = conn.reviving || conn.revive().then((fresh) => Object.assign(conn, fresh)).finally(() => (conn.reviving = null));
    await conn.reviving;
    return send(conn, route, body);
  }
}

function itemIdFor(filePath, root) {
  const rel = path.relative(root, filePath).split(path.sep).join("/");
  return /^(exercises|problems)\/.+\/solution\.py$/i.test(rel) ? rel.slice(0, -"/solution.py".length) : null;
}

// The server writes any code it receives to solution.py, so never trust a panel's copy.
async function withEditorCode(route, body, readCode) {
  if (!["/api/run", "/api/trace", "/api/runcode", "/api/save"].includes(route)) return body;
  return { ...body, code: await readCode(body.id) };
}

module.exports = { ensureServer, api, itemIdFor, withEditorCode };

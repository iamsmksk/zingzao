// The AI behind the tutor. Every route is text in, text out: no tools, so pasted text cannot make it act.
const cp = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const PROVIDERS = {
  claude: { label: "Claude", detail: "Uses your Claude Code sign-in" },
  codex: { label: "ChatGPT (Codex)", detail: "Uses your Codex sign-in with ChatGPT" },
  openai: { label: "OpenAI API", detail: "Needs an OpenAI API key", baseUrl: "https://api.openai.com/v1", key: true },
  gemini: { label: "Google Gemini", detail: "Needs a Gemini API key", baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", key: true },
  grok: { label: "xAI Grok", detail: "Needs an xAI API key", baseUrl: "https://api.x.ai/v1", key: true },
  custom: { label: "Other (OpenAI-compatible)", detail: "Any address, for example a model running on this PC", key: true, ownUrl: true },
};

const claudeArgs = (system) => ["-p", "--safe-mode", "--tools", "", "--strict-mcp-config",
  "--no-session-persistence", "--disable-slash-commands", "--system-prompt", system];

const codexArgs = (outFile) => ["exec", "--skip-git-repo-check", "--ephemeral", "--ignore-user-config", "--ignore-rules",
  "-s", "read-only", ...["shell_tool", "unified_exec", "apps", "plugins", "multi_agent", "hooks"].flatMap((f) => ["--disable", f]),
  "-o", outFile, "-"];

function run(command, args, input, timeout, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = cp.spawn(command, args, { cwd: os.tmpdir(), env, windowsHide: true });
    let out = "", err = "";
    const timer = setTimeout(() => { child.kill(); reject(new Error("Timed out. Try again.")); }, timeout);
    child.stdout.setEncoding("utf8").on("data", (d) => (out += d));
    child.stderr.setEncoding("utf8").on("data", (d) => (err += d));
    child.on("error", (e) => { clearTimeout(timer); reject(new Error(`Could not start ${path.basename(command)}: ${e.message}`)); });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out.trim());
      else reject(new Error((out.trim() || err.trim() || `${path.basename(command)} exited with ${code}`).slice(-500)));
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input, "utf8");
  });
}

// Codex ships inside the ChatGPT extension, so it is often installed without being on PATH.
function findCodex() {
  for (const base of [path.join(os.homedir(), ".vscode", "extensions"), path.resolve(__dirname, "..")]) {
    const found = (fs.existsSync(base) ? fs.readdirSync(base) : []).filter((d) => d.startsWith("openai.chatgpt-")).sort()
      .map((d) => path.join(base, d, "bin", "windows-x86_64", "codex.exe")).filter(fs.existsSync);
    if (found.length) return found[found.length - 1];
  }
  return "codex";
}

function api(config, route, body) {
  const base = String(config.baseUrl || "").replace(/\/+$/, "");
  const url = new URL(base + route);
  if (url.protocol !== "https:" && !["127.0.0.1", "localhost"].includes(url.hostname)) {
    return Promise.reject(new Error("The address must start with https:// (only this computer may use http)."));
  }
  const headers = { "Content-Type": "application/json" };
  if (config.key) headers.Authorization = "Bearer " + config.key;
  return fetch(url, { method: body ? "POST" : "GET", headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(240000) })
    .then(async (res) => {
      const text = await res.text();
      if (!res.ok) {
        const safe = config.key ? text.split(config.key).join("[key]") : text;
        throw new Error(`The AI service answered ${res.status}: ${safe.slice(0, 300)}`);
      }
      return JSON.parse(text);
    });
}

async function askApi(config, system, prompt) {
  const data = await api(config, "/chat/completions",
    { model: config.model, messages: [{ role: "system", content: system }, { role: "user", content: prompt }] });
  const text = data.choices?.[0]?.message?.content;
  if (!text) throw new Error("The AI service sent an empty answer.");
  return text.trim();
}

async function listModels(config) {
  const data = await api(config, "/models");
  return (data.data || []).map((m) => String(m.id).replace(/^models\//, "")).sort();
}

async function ask(config, system, prompt) {
  if (config.provider === "claude") {
    const env = { ...process.env };
    delete env.CLAUDECODE;
    return run("claude", claudeArgs(system), prompt, 240000, env);
  }
  if (config.provider === "codex") {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zing-codex-"));
    const out = path.join(dir, "reply.txt");
    try {
      await run(findCodex(), codexArgs(out), `${system}\n\n${prompt}`, 240000);
      return fs.readFileSync(out, "utf8").trim();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  return askApi(config, system, prompt);
}

module.exports = { PROVIDERS, claudeArgs, codexArgs, run, ask, askApi, listModels };

// Checks with no AI: a command that runs on a schedule, and only if it fails do the agents get involved.
// The command runs on this computer with the person's normal rights, in the project folder, so it only runs if the person approved
// that exact text here. The approval is kept in the ZingZao folder, outside the project, so a project folder can never bring its own.
const cp = require("child_process");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { writeFile } = require("./safewrite");

const approvalsFile = (home) => path.join(home || os.homedir(), ".zingzao", "approved-checks.json");
const norm = (c) => String(c == null ? "" : c).trim();
const hash = (c) => crypto.createHash("sha256").update(norm(c)).digest("hex").slice(0, 24);
function readApprovals(home) { try { const d = JSON.parse(fs.readFileSync(approvalsFile(home), "utf8")); return Array.isArray(d.approved) ? d.approved : []; } catch (_) { return []; } }
function approve(home, command) {
  const c = norm(command); if (!c) return;
  const list = readApprovals(home);
  if (list.includes(hash(c))) return;
  fs.mkdirSync(path.dirname(approvalsFile(home)), { recursive: true });
  writeFile(approvalsFile(home), JSON.stringify({ approved: [...list, hash(c)].slice(-200) }));
}
const isApproved = (home, command) => !!norm(command) && readApprovals(home).includes(hash(command));

const SECRET_NAME = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|AUTH)/i;
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !SECRET_NAME.test(k) && k !== "NODE_TEST_CONTEXT"));

// Runs the command and says how it went. Never throws: a command that cannot start counts as a failed check.
function run(root, command, opts = {}) {
  const limit = (opts.timeoutSec || 300) * 1000, started = Date.now();
  return new Promise((resolve) => {
    let out = "", done = false, timedOut = false, child;
    const finish = (code, extra = "") => {
      if (done) return; done = true; clearTimeout(timer);
      resolve({ ok: code === 0 && !timedOut, code: timedOut ? -1 : code, secs: Math.round((Date.now() - started) / 100) / 10, tail: (out + extra).slice(-1500).trim(), timedOut });
    };
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (process.platform === "win32") { const k = cp.spawn(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe"), ["/pid", String(child.pid), "/T", "/F"], { windowsHide: true }); k.on("error", () => { try { child.kill(); } catch (_) {} }); }
        else child.kill("SIGKILL");
      } catch (_) {}
      setTimeout(() => finish(-1, "\n(stopped: it ran longer than " + Math.round(limit / 1000) + " seconds)"), 1500);
    }, limit);
    try { child = cp.spawn(norm(command), { shell: true, cwd: root, windowsHide: true, env: cleanEnv(), stdio: ["ignore", "pipe", "pipe"] }); }
    catch (e) { return finish(-1, "Could not start: " + e.message); }
    const take = (b) => { out += b.toString("utf8"); if (out.length > 40000) out = out.slice(-20000); };
    child.stdout.on("data", take); child.stderr.on("data", take);
    child.on("error", (e) => finish(-1, "Could not start: " + e.message));
    child.on("close", (code) => finish(code == null ? -1 : code));
  });
}

module.exports = { approve, isApproved, run, hash };

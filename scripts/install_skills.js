// Installs the starter skills for Claude Code on this computer: node scripts/install_skills.js
// The list is extension/starter-skills.json. Anything already installed is skipped.
const os = require("os");
const hub = require("../extension/hub");

hub.installStarter(os.homedir(), (label) => console.log("-> " + label)).then((results) => {
  for (const r of results) console.log((r.ok ? "ok      " : "FAILED  ") + r.label + (r.note ? "  (" + r.note + ")" : ""));
  if (results.some((r) => r.label === "Plugin gstack" && r.ok)) {
    console.log("");
    console.log("gstack still needs its setup: in a Claude Code chat run /gstack:gstack-setup (needs Git and Bun).");
  }
  console.log("Start a new Claude Code chat to use the skills.");
});

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const swarm = require("../extension/swarm");

const folder = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "settle-")); fs.mkdirSync(path.join(d, ".zing", "swarm"), { recursive: true }); return d; };

test("settle does nothing while another program is settling, so a finished task is logged once", () => {
  const d = folder(), lock = path.join(d, ".zing", "swarm", "settle.lock");
  fs.mkdirSync(lock);
  assert.strictEqual(swarm.settle(d), false);
  assert.ok(fs.existsSync(lock), "someone else's lock is left alone");
});

test("a lock left behind by a crashed program is taken over after a while, and settle leaves none behind", () => {
  const d = folder(), lock = path.join(d, ".zing", "swarm", "settle.lock");
  fs.mkdirSync(lock);
  const old = new Date(Date.now() - 120000);
  fs.utimesSync(lock, old, old);
  swarm.settle(d);
  assert.ok(!fs.existsSync(lock));
  swarm.settle(d);
  assert.ok(!fs.existsSync(lock));
});

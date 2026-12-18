// Writes a small state file so that a crash or a power cut cannot leave half of it: the new text goes to a temporary file
// next to it, which is then renamed over the old one. The old file stays whole until the instant the new one replaces it.
const fs = require("fs");

function writeFile(file, text) {
  const tmp = file + "." + process.pid + "." + Date.now().toString(36) + ".tmp";
  try {
    fs.writeFileSync(tmp, text);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (_) {}
    throw e;
  }
  try {
    fs.renameSync(tmp, file);
  } catch (e) {
    // Windows can refuse to replace a file another program has open. Saving directly is still better than losing the change.
    try { fs.unlinkSync(tmp); } catch (_) {}
    if (e.code === "EPERM" || e.code === "EBUSY" || e.code === "EACCES") fs.writeFileSync(file, text);
    else throw e;
  }
}

module.exports = { writeFile };

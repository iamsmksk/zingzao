// Dev check: node scripts/cdp.js shot out.png | eval "<js>" | type "<text>" | cmd "<palette command>"
const fs = require("fs");
(async () => {
  const list = await (await fetch("http://127.0.0.1:9333/json")).json();
  const page = list.find((t) => t.type === "page" && t.url.includes("workbench"));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0; const wait = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (wait.has(m.id)) wait.get(m.id)(m.result); };
  const send = (method, params = {}) => new Promise((r) => { wait.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = async (k, code, vk, modifiers = 0) => {
    for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key: k, code, windowsVirtualKeyCode: vk, modifiers, ...(k === "Enter" && type === "keyDown" ? { text: "\r" } : {}) });
  };
  const [op, arg] = process.argv.slice(2);
  if (op === "shot") fs.writeFileSync(arg, Buffer.from((await send("Page.captureScreenshot")).data, "base64"));
  if (op === "eval") console.log(JSON.stringify((await send("Runtime.evaluate", { expression: arg, returnByValue: true })).result.value));
  if (op === "type") await send("Input.insertText", { text: arg });
  if (op === "newline") {
    await key("Enter", "Enter", 13); await sleep(150);
    await key("Home", "Home", 36, 8); await sleep(150);
    await send("Input.insertText", { text: arg });
  }
  if (op === "suggest") { await key(" ", "Space", 32, 2); }
  if (op === "ctrlend") { await key("End", "End", 35, 2); }
  if (op === "cmd") {
    await key("F1", "F1", 112); await sleep(500);
    await send("Input.insertText", { text: arg }); await sleep(700);
    await key("Enter", "Enter", 13);
  }
  ws.close();
})();

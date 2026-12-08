// Loaded before app.js: routes the page's fetch() calls through the extension.
"use strict";
const vscodeRaw = acquireVsCodeApi();
const vscodeApi = {
  postMessage(message) {
    if (message.type !== "api") window.dispatchEvent(new CustomEvent("zing:send", { detail: message }));
    vscodeRaw.postMessage(message);
  },
};
const pending = new Map();
let seq = 0;
window.fetch = (path, opt = {}) => new Promise((resolve) => {
  const id = ++seq;
  pending.set(id, resolve);
  vscodeApi.postMessage({ type: "api", id, path, body: opt.body ? JSON.parse(opt.body) : undefined });
});
window.addEventListener("message", ({ data }) => {
  if (data.type !== "api") return;
  pending.get(data.id)({ ok: !data.error, statusText: data.error, json: async () => data.error ? { error: data.error } : data.data });
  pending.delete(data.id);
});

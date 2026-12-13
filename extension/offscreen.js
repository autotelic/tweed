const iframe = document.getElementById("writer");
const pending = new Map();
let ready = false;

// The model runs one generation at a time. Cards ask for rewrites as they
// scroll in, so serialize them instead of interleaving concurrent decodes.
let queue = Promise.resolve();

window.addEventListener("message", (event) => {
  if (event.source !== iframe.contentWindow) return;
  if (event.data?.type === "tweed-writer-ready") {
    ready = true;
    return;
  }
  if (event.data?.type === "tweed-tweet") {
    const resolve = pending.get(event.data.id);
    if (resolve) {
      pending.delete(event.data.id);
      resolve(String(event.data.text || ""));
    }
  }
});

const ping = () => {
  if (ready) return;
  iframe.contentWindow?.postMessage({ type: "tweed-ping" }, "*");
  setTimeout(ping, 2000);
};
iframe.addEventListener("load", () => setTimeout(ping, 1000));
setTimeout(ping, 2000);

const request = (spark) =>
  new Promise((resolve) => {
    const id = crypto.randomUUID();
    const timer = setTimeout(() => {
      pending.delete(id);
      resolve("");
    }, 25000);
    pending.set(id, (text) => {
      clearTimeout(timer);
      resolve(text);
    });
    const send = () => {
      if (ready) {
        iframe.contentWindow?.postMessage({ type: "tweed-write", id, spark }, "*");
      } else {
        setTimeout(send, 300);
      }
    };
    send();
  });

const write = (spark) => {
  const next = queue.then(() => (ready ? request(spark) : ""));
  queue = next.catch(() => "");
  return next;
};

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "tweed:write-offscreen") return false;
  write(String(message.spark || ""))
    .then((text) => sendResponse({ ok: true, text, ready }))
    .catch((error) => sendResponse({ ok: false, error: String(error) }));
  return true;
});

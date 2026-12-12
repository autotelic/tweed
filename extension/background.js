const DEFAULT_BASE = "http://127.0.0.1:4747";

const baseUrl = async () => {
  const stored = await chrome.storage.local.get("tweedBase");
  return stored.tweedBase || DEFAULT_BASE;
};

const request = async (path, init) => {
  const base = await baseUrl();
  const response = await fetch(base + path, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(body.message || `bridge returned ${response.status}`);
  }
  return body;
};

const getFeed = async () => {
  const feed = await request("/api/feed");
  await chrome.storage.local.set({ tweedLastFeed: feed, tweedLastFetch: Date.now() });
  return feed;
};

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "tweed:feed") {
    getFeed()
      .then((feed) => sendResponse({ ok: true, feed }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }

  if (message?.type === "tweed:action") {
    request("/api/action", { method: "POST", body: JSON.stringify(message.payload) })
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }

  if (message?.type === "tweed:collect") {
    request("/api/collect", { method: "POST", body: JSON.stringify({ tweets: message.tweets }) })
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }

  if (message?.type === "tweed:generate") {
    request("/api/generate", { method: "POST" })
      .then((feed) => sendResponse({ ok: true, feed }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }

  if (message?.type === "tweed:health") {
    request("/api/health")
      .then((health) => sendResponse({ ok: true, health }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }

  return false;
});

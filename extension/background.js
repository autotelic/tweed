const DEFAULT_BASE = "http://127.0.0.1:4747";

let offscreenCreating = null;
const ensureOffscreen = async () => {
  if (!chrome.offscreen) throw new Error("offscreen API is unavailable");
  if (chrome.offscreen.hasDocument) {
    if (await chrome.offscreen.hasDocument()) return;
  } else {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
    });
    if (contexts.length > 0) return;
  }
  if (offscreenCreating) return offscreenCreating;
  offscreenCreating = chrome.offscreen
    .createDocument({
      url: "offscreen.html",
      reasons: ["IFRAME_SCRIPTING"],
      justification: "Run the local tweet writer in the browser",
    })
    .finally(() => {
      offscreenCreating = null;
    });
  return offscreenCreating;
};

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

const pushFeed = async (feed) => {
  const tabs = await chrome.tabs.query({ url: ["https://x.com/*", "https://twitter.com/*"] });
  for (const tab of tabs) {
    if (typeof tab.id !== "number") continue;
    chrome.tabs.sendMessage(tab.id, { type: "tweed:feed-updated", feed }).catch(() => {});
  }
};

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === "tweed:feed") {
    // Paint from the last feed immediately, then refresh and push the new one.
    chrome.storage.local
      .get("tweedLastFeed")
      .then(({ tweedLastFeed }) => {
        if (tweedLastFeed) {
          sendResponse({ ok: true, feed: tweedLastFeed, cached: true });
          getFeed()
            .then((feed) => {
              if (feed.generatedAt !== tweedLastFeed.generatedAt) pushFeed(feed);
            })
            .catch(() => {});
          return;
        }
        getFeed()
          .then((feed) => sendResponse({ ok: true, feed }))
          .catch((error) => sendResponse({ ok: false, error: String(error) }));
      })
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

  if (message?.type === "tweed:write") {
    ensureOffscreen()
      .then(() => chrome.runtime.sendMessage({ type: "tweed:write-offscreen", spark: message.spark }))
      .then((result) => sendResponse(result || { ok: false, error: "no writer" }))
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

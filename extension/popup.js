const params = new URLSearchParams(location.search);
if (params.has("reload")) {
  // Loading the popup with ?reload=1 restarts the unpacked extension, which
  // is the only way to pick up content-script/CSS edits without a manual click.
  chrome.runtime.reload();
}
if (params.has("reset")) {
  // ?reset=1 clears local feed state (dismissed sessions and button states).
  chrome.storage.local.remove(["tweedDismissed", "tweedInteractions"]);
}

const send = (message) =>
  new Promise((resolve) => chrome.runtime.sendMessage(message, resolve));

const ago = (ts) => {
  if (!ts) return "never";
  const seconds = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h ago`;
  return `${Math.round(seconds / 86400)}d ago`;
};

const setStatus = (ok, text) => {
  const dot = document.getElementById("dot");
  dot.className = "dot " + (ok ? "ok" : "bad");
  document.getElementById("statusText").textContent = text;
};

const render = (feed) => {
  document.getElementById("count").textContent = feed?.itemCount ?? 0;
  document.getElementById("generated").textContent = ago(feed?.generatedAt);
  document.getElementById("model").textContent = feed?.model ?? "—";
};

const refresh = async () => {
  const response = await send({ type: "tweed:feed" });
  if (response?.ok) {
    setStatus(true, "bridge connected");
    render(response.feed);
  } else {
    setStatus(false, "bridge unreachable");
  }
};

document.getElementById("refresh").addEventListener("click", refresh);

document.getElementById("undismiss").addEventListener("click", async () => {
  await chrome.storage.local.remove("tweedDismissed");
  setStatus(true, "dismissed posts restored — reload x.com");
});

document.getElementById("regenerate").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  button.textContent = "generating…";
  const response = await send({ type: "tweed:generate" });
  button.disabled = false;
  button.textContent = "Regenerate now";
  if (response?.ok) {
    setStatus(true, "bridge connected");
    render(response.feed);
  } else {
    setStatus(false, response?.error || "generation failed");
  }
});

chrome.storage.local.get("tweedBase").then((stored) => {
  document.getElementById("base").textContent = stored.tweedBase || "http://127.0.0.1:4747";
});

refresh();
setInterval(refresh, 15_000);

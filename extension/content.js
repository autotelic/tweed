/*
 * tweed — injects a generated agent timeline into x.com/home.
 *
 * The DOM contract with X is intentionally loose: we look for the primary
 * column and its timeline cells, and attach one card inside a cell every few
 * cells. If X re-renders, the next scan re-attaches. Nothing here assumes a
 * stable class name beyond `data-testid`, which X has kept for years.
 */

(() => {
  const REFRESH_MS = 60_000;
  const SCAN_MS = 1_200;
  const EVERY_N_CELLS = 4;

  const state = {
    onHome: false,
    items: [],
    index: 0,
    injected: 0,
    scanned: 0,
    generatedAt: 0,
    feed: null,
    observer: null,
    scanTimer: null,
    refreshTimer: null,
    routeTimer: null,
    scanning: false,
    theme: null,
  };

  const send = (message) =>
    new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (response) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
            return;
          }
          resolve(response);
        });
      } catch (error) {
        resolve({ ok: false, error: String(error) });
      }
    });

  const isHome = () => /^\/(home|explore)(\/|$)/.test(location.pathname);

  const timeAgo = (ts) => {
    const seconds = Math.max(0, Math.round((Date.now() - ts) / 1000));
    if (seconds < 60) return `${seconds}s`;
    if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
    if (seconds < 86400) return `${Math.round(seconds / 3600)}h`;
    return `${Math.round(seconds / 86400)}d`;
  };

  const compact = (n) => {
    if (n === undefined || n === null) return "";
    if (n < 1000) return String(n);
    if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`;
    return `${(n / 1_000_000).toFixed(1)}m`;
  };

  const detectTheme = () => {
    const scheme = getComputedStyle(document.documentElement).colorScheme || "";
    if (scheme.includes("dark")) return "dark";
    if (scheme.includes("light")) return "light";
    return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  };

  const applyTheme = () => {
    const theme = detectTheme();
    if (theme !== state.theme) {
      state.theme = theme;
      document.documentElement.dataset.tweedTheme = theme;
    }
  };

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const ICONS = {
    prompt:
      "M1.75 10c0-4.42 3.58-8 8-8h4.37c4.49 0 8.13 3.64 8.13 8.13 0 2.96-1.61 5.68-4.2 7.11l-8.05 4.46v-3.69h-.07c-4.49.1-8.18-3.51-8.18-8.01Z",
    continue:
      "M4 9h11.5V4.5L21 12l-5.5 7.5V15H4a2 2 0 0 1-2-2v-2a2 2 0 0 1 2-2Z",
    approve:
      "M12 21s-7.5-4.35-9.6-8.4C.9 9.2 2.3 5.3 6 5.3c2.1 0 3.6 1.1 4.5 2.4l1.5 2 1.5-2C14.4 6.4 15.9 5.3 18 5.3c3.7 0 5.1 3.9 3.6 7.3C19.5 16.65 12 21 12 21Z",
    fork:
      "M6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm12 0a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM5 9v3a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V9M12 14v7m-3-3 3 3 3-3",
  };

  const ACTION_LABELS = {
    prompt: "Reply",
    continue: "Continue",
    approve: "Approve",
    fork: "Fork",
  };

  const ACTION_TITLES = {
    prompt: "Reply — send a prompt to this session",
    continue: "Repost — tell the session to keep going",
    approve: "Like — approve and proceed",
    fork: "Bookmark — fork this session",
  };

  const icon = (name) => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("tweed-icon");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", ICONS[name]);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-width", "1.8");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
    return svg;
  };

  const setNote = (card, text, tone) => {
    const note = card.querySelector(".tweed-note");
    note.textContent = text;
    note.dataset.tone = tone || "";
    note.hidden = false;
    clearTimeout(note._timer);
    note._timer = setTimeout(() => {
      note.hidden = true;
    }, 6000);
  };

  const sendAction = async (card, item, action, text) => {
    card.dataset.pending = "1";
    const response = await send({
      type: "tweed:action",
      payload: { itemId: item.id, action, ...(text === undefined ? {} : { text }) },
    });
    delete card.dataset.pending;
    if (response?.ok) {
      setNote(card, response.result?.message || "sent", "ok");
      const button = card.querySelector(`[data-act="${action}"]`);
      if (button) button.classList.add("tweed-sent");
    } else {
      setNote(card, response?.error || "could not reach the bridge", "bad");
    }
  };

  const renderActions = (card, item) => {
    const row = el("div", "tweed-actions");
    for (const action of item.actions) {
      const button = el("button", "tweed-action");
      button.type = "button";
      button.dataset.act = action;
      button.title = ACTION_TITLES[action] || action;
      button.appendChild(icon(action));
      button.appendChild(el("span", "tweed-action-label", ACTION_LABELS[action] || action));
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (action === "prompt") {
          const composer = card.querySelector(".tweed-composer");
          composer.hidden = !composer.hidden;
          if (!composer.hidden) composer.querySelector("textarea").focus();
          return;
        }
        sendAction(card, item, action);
      });
      row.appendChild(button);
    }
    card.appendChild(row);
  };

  const renderComposer = (card, item) => {
    const composer = el("div", "tweed-composer");
    composer.hidden = true;
    const textarea = el("textarea");
    textarea.rows = 2;
    textarea.placeholder = `Prompt ${item.author.handle}…`;
    const sendButton = el("button", "tweed-send", "Send");
    sendButton.type = "button";

    const submit = () => {
      const text = textarea.value.trim();
      if (text.length === 0) return;
      textarea.value = "";
      composer.hidden = true;
      sendAction(card, item, "prompt", text);
    };

    sendButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      submit();
    });
    textarea.addEventListener("keydown", (event) => {
      event.stopPropagation();
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        submit();
      }
    });
    textarea.addEventListener("click", (event) => event.stopPropagation());

    composer.appendChild(textarea);
    composer.appendChild(sendButton);
    card.appendChild(composer);
  };

  const renderCard = (item) => {
    const cell = el("div", "tweed-cell");
    cell.dataset.tweedId = item.id;
    const card = el("div", "tweed-card");
    card.dataset.status = item.status;
    cell.appendChild(card);

    const head = el("div", "tweed-head");
    const avatar = el("div", "tweed-avatar");
    avatar.style.setProperty("--tweed-hue", String(item.author.hue));
    avatar.textContent = item.source === "pi" ? "π" : "⌘";
    head.appendChild(avatar);

    const ident = el("div", "tweed-ident");
    const line1 = el("div", "tweed-line1");
    line1.appendChild(el("span", "tweed-name", item.author.name));
    line1.appendChild(el("span", "tweed-badge", "TWEED"));
    line1.appendChild(el("span", "tweed-handle", item.author.handle));
    line1.appendChild(el("span", "tweed-dot", "·"));
    const time = el("span", "tweed-time", timeAgo(item.timestamp));
    time.dataset.timestamp = String(item.timestamp);
    line1.appendChild(time);
    ident.appendChild(line1);

    const line2 = el("div", "tweed-line2");
    line2.appendChild(
      el(
        "span",
        "tweed-status",
        item.status === "working"
          ? "working"
          : item.status === "blocked"
            ? "blocked"
            : item.status === "idle"
              ? "idle"
              : "unknown",
      ),
    );
    line2.lastChild.dataset.state = item.status;
    line2.appendChild(el("span", "tweed-source", item.source));
    ident.appendChild(line2);
    head.appendChild(ident);
    card.appendChild(head);

    card.appendChild(el("div", "tweed-body", item.text));

    if (item.quote) {
      const quote = el("div", "tweed-quote");
      quote.appendChild(el("div", "tweed-quote-label", item.quote.label));
      quote.appendChild(el("div", "tweed-quote-text", item.quote.text));
      card.appendChild(quote);
    }

    const metrics = [];
    if (item.metrics.model) metrics.push(item.metrics.model);
    if (item.metrics.tokens) metrics.push(`${compact(item.metrics.tokens)} tok`);
    if (item.metrics.cost && item.metrics.cost > 0) {
      metrics.push(`$${item.metrics.cost.toFixed(3)}`);
    }
    if (item.metrics.tool) metrics.push(item.metrics.tool);
    if (metrics.length > 0) card.appendChild(el("div", "tweed-metrics", metrics.join("  ·  ")));

    renderActions(card, item);
    renderComposer(card, item);

    const note = el("div", "tweed-note");
    note.hidden = true;
    card.appendChild(note);

    cell.addEventListener("click", (event) => event.stopPropagation());
    return cell;
  };

  const nextItem = () => {
    if (state.items.length === 0) return null;
    if (state.index >= state.items.length) return null;
    const item = state.items[state.index];
    state.index += 1;
    return item;
  };

  const clearCards = () => {
    for (const card of document.querySelectorAll(".tweed-cell")) card.remove();
    for (const cell of document.querySelectorAll("[data-tweed-host]")) {
      delete cell.dataset.tweedHost;
    }
    state.index = 0;
    state.injected = 0;
    state.scanned = 0;
  };

  const scan = () => {
    if (!state.onHome || state.scanning) return;
    state.scanning = true;
    try {
      const primary = document.querySelector('[data-testid="primaryColumn"]');
      if (!primary) return;

      const cells = primary.querySelectorAll('[data-testid="cellInnerDiv"]');
      for (const cell of cells) {
        if (cell.dataset.tweedHost === "1") {
          // React may prune our node while leaving the host cell in place.
          // Reattach the same item rather than losing the post.
          if (cell.dataset.tweedItem && !cell.querySelector(".tweed-cell")) {
            const item = state.items.find((candidate) => candidate.id === cell.dataset.tweedItem);
            if (item) cell.appendChild(renderCard(item));
          }
          continue;
        }
        if (cell.querySelector("article") === null) continue;
        cell.dataset.tweedHost = "1";
        state.scanned += 1;
        if (state.scanned % EVERY_N_CELLS !== 0) continue;
        const item = nextItem();
        if (item === null) break;
        cell.dataset.tweedItem = item.id;
        cell.appendChild(renderCard(item));
        state.injected += 1;
      }
      updatePill();
    } finally {
      state.scanning = false;
    }
  };

  const updateTimes = () => {
    for (const time of document.querySelectorAll(".tweed-time[data-timestamp]")) {
      time.textContent = timeAgo(Number(time.dataset.timestamp));
    }
  };

  /* ------------------------------------------------------------------ pill */

  const ensurePill = () => {
    let pill = document.getElementById("tweed-pill");
    if (pill) return pill;
    pill = el("div", "tweed-pill");
    pill.id = "tweed-pill";
    const dot = el("span", "tweed-pill-dot");
    const label = el("span", "tweed-pill-label", "tweed");
    const count = el("span", "tweed-pill-count", "0");
    count.dataset.role = "count";
    const refresh = el("button", "tweed-pill-refresh", "↻");
    refresh.type = "button";
    refresh.title = "Refresh the tweed feed";
    refresh.addEventListener("click", () => loadFeed(true));
    pill.append(dot, label, count, refresh);
    document.body.appendChild(pill);
    return pill;
  };

  const updatePill = () => {
    const pill = document.getElementById("tweed-pill");
    if (!pill) return;
    const count = pill.querySelector('[data-role="count"]');
    if (count) count.textContent = `${state.injected}/${state.items.length}`;
    pill.dataset.connected = state.feed ? "1" : "0";
  };

  const removePill = () => {
    document.getElementById("tweed-pill")?.remove();
  };

  /* ---------------------------------------------------------------- loading */

  const loadFeed = async (manual) => {
    const response = await send({ type: "tweed:feed" });
    if (!response?.ok) {
      const pill = ensurePill();
      pill.dataset.connected = "0";
      if (manual) {
        const label = pill.querySelector(".tweed-pill-label");
        if (label) label.textContent = "bridge off";
      }
      return;
    }
    const feed = response.feed;
    const changed = feed.generatedAt !== state.generatedAt;
    state.feed = feed;
    state.generatedAt = feed.generatedAt;
    if (changed || feed.itemCount !== state.items.length) {
      state.items = Array.isArray(feed.items) ? feed.items : [];
      clearCards();
    }
    ensurePill();
    updatePill();
    scan();
  };

  /* ---------------------------------------------------------------- routing */

  const enterHome = () => {
    if (state.onHome) return;
    state.onHome = true;
    applyTheme();
    ensurePill();
    loadFeed(false);
    state.refreshTimer = setInterval(() => loadFeed(false), REFRESH_MS);
    state.scanTimer = setInterval(() => {
      applyTheme();
      updateTimes();
      scan();
    }, SCAN_MS);

    state.observer = new MutationObserver((records) => {
      if (!state.onHome) return;
      const ownChange = records.every((record) => {
        const target = record.target;
        return (
          target instanceof Element &&
          (target.closest(".tweed-cell") !== null || target.closest("#tweed-pill") !== null)
        );
      });
      if (!ownChange) scan();
    });
    state.observer.observe(document.body, { childList: true, subtree: true });
  };

  const leaveHome = () => {
    if (!state.onHome) return;
    state.onHome = false;
    clearInterval(state.refreshTimer);
    clearInterval(state.scanTimer);
    state.observer?.disconnect();
    state.observer = null;
    clearCards();
    removePill();
    delete document.documentElement.dataset.tweedTheme;
  };

  const watchRoute = () => {
    if (isHome()) {
      enterHome();
    } else {
      leaveHome();
    }
  };

  state.routeTimer = setInterval(watchRoute, 700);
  watchRoute();
})();

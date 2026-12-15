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
    scanned: 0,
    generatedAt: 0,
    feed: null,
    observer: null,
    scanTimer: null,
    refreshTimer: null,
    routeTimer: null,
    scanning: false,
    template: null,
    firstScanAt: undefined,
    interactions: {},
    byId: new Map(),
    theme: null,
    cachedFeed: false,
    dismissed: {},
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

  const ACTION_COLORS = {
    prompt: "rgb(40, 155, 233)",
    continue: "rgb(0, 186, 124)",
    approve: "rgb(249, 24, 128)",
    inspect: "rgb(40, 155, 233)",
    hold: "rgb(255, 212, 0)",
    fork: "rgb(0, 186, 124)",
  };

  const ACTION_DONE = {
    continue: "continued",
    approve: "approved",
    hold: "held",
    fork: "forked",
  };

  const interactionActive = (item, action) => {
    const revision = state.interactions[item.sessionKey]?.[action];
    if (revision === undefined) return false;
    if (action === "fork") return true;
    return revision >= (item.timestamp ?? 0);
  };

  const persistInteractions = () => {
    try {
      chrome.storage.local.set({ tweedInteractions: state.interactions });
    } catch {
      // extension context may be gone during a reload
    }
  };

  const applyActive = (button, item, action) => {
    const active = interactionActive(item, action);
    button.classList.toggle("tweed-active", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
    const svg = button.querySelector("svg");
    if (!svg) return;
    svg.style.color = active ? (ACTION_COLORS[action] ?? "") : "";
    svg.style.fill = active ? "currentColor" : "";
    if (action === "approve" || action === "hold") {
      const path = svg.querySelector("path");
      if (path) {
        const outline = action === "approve" ? ICONS.approve : ICONS.hold;
        const filled = action === "approve" ? ACTIVE_HEART_PATH : ACTIVE_BOOKMARK_PATH;
        path.setAttribute("d", active ? filled : outline);
      }
    }
  };

  const applyAllInteractions = () => {
    for (const root of document.querySelectorAll(".tweed-cell, .tweed-sheet")) {
      const item = state.byId.get(root.dataset.tweedId);
      if (!item) continue;
      root.classList.toggle("tweed-held", interactionActive(item, "hold"));
      for (const button of root.querySelectorAll("[data-act]")) {
        applyActive(button, item, button.dataset.act);
      }
    }
  };

  const markInteraction = (item, action) => {
    if (action === "open") return;
    const record = { ...(state.interactions[item.sessionKey] ?? {}) };
    record[action] = item.timestamp;
    state.interactions[item.sessionKey] = record;
    persistInteractions();
    applyAllInteractions();
  };

  /** Bookmark slot: park a handoff for later without touching the agent. */
  const toggleHold = (item) => {
    const active = interactionActive(item, "hold");
    const record = { ...(state.interactions[item.sessionKey] ?? {}) };
    if (active) delete record.hold;
    else record.hold = item.timestamp;
    state.interactions[item.sessionKey] = record;
    persistInteractions();
    applyAllInteractions();
    for (const cell of document.querySelectorAll(`.tweed-cell[data-tweed-id="${item.id}"]`)) {
      cell.classList.toggle("tweed-held", !active);
      setNote(cell, active ? "back on the feed" : "parked in the fridge", "ok");
      const note = cell.querySelector(".tweed-note");
      setTimeout(() => {
        if (note && note.textContent === (active ? "back on the feed" : "parked in the fridge")) {
          note.hidden = true;
        }
      }, 2500);
    }
  };

  const loadInteractions = () => {
    try {
      chrome.storage.local
        .get("tweedInteractions")
        .then((data) => {
          state.interactions = data?.tweedInteractions ?? {};
          applyAllInteractions();
        })
        .catch(() => {});
    } catch {
      // plain-page harness has no chrome.storage
    }
  };

  const persistDismissed = () => {
    try {
      chrome.storage.local.set({ tweedDismissed: state.dismissed });
    } catch {
      // extension context may be gone during a reload
    }
  };

  const loadDismissed = () => {
    try {
      chrome.storage.local
        .get("tweedDismissed")
        .then((data) => {
          state.dismissed = data?.tweedDismissed ?? {};
        })
        .catch(() => {});
    } catch {
      // plain-page harness has no chrome.storage
    }
  };

  const isDismissed = (item) => state.dismissed[item.sessionKey] !== undefined;

  /** Dismiss ends this session in the feed: gentle fade, persisted by session. */
  const dismissItem = (item, cell) => {
    state.dismissed = { ...state.dismissed, [item.sessionKey]: item.timestamp ?? Date.now() };
    persistDismissed();
    const cells = document.querySelectorAll(`.tweed-cell[data-tweed-id="${item.id}"]`);
    for (const card of cells) {
      card.classList.add("tweed-dismissing");
      const note = card.querySelector(".tweed-note");
      if (note) {
        note.textContent = "dismissed — off your feed";
        note.dataset.tone = "ok";
        note.hidden = false;
      }
      setTimeout(() => card.remove(), 420);
    }
  };

  const ICONS = {
    prompt:
      "M1.751 10c0-4.42 3.584-8 8.005-8h4.366c4.49 0 8.129 3.64 8.129 8.13 0 2.96-1.607 5.68-4.196 7.11l-8.054 4.46v-3.69h-.067c-4.49.1-8.183-3.51-8.183-8.01zm8.005-6c-3.317 0-6.005 2.69-6.005 6 0 3.37 2.77 6.08 6.138 6.01l.351-.01h1.761v2.3l5.087-2.81c1.951-1.08 3.163-3.13 3.163-5.36 0-3.39-2.744-6.13-6.129-6.13H9.756z",
    continue: "M7 4.5v15l12.5-7.5z",
    inspect: "M3 10.5h3.5v10H3zM10.25 4.5h3.5v16h-3.5zM17.5 7.5H21v13h-3.5z",
    dismiss:
      "M6.4 5L12 10.6 17.6 5 19 6.4 13.4 12 19 17.6 17.6 19 12 13.4 6.4 19 5 17.6 10.6 12 5 6.4z",
    hold: "M4 4.5C4 3.12 5.119 2 6.5 2h11C18.881 2 20 3.12 20 4.5v18.44l-8-5.71-8 5.71V4.5zM6.5 4c-.276 0-.5.22-.5.5v14.56l6-4.29 6 4.29V4.5c0-.28-.224-.5-.5-.5h-11z",
    approve:
      "M16.697 5.5c-1.222-.06-2.679.51-3.89 2.16l-.805 1.09-.806-1.09C9.984 6.01 8.526 5.44 7.304 5.5c-1.243.07-2.349.78-2.91 1.91-.552 1.12-.633 2.78.479 4.82 1.074 1.97 3.257 4.27 7.129 6.61 3.87-2.34 6.052-4.64 7.126-6.61 1.111-2.04 1.03-3.7.477-4.82-.561-1.13-1.666-1.84-2.908-1.91zm4.187 7.69c-1.351 2.48-4.001 5.12-8.379 7.67l-.503.3-.504-.3c-4.379-2.55-7.029-5.19-8.382-7.67-1.36-2.5-1.41-4.86-.514-6.67.887-1.79 2.647-2.91 4.601-3.01 1.651-.09 3.368.56 4.798 2.01 1.429-1.45 3.146-2.1 4.796-2.01 1.954.1 3.714 1.22 4.601 3.01.896 1.81.846 4.17-.514 6.67z",
    fork:
      "M12 2.59l5.7 5.7-1.41 1.42L13 6.41V16h-2V6.41l-3.3 3.3-1.41-1.42L12 2.59zM21 15l-.02 3.51c0 1.38-1.12 2.49-2.5 2.49H5.5C4.11 21 3 19.88 3 18.5V15h2v3.5c0 .28.22.5.5.5h12.98c.28 0 .5-.22.5-.5L19 15h2z",
  };

  /** Git-branch glyph in X's outline style: fork this session. */
  const branchIcon = () => {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2.4");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("aria-hidden", "true");
    const circle = (cx, cy) => {
      const c = document.createElementNS(ns, "circle");
      c.setAttribute("cx", String(cx));
      c.setAttribute("cy", String(cy));
      c.setAttribute("r", "3");
      c.setAttribute("fill", "currentColor");
      c.setAttribute("stroke", "none");
      svg.appendChild(c);
    };
    circle(6, 5);
    circle(18, 5);
    circle(6, 19);
    const path = (d) => {
      const p = document.createElementNS(ns, "path");
      p.setAttribute("d", d);
      svg.appendChild(p);
    };
    path("M6 8v8");
    path("M6 12.5c0-2.8 2.2-4.8 6.2-4.8H15.5");
    return svg;
  };

  const ACTIVE_HEART_PATH =
    "M20.884 13.19c-1.351 2.48-4.001 5.12-8.379 7.67l-.503.3-.504-.3c-4.379-2.55-7.029-5.19-8.382-7.67-1.36-2.5-1.41-4.86-.514-6.67.887-1.79 2.647-2.91 4.601-3.01 1.651-.09 3.368.56 4.798 2.01 1.429-1.45 3.146-2.1 4.796-2.01 1.954.1 3.714 1.22 4.601 3.01.896 1.81.846 4.17-.514 6.67z";

  const ACTIVE_BOOKMARK_PATH =
    "M4 4.5C4 3.12 5.119 2 6.5 2h11C18.881 2 20 3.12 20 4.5v18.44l-8-5.71-8 5.71V4.5z";

  const VERIFIED_PATH =
    "M20.396 11c-.018-.646-.215-1.275-.57-1.816-.354-.54-.852-.972-1.438-1.246.223-.607.27-1.264.14-1.897-.131-.634-.437-1.218-.882-1.687-.47-.445-1.053-.75-1.687-.882-.633-.13-1.29-.083-1.897.14-.273-.587-.704-1.086-1.245-1.44S11.647 1.62 11 1.604c-.646.017-1.273.213-1.813.568s-.969.854-1.24 1.44c-.608-.223-1.267-.272-1.902-.14-.635.13-1.22.436-1.69.882-.445.47-.749 1.055-.878 1.688-.13.633-.08 1.29.144 1.896-.587.274-1.087.705-1.443 1.245-.356.54-.555 1.17-.574 1.817.02.647.218 1.276.574 1.817.356.54.856.972 1.443 1.245-.224.606-.274 1.263-.144 1.896.13.634.433 1.218.877 1.688.47.443 1.054.747 1.687.878.633.132 1.29.084 1.897-.136.274.586.705 1.084 1.246 1.439.54.354 1.17.551 1.816.569.647-.016 1.276-.213 1.817-.567s.972-.854 1.245-1.44c.604.239 1.266.296 1.903.164.636-.132 1.22-.447 1.68-.907.46-.46.776-1.044.908-1.681s.075-1.299-.165-1.903c.586-.274 1.084-.705 1.439-1.246.354-.54.551-1.17.569-1.816zM9.662 14.85l-3.429-3.428 1.293-1.302 2.072 2.072 4.4-4.794 1.347 1.246z";

  const verifiedBadge = (item) => {
    const wrap = el("span", "tweed-badge");
    wrap.removeAttribute("title");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 22 22");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Verified account");
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", VERIFIED_PATH);
    path.setAttribute("fill", "currentColor");
    group.appendChild(path);
    svg.appendChild(group);
    wrap.appendChild(svg);
    return wrap;
  };

  const projectInitial = (name) => {
    const project = name.includes("·") ? name.split("·").pop().trim() : name;
    return (project[0] || "?").toUpperCase();
  };

  const AVATAR_EMOJI = [
    "🦀",
    "🐸",
    "👾",
    "🧠",
    "🐀",
    "🦉",
    "🐙",
    "🤖",
    "🦆",
    "🐈",
    "🫠",
    "🧌",
    "🐡",
    "🦭",
    "🍄",
    "🪱",
    "🧃",
    "🛸",
    "🦎",
    "🐝",
    "🦩",
    "🦔",
  ];

  const stringHash = (text) => {
    let value = 0;
    for (const char of text) value = (value * 31 + char.charCodeAt(0)) | 0;
    return Math.abs(value);
  };

  const avatarEmoji = (item) =>
    AVATAR_EMOJI[stringHash(item.sessionKey) % AVATAR_EMOJI.length];

  const RELATION_LABEL = {
    delegated_to: "delegated to",
    delegated_by: "delegated by",
    child_of: "child of",
    forked_from: "forked from",
    replied_to: "replying to",
    quoted: "quoted",
  };

  const renderQuoted = (quoted) => {
    const block = el("div", "tweed-quoted");
    if (!quoted.available) block.dataset.unavailable = "1";

    const head = el("div", "tweed-quoted-head");
    const avatar = el("div", "tweed-quoted-avatar", avatarEmoji(quoted));
    avatar.style.setProperty("--tweed-hue", String(quoted.author.hue));
    const ident = el("div", "tweed-quoted-ident");
    const line = el("div", "tweed-quoted-line");
    line.appendChild(el("span", "tweed-quoted-name", quoted.author.name));
    line.appendChild(el("span", "tweed-quoted-handle", quoted.author.handle));
    ident.appendChild(line);
    ident.appendChild(
      el(
        "div",
        "tweed-quoted-relation",
        RELATION_LABEL[quoted.relation] ?? quoted.relation,
      ),
    );
    head.append(avatar, ident);

    block.appendChild(head);
    block.appendChild(el("div", "tweed-quoted-text", quoted.text));
    if (!quoted.available) {
      block.appendChild(el("div", "tweed-quoted-missing", "quoted session unavailable"));
    }
    block.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (quoted.available) openQuotedSheet(quoted);
    });
    return block;
  };

  const openQuotedSheet = (quoted) => {
    document.querySelector(".tweed-sheet-backdrop")?.remove();
    const backdrop = el("div", "tweed-sheet-backdrop");
    const sheet = el("div", "tweed-sheet");
    sheet.addEventListener("click", (event) => event.stopPropagation());

    const head = el("div", "tweed-sheet-head");
    const avatar = el("div", "tweed-sheet-avatar", avatarEmoji(quoted));
    avatar.style.setProperty("--tweed-hue", String(quoted.author.hue));
    const who = el("div", "tweed-sheet-who");
    who.appendChild(el("span", "tweed-sheet-name", quoted.author.name));
    who.appendChild(el("span", "tweed-sheet-handle", quoted.author.handle));
    const close = el("button", "tweed-sheet-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.title = "Close";
    close.addEventListener("click", () => backdrop.remove());
    head.append(avatar, who, close);
    sheet.appendChild(head);

    sheet.appendChild(
      el(
        "div",
        "tweed-sheet-meta",
        `${RELATION_LABEL[quoted.relation] ?? quoted.relation} · ${quoted.status} · ${quoted.sessionKey}`,
      ),
    );
    sheet.appendChild(el("div", "tweed-sheet-text", quoted.text));
    if (!quoted.available) {
      sheet.appendChild(el("div", "tweed-quoted-missing", "quoted session unavailable"));
    }

    backdrop.appendChild(sheet);
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) backdrop.remove();
    });
    document.body.appendChild(backdrop);
    const onKey = (event) => {
      if (event.key === "Escape") {
        backdrop.remove();
        document.removeEventListener("keydown", onKey);
      }
    };
    document.addEventListener("keydown", onKey);
  };

  const ACTION_TITLES = {
    prompt: "Reply",
    continue: "Continue",
    approve: "Approve",
    inspect: "Inspect",
    hold: "Hold",
    fork: "Fork",
    open: "Open session",
  };

  const ACTION_HINTS = {
    prompt: "Send a prompt to the session",
    continue: "Keep the session going",
    approve: "Accept and proceed",
    inspect: "View session details",
    hold: "Park this handoff for later",
    fork: "Branch this session",
    open: "Open the live agent session",
    dismiss: "Hide this session from the feed",
  };

  const SHEET_LABELS = {
    prompt: "Reply",
    continue: "Continue",
    approve: "Approve",
    inspect: "Inspect",
    hold: "Hold",
    fork: "Fork",
    open: "Open session",
  };

  const harnessLogo = (source) => {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", source === "pi" ? "165.29 165.29 469.43 469.43" : "0 0 240 300");
    svg.setAttribute("width", source === "pi" ? "20" : "16");
    svg.setAttribute("height", "20");
    svg.setAttribute("aria-hidden", "true");
    const add = (d, opacity, evenodd) => {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", d);
      path.setAttribute("fill", "currentColor");
      if (opacity) path.setAttribute("opacity", opacity);
      if (evenodd) path.setAttribute("fill-rule", "evenodd");
      svg.appendChild(path);
    };
    if (source === "pi") {
      add("M165.29 165.29H517.36V400H400V282.65H165.29Z", "1");
      add("M165.29 282.65H282.65V400H400V517.36H282.65V634.72H165.29Z", ".72");
      add("M517.36 400H634.72V634.72H517.36Z", ".45");
    } else {
      add("M0 0h240v300H0V0zm60 60v180h120V60H60z", "1", true);
      add("M60 120h120v120H60z", ".45");
    }
    return svg;
  };

  const icon = (name) => {
    if (name === "fork") {
      const svg = branchIcon();
      svg.classList.add("tweed-icon");
      return svg;
    }
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("tweed-icon");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", ICONS[name]);
    path.setAttribute("fill", "currentColor");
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
      markInteraction(item, action);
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
      button.setAttribute(
        "aria-label",
        action === "open" ? `${item.source} session` : ACTION_TITLES[action] || action,
      );
      button.title =
        action === "open"
          ? item.source === "pi"
            ? "Open pi session in herdr"
            : "Open opencode session"
          : ACTION_HINTS[action] || "";
      const iconWrap = el("span", "tweed-icon-wrap");
      iconWrap.appendChild(action === "open" ? harnessLogo(item.source) : icon(action));
      button.appendChild(iconWrap);
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (action === "prompt") {
          const composer = card.querySelector(".tweed-composer");
          composer.hidden = !composer.hidden;
          if (!composer.hidden) composer.querySelector("textarea").focus();
          return;
        }
        if (action === "inspect") {
          openSheet(item);
          return;
        }
        if (action === "hold") {
          toggleHold(item);
          return;
        }
        if (interactionActive(item, action)) {
          setNote(card, `already ${ACTION_DONE[action] || action}`, "ok");
          return;
        }
        sendAction(card, item, action);
      });
      row.appendChild(button);
      applyActive(button, item, action);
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

  const openSheet = (item) => {
    document.querySelector(".tweed-sheet-backdrop")?.remove();
    const backdrop = el("div", "tweed-sheet-backdrop");
    const sheet = el("div", "tweed-sheet");
    sheet.dataset.tweedId = item.id;
    sheet.addEventListener("click", (event) => event.stopPropagation());

    const head = el("div", "tweed-sheet-head");
    const sheetAvatar = el("div", "tweed-sheet-avatar", avatarEmoji(item));
    sheetAvatar.style.setProperty("--tweed-hue", String(item.author.hue));
    const who = el("div", "tweed-sheet-who");
    who.appendChild(el("span", "tweed-sheet-name", item.author.name));
    who.appendChild(el("span", "tweed-sheet-handle", item.author.handle));
    const close = el("button", "tweed-sheet-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.title = "Close";
    close.addEventListener("click", () => backdrop.remove());
    head.append(sheetAvatar, who, close);
    sheet.appendChild(head);

    const metaBits = [item.source, item.status];
    if (item.metrics.model) metaBits.push(item.metrics.model);
    if (item.metrics.tool) metaBits.push(item.metrics.tool);
    if (item.directory) metaBits.push(item.directory);
    sheet.appendChild(el("div", "tweed-sheet-meta", metaBits.join(" · ")));
    sheet.appendChild(el("div", "tweed-sheet-text", item.text));

    if (item.detail) {
      if (item.detail.title) {
        sheet.appendChild(el("div", "tweed-sheet-section-label", "session"));
        sheet.appendChild(el("div", "tweed-sheet-section-text", item.detail.title));
      }
      if (item.detail.lastText) {
        sheet.appendChild(el("div", "tweed-sheet-section-label", "latest"));
        sheet.appendChild(el("div", "tweed-sheet-section-text", item.detail.lastText));
      }
      if (item.detail.lastTool) {
        sheet.appendChild(el("div", "tweed-sheet-section-label", "last tool"));
        sheet.appendChild(
          el("div", "tweed-sheet-section-text tweed-sheet-mono", item.detail.lastTool),
        );
      }
    }
    if (item.quoted) {
      sheet.appendChild(el("div", "tweed-sheet-section-label", "quoted session"));
      sheet.appendChild(renderQuoted(item.quoted));
    }

    if (item.quote) {
      const quote = el("div", "tweed-sheet-quote");
      quote.appendChild(el("div", "tweed-sheet-quote-label", item.quote.label));
      quote.appendChild(el("div", "tweed-sheet-quote-text", item.quote.text));
      sheet.appendChild(quote);
    }

    const actions = el("div", "tweed-sheet-actions");
    for (const action of item.actions.filter(
      (name) => name !== "inspect" && name !== "hold" && name !== "open",
    )) {
      const button = el("button", "tweed-sheet-action");
      button.type = "button";
      button.dataset.act = action;
      button.setAttribute("aria-label", ACTION_TITLES[action] || action);
      button.title = ACTION_HINTS[action] || "";
      button.appendChild(icon(action));
      button.appendChild(el("span", "", SHEET_LABELS[action] || action));
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (action === "prompt") {
          const composer = sheet.querySelector(".tweed-composer");
          composer.hidden = !composer.hidden;
          if (!composer.hidden) composer.querySelector("textarea").focus();
          return;
        }
        if (interactionActive(item, action)) {
          setNote(sheet, `already ${ACTION_DONE[action] || action}`, "ok");
          return;
        }
        sendAction(sheet, item, action);
      });
      actions.appendChild(button);
      applyActive(button, item, action);
    }
    const open = el("button", "tweed-sheet-action");
    open.type = "button";
    open.dataset.act = "open";
    open.setAttribute("aria-label", "Open session");
    open.title =
      item.source === "pi" ? "Open pi session in herdr" : "Open opencode session";
    open.appendChild(
      el("span", "", item.source === "pi" ? "Open in herdr" : "Open in opencode"),
    );
    open.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      sendAction(sheet, item, "open");
    });
    actions.appendChild(open);
    sheet.appendChild(actions);

    const copy = el(
      "button",
      "tweed-sheet-copy",
      item.source === "pi" ? "Copy pi resume command" : "Copy opencode resume command",
    );
    copy.type = "button";
    copy.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      const command =
        item.source === "pi"
          ? `pi --session ${item.sessionKey.split(":").pop() ?? item.sessionId}`
          : `opencode --session ${item.sessionId}`;
      try {
        await navigator.clipboard.writeText(command);
        copy.textContent = "Copied";
      } catch {
        copy.textContent = command;
      }
    });
    sheet.appendChild(copy);

    renderComposer(sheet, item);
    const note = el("div", "tweed-note");
    note.hidden = true;
    sheet.appendChild(note);

    backdrop.appendChild(sheet);
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) backdrop.remove();
    });
    document.body.appendChild(backdrop);
    const onKey = (event) => {
      if (event.key === "Escape") {
        backdrop.remove();
        document.removeEventListener("keydown", onKey);
      }
    };
    document.addEventListener("keydown", onKey);
  };

  const captureTemplate = () => {
    const tweets = [...document.querySelectorAll('article[data-testid="tweet"]')];
    const textOnly = tweets.filter(
      (candidate) =>
        candidate.querySelector(
          '[data-testid="tweetPhoto"],[data-testid="card.wrapper"],[data-testid="videoPlayer"],[data-testid="videoComponent"]',
        ) === null,
    );
    const tweet = (textOnly.length > 0 ? textOnly : tweets).find(
      (candidate) =>
        candidate.querySelector('[data-testid="reply"]') &&
        candidate.querySelector('[data-testid="retweet"]') &&
        candidate.querySelector('[data-testid="like"]') &&
        candidate.querySelector('[data-testid="bookmark"]') &&
        candidate.querySelector('[data-testid="tweetText"]'),
    );
    if (!tweet) return null;
    const cell = tweet.closest('[data-testid="cellInnerDiv"]') ?? tweet.parentElement;
    let separator;
    if (cell) {
      for (const node of [cell, ...cell.querySelectorAll("*")]) {
        const style = getComputedStyle(node);
        if (
          parseFloat(style.borderBottomWidth) > 0 &&
          style.borderBottomColor !== "rgba(0, 0, 0, 0)"
        ) {
          separator = style.borderBottomColor;
          break;
        }
      }
    }
    const cloneButton = (id) =>
      tweet.querySelector(`[data-testid="${id}"]`)?.cloneNode(true) ?? null;
    return {
      article: tweet.cloneNode(true),
      buttons: {
        prompt: cloneButton("reply"),
        continue: cloneButton("retweet"),
        approve: cloneButton("like"),
        fork: cloneButton("bookmark"),
      },
      verified:
        document.querySelector('svg[data-testid="icon-verified"]')?.cloneNode(true) ?? null,
      separator,
    };
  };

  const avatarDataUri = (item) => {
    const initial = projectInitial(item.author.name);
    const hue = item.author.hue;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="hsl(${hue},72%,55%)"/><stop offset="1" stop-color="hsl(${(hue + 42) % 360},76%,43%)"/></linearGradient></defs><rect width="80" height="80" fill="url(#g)"/><text x="40" y="53" text-anchor="middle" font-family="-apple-system,Helvetica,Arial,sans-serif" font-size="36" font-weight="700" fill="#fff">${initial}</text></svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  };

  const makeVerified = (item, template) => {
    let svg;
    if (template.verified) {
      svg = template.verified.cloneNode(true);
    } else {
      svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 22 22");
      svg.setAttribute("width", "18.75");
      svg.setAttribute("height", "18.75");
      const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", VERIFIED_PATH);
      path.setAttribute("fill", "currentColor");
      group.appendChild(path);
      svg.appendChild(group);
    }
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Verified account");
    svg.removeAttribute("data-testid");
    const pi = item.source === "pi";
    svg.style.color = pi ? "rgb(120, 86, 255)" : "rgb(0, 186, 124)";
    return svg;
  };

  const dotsIcon = () => {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "18.75");
    svg.setAttribute("height", "18.75");
    svg.setAttribute("aria-hidden", "true");
    for (const cx of [5, 12, 19]) {
      const dot = document.createElementNS(ns, "circle");
      dot.setAttribute("cx", String(cx));
      dot.setAttribute("cy", "12");
      dot.setAttribute("r", "1.8");
      dot.setAttribute("fill", "currentColor");
      svg.appendChild(dot);
    }
    return svg;
  };

  // Slot 7: the top-right More / hamburger menu. It reveals the actions that
  // are not in the six row slots (the other of Continue/Fork, plus Dismiss).
  const toggleMenu = (cell, item) => {
    const alreadyOpen = cell.querySelector(".tweed-menu");
    document.querySelectorAll(".tweed-menu").forEach((menu) => menu.remove());
    if (alreadyOpen) return;
    const menu = el("div", "tweed-menu");
    menu.setAttribute("role", "menu");
    const close = () => {
      menu.remove();
      document.removeEventListener("click", onDocClick, true);
      document.removeEventListener("keydown", onKey, true);
    };
    const onDocClick = (event) => {
      if (menu.contains(event.target) || event.target.closest(".tweed-more-button")) return;
      close();
    };
    const onKey = (event) => {
      if (event.key === "Escape") close();
    };
    const addItem = (action) => {
      const entry = el("button", "tweed-menu-item");
      entry.type = "button";
      entry.dataset.menuAct = action;
      entry.setAttribute("role", "menuitem");
      entry.title = ACTION_HINTS[action] || "";
      const iconWrap = el("span", "tweed-menu-icon");
      iconWrap.appendChild(action === "fork" ? branchIcon() : icon(action));
      const label =
        action === "dismiss"
          ? "Dismiss from feed"
          : ACTION_TITLES[action] || action;
      entry.append(iconWrap, el("span", "tweed-menu-label", label));
      entry.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        close();
        if (action === "dismiss") {
          dismissItem(item, cell);
          return;
        }
        if (interactionActive(item, action)) {
          setNote(cell, `already ${ACTION_DONE[action] || action}`, "ok");
          return;
        }
        sendAction(cell, item, action);
      });
      menu.appendChild(entry);
    };
    const row = new Set(item.actions);
    for (const action of ["continue", "fork"]) {
      if (!row.has(action)) addItem(action);
    }
    addItem("dismiss");
    cell.appendChild(menu);
    setTimeout(() => {
      document.addEventListener("click", onDocClick, true);
      document.addEventListener("keydown", onKey, true);
    }, 0);
  };

  // Top-right control: the seventh slot, a More button for the remaining
  // actions. Native X top-right buttons live outside the cloned article; our
  // own button keeps the slot consistent on every card.
  const attachTopControls = (cell, item, article) => {
    if (article) {
      article
        .querySelectorAll(
          'button[aria-label="More"], button[aria-label="Grok actions"], button[aria-label*="Grok" i]',
        )
        .forEach((node) => node.remove());
    }
    const controls = el("div", "tweed-top-controls");
    const more = document.createElement("button");
    more.type = "button";
    more.className = "tweed-top-button tweed-more-button";
    more.setAttribute("aria-label", "More");
    more.title = "More options";
    more.appendChild(dotsIcon());
    more.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggleMenu(cell, item);
    });
    controls.appendChild(more);
    cell.appendChild(controls);
  };

  const renderTemplateCard = (item, template, replyTo = null) => {
    const cell = el("div", "tweed-cell");
    cell.dataset.tweedId = item.id;
    cell.dataset.harness = item.source;
    if (replyTo) cell.classList.add("tweed-joined");
    if (template.separator) cell.style.setProperty("--tweed-separator", template.separator);

    const article = template.article.cloneNode(true);
    article.removeAttribute("aria-labelledby");
    article.removeAttribute("data-testid");
    article
      .querySelectorAll(
        '[data-testid="tweetPhoto"],[data-testid="card.wrapper"],[data-testid="socialContext"],[data-testid="videoPlayer"],[data-testid="videoComponent"],[data-testid="tweetMedia"],[data-testid="previewInterstitial"],[data-testid="media"]',
      )
      .forEach((node) => node.remove());
    article.querySelectorAll('div[role="link"]').forEach((link) => {
      const container = link.closest("[aria-labelledby]");
      if (container && container !== article) container.remove();
    });
    // Strip any native reply-to line from the template tweet; we add our own
    // joining the card to the host tweet above it (see below).
    article.querySelectorAll("div, span").forEach((node) => {
      if (
        node.children.length <= 2 &&
        /^Replying to @/.test((node.textContent || "").trim())
      ) {
        node.remove();
      }
    });
    article.querySelectorAll("button").forEach((button) => {
      const label = (button.textContent || "").trim().toLowerCase();
      if (label === "show more" || label === "show less" || label === "translate post") {
        button.remove();
      }
    });

    const avatarContainer = article.querySelector('[data-testid="Tweet-User-Avatar"]');
    const avatarBox =
      avatarContainer?.querySelector('div[style*="width"]') ?? avatarContainer;
    if (avatarBox) {
      avatarBox.replaceChildren();
      const avatar = el("div", "tweed-template-avatar");
      avatar.style.cssText = `width:100%;height:100%;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:20px;background:linear-gradient(135deg,hsl(${item.author.hue},72%,55%),hsl(${(item.author.hue + 42) % 360},76%,43%))`;
      avatar.textContent = avatarEmoji(item);
      avatarBox.appendChild(avatar);
    }

    // The clone should carry text and controls only: no media, no blank
    // image shells, no emoji images.
    article.querySelectorAll("img").forEach((img) => img.remove());
    article.querySelectorAll('[style*="background-image"]').forEach((node) => {
      if (node.closest(".tweed-template-avatar") === null) {
        node.style.backgroundImage = "none";
        if (node.textContent.trim().length === 0 && node.childElementCount === 0) {
          node.remove();
        }
      }
    });

    const name = article.querySelector('[data-testid="User-Name"]');
    if (name) {
      name.querySelectorAll('svg[data-testid="icon-verified"]').forEach((node) => node.remove());
      const spans = [...name.querySelectorAll("span")];
      if (spans[0]) spans[0].textContent = item.author.name;
      const handle = spans.find((span) => span.textContent.startsWith("@"));
      if (handle) handle.textContent = item.author.handle;
      const time = name.querySelector("time");
      if (time) {
        time.textContent = timeAgo(item.timestamp);
        time.setAttribute("datetime", new Date(item.timestamp).toISOString());
      }
      const badge = makeVerified(item, template);
      const nameLink = name.querySelector("a");
      const badgeSlot = [...name.querySelectorAll('div[dir="ltr"]')].find(
        (div) => div.textContent.trim() === "" && div.querySelector("span") !== null,
      );
      if (badgeSlot) {
        const target = badgeSlot.querySelector("span") ?? badgeSlot;
        target.replaceChildren(badge);
      } else if (nameLink) {
        nameLink.insertAdjacentElement("afterend", badge);
      } else {
        name.prepend(badge);
      }
    }

    const text = article.querySelector('[data-testid="tweetText"]');
    if (text) {
      text.dataset.tweedText = "1";
      text.textContent = item.text;
      if (item.quoted && text.parentElement) {
        text.parentElement.insertBefore(renderQuoted(item.quoted), text.nextSibling);
      }
    }
    // The joke, made structural: this card is a reply to the real tweet the
    // host cell is showing. Say so, in X's own format, so the thread line
    // joining the two reads as intentional instead of broken.
    if (replyTo && text) {
      const line = el("div", "tweed-reply-to");
      line.appendChild(document.createTextNode("Replying to "));
      line.appendChild(el("span", "tweed-reply-handle", replyTo));
      const block =
        text.parentElement && text.parentElement !== article ? text.parentElement : text;
      block.before(line);
    }

    // X leaves media/card shells behind as empty aspect-ratio boxes after the
    // image is removed. Drop any aria-labelledby wrapper or responsive
    // placeholder that has no text left.
    for (const node of article.querySelectorAll("[aria-labelledby]")) {
      if ((node.textContent || "").trim().length === 0) node.remove();
    }
    for (const node of article.querySelectorAll('[style*="padding-bottom"]')) {
      if (node.closest(".tweed-template-avatar")) continue;
      const block = node.closest(
        '[aria-labelledby], [role="link"], [data-testid="card.wrapper"], [data-testid="tweetPhoto"]',
      );
      if (block && block !== article && (block.textContent || "").trim().length === 0) {
        block.remove();
      } else if ((node.textContent || "").trim().length === 0) {
        node.remove();
      }
    }
    for (const node of article.querySelectorAll('[role="link"]')) {
      if ((node.textContent || "").trim().length === 0 && node.querySelector("img") === null) {
        node.remove();
      }
    }

    const group = article.querySelector('div[role="group"]');
    if (group) {
      group.replaceChildren();
      for (const [index, action] of item.actions.entries()) {
        // The template only gives us reply / retweet / like / bookmark. Clone
        // the bookmark button for the slots X doesn't give us and swap the
        // glyph, so every slot keeps X's real button chrome.
        const proto = template.buttons[action] ?? template.buttons.fork;
        if (!proto) continue;
        const button = proto.cloneNode(true);
        button.setAttribute("data-act", action);
        button.setAttribute("aria-label", ACTION_TITLES[action] || action);
        button.title = ACTION_HINTS[action] || "";
        if (action === "open") {
          button.setAttribute("aria-label", `${item.source} session`);
          button.title =
            item.source === "pi" ? "Open pi session in herdr" : "Open opencode session";
        }
        button.removeAttribute("aria-expanded");
        button.removeAttribute("aria-haspopup");
        button.removeAttribute("data-testid");
        const old = button.querySelector("svg");
        let fresh = null;
        if (action === "continue" || action === "inspect" || action === "hold") {
          fresh = icon(action);
        } else if (action === "fork") {
          fresh = branchIcon();
        } else if (action === "open") {
          fresh = harnessLogo(item.source);
        }
        if (old && fresh) {
          fresh.setAttribute("width", old.getAttribute("width") ?? "18.75");
          fresh.setAttribute("height", old.getAttribute("height") ?? "18.75");
          old.replaceWith(fresh);
        }
        const holder = button.querySelector('[data-testid="app-text-transition-container"]');
        if (holder) holder.remove();
        const hoverColor = ACTION_COLORS[action] ?? "rgb(40, 155, 233)";
        const svg = button.querySelector("svg");
        if (svg) {
          button.addEventListener("mouseenter", () => {
            svg.style.color = hoverColor;
            svg.style.fill = "currentColor";
          });
          button.addEventListener("mouseleave", () => {
            svg.style.color = "";
          });
        }
        button.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (action === "prompt") {
            const composer = cell.querySelector(".tweed-composer");
            composer.hidden = !composer.hidden;
            if (!composer.hidden) composer.querySelector("textarea").focus();
            return;
          }
          if (action === "inspect") {
            openSheet(item);
            return;
          }
          if (action === "hold") {
            toggleHold(item);
            return;
          }
          if (interactionActive(item, action)) {
            setNote(cell, `already ${ACTION_DONE[action] || action}`, "ok");
            return;
          }
          sendAction(cell, item, action);
        });
        const tail = index >= 4;
        const slot = document.createElement("div");
        slot.className = tail ? "tweed-slot tweed-slot-tail" : "tweed-slot";
        slot.style.cssText = tail
          ? `display:flex;align-items:center;flex:0 0 auto;${index === 4 ? "margin-right:7px;" : ""}`
          : "display:flex;align-items:center;flex:1 1 0%;min-width:0;";
        slot.appendChild(button);
        group.appendChild(slot);
        applyActive(button, item, action);
      }
    }

    article.addEventListener("click", (event) => {
      if (event.target.closest("button, a, textarea, input")) return;
      openSheet(item);
    });

    article.querySelectorAll("a").forEach((anchor) => {
      anchor.removeAttribute("href");
      anchor.removeAttribute("role");
      anchor.removeAttribute("tabindex");
    });
    article.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
    article.querySelectorAll("[data-testid]").forEach((node) => node.removeAttribute("data-testid"));

    cell.appendChild(article);
    attachTopControls(cell, item, article);
    renderComposer(cell, item);
    const note = el("div", "tweed-note");
    note.hidden = true;
    cell.appendChild(note);
    return cell;
  };

  const renderCard = (item, replyTo = null) => {
    if (state.template === null) state.template = captureTemplate();
    const cell =
      state.template !== null
        ? renderTemplateCard(item, state.template, replyTo)
        : renderCustomCard(item, replyTo);
    if (interactionActive(item, "hold")) cell.classList.add("tweed-held");
    return cell;
  };

  const renderCustomCard = (item, replyTo = null) => {
    const cell = el("div", "tweed-cell");
    cell.dataset.tweedId = item.id;
    cell.dataset.harness = item.source;
    cell.dataset.tweedFallback = "1";
    if (replyTo) cell.classList.add("tweed-joined");
    if (state.template?.separator) {
      cell.style.setProperty("--tweed-separator", state.template.separator);
    }
    const card = el("div", "tweed-card");
    card.dataset.status = item.status;
    cell.appendChild(card);

    const head = el("div", "tweed-head");
    const avatar = el("div", "tweed-avatar");
    avatar.style.setProperty("--tweed-hue", String(item.author.hue));
    avatar.textContent = avatarEmoji(item);
    head.appendChild(avatar);

    const ident = el("div", "tweed-ident");
    const line1 = el("div", "tweed-line1");
    line1.appendChild(el("span", "tweed-name", item.author.name));
    line1.appendChild(verifiedBadge(item));
    line1.appendChild(el("span", "tweed-handle", item.author.handle));
    line1.appendChild(el("span", "tweed-dot", "·"));
    const time = el("span", "tweed-time", timeAgo(item.timestamp));
    time.dataset.timestamp = String(item.timestamp);
    line1.appendChild(time);
    ident.appendChild(line1);
    if (replyTo) {
      const line = el("div", "tweed-reply-to");
      line.appendChild(document.createTextNode("Replying to "));
      line.appendChild(el("span", "tweed-reply-handle", replyTo));
      ident.appendChild(line);
    }
    head.appendChild(ident);
    card.appendChild(head);

    card.appendChild(el("div", "tweed-body", item.text));
    if (item.quoted) card.appendChild(renderQuoted(item.quoted));

    if (item.quote) {
      const quote = el("div", "tweed-quote");
      quote.appendChild(el("div", "tweed-quote-label", item.quote.label));
      quote.appendChild(el("div", "tweed-quote-text", item.quote.text));
      card.appendChild(quote);
    }

    renderActions(card, item);
    renderComposer(card, item);

    const note = el("div", "tweed-note");
    note.hidden = true;
    card.appendChild(note);
    attachTopControls(cell, item, card);

    cell.addEventListener("click", (event) => event.stopPropagation());
    return cell;
  };

  const nextItem = () => {
    while (state.index < state.items.length) {
      const item = state.items[state.index];
      state.index += 1;
      if (!isDismissed(item)) return item;
    }
    return null;
  };

  const clearCards = () => {
    for (const card of document.querySelectorAll(".tweed-cell")) card.remove();
    for (const cell of document.querySelectorAll("[data-tweed-host]")) {
      delete cell.dataset.tweedHost;
    }
    state.index = 0;
    state.scanned = 0;
  };

  const rewriteCards = () => {
    if (state.cachedFeed) return;
    for (const cell of document.querySelectorAll(".tweed-cell")) {
      if (cell.dataset.tweedRewritten === "1") continue;
      const item = state.byId.get(cell.dataset.tweedId);
      if (!item?.spark) continue;
      cell.dataset.tweedRewritten = "1";
      send({ type: "tweed:write", spark: item.spark }).then((response) => {
        // Writer not loaded yet: leave the bridge text and let a later scan
        // retry. A ready writer that returns empty declined the output.
        if (!response?.ok || response.ready === false) {
          delete cell.dataset.tweedRewritten;
          return;
        }
        const text =
          typeof response.text === "string" ? response.text.trim() : "";
        if (!text || text.length > 220 || /https?:\/\//.test(text)) return;
        item.text = text;
        const target =
          cell.querySelector("[data-tweed-text]") ?? cell.querySelector(".tweed-body");
        if (target) target.textContent = text;
      });
    }
  };

  const scan = () => {
    if (!state.onHome || state.scanning) return;
    state.scanning = true;
    try {
      const primary = document.querySelector('[data-testid="primaryColumn"]');
      if (!primary) return;

      // Reuse a real tweet's DOM/classes for layout and colors. On the first
      // scan the timeline often has cells but no article yet, so wait briefly
      // rather than locking in the fallback renderer forever.
      if (state.template === null) state.template = captureTemplate();
      if (
        state.template !== null &&
        document.querySelector(".tweed-cell[data-tweed-fallback]") !== null
      ) {
        clearCards();
      }
      if (state.template === null) {
        if (state.firstScanAt === undefined) state.firstScanAt = Date.now();
        if (Date.now() - state.firstScanAt < 5000) return;
      }

      const cells = primary.querySelectorAll('[data-testid="cellInnerDiv"]');
      // The card lands inside a real tweet's cell, directly under that tweet.
      // Name it: the agent is replying to that tweet. Absurd, and it makes the
      // visual join read as intentional.
      const hostHandleFor = (hostCell) => {
        const article = hostCell.querySelector(":scope article");
        const nameEl = article?.querySelector('[data-testid="User-Name"]');
        const handle = [...(nameEl?.querySelectorAll("span") ?? [])].find((span) =>
          span.textContent.startsWith("@"),
        );
        return handle?.textContent ?? null;
      };
      for (const cell of cells) {
        if (cell.dataset.tweedHost === "1") {
          // React may prune our node while leaving the host cell in place.
          // Reattach the same item rather than losing the post.
          if (cell.dataset.tweedItem && !cell.querySelector(".tweed-cell")) {
            const item = state.items.find((candidate) => candidate.id === cell.dataset.tweedItem);
            if (item && !isDismissed(item)) cell.appendChild(renderCard(item, hostHandleFor(cell)));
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
        cell.appendChild(renderCard(item, hostHandleFor(cell)));
      }
      rewriteCards();
    } finally {
      state.scanning = false;
    }
  };

  const updateTimes = () => {
    for (const time of document.querySelectorAll(".tweed-time[data-timestamp]")) {
      time.textContent = timeAgo(Number(time.dataset.timestamp));
    }
  };

  /* ---------------------------------------------------------------- loading */

  const applyFeed = (feed) => {
    const changed = feed.generatedAt !== state.generatedAt;
    state.feed = feed;
    state.generatedAt = feed.generatedAt;
    if (changed || feed.itemCount !== state.items.length) {
      state.items = Array.isArray(feed.items) ? feed.items : [];
      state.byId = new Map(state.items.map((item) => [item.id, item]));
      clearCards();
    }
    scan();
    applyAllInteractions();
  };

  const loadFeed = async () => {
    const response = await send({ type: "tweed:feed" });
    if (!response?.ok) return;
    if (response.cached) {
      // Show cached cards instantly, but let the fresh push upgrade the text.
      state.cachedFeed = true;
      setTimeout(() => {
        state.cachedFeed = false;
        rewriteCards();
      }, 8000);
    }
    applyFeed(response.feed);
  };

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type !== "tweed:feed-updated") return;
    if (!state.onHome || !message.feed) return;
    state.cachedFeed = false;
    applyFeed(message.feed);
  });

  /* ---------------------------------------------------------------- routing */

  const enterHome = () => {
    if (state.onHome) return;
    state.onHome = true;
    applyTheme();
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
          target.closest(".tweed-cell") !== null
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
    delete document.documentElement.dataset.tweedTheme;
  };

  const watchRoute = () => {
    if (isHome()) {
      enterHome();
    } else {
      leaveHome();
    }
  };

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.data?.type !== "tweed:scrape") return;
    const handle = (location.pathname.split("/")[1] ?? "").toLowerCase();
    const tweets = [...document.querySelectorAll('article[data-testid="tweet"]')]
      .map((tweet) => {
        const name = tweet.querySelector('[data-testid="User-Name"]');
        const author =
          (name?.innerText ?? "")
            .split("\n")
            .find((line) => line.startsWith("@"))
            ?.slice(1)
            .toLowerCase() ?? "";
        return {
          handle: author,
          text: tweet.querySelector('[data-testid="tweetText"]')?.innerText ?? "",
          time: tweet.querySelector("time")?.getAttribute("datetime") ?? "",
          retweet: tweet.querySelector('[data-testid="socialContext"]') !== null,
        };
      })
      .filter((tweet) => tweet.text && tweet.handle === handle && !tweet.retweet);
    send({ type: "tweed:collect", tweets });
  });

  loadInteractions();
  loadDismissed();
  state.routeTimer = setInterval(watchRoute, 700);
  watchRoute();
})();

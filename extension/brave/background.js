// Send to Tagged: saves the current page, a link, or highlighted text to the Personal or
// Work Inbox through /api/capture (to=work for Work, person one's key only). The private
// capture key is pasted once on the options page and kept in this browser's extension
// storage, never in this code. The toolbar button opens popup.html (the Personal / Work
// dropdown); the keyboard shortcuts and right-click menu save in one step.

/** The address typed on the options page. */
async function getAddress() {
  const { address } = await chrome.storage.local.get("address");
  return address || "";
}
const INBOX = { personal: "Personal Inbox", work: "Work Inbox" };

chrome.runtime.onInstalled.addListener(async (details) => {
  await buildMenus();
  if (details.reason === "install" && !(await getKey())) chrome.runtime.openOptionsPage();
});

// The Work choices hide when "Show Work Inbox" is off on the options page.
chrome.storage.onChanged.addListener((changes) => {
  if (changes.showWork) buildMenus();
});

async function buildMenus() {
  const { showWork } = await chrome.storage.local.get("showWork");
  const work = showWork !== false;
  await chrome.contextMenus.removeAll();
  const groups = [
    ["page", "Send page", ["page"]],
    ["link", "Send link", ["link"]],
    ["selection", "Send highlighted text", ["selection"]],
  ];
  for (const [id, title, contexts] of groups) {
    if (!work) {
      chrome.contextMenus.create({ id: `${id}:personal`, title: `${title} to Tagged`, contexts });
      continue;
    }
    chrome.contextMenus.create({ id, title: `${title} to Tagged`, contexts });
    chrome.contextMenus.create({ id: `${id}:personal`, parentId: id, title: INBOX.personal, contexts });
    chrome.contextMenus.create({ id: `${id}:work`, parentId: id, title: INBOX.work, contexts });
  }
}

chrome.commands.onCommand.addListener(async (command, tab) => {
  const to = command === "send-work" ? "work" : command === "send-page" ? "personal" : null;
  if (!to) return;
  const target = tab || (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (target) sendPage(target, to);
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const [kind, to = "personal"] = String(info.menuItemId).split(":");
  if (kind === "link" && info.linkUrl) {
    send({ title: info.selectionText || info.linkUrl, url: info.linkUrl, note: tab ? `From: ${tab.title || tab.url}` : "" }, to);
  } else if (kind === "selection" && info.selectionText) {
    send({ title: tab?.title || "Highlighted text", url: tab?.url || "", note: info.selectionText }, to);
  } else if (tab) {
    sendPage(tab, to);
  }
});

// The popup asks the worker to do the save, so it finishes even after the popup closes.
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  if (msg?.type !== "send") return;
  (async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) return reply({ ok: false, message: "No page to send." });
    reply(await sendPage(tab, msg.to, msg.note));
  })();
  return true;
});

async function getKey() {
  const { key } = await chrome.storage.local.get("key");
  return (key || "").trim();
}

async function sendPage(tab, to, typedNote) {
  // Any highlighted text on the page rides along as the note (after anything typed in the
  // popup). Brave's own pages (brave://…) and the Web Store can't be read, so that's skipped.
  let picked = "";
  try {
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => String(window.getSelection() || "").trim(),
    });
    picked = (result && result.result) || "";
  } catch {
    // no selection available on this page
  }
  const note = [typedNote || "", picked].map((s) => s.trim()).filter(Boolean).join("\n\n");
  return send({ title: tab.title || tab.url || "", url: tab.url || "", note }, to);
}

async function send({ title, url, note }, to = "personal") {
  const key = await getKey();
  const address = await getAddress();
  if (!key) {
    flash("!", "#c2362f", "Add your capture key first");
    chrome.runtime.openOptionsPage();
    return { ok: false, message: "Add your capture key first." };
  }
  if (!/^https?:/i.test(url)) url = "";
  if (!title.trim() && !url) {
    flash("✕", "#c2362f", "Nothing to send from this page");
    return { ok: false, message: "Nothing to send from this page." };
  }
  const work = to === "work";
  try {
    const res = await fetch(`${address}/api/capture${work ? "?to=work" : ""}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, title: title.slice(0, 500), url, note: note.slice(0, 4000), source: "brave", to: work ? "work" : "" }),
    });
    const body = await res.json().catch(() => ({}));
    if (res.ok && body.ok) {
      await chrome.storage.local.set({ lastTo: work ? "work" : "personal" });
      flash(work ? "W" : "✓", work ? "#7446e0" : "#1f7a50", `Saved to your ${work ? INBOX.work : INBOX.personal}`);
      return { ok: true, message: `Saved to your ${work ? INBOX.work : INBOX.personal}.` };
    }
    if (res.status === 401) {
      const message = work ? "Only person one's key can save to the Work Inbox." : body.message || "Capture key isn't right.";
      flash("!", "#c2362f", message);
      if (!work) chrome.runtime.openOptionsPage();
      return { ok: false, message };
    }
    flash("✕", "#c2362f", body.message || "Couldn't save. Try again.");
    return { ok: false, message: body.message || "Couldn't save. Try again." };
  } catch {
    flash("✕", "#c2362f", "Couldn't reach Tagged. Check your internet.");
    return { ok: false, message: "Couldn't reach Tagged. Check your internet." };
  }
}

// A small badge on the toolbar icon says how it went, then clears: green ✓ for Personal,
// purple W for Work, red for a problem.
function flash(text, color, title) {
  chrome.action.setBadgeBackgroundColor({ color });
  chrome.action.setBadgeTextColor?.({ color: "#ffffff" });
  chrome.action.setBadgeText({ text });
  chrome.action.setTitle({ title: `Send to Tagged: ${title}` });
  setTimeout(() => {
    chrome.action.setBadgeText({ text: "" });
    chrome.action.setTitle({ title: "Send to Tagged" });
  }, 2500);
}

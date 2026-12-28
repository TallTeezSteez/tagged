// The toolbar dropdown: pick Personal Inbox or Work Inbox, with an optional note.
// The save itself runs in background.js so it finishes even if the popup closes.

const msg = document.getElementById("msg");
const note = document.getElementById("note");
const buttons = { personal: document.getElementById("personal"), work: document.getElementById("work") };
let lastTo = "personal";

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab) {
    document.getElementById("title").textContent = tab.title || tab.url || "This page";
    try {
      document.getElementById("site").textContent = new URL(tab.url).hostname.replace(/^www\./, "");
    } catch {
      // not a web page
    }
  }
  const stored = await chrome.storage.local.get(["lastTo", "showWork", "key"]);
  if (stored.showWork === false) {
    buttons.work.remove();
    delete buttons.work;
  }
  lastTo = buttons[stored.lastTo] ? stored.lastTo : "personal";
  buttons[lastTo].classList.add("last");
  if (!stored.key) say("Add your capture key in Settings first.", false);
  note.focus();
})();

function say(text, ok) {
  msg.textContent = text;
  msg.style.color = ok ? "var(--personal)" : "#c2362f";
}

async function save(to) {
  Object.values(buttons).forEach((b) => (b.disabled = true));
  say("Saving…", true);
  const result = await chrome.runtime.sendMessage({ type: "send", to, note: note.value });
  if (result?.ok) {
    say(`✓ ${result.message}`, true);
    setTimeout(() => window.close(), 700);
  } else {
    say(result?.message || "Couldn't save. Try again.", false);
    Object.values(buttons).forEach((b) => (b.disabled = false));
  }
}

buttons.personal.addEventListener("click", () => save("personal"));
buttons.work?.addEventListener("click", () => save("work"));
note.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    save(lastTo);
  }
});
document.getElementById("options").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.runtime.openOptionsPage();
});

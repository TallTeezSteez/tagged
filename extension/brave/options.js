// Options page: keeps your Tagged's address and the capture key in this browser's extension storage only.

const address = document.getElementById("address");
const input = document.getElementById("key");
const msg = document.getElementById("msg");

function say(text, ok) {
  msg.textContent = text;
  msg.style.color = ok ? "#1f7a50" : "#c2362f";
}

const showWork = document.getElementById("showWork");
chrome.storage.local.get("showWork").then(({ showWork: on }) => (showWork.checked = on !== false));
showWork.addEventListener("change", () => chrome.storage.local.set({ showWork: showWork.checked }));

chrome.storage.local.get(["key", "address"]).then(({ key, address: saved }) => {
  if (saved) address.value = saved;
  if (key) {
    input.value = key;
    say("Key saved. You're set.", true);
  }
});

/** Saves both boxes. The browser asks once if the extension may talk to that address. */
async function saveBoth() {
  const key = input.value.trim();
  let origin = "";
  try {
    origin = new URL(address.value.trim()).origin;
  } catch {
    // Not an address.
  }
  if (!/^https?:/.test(origin)) return say("Type your Tagged's address first, like https://your-tagged.vercel.app", false), null;
  if (!key) return say("Paste your key first.", false), null;
  if (!(await chrome.permissions.request({ origins: [`${origin}/*`] }))) return say("Press Allow so the button can reach your Tagged.", false), null;
  await chrome.storage.local.set({ key, address: origin });
  return { key, origin };
}

document.getElementById("save").addEventListener("click", async () => {
  if (await saveBoth()) say("Saved. You're set.", true);
});

document.getElementById("test").addEventListener("click", async () => {
  const saved = await saveBoth();
  if (!saved) return;
  const { key, origin } = saved;
  say("Sending…", true);
  try {
    const res = await fetch(`${origin}/api/capture`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, title: "Test from Brave", note: "You can toss this one.", source: "brave" }),
    });
    const body = await res.json().catch(() => ({}));
    say(body.message || (res.ok ? "Saved." : "Couldn't save."), res.ok && body.ok);
  } catch {
    say("Couldn't reach Tagged. Check your internet.", false);
  }
});

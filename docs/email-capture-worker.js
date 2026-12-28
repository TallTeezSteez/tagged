// Tagged email capture: a Cloudflare Email Worker (free plan).
//
// Forward an email to the address routed to this worker (like tagged@yourdomain.com) and it
// lands in the Tagged Inbox: the subject is the title, the first part of the text is the note.
//
// Setup: Settings → Send by email in Tagged has the steps. The worker needs one variable,
// CAPTURE_URL: the link from "Copy email capture link" (it holds your private key, so mark it
// Encrypted). Each person uses their own link, so make one routing address per person if
// both of you want it.
//
// Work Inbox (person one only): add a second variable, WORK_CAPTURE_URL, with the link from "Copy
// Work email link", and route a second address whose name starts with "work" (like
// work@yourdomain.com) to this same worker. Mail to that address goes to the Work Inbox.

export default {
  async email(message, env) {
    const subject = (message.headers.get("subject") || "").trim();
    const from = message.from || "";
    const raw = await new Response(message.raw).text();
    const text = plainText(raw);
    const link = firstLink(text);
    const note = [from && `From ${from}`, text.slice(0, 1500)].filter(Boolean).join("\n\n");

    const toWork = /^work/i.test(message.to || "") && env.WORK_CAPTURE_URL;
    const res = await fetch(toWork ? env.WORK_CAPTURE_URL : env.CAPTURE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: subject || "Email", note, url: link, source: "email" }),
    });
    if (!res.ok) message.setReject("Tagged couldn't save this email.");
  },
};

// The text/plain part of the email, decoded enough to read (quoted-printable or base64).
function plainText(raw) {
  const split = raw.indexOf("\r\n\r\n") >= 0 ? "\r\n\r\n" : "\n\n";
  const boundary = /boundary="?([^";\r\n]+)"?/i.exec(raw)?.[1];
  let part = raw.slice(raw.indexOf(split) + split.length);
  let headers = raw.slice(0, raw.indexOf(split));
  if (boundary) {
    const pieces = raw.split("--" + boundary);
    const plain = pieces.find((p) => /content-type:\s*text\/plain/i.test(p)) || pieces[1] || "";
    const at = plain.indexOf(split);
    headers = plain.slice(0, at);
    part = plain.slice(at + split.length);
  }
  if (/content-transfer-encoding:\s*base64/i.test(headers)) {
    try {
      part = new TextDecoder().decode(Uint8Array.from(atob(part.replace(/\s+/g, "")), (c) => c.charCodeAt(0)));
    } catch {}
  } else if (/content-transfer-encoding:\s*quoted-printable/i.test(headers)) {
    part = part.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
  }
  return part.replace(/<[^>]+>/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

function firstLink(text) {
  return /https:\/\/[^\s<>"')]+/.exec(text)?.[0] || "";
}

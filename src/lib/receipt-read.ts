// Automatic receipt reading for Scan receipt (free tesseract.js, loaded only on that screen).
// It's a best guess: the fields stay editable, and an unsure one is flagged "Check".

export type ReceiptGuess = { store: string; total: string; date: string | null; sure: { store: boolean; total: boolean; date: boolean } };

const KNOWN_STORES: [RegExp, string][] = [
  [/home\s*depot/i, "The Home Depot"],
  [/lowe'?s/i, "Lowe's"],
  [/costco/i, "Costco"],
  [/walmart/i, "Walmart"],
  [/target/i, "Target"],
  [/ace\s*hardware/i, "Ace Hardware"],
  [/harbor\s*freight/i, "Harbor Freight"],
  [/sportsman'?s/i, "Sportsman's Warehouse"],
  [/smith'?s/i, "Smith's"],
  [/amazon/i, "Amazon"],
  [/menards/i, "Menards"],
  [/sherwin/i, "Sherwin-Williams"],
  [/maverik/i, "Maverik"],
  [/chevron/i, "Chevron"],
  [/sinclair/i, "Sinclair"],
];

const money = (s: string) => {
  const m = /(\d{1,5}(?:,\d{3})*\.\d{2})/.exec(s);
  return m ? Number(m[1].replace(/,/g, "")) : null;
};

/** Pulls the store, total and date out of the text a receipt photo was read as. */
export function parseReceipt(text: string, today = new Date()): ReceiptGuess {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  // Store: a known name anywhere, else the first line with a few letters in it.
  let store = "";
  let storeSure = false;
  for (const [re, name] of KNOWN_STORES) {
    if (re.test(text)) {
      store = name;
      storeSure = true;
      break;
    }
  }
  if (!store) store = lines.slice(0, 4).find((l) => /[a-z]{3}/i.test(l))?.replace(/[^\w&' .-]/g, "").trim() ?? "";

  // Total: the line that says TOTAL (not subtotal or tax), else the largest amount.
  let total: number | null = null;
  for (const l of lines) {
    if (/total/i.test(l) && !/sub\s*-?\s*total|tax|saving|discount|items?/i.test(l)) {
      const v = money(l);
      if (v !== null) total = v;
    }
  }
  const totalSure = total !== null;
  if (total === null) {
    const all = [...text.matchAll(/(\d{1,5}(?:,\d{3})*\.\d{2})/g)].map((m) => Number(m[1].replace(/,/g, "")));
    if (all.length) total = Math.max(...all);
  }

  // Date: MM/DD/YY or MM/DD/YYYY (also with - or .), not in the future.
  let date: string | null = null;
  const d = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/.exec(text);
  if (d) {
    const month = Number(d[1]);
    const day = Number(d[2]);
    const year = d[3].length === 2 ? 2000 + Number(d[3]) : Number(d[3]);
    const when = new Date(year, month - 1, day);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && when <= today && year > 2000) {
      date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  return { store, total: total === null ? "" : total.toFixed(2), date, sure: { store: storeSure, total: totalSure, date: date !== null } };
}

/** Reads the photo's text on the phone (the first use downloads about 3 MB, then it's cached). */
export async function readReceipt(photo: File): Promise<ReceiptGuess | null> {
  try {
    const { createWorker } = await import("tesseract.js");
    const worker = await createWorker("eng");
    try {
      const { data } = await worker.recognize(photo);
      return parseReceipt(data.text);
    } finally {
      await worker.terminate();
    }
  } catch (e) {
    console.error("Receipt reading failed", e);
    return null;
  }
}

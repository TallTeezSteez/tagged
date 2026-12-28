# Finance: the home server's nightly job

Tagged keeps new receipt photos for 12 months. Every night the home server (this guide is for Unraid)
copies new receipt photos into its **Receipts** share, filed by year and category with a readable name, like `2026/Groceries/2026-10-10 Smith's $86.14 (a1b2c3d4).jpg` (business write-offs go in `2026/Business - <company>/`), and saves a fresh
read-only `household_finances.xlsx` to OneDrive `Household/Finances/`. Once a photo is older
than 12 months and the server has it, Tagged deletes its own copy. The expense itself (store,
amount, date, category, project) stays in Tagged forever.

The server is never opened to the internet. It only reaches out to Tagged; old photos are
opened over Tailscale.

## One-time setup

1. **Receipts share.** Unraid → Shares → Add Share, name it `Receipts`. Save.
2. **Old photos over Tailscale.**
   - Tailscale admin (login.tailscale.com) → DNS → turn on **MagicDNS** and **HTTPS Certificates**.
   - Unraid → Terminal, run:
     `tailscale serve --bg --set-path=/receipts /mnt/user/Receipts`
   - It prints an address like `https://your-server.your-tailnet.ts.net/receipts`. Paste it into
     Tagged → Finance → Finance settings → **Older photos open from**, then Save.
   - Each phone needs Tailscale to open photos older than 12 months.
3. **OneDrive for the Excel copy** (needs rclone on the server).
   - On the Windows PC, install rclone, then run `rclone authorize "onedrive"`, sign in to the
     Microsoft account, and copy the long token it prints.
   - Unraid → Terminal: `rclone config` → `n` (new remote) → name `onedrive` → storage `onedrive`
     → leave client id/secret blank → region `global` → advanced `n` → auto config `n` → paste the
     token → pick **OneDrive Personal**.
4. **The key.** Tagged → Finance → Finance settings → **Copy key**.
5. **The script.** Unraid → Settings → User Scripts → Add New Script, name it
   `tagged-finance-nightly`, Edit Script, paste everything below, then replace
   `PASTE-THE-KEY-HERE` with the key. Set the schedule to **Custom** `50 3 * * *` (3:50 AM,
   after the 3:45 database backup). Press **Run Script** once to test.

The key lives only in this script on the server; never in the code. If it ever
leaks, press **New key** in Finance settings and paste the new one here.

```bash
#!/bin/bash
# Tagged Finance nightly: copy new receipt photos home, confirm old ones, save the Excel copy.
KEY="PASTE-THE-KEY-HERE"
URL="https://your-tagged.vercel.app"
DEST="/mnt/user/Receipts"

LIST=$(mktemp)
if ! curl -fsS "$URL/api/finance/receipts?key=$KEY" -o "$LIST"; then
  echo "Couldn't reach Tagged"; rm -f "$LIST"; exit 1
fi

REPORT=""
while IFS=$'\t' read -r kind id path link; do
  [ -z "$id" ] && continue
  if [ "$kind" = "copy" ]; then
    mkdir -p "$DEST/$(dirname "$path")"
    if curl -fsS "$link" -o "$DEST/$path.part" && [ -s "$DEST/$path.part" ]; then
      mv "$DEST/$path.part" "$DEST/$path"
      REPORT+="copied $id $path"$'\n'
    else
      rm -f "$DEST/$path.part"
    fi
  elif [ "$kind" = "check" ]; then
    # Only tell Tagged it can delete its copy when the file is really here.
    [ -s "$DEST/$path" ] && REPORT+="verified $id"$'\n'
  fi
done < "$LIST"
rm -f "$LIST"

if [ -n "$REPORT" ]; then
  printf '%s' "$REPORT" | curl -fsS -X POST -H "Content-Type: text/plain" --data-binary @- "$URL/api/finance/receipts?key=$KEY"
fi

# The read-only Excel copy for OneDrive Household/Finances.
if curl -fsS "$URL/api/finance/export?key=$KEY" -o /tmp/household_finances.xlsx; then
  rclone copyto /tmp/household_finances.xlsx "onedrive:Household/Finances/household_finances.xlsx"
  rm -f /tmp/household_finances.xlsx
fi
echo "Done"
```

## How it works

- `GET /api/finance/receipts?key=` lists `copy` lines (new photos: id, `Year/Category/Date Store $Amount (id).jpg`, a
  1-hour download link) and `check` lines (copied photos older than `fin_settings.keep_months`).
- `POST /api/finance/receipts?key=` takes `copied <id> <path>` (sets `expenses.server_copied_at` and
  `server_path` to where it was saved) and `verified <id>` (deletes the photo from the `photos` bucket and sets
  `receipt_removed_at`, only for rows already copied and old enough).
- `GET /api/finance/export?key=` returns the workbook. The key is checked by the database
  (`finance_sync_ok`, server only); it lives in `private.finance_sync`.

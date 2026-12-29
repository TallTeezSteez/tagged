# Tagged photos: the home server's nightly copy

The nightly database backup (3:45 AM) saves the data but not the photos and files, which live in
the private `photos` bucket at Neon: card, step and recipe photos, file attachments, Home Info
data plates, background photos and receipts. This job copies every one of them to the home server
each night, so a copy lives at home too.

It only adds: a file already copied (same size) is skipped, and nothing is ever deleted from Tagged
or from the copy. The server is never opened to the internet; it only reaches out to Tagged.

## One-time setup

1. **The key.** Tagged → Finance → Finance settings → **Copy key** (the same Home server key the
   Finance job uses; if it's already in the `tagged-finance-nightly` script, it's the same one).
2. **The script.** Unraid → Settings → User Scripts → **Add New Script**, name it
   `tagged-photos-nightly`, click its gear → **Edit Script**, paste everything below, and replace
   `PASTE-THE-KEY-HERE` with the key. Save.
3. **The schedule.** Set it to **Custom** and type `55 3 * * *` (3:55 AM, after the database
   backup). Press **Run Script** once; the first run copies everything, later runs only new files.

The copies go to `/mnt/user/backups/tagged-photos/`, next to `backups/app-databases/`. If it fails,
Unraid shows it in the script's log.

```bash
#!/bin/bash
# Tagged photos nightly: copy every new photo and file from Tagged's photos bucket home.
KEY="PASTE-THE-KEY-HERE"
URL="https://your-tagged.vercel.app"
DEST="/mnt/user/backups/tagged-photos"

mkdir -p "$DEST"
LIST=$(mktemp)
if ! curl -fsS "$URL/api/backup/photos?key=$KEY" -o "$LIST"; then
  echo "Couldn't reach Tagged"; rm -f "$LIST"; exit 1
fi

NEW=0; FAILED=0
while IFS=$'\t' read -r path size link; do
  [ -z "$path" ] && continue
  file="$DEST/$path"
  # Already here at the same size: skip it.
  if [ -f "$file" ] && [ "$(stat -c %s "$file")" = "$size" ]; then continue; fi
  mkdir -p "$(dirname "$file")"
  if curl -fsS "$link" -o "$file.part" && [ -s "$file.part" ]; then
    mv "$file.part" "$file"; NEW=$((NEW + 1))
  else
    rm -f "$file.part"; FAILED=$((FAILED + 1))
  fi
done < "$LIST"
rm -f "$LIST"

echo "Copied $NEW new files ($FAILED failed). Total: $(find "$DEST" -type f | wc -l) files."
[ "$FAILED" -eq 0 ]
```

## How it works

- `GET /api/backup/photos?key=` (route `src/app/api/backup/photos/route.ts`) walks the `photos`
  bucket and returns one line per file: `path<TAB>size<TAB>signed link` (links last an hour).
- The key is Finance's home server key, checked by the database (`finance_sync_ok`); the route
  skips the login proxy only for that path (`src/proxy.ts`).
- To get a photo back, upload it from `backups/tagged-photos/<same path>` to the
  same path in the bucket.

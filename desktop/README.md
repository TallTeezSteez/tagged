# The Windows app

A small window (Electron) around the Tagged website. It adds what a browser can't: see-through glass, its own title bar, and updates that install themselves. The website updates on its own, so this only needs a new release when the files in this folder change.

- **Your own copy:** put your address in `SITE` at the top of `main.js`, and your GitHub name and repo under `publish` in `package.json`.
- **Try it:** `npm install`, then `npm start`.
- **Put out a version:** on GitHub, **Actions > Release > Run workflow**. Leave the version blank for the next number.

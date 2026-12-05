# Contributing

Thanks for wanting to help! Bug reports, fixes and new translations are all welcome.

## Reporting a bug
Open an issue and include:
- the browser and version (Chrome, Edge, Firefox …)
- the URL of the page (if it is public) or a description of it
- what you expected and what the screenshot looked like instead – an image helps a lot

Pages with unusual fixed or sticky elements are the most useful bug reports.

## Running the extension locally
- **Chrome / Edge:** open `chrome://extensions`, enable *Developer mode*, click *Load unpacked* and pick this folder.
- **Firefox:** open `about:debugging#/runtime/this-firefox`, click *Load Temporary Add-on…* and pick `manifest.json`.

## Adding a language
1. Copy `_locales/en` to a new folder named after the language code (for example `_locales/nl`).
2. Translate every `message` value. Keep `$P1$`-style placeholders as they are.
3. Add the language to `I18N_LANGS` in `i18n.js` so it shows up in the language menu.

## Code overview
| File | What it does |
| --- | --- |
| `background.js` | Runs the capture: scrolls, takes screenshots and stitches them together |
| `content.js` | Injected into the page: measures it, scrolls, and hides or restores fixed/sticky elements |
| `popup.*` | The toolbar popup with the capture button and settings |
| `result.*` | The tab that shows the finished image (download PNG/JPG, copy) |
| `i18n.js` | Translations and the language picker |
| `compat.js` | Makes the same code run in Chrome and Firefox |
| `db.js` | Keeps the 5 most recent screenshots locally (IndexedDB) for the result tab |

## Pull requests
- Keep changes focused – one fix or feature per pull request.
- Test in at least one browser and say which one in the description.
- New user-facing text goes in `_locales/*/messages.json`, not straight into the code.

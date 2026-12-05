# Just another full page screenshotter

A browser extension for **Chrome** and **Firefox** (Manifest V3) that captures an **entire** web page – top to bottom – by scrolling and stitching screenshots together. Unlike most full-page tools, it doesn't repeat fixed headers, cookie banners or chat buttons all over the image.

## How fixed and sticky elements are handled
- **Fixed elements in the top half** (headers, menus) appear only in the first frame → they end up at the top.
- **Fixed elements in the bottom half** (footers, cookie banners, chat buttons) appear only in the last frame → they end up at the bottom.
- **Sticky elements** are put back in their natural place in the page flow, so they appear once.
- Elements that only *become* fixed when you scroll are detected at every step.
- Full-screen backgrounds behind the content stay in every frame; full-screen modals only in the first.
- Web apps that scroll inside their own panel are supported: the header/footer outside the panel is captured once.

The behaviour can be changed under Settings (Smart / Hide all / Leave as is).

## Features
- One click, or **Alt+Shift+P**
- Optionally scrolls through the page first so lazy-loaded images appear
- Very long pages are split into several images automatically (browsers cap images at ~32,000 px)
- Download as PNG or JPG, or copy to the clipboard
- 8 languages: English, Swedish, Norwegian, Danish, Finnish, German, French, Spanish – automatic or chosen in Settings
- **Private:** everything happens locally. No account, no tracking, nothing is uploaded.

## Install
**From the stores:** *(links coming)*

**Chrome / Edge / Brave (from source):**
1. Open `chrome://extensions`
2. Turn on **Developer mode**
3. Click **Load unpacked** and select this folder

**Firefox 128+ (from source, temporary):**
open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → select `manifest.json`.
The add-on is removed when Firefox restarts.

The code is shared between browsers. `manifest.json` works in both for local testing; `manifest.firefox.json` is the manifest used for the Firefox Add-ons package (it adds the add-on id Mozilla requires).

## Limitations
- Built-in browser pages (`chrome://`, `about:`) and the extension stores can't be captured – browsers block this for all extensions.
- Stay on the tab while it captures; switching tabs stops the capture.
- Captures take about half a second per screen height, because browsers limit how often an extension may take screenshots.

## How this was made
This extension was written with the help of AI (Claude by Anthropic), directed and reviewed by me. Expect rough edges –
[bug reports and pull requests](CONTRIBUTING.md) are very welcome, especially for pages where fixed or sticky elements end up in the wrong place.

## Contributing
See [CONTRIBUTING.md](CONTRIBUTING.md) – including how to add a new language.

## License
[MIT](LICENSE)

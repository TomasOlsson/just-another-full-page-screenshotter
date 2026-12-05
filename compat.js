// Firefox: använd det promise-baserade browser.*-API:t under namnet chrome.*,
// så att resten av koden kan skrivas en gång för båda webbläsarna.
if (typeof globalThis.browser !== 'undefined' && globalThis.browser.runtime) {
  globalThis.chrome = globalThis.browser;
}

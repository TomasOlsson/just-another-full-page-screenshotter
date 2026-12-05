// Chrome (service worker) laddar hjälpfilerna här; Firefox laddar dem via manifestets background.scripts.
if (typeof importScripts === 'function') importScripts('compat.js', 'i18n.js', 'db.js');

const CAPTURE_INTERVAL = 550;      // Chrome tillåter max ~2 captureVisibleTab per sekund
const MAX_PART_HEIGHT = 32000;     // canvas-gräns i Chrome är 32767 px
const MAX_PART_AREA = 120_000_000; // pixlar per bilddel (håller minnet nere)

const DEFAULT_OPTIONS = { fixedMode: 'smart', preload: true, delay: 150, maxFrames: 150 };

let busy = false;
let progress = null; // { done, total, phase, error }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function report(p) {
  progress = p;
  chrome.runtime.sendMessage({ type: 'progress', progress: p }).catch(() => {});
  if (p.error) {
    chrome.action.setBadgeBackgroundColor({ color: '#d93025' });
    chrome.action.setBadgeText({ text: '!' });
  } else if (p.phase === 'done') {
    chrome.action.setBadgeText({ text: '' });
  } else {
    chrome.action.setBadgeBackgroundColor({ color: '#1a73e8' });
    const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
    chrome.action.setBadgeText({ text: `${pct}%` });
  }
}

async function getOptions() {
  const { options } = await chrome.storage.local.get('options');
  return Object.assign({}, DEFAULT_OPTIONS, options || {});
}

async function call(tabId, fn, arg) {
  const [res] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (fn, arg) => window.__fps[fn](arg),
    args: [fn, arg ?? null]
  });
  return res ? res.result : undefined;
}

async function captureWithRetry(windowId) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await chrome.tabs.captureVisibleTab(windowId, { format: 'png' });
    } catch (e) {
      if (attempt >= 4) throw e;
      await sleep(600);
    }
  }
}

async function startCapture(tabId, options) {
  if (busy) return;
  busy = true;
  const tab = await chrome.tabs.get(tabId);
  let prepared = false;
  try {
    report({ done: 0, total: 1, phase: 'prepare' });
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    const info = await call(tabId, 'prepare', options);
    prepared = true;

    const { positions, region: R, vw, vh, contentH } = info;
    const total = positions.length;
    // Utdatahöjd i CSS-px: området ovanför scrollytan + allt scrollbart innehåll + området under.
    const outH = R.top + contentH + (vh - R.bottom);

    let scale = 0, W = 0, parts = null;
    const blobs = [];
    let lastCapture = 0;

    const finalizePart = async (p) => {
      if (p.blob || !p.canvas) return;
      p.blob = await p.canvas.convertToBlob({ type: 'image/png' });
      p.canvas = null; p.ctx = null;
    };

    const draw = (bmp, sx, sy, sw, sh, dx, dy) => {
      // Koordinater i CSS-px -> enhetspixlar. Lite överlapp för att undvika sömmar.
      const SX = Math.round(sx * scale), SY = Math.round(sy * scale);
      const SW = Math.min(bmp.width - SX, Math.ceil(sw * scale) + 1);
      const SH = Math.min(bmp.height - SY, Math.ceil(sh * scale) + 1);
      if (SW <= 0 || SH <= 0) return;
      const DX = Math.round(dx * scale), DY = Math.round(dy * scale);
      for (const p of parts) {
        if (!p.ctx) continue;
        if (DY + SH <= p.top || DY >= p.top + p.height) continue;
        p.ctx.drawImage(bmp, SX, SY, SW, SH, DX, DY - p.top, SW, SH);
      }
    };

    for (let i = 0; i < total; i++) {
      // Fliken måste vara aktiv – captureVisibleTab tar det som syns.
      const cur = await chrome.tabs.get(tabId);
      if (!cur.active) { await i18nReady; throw new Error(t('errorTabSwitched')); }

      const { scrollTop: s } = await call(tabId, 'showFrame', { index: i, total, y: positions[i] });
      const wait = lastCapture + CAPTURE_INTERVAL - Date.now();
      if (wait > 0) await sleep(wait);
      const dataUrl = await captureWithRetry(tab.windowId);
      lastCapture = Date.now();
      const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());

      if (!parts) {
        scale = bmp.width / vw;
        W = bmp.width;
        const totalH = Math.round(outH * scale);
        const partH = Math.max(1, Math.min(MAX_PART_HEIGHT, Math.floor(MAX_PART_AREA / W)));
        parts = [];
        for (let top = 0; top < totalH; top += partH) {
          const height = Math.min(partH, totalH - top);
          const canvas = new OffscreenCanvas(W, height);
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, W, height);
          parts.push({ top, height, canvas, ctx, blob: null });
        }
      }

      if (i === 0) {
        // Första bilden: allt från toppen ner till scrollytans underkant (inkl. top-headers).
        draw(bmp, 0, 0, vw, R.bottom, 0, 0);
      }
      // Scrollytan för denna position.
      draw(bmp, R.left, R.top, R.right - R.left, R.bottom - R.top, R.left, R.top + s);
      if (i === total - 1 && R.bottom < vh) {
        // Sista bilden: området under scrollytan (inre scroll-läge).
        draw(bmp, 0, R.bottom, vw, vh - R.bottom, 0, R.top + contentH);
      }
      bmp.close();

      // Färdiga delar (som inga kommande bilder ritar i) kodas direkt för att spara minne.
      if (i < total - 1) {
        const nextTop = Math.round((R.top + positions[i + 1]) * scale) - 4;
        for (const p of parts) if (p.top + p.height <= nextTop) await finalizePart(p);
      }
      report({ done: i + 1, total, phase: 'capture' });
    }

    await call(tabId, 'restore');
    prepared = false;

    report({ done: total, total, phase: 'encode' });
    for (const p of parts) { await finalizePart(p); blobs.push(p.blob); }

    const id = await FPS_DB.save({
      title: info.title || tab.title || '',
      url: info.url || tab.url,
      date: Date.now(),
      width: W,
      heights: parts.map((p) => p.height),
      truncated: !!info.truncated,
      blobs
    });

    report({ done: total, total, phase: 'done' });
    await chrome.tabs.create({
      url: chrome.runtime.getURL(`result.html?id=${id}`),
      index: tab.index + 1,
      openerTabId: tabId
    });
  } catch (e) {
    console.error(e);
    await i18nReady;
    let msg = e && e.message ? e.message : String(e);
    if (/cannot be scripted|Cannot access|chrome:\/\/|extensions gallery|Missing host permission|about:|moz-extension|addons\.mozilla/i.test(msg)) {
      msg = t('errorRestricted');
    }
    report({ done: 0, total: 0, phase: 'error', error: msg });
  } finally {
    if (prepared) await call(tabId, 'restore').catch(() => {});
    busy = false;
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'start') {
    getOptions().then((opts) => startCapture(msg.tabId, opts));
    sendResponse({ ok: true });
  } else if (msg.type === 'status') {
    sendResponse({ busy, progress });
  }
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== 'capture-full-page') return;
  const t = tab || (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (t) startCapture(t.id, await getOptions());
});

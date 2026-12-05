// Injiceras i sidan. Sköter scrollning, mätning och hantering av fasta/klistriga element.
// Anropas från background.js via chrome.scripting.executeScript -> window.__fps[kommando](arg).
(() => {
  if (window.__fps) return;

  const STYLE_ID = '__fps_style__';
  const SCROLLER_ATTR = 'data-fps-scroller';

  const state = {
    opts: null,
    scroller: null,            // null = fönstret scrollar
    origScroll: null,
    fixed: new Map(),          // element -> { cls: 'top'|'bottom'|'overlay'|'background', saved }
    sticky: new Map(),         // element -> saved inline-stil
    ignored: new WeakSet()     // fasta element som egentligen scrollar med (transformerad förälder)
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const raf = () => new Promise((r) => requestAnimationFrame(() => r()));
  const raf2 = async () => { await raf(); await raf(); };

  // ---- Inline-stil spara/återställ -------------------------------------------------
  function saveProps(el, props) {
    const saved = {};
    for (const p of props) {
      saved[p] = [el.style.getPropertyValue(p), el.style.getPropertyPriority(p)];
    }
    return saved;
  }
  function restoreProps(el, saved) {
    for (const [p, [v, prio]] of Object.entries(saved)) {
      if (v) el.style.setProperty(p, v, prio);
      else el.style.removeProperty(p);
    }
  }

  // ---- Scroll-mål -----------------------------------------------------------------
  function docHeight() {
    const d = document.documentElement, b = document.body;
    return Math.max(d.scrollHeight, b ? b.scrollHeight : 0, d.offsetHeight);
  }

  function findInnerScroller() {
    let best = null, bestScore = 0;
    const minH = window.innerHeight * 0.3;
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_ELEMENT);
    for (let el = walker.currentNode; el; el = walker.nextNode()) {
      if (el.clientHeight < minH) continue;
      const extra = el.scrollHeight - el.clientHeight;
      if (extra < 20) continue;
      const oy = getComputedStyle(el).overflowY;
      if (oy !== 'auto' && oy !== 'scroll' && oy !== 'overlay') continue;
      const score = extra * el.clientWidth;
      if (score > bestScore) { bestScore = score; best = el; }
    }
    return best;
  }

  function getScrollTop() {
    return state.scroller ? state.scroller.scrollTop : window.scrollY;
  }
  function setScrollTop(y) {
    if (state.scroller) state.scroller.scrollTop = y;
    else window.scrollTo(0, y);
  }

  function measure() {
    const vh = window.innerHeight;
    if (!state.scroller) {
      const H = docHeight();
      return { mode: 'window', vw: window.innerWidth, vh, contentH: H, step: vh,
               region: { top: 0, bottom: vh, left: 0, right: window.innerWidth } };
    }
    const s = state.scroller;
    const r = s.getBoundingClientRect();
    const region = {
      top: Math.max(0, r.top + s.clientTop),
      left: Math.max(0, r.left + s.clientLeft),
      bottom: Math.min(vh, r.top + s.clientTop + s.clientHeight),
      right: Math.min(window.innerWidth, r.left + s.clientLeft + s.clientWidth)
    };
    return { mode: 'inner', vw: window.innerWidth, vh, contentH: s.scrollHeight,
             step: region.bottom - region.top, region };
  }

  function computePositions(m, maxFrames) {
    const maxScroll = Math.max(0, m.contentH - m.step);
    const pos = [];
    for (let y = 0; y < maxScroll && pos.length < maxFrames - 1; y += m.step) pos.push(y);
    const next = pos.length ? pos[pos.length - 1] + m.step : 0;
    pos.push(Math.min(maxScroll, next));
    return pos;
  }

  // ---- Fasta och klistriga element ------------------------------------------------
  function scrollsWithContent(el) {
    // position:fixed inuti en förälder med transform/filter/etc beter sig som absolute.
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.transform !== 'none' || cs.filter !== 'none' || cs.perspective !== 'none' ||
          (cs.contain && /paint|layout|strict|content/.test(cs.contain)) ||
          /transform|filter|perspective/.test(cs.willChange) ||
          (cs.backdropFilter && cs.backdropFilter !== 'none')) {
        return true;
      }
    }
    return false;
  }

  function classifyFixed(el, cs) {
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;
    const big = r.width >= vw * 0.9 && r.height >= vh * 0.9;
    if (big) {
      const z = parseInt(cs.zIndex, 10);
      // Helskärm bakom innehållet = bakgrund (visas i alla bilder), annars overlay/modal.
      return (cs.zIndex === 'auto' || (!isNaN(z) && z <= 0)) ? 'background' : 'overlay';
    }
    const center = r.top + r.height / 2;
    return center < vh / 2 ? 'top' : 'bottom';
  }

  function scan() {
    const root = document.body || document.documentElement;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    for (let el = walker.currentNode; el; el = walker.nextNode()) {
      if (state.fixed.has(el) || state.sticky.has(el) || state.ignored.has(el)) continue;
      const cs = getComputedStyle(el);
      const pos = cs.position;
      if (pos === 'sticky' || pos === '-webkit-sticky') {
        // Klistriga element läggs tillbaka i sitt naturliga läge i flödet.
        state.sticky.set(el, saveProps(el, ['position']));
        el.style.setProperty('position', 'static', 'important');
      } else if (pos === 'fixed') {
        if (cs.display === 'none') continue;
        if (scrollsWithContent(el)) { state.ignored.add(el); continue; }
        // Ett fast element som innehåller själva scrollytan är sidans layout – rör det inte.
        if (state.scroller && el.contains(state.scroller)) { state.ignored.add(el); continue; }
        state.fixed.set(el, {
          cls: classifyFixed(el, cs),
          saved: saveProps(el, ['visibility', 'opacity', 'transition', 'animation'])
        });
      }
    }
  }

  function applyFixedVisibility(index, total) {
    const mode = state.opts.fixedMode; // 'smart' | 'hide' | 'keep'
    if (mode === 'keep') return;
    const first = index === 0, last = index === total - 1;
    for (const [el, info] of state.fixed) {
      let show;
      if (mode === 'hide') show = info.cls === 'background';
      else if (info.cls === 'background') show = true;
      else if (info.cls === 'bottom') show = last;
      else show = first; // top + overlay
      el.style.setProperty('transition', 'none', 'important');
      el.style.setProperty('animation', 'none', 'important');
      if (show) {
        restoreProps(el, { visibility: info.saved.visibility, opacity: info.saved.opacity });
      } else {
        el.style.setProperty('visibility', 'hidden', 'important');
        el.style.setProperty('opacity', '0', 'important');
      }
    }
  }

  // ---- Kommandon ------------------------------------------------------------------
  async function prepare(opts) {
    state.opts = Object.assign({ fixedMode: 'smart', preload: false, delay: 150, maxFrames: 150 }, opts || {});

    // Välj vad som scrollar.
    const se = document.scrollingElement || document.documentElement;
    state.scroller = (se.scrollHeight > window.innerHeight + 2) ? null : findInnerScroller();
    state.origScroll = { x: window.scrollX, y: window.scrollY, inner: state.scroller ? state.scroller.scrollTop : 0 };
    if (state.scroller) state.scroller.setAttribute(SCROLLER_ATTR, '');

    // Global stil: ingen mjuk scroll, ingen scroll-snap, inga scrollbars.
    let style = document.getElementById(STYLE_ID);
    if (!style) {
      style = document.createElement('style');
      style.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(style);
    }
    style.textContent = `
      html, body, [${SCROLLER_ATTR}] { scroll-behavior: auto !important; scroll-snap-type: none !important; }
      html, body, [${SCROLLER_ATTR}] { scrollbar-width: none !important; }
      html::-webkit-scrollbar, body::-webkit-scrollbar, [${SCROLLER_ATTR}]::-webkit-scrollbar { display: none !important; width: 0 !important; height: 0 !important; }
    `;

    // Ladda lazy-innehåll genom att scrolla igenom sidan först.
    if (state.opts.preload) {
      let m = measure();
      for (let y = 0, i = 0; y < m.contentH && i < state.opts.maxFrames; y += m.step, i++) {
        setScrollTop(y);
        await sleep(120);
        m = measure();
      }
      setScrollTop(0);
      await sleep(400);
    }

    setScrollTop(0);
    await raf2();
    scan(); // fånga klistriga element innan mätning
    await raf2();

    const m = measure();
    const positions = computePositions(m, state.opts.maxFrames);
    return {
      mode: m.mode, vw: m.vw, vh: m.vh, region: m.region,
      contentH: positions[positions.length - 1] + m.step,
      truncated: m.contentH > positions[positions.length - 1] + m.step + 1,
      positions,
      title: document.title, url: location.href
    };
  }

  async function showFrame({ index, total, y }) {
    setScrollTop(y);
    await raf2();
    if (state.opts.delay > 0) await sleep(state.opts.delay);
    scan(); // element kan bli fasta först när man scrollar (t.ex. headers)
    applyFixedVisibility(index, total);
    await raf2();
    return { scrollTop: getScrollTop() };
  }

  function restore() {
    for (const [el, info] of state.fixed) restoreProps(el, info.saved);
    for (const [el, saved] of state.sticky) restoreProps(el, saved);
    state.fixed.clear();
    state.sticky.clear();
    const style = document.getElementById(STYLE_ID);
    if (style) style.remove();
    if (state.scroller) {
      state.scroller.scrollTop = state.origScroll.inner;
      state.scroller.removeAttribute(SCROLLER_ATTR);
    }
    if (state.origScroll) window.scrollTo(state.origScroll.x, state.origScroll.y);
    state.scroller = null;
    return true;
  }

  window.__fps = { prepare, showFrame, restore };
})();

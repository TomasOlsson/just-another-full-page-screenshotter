const DEFAULTS = { fixedMode: 'smart', preload: true, delay: 150, maxFrames: 150 };
const $ = (id) => document.getElementById(id);

const PHASE_TEXT = {
  prepare: () => t('phasePrepare'),
  capture: (p) => t('phaseCapture', p.done, p.total),
  encode: () => t('phaseEncode'),
  done: () => t('phaseDone')
};

function showProgress(p) {
  if (!p) return;
  lastProgress = p;
  if (p.error) {
    $('progress').hidden = true;
    $('error').hidden = false;
    $('error').textContent = p.error;
    $('capture').disabled = false;
    return;
  }
  $('error').hidden = true;
  $('progress').hidden = false;
  const pct = p.total ? (p.done / p.total) * 100 : 0;
  $('fill').style.width = `${p.phase === 'prepare' ? 3 : pct}%`;
  $('status').textContent = PHASE_TEXT[p.phase] ? PHASE_TEXT[p.phase](p) : '';
  $('capture').disabled = p.phase !== 'done';
}

async function loadOptions() {
  const { options } = await chrome.storage.local.get('options');
  const o = Object.assign({}, DEFAULTS, options || {});
  $('fixedMode').value = o.fixedMode;
  $('preload').checked = o.preload;
  $('delay').value = o.delay;
  $('delayVal').textContent = o.delay;
  $('maxFrames').value = o.maxFrames;
}

function saveOptions() {
  const options = {
    fixedMode: $('fixedMode').value,
    preload: $('preload').checked,
    delay: Number($('delay').value),
    maxFrames: Math.max(1, Math.min(500, Number($('maxFrames').value) || DEFAULTS.maxFrames))
  };
  $('delayVal').textContent = options.delay;
  chrome.storage.local.set({ options });
}

['fixedMode', 'preload', 'delay', 'maxFrames'].forEach((id) => {
  $(id).addEventListener('input', saveOptions);
  $(id).addEventListener('change', saveOptions);
});

$('capture').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  $('capture').disabled = true;
  showProgress({ done: 0, total: 1, phase: 'prepare' });
  chrome.runtime.sendMessage({ type: 'start', tabId: tab.id });
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === 'progress') showProgress(msg.progress);
});

let lastProgress = null;

function fillLanguageSelect() {
  const sel = $('language');
  sel.textContent = '';
  sel.append(new Option(t('languageAuto'), 'auto'));
  for (const [code, name] of Object.entries(I18N_LANGS)) sel.append(new Option(name, code));
  sel.value = i18nLang;
}

$('language').addEventListener('change', () => {
  chrome.storage.local.set({ language: $('language').value });
});

// När språket byts: översätt även dynamiska texter (förlopp, fel, "Automatiskt").
document.addEventListener('i18nchange', () => {
  fillLanguageSelect();
  if (lastProgress) showProgress(lastProgress);
});

i18nReady.then(() => {
  fillLanguageSelect();
  loadOptions();
  chrome.runtime.sendMessage({ type: 'status' })
    .then((res) => { if (res && res.busy) showProgress(res.progress); })
    .catch(() => {});
});

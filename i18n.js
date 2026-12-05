// Översättning. Språk väljs i popupen: 'auto' = Chromes språk (chrome.i18n), annars laddas
// _locales/<kod>/messages.json direkt. Fungerar både på sidor och i service workern.
const I18N_LANGS = {
  en: 'English',
  sv: 'Svenska',
  nb: 'Norsk (bokmål)',
  da: 'Dansk',
  fi: 'Suomi',
  de: 'Deutsch',
  fr: 'Français',
  es: 'Español'
};

let i18nLang = 'auto';
let i18nMessages = null; // null = använd chrome.i18n

function i18nFormat(entry, subs) {
  const ph = entry.placeholders || {};
  return entry.message
    .replace(/\$(\w+)\$/g, (m, name) => {
      const p = ph[name.toLowerCase()];
      return p ? p.content.replace(/\$(\d)/g, (mm, n) => subs[n - 1] ?? '') : m;
    })
    .replace(/\$\$/g, '$');
}

function t(key, ...subs) {
  subs = subs.map(String);
  if (i18nMessages && i18nMessages[key]) return i18nFormat(i18nMessages[key], subs);
  return chrome.i18n.getMessage(key, subs) || key;
}

function i18nCurrentLang() {
  return i18nMessages ? i18nLang : chrome.i18n.getUILanguage();
}

async function i18nLoad() {
  const { language } = await chrome.storage.local.get('language');
  i18nLang = language && I18N_LANGS[language] ? language : 'auto';
  i18nMessages = null;
  if (i18nLang !== 'auto') {
    try {
      const res = await fetch(chrome.runtime.getURL(`_locales/${i18nLang}/messages.json`));
      i18nMessages = await res.json();
    } catch (e) {
      console.warn('Could not load language', i18nLang, e);
    }
  }
}

function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => { el.title = t(el.dataset.i18nTitle); });
  document.documentElement.lang = i18nCurrentLang();
}

const hasDocument = typeof document !== 'undefined';
const i18nReady = i18nLoad().then(() => { if (hasDocument) applyI18n(); });

// Språkbyte slår igenom direkt i alla öppna delar av tillägget.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes.language) return;
  i18nLoad().then(() => {
    if (hasDocument) {
      applyI18n();
      document.dispatchEvent(new Event('i18nchange'));
    }
  });
});

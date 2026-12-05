const $ = (id) => document.getElementById(id);
let record = null;
let urls = [];

function toast(text) {
  const t = $('toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { t.hidden = true; }, 2500);
}

function baseName() {
  const d = new Date(record.date);
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  let host = '';
  try { host = new URL(record.url).hostname.replace(/^www\./, ''); } catch {}
  const title = (record.title || t('defaultFileName')).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
  return [host, title, stamp].filter(Boolean).join(' - ');
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

async function toJpeg(blob) {
  const bmp = await createImageBitmap(blob);
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  return c.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
}

function partName(i, ext) {
  const n = record.blobs.length;
  return `${baseName()}${n > 1 ? t('partSuffix', i + 1, n) : ''}.${ext}`;
}

async function downloadAll(ext) {
  for (let i = 0; i < record.blobs.length; i++) {
    const blob = ext === 'jpg' ? await toJpeg(record.blobs[i]) : record.blobs[i];
    download(blob, partName(i, ext));
  }
}

async function copy(i = 0) {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': record.blobs[i] })]);
    toast(record.blobs.length > 1 ? t('partCopied', i + 1) : t('copied'));
  } catch (e) {
    toast(t('copyFailed', e.message));
  }
}

async function init() {
  const id = Number(new URLSearchParams(location.search).get('id'));
  record = id ? await FPS_DB.get(id) : null;
  if (!record) {
    $('title').textContent = t('notFound');
    $('info').textContent = t('notFoundHint');
    document.querySelectorAll('.actions button').forEach((b) => (b.disabled = true));
    return;
  }

  const pageTitle = record.title || record.url;
  document.title = t('resultTitleWith', pageTitle);
  $('title').textContent = pageTitle;
  $('url').textContent = record.url;
  $('url').href = record.url;
  const totalH = record.heights.reduce((a, b) => a + b, 0);
  const size = record.blobs.reduce((a, b) => a + b.size, 0);
  $('info').textContent = `${record.width} × ${totalH} px · ${(size / 1048576).toFixed(1)} MB` +
    (record.blobs.length > 1 ? ` · ${t('partsCount', record.blobs.length)}` : '');

  const notes = [];
  if (record.blobs.length > 1) notes.push(t('noticeSplit'));
  if (record.truncated) notes.push(t('noticeTruncated'));
  if (notes.length) { $('notice').hidden = false; $('notice').textContent = notes.join(' '); }

  const main = $('images');
  record.blobs.forEach((blob, i) => {
    const url = URL.createObjectURL(blob);
    urls.push(url);
    const fig = document.createElement('figure');
    if (record.blobs.length > 1) {
      const cap = document.createElement('figcaption');
      const label = document.createElement('span');
      label.textContent = t('partLabel', i + 1, record.blobs.length, record.width, record.heights[i]);
      const btns = document.createElement('span');
      const dl = document.createElement('button');
      dl.textContent = 'PNG';
      dl.onclick = () => download(blob, partName(i, 'png'));
      const cp = document.createElement('button');
      cp.textContent = t('copy');
      cp.onclick = () => copy(i);
      btns.append(dl, ' ', cp);
      cap.append(label, btns);
      fig.append(cap);
    }
    const img = document.createElement('img');
    img.src = url;
    img.alt = t('imgAlt', pageTitle);
    fig.append(img);
    main.append(fig);
  });

  document.body.classList.add('fit');
  $('png').onclick = () => downloadAll('png');
  $('jpg').onclick = () => downloadAll('jpg');
  $('copy').onclick = () => copy(0);
  $('zoom').onclick = () => {
    const fit = document.body.classList.toggle('fit');
    $('zoom').textContent = fit ? t('zoom100') : t('zoomFit');
  };
}

window.addEventListener('pagehide', () => urls.forEach(URL.revokeObjectURL));
// Dynamiska texter byggs i init() – ladda om sidan om språket byts.
document.addEventListener('i18nchange', () => location.reload());
i18nReady.then(init);

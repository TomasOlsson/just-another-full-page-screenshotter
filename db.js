// Liten IndexedDB-hjälpare som delas av background.js och result.js.
const FPS_DB = (() => {
  const NAME = 'fps-captures', STORE = 'captures', KEEP = 5;

  function open() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function tx(db, mode, fn) {
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const store = t.objectStore(STORE);
      let result;
      Promise.resolve(fn(store)).then((r) => { result = r; });
      t.oncomplete = () => resolve(result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }

  const reqP = (req) => new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); });

  async function save(record) {
    const db = await open();
    const id = await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, 'readwrite');
      const req = t.objectStore(STORE).add(record);
      let id;
      req.onsuccess = () => { id = req.result; };
      t.oncomplete = () => resolve(id);
      t.onerror = () => reject(t.error);
    });
    // Behåll bara de senaste KEEP skärmdumparna.
    const keys = await tx(db, 'readonly', (s) => reqP(s.getAllKeys()));
    const old = keys.slice(0, Math.max(0, keys.length - KEEP));
    if (old.length) await tx(db, 'readwrite', (s) => { old.forEach((k) => s.delete(k)); });
    db.close();
    return id;
  }

  async function get(id) {
    const db = await open();
    const rec = await tx(db, 'readonly', (s) => reqP(s.get(id)));
    db.close();
    return rec;
  }

  return { save, get };
})();

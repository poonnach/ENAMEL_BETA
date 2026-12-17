/* NL Bank v2 — on-device storage (spec §5, §13)
   IndexedDB is the main store; a compact copy goes to localStorage in case IndexedDB is unavailable.
   Everything is loaded into memory at start, so reads are synchronous; every write is saved straight away. */
(function () {
  const DB_NAME = "nlbank", DB_VER = 1, LS_KEY = "nlbank-v2-mirror";
  const STORES = ["progress", "sessions", "mocks", "inflight", "settings"];
  const DAY = 864e5, INTV = [0, 1, 3, 7, 14, 30];
  const now = () => Date.now();
  const dayKey = t => { const d = new Date(t); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16); }));

  const mem = { progress: {}, sessions: {}, mocks: {}, inflight: {}, settings: {} };
  let idb = null, mode = "none", persisted = false, mirrorT = null, lastError = "";

  function openIdb() {
    return new Promise((res, rej) => {
      if (!("indexedDB" in window)) return rej(new Error("no indexedDB"));
      const rq = indexedDB.open(DB_NAME, DB_VER);
      rq.onupgradeneeded = () => { const d = rq.result; STORES.forEach(s => { if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: "k" }); }); };
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => rej(rq.error);
      setTimeout(() => rej(new Error("indexedDB timeout")), 4000);
    });
  }
  function readAll(store) {
    return new Promise((res, rej) => { const t = idb.transaction(store, "readonly").objectStore(store).getAll(); t.onsuccess = () => res(t.result || []); t.onerror = () => rej(t.error); });
  }
  function idbPut(store, rec) {
    if (!idb) return;
    try { const tx = idb.transaction(store, "readwrite"); tx.objectStore(store).put(rec); tx.onerror = () => { lastError = String(tx.error); }; } catch (e) { lastError = String(e); }
  }
  function idbDel(store, k) { if (!idb) return; try { idb.transaction(store, "readwrite").objectStore(store).delete(k); } catch (e) {} }
  function idbClear() { if (!idb) return Promise.resolve(); return new Promise(res => { const tx = idb.transaction(STORES, "readwrite"); STORES.forEach(s => tx.objectStore(s).clear()); tx.oncomplete = res; tx.onerror = res; }); }

  function mirror() {
    clearTimeout(mirrorT);
    mirrorT = setTimeout(() => {
      try { localStorage.setItem(LS_KEY, JSON.stringify(mem)); if (mode === "none") mode = "local"; }
      catch (e) { if (mode !== "idb") mode = "none"; lastError = "localStorage full or blocked"; }
    }, 300);
  }
  function flushMirror() { clearTimeout(mirrorT); try { localStorage.setItem(LS_KEY, JSON.stringify(mem)); } catch (e) {} }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushMirror(); });
  window.addEventListener("pagehide", flushMirror);
  function put(store, rec) { rec.updatedAt = rec.updatedAt || now(); mem[store][rec.k] = rec; idbPut(store, rec); mirror(); }
  function del(store, k) { delete mem[store][k]; idbDel(store, k); mirror(); }

  async function init() {
    try { idb = await openIdb(); mode = "idb"; for (const s of STORES) (await readAll(s)).forEach(r => { mem[s][r.k] = r; }); }
    catch (e) {
      idb = null; lastError = String(e && e.message || e);
      try { const m = JSON.parse(localStorage.getItem(LS_KEY) || "null"); if (m) STORES.forEach(s => Object.assign(mem[s], m[s] || {})); localStorage.setItem(LS_KEY + "-test", "1"); localStorage.removeItem(LS_KEY + "-test"); mode = "local"; }
      catch (e2) { mode = "none"; }
    }
    // the mirror may hold writes newer than IndexedDB (tab closed mid-write) or IndexedDB may have been cleared: keep the newer record
    if (mode === "idb") {
      try { const m = JSON.parse(localStorage.getItem(LS_KEY) || "null"); if (m) STORES.forEach(s => Object.values(m[s] || {}).forEach(r => { const cur = mem[s][r.k]; if (!cur || (r.updatedAt || 0) > (cur.updatedAt || 0)) put(s, r); })); } catch (e) {}
    }
    if (!mem.settings.app) put("settings", { k: "app", device: uuid(), createdAt: now(), nickname: "", dailyGoal: 30, fontScale: 100, hideChoices: false, start: { size: 10, scope: "All", source: "Mixed" }, lastBackupAt: 0, answersSinceBackup: 0 });
    try { if (navigator.storage && navigator.storage.persisted) persisted = await navigator.storage.persisted(); } catch (e) {}
    return mode;
  }

  /* ---------- settings ---------- */
  const settings = () => mem.settings.app;
  function setSettings(patch) { put("settings", Object.assign({}, mem.settings.app, patch, { updatedAt: now() })); }

  /* ---------- progress ---------- */
  const concept = c => mem.progress["c:" + c] || null;
  const item = id => mem.progress["q:" + id] || null;
  const allConcepts = () => Object.values(mem.progress).filter(r => r.k.startsWith("c:"));
  const allItems = () => Object.values(mem.progress).filter(r => r.k.startsWith("q:"));

  /* SRS per concept (spec §2.2)
     wrong → box 1 · right + guessed → same box · right + knew it → up one box,
     but an item seen before can lift the concept to box 3 at most; boxes 4–5 need a right answer on a first-seen item. */
  function nextBox(box, ok, conf, firstTime) {
    if (!ok) return 1;
    if (conf === "guess") return Math.max(1, box);
    const up = Math.min(5, box + 1);
    return firstTime ? up : Math.max(box, Math.min(up, 3));
  }
  function recordAnswer({ id, conceptKey, ok, conf, ms, mode: m, missReason }) {
    const t = now();
    const it = Object.assign({ k: "q:" + id, seen: 0, right: 0, firstSeenAt: t, last: 0, flagged: false, missReason: "" }, item(id));
    const firstTime = it.seen === 0;
    if (firstTime) it.firstOk = !!ok; it.seen++; if (ok) it.right++; it.last = t; it.lastOk = !!ok; it.lastMs = ms || 0; if (missReason !== undefined) it.missReason = missReason || "";
    it.updatedAt = t; put("progress", it);
    const c = Object.assign({ k: "c:" + conceptKey, box: 0, due: 0, lapses: 0 }, concept(conceptKey));
    const prevBox = c.box || 0, box = nextBox(prevBox, ok, conf, firstTime);
    if (!ok) c.lapses = (c.lapses || 0) + 1;
    c.box = box; c.due = t + INTV[box] * DAY; c.lastAt = t; c.updatedAt = t; put("progress", c);
    const s = settings(), dk = dayKey(t), daily = Object.assign({}, s.daily); daily[dk] = (daily[dk] || 0) + 1;
    setSettings({ answersSinceBackup: (s.answersSinceBackup || 0) + 1, daily });
    return { firstTime, box, prevBox };
  }
  function setItemFlag(id, patch) { const it = Object.assign({ k: "q:" + id, seen: 0, right: 0, firstSeenAt: 0, last: 0, flagged: false, missReason: "" }, item(id), patch, { updatedAt: now() }); put("progress", it); }

  /* ---------- sessions, mocks, in-flight round ---------- */
  const inflight = () => mem.inflight.current || null;
  function saveInflight(sess) { put("inflight", Object.assign({}, sess, { k: "current", updatedAt: now() })); }
  function clearInflight() { del("inflight", "current"); }
  function addSession(s) { put("sessions", Object.assign({ k: s.id || uuid() }, s, { updatedAt: now() })); }
  function addMock(m) { put("mocks", Object.assign({ k: m.id || uuid() }, m, { updatedAt: now() })); }
  const sessions = () => Object.values(mem.sessions).sort((a, b) => (a.endedAt || 0) - (b.endedAt || 0));
  const mocks = () => Object.values(mem.mocks).sort((a, b) => (a.endedAt || 0) - (b.endedAt || 0));

  /* ---------- persistence request ---------- */
  async function requestPersist() { try { if (navigator.storage && navigator.storage.persist) persisted = await navigator.storage.persist(); } catch (e) {} return persisted; }

  /* ---------- backup / restore (spec §13) ---------- */
  function exportAll() {
    const s = settings();
    return { v: 1, app: "nl-bank", device: s.device, exportedAt: now(), progress: Object.values(mem.progress), sessions: Object.values(mem.sessions), mocks: Object.values(mem.mocks), inflight: Object.values(mem.inflight), settings: Object.values(mem.settings) };
  }
  function markBackedUp() { setSettings({ lastBackupAt: now(), answersSinceBackup: 0 }); }

  /* Converts the v1 artifact backup ({ rs, notes, att, custom }) into v2 records. conceptOf(id) maps an item to its concept. */
  function fromLegacy(old, conceptOf) {
    const prog = {}, t = now();
    (old.att || []).forEach(a => {
      const [id, , ok, , ms, ts] = a; const k = "q:" + id;
      const r = prog[k] || (prog[k] = { k, seen: 0, right: 0, firstSeenAt: ts, last: 0, flagged: false, missReason: "", updatedAt: ts });
      r.seen++; if (ok) r.right++; if (ts >= r.last) { r.last = ts; r.lastOk = !!ok; r.lastMs = ms || 0; } r.firstSeenAt = Math.min(r.firstSeenAt, ts); r.updatedAt = Math.max(r.updatedAt, ts);
    });
    Object.entries(old.notes || {}).forEach(([id, n]) => { const k = "q:" + id; const r = prog[k] || (prog[k] = { k, seen: 0, right: 0, firstSeenAt: 0, last: 0, missReason: "", updatedAt: t }); r.flagged = !!n.f; if (n.t) r.note = n.t; });
    Object.entries(old.rs || {}).forEach(([id, r]) => {
      const c = conceptOf(id), k = "c:" + c; const [box, due, lapses] = r; const cur = prog[k];
      if (!cur || box > cur.box) prog[k] = { k, box: box || 1, due: due || t, lapses: lapses || 0, lastAt: (prog["q:" + id] || {}).last || 0, updatedAt: (prog["q:" + id] || {}).last || t };
    });
    return { v: 1, app: "nl-bank", device: "v1-artifact", exportedAt: t, progress: Object.values(prog), sessions: [], mocks: [], inflight: [], settings: [] };
  }
  /* mode "merge": keep the newer record by updatedAt; sessions and mocks are joined by id. mode "replace": wipe, then load. */
  async function importData(data, how, conceptOf) {
    if (data && !data.v && (data.rs || data.att)) data = fromLegacy(data, conceptOf || (id => id));
    if (!data || data.v !== 1) throw new Error("This file isn't an ENAMEL backup.");
    const keepDevice = settings() && settings().device;
    if (how === "replace") { clearTimeout(mirrorT); await idbClear(); STORES.forEach(s => { mem[s] = {}; }); try { localStorage.removeItem(LS_KEY); } catch (e) {} }
    let n = 0;
    STORES.forEach(s => (data[s] || []).forEach(r => { if (!r || !r.k) return; const cur = mem[s][r.k]; if (!cur || (r.updatedAt || 0) >= (cur.updatedAt || 0)) { put(s, Object.assign({}, r)); n++; } }));
    if (keepDevice) setSettings({ device: keepDevice });
    else if (!mem.settings.app) await init();
    return n;
  }
  async function wipe() { clearTimeout(mirrorT); await idbClear(); STORES.forEach(s => { mem[s] = {}; }); try { localStorage.removeItem(LS_KEY); } catch (e) {} await init(); }

  const status = () => ({ mode, persisted, lastError, saving: mode !== "none" });

  window.Store = { init, settings, setSettings, concept, item, allConcepts, allItems, recordAnswer, nextBox, setItemFlag,
    dayKey, inflight, saveInflight, clearInflight, addSession, addMock, sessions, mocks, requestPersist, exportAll, markBackedUp, importData, wipe, status, DAY, INTV };
})();

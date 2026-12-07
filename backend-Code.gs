// 交換禮物抽籤：存檔用。全部貼上，取代原本的內容。
// ↓↓↓ 把引號裡的字改成只有你知道的主辦人密碼（開始抽籤、揭曉、重抽、清空都要用它）
const ADMIN_CODE = '請改成你的密碼';
// ↑↑↑
const P = PropertiesService.getScriptProperties();
const isAdmin = q => ADMIN_CODE !== '請改成你的密碼' && String(q.k || '') === ADMIN_CODE;

function doGet(e) {
  let out;
  try { out = handle((e && e.parameter) || {}); }
  catch (err) { out = { ok: false, err: String(err.message || err) }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

const enc = o => Utilities.base64EncodeWebSafe(JSON.stringify(o), Utilities.Charset.UTF_8);
const dec = s => JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(s)).getDataAsString('UTF-8'));
const hash = s => Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8));
const keyOf = n => 's_' + hash('name|' + n).slice(0, 22);
const pinOf = (n, p) => hash('pin|' + n + '|' + p);

function slips() {
  const a = P.getProperties(), L = [];
  for (const k in a) if (k.indexOf('s_') === 0) L.push(dec(a[k]));
  return L.sort((x, y) => x.t - y.t);
}
function state() { const s = P.getProperty('state'); return s ? dec(s) : {}; }
function check(q) {
  const raw = P.getProperty(keyOf(String(q.n || '')));
  if (!raw) return null;
  const me = dec(raw);
  return me.p === pinOf(me.n, String(q.p || '')) ? me : null;
}

function handle(q) {
  if (q.a === 'info') {
    const s = state();
    return { ok: true, names: slips().map(x => x.n), locked: !!s.locked, revealed: !!s.revealed, at: s.at || 0 };
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const s = state();
    if (q.a === 'add') {
      if (s.locked) return { ok: false, err: 'locked' };
      const n = String(q.n || '').trim().slice(0, 20), z = String(q.z || '').replace(/\s/g, '').slice(0, 12);
      const h = String(q.h || '').trim().slice(0, 40), p = String(q.p || '');
      if (!n || !/^[ㄅ-ㄩ]+$/.test(z) || !h || !/^\d{4}$/.test(p)) return { ok: false, err: 'bad' };
      const old = P.getProperty(keyOf(n));
      if (old && dec(old).p !== pinOf(n, p)) return { ok: false, err: 'taken' };
      P.setProperty(keyOf(n), enc({ n: n, z: z, h: h, p: pinOf(n, p), t: Date.now() }));
      return { ok: true };
    }
    if (q.a === 'remove') {
      if (s.locked) return { ok: false, err: 'locked' };
      const me = check(q);
      if (!me) return { ok: false, err: 'pin' };
      P.deleteProperty(keyOf(me.n));
      return { ok: true };
    }
    if (['lock', 'reveal', 'redraw', 'reset', 'admin'].indexOf(q.a) >= 0 && !isAdmin(q)) return { ok: false, err: 'admin' };
    if (q.a === 'admin') return { ok: true };
    if (q.a === 'reset') { P.deleteAllProperties(); return { ok: true }; }
    if (q.a === 'lock' || q.a === 'redraw') {
      if (q.a === 'lock' && s.locked) return { ok: false, err: 'already' };
      if (q.a === 'redraw' && !s.locked) return { ok: false, err: 'notyet' };
      const L = slips(), n = L.length;
      if (n < 3) return { ok: false, err: 'few' };
      let perm;
      do {
        perm = L.map((_, i) => i);
        for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
      } while (perm.some((x, i) => x === i) || (q.a === 'redraw' && s.pairs && L.every((x, i) => s.pairs[x.n] === L[perm[i]].n)));
      const pairs = {};
      L.forEach((x, i) => { pairs[x.n] = L[perm[i]].n; });
      P.setProperty('state', enc({ locked: true, revealed: false, pairs: pairs, at: Date.now() }));
      return { ok: true };
    }
    if (q.a === 'mine') {
      if (!s.locked) return { ok: false, err: 'notyet' };
      const me = check(q);
      if (!me) return { ok: false, err: 'pin' };
      const t = slips().find(x => x.n === s.pairs[me.n]);
      return t ? { ok: true, z: t.z, h: t.h } : { ok: false, err: 'missing' };
    }
    if (q.a === 'reveal') {
      if (!s.locked) return { ok: false, err: 'notyet' };
      s.revealed = true;
      P.setProperty('state', enc(s));
      return { ok: true };
    }
    if (q.a === 'result') {
      if (!s.revealed) return { ok: false, err: 'notyet' };
      const L = slips();
      return { ok: true, pairs: L.map(x => { const t = L.find(y => y.n === s.pairs[x.n]) || {}; return { a: x.n, b: t.n, z: t.z, h: t.h }; }) };
    }
    return { ok: false, err: 'unknown' };
  } finally {
    lock.releaseLock();
  }
}

// 想整個重來時，在上方選 resetAll 再按「執行」，會清掉所有籤。
function resetAll() { P.deleteAllProperties(); }

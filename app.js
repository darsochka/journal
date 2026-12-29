"use strict";
/* Торговый журнал: всё считается в браузере из data/*.js. Без внешних библиотек. */
let ALL = (window.TRADES || []).slice().sort((a, b) => a.close - b.close);
let META = window.META || {};
const RULES = window.RULES || { rules: [], checklist: [] };
const $ = (s, el = document) => el.querySelector(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem("tj_" + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("tj_" + k, JSON.stringify(v)); } catch { /* приватный режим */ } },
};
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ------------------------------------------------------------------ мои записи: анализ, сетапы, правила (+ фото)
// Общие для всех устройств: лежат на GitHub (sync.js), копия — в IndexedDB этого браузера. Резервная копия — файл JSON (кнопки внизу).
const DB = { data: { notes: [], setups: [], rules: null, tags: {}, psych: "", psy: [], thoughts: [] }, ok: false, h: null }; // tags: id сделки → id сетапа
const setupOf = t => { const id = DB.data.tags[t.id]; return id && DB.data.setups.some(s => s.id === id) ? id : ""; };
const setupSelect = t => { const cur = setupOf(t);
  return `<select class="stag ${cur ? "on" : ""}" ${canEdit() ? "" : "disabled"} data-tag="${esc(t.id)}" aria-label="Сетап сделки"><option value="">— сетап</option>${DB.data.setups.map(s => `<option value="${s.id}" ${s.id === cur ? "selected" : ""}>${esc(s.name)}</option>`).join("")}<option value="__new">+ новый сетап…</option></select>`; };
function idb() {
  if (DB.h) return Promise.resolve(DB.h);
  return new Promise((res, rej) => { const r = indexedDB.open("trading_journal", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => res(DB.h = r.result); r.onerror = () => rej(r.error); });
}
const idbGet = async k => { const db = await idb(); return new Promise((res, rej) => { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); };
const idbPut = async (k, v) => { const db = await idb(); return new Promise((res, rej) => { const tx = db.transaction("kv", "readwrite"); tx.objectStore("kv").put(v, k); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); };
let BASE = null, VIEW = false; // BASE — последняя общая версия; VIEW — только просмотр (нет ключа и нет своих записей)
const canEdit = () => !VIEW;
async function dbLoad() {
  try {
    for (const k of Object.keys(DB.data)) { const v = await idbGet(k); if (v !== undefined) DB.data[k] = v; }
    DB.ok = true;
    // старый единый текст психологии → первый раздел «Общее»
    if (!(DB.data.psy || []).length && (DB.data.psych || "").trim()) {
      DB.data.psy = [{ id: "psych-old", t: Date.now(), title: "Общее", text: DB.data.psych }]; DB.data.psych = ""; await idbPut("psy", DB.data.psy); await idbPut("psych", ""); }
    BASE = await idbGet("base") || null;
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch { DB.ok = false; }
}
async function dbSave(k) { // сначала в этот браузер (не пропадёт без интернета), затем на GitHub
  if (!canEdit()) return;
  try { await idbPut(k, DB.data[k]); }
  catch (e) { if (!GH.key) alert("Не удалось сохранить запись в браузере: " + (e && e.message || e)); }
  if (GH.key) { PENDING = true; syncUi(); clearTimeout(dbSave.t); dbSave.t = setTimeout(sync, 1500); }
}
const clone = x => JSON.parse(JSON.stringify(x)), isData = p => p.startsWith("data:");
let PENDING = false, SYNC_ERR = "", SYNC_AT = 0, SYNCING = null, NEED_RENDER = false;
const sync = () => SYNCING || (SYNCING = doSync().finally(() => { SYNCING = null; syncUi(); if (PENDING && !SYNC_ERR) { clearTimeout(dbSave.t); dbSave.t = setTimeout(sync, 1500); } }));
async function doSync() {
  if (!GH.key) return;
  try {
    for (const k of ["setups", "notes"]) for (const x of DB.data[k]) for (let i = 0; i < (x.photos || []).length; i++) if (isData(x.photos[i])) {
      const src = x.photos[i], id = uid(); await GH.putPhoto(id, src); PHC[id] = src; if (x.photos[i] === src) x.photos[i] = id; await idbPut(k, DB.data[k]); }
    let mine, next;
    for (let n = 0; ; n++) {
      mine = clone(GH.norm(DB.data)); PENDING = false;
      const r = await GH.read(); next = GH.merge(BASE, mine, r.data);
      if (JSON.stringify(next) === JSON.stringify(r.data)) break;
      try { await GH.write(next, r.sha); break; }
      catch (e) { if ((e.status !== 409 && e.status !== 422) || n >= 5) throw e; await new Promise(f => setTimeout(f, 400 * (n + 1))); } // другое устройство успело раньше
    }
    const before = JSON.stringify(GH.norm(DB.data));
    Object.assign(DB.data, GH.merge(mine, GH.norm(DB.data), next)); BASE = clone(next); // плюс то, что изменилось, пока отправляли
    for (const k of GH.KINDS) await idbPut(k, DB.data[k]); await idbPut("base", BASE);
    SYNC_ERR = ""; SYNC_AT = Date.now();
    if (before !== JSON.stringify(GH.norm(DB.data))) NEED_RENDER = true;
  } catch (e) { PENDING = true; SYNC_ERR = e.status === undefined ? "ошибка: " + e.message : e.message; }
  if (NEED_RENDER && !busy()) { NEED_RENDER = false; render(); }
}
function busy() { const a = document.activeElement; return !!(EDIT || RED || TED || TM || ($("#th-new") && $("#th-new").value.trim()) || (a && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName))); }
function syncUi() {
  document.body.classList.toggle("guest", !canEdit());
  const t = $("#sync-state"), w = $("#sync-warn"), b = $("#key-btn"); if (!t) return;
  t.textContent = !GH.key ? (VIEW ? "Режим просмотра." : "Записи хранятся только на этом устройстве.") : SYNC_ERR ? `Ещё не отправлено: ${SYNC_ERR}.`
    : PENDING || SYNCING ? "Отправляю записи…" : `Записи общие для всех устройств${SYNC_AT ? `, обновлено в ${fTime(SYNC_AT)}` : ""}.`;
  b.textContent = GH.key ? "Отключить устройство" : "Подключить устройство";
  const bad = /ключ|отказал/.test(SYNC_ERR);
  w.hidden = !(!GH.key && !VIEW) && !(GH.key && SYNC_ERR);
  w.innerHTML = !GH.key ? `Записи видны только на этом устройстве. <button class="btn sm" data-key>Подключить</button>`
    : `Записи сохранены здесь, но ещё не отправлены: ${esc(SYNC_ERR)}. ${bad ? `<button class="btn sm" data-key>Ввести новый ключ</button>` : "Пробую ещё раз сам."}`;
  w.querySelectorAll("[data-key]").forEach(x => x.onclick = keyDialog);
}
function keyDialog() {
  const d = document.createElement("div"); d.className = "keydlg"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true");
  d.innerHTML = `<form class="card" autocomplete="off"><h3>Подключить устройство</h3><p class="muted">Вставь ключ GitHub. Это нужно сделать один раз: после этого записи с этого устройства будут появляться на всех остальных.</p>
    <div class="form"><label>Ключ<input type="password" id="key-i" autocomplete="off" placeholder="github_pat_…"></label></div><p class="neg" id="key-m" role="alert"></p>
    <div class="bar"><button class="btn pri" type="submit">Подключить</button><button class="btn" type="button" id="key-x">Отмена</button></div></form>`;
  document.body.appendChild(d); const i = d.querySelector("input"), m = d.querySelector("#key-m"), b = d.querySelector("[type=submit]"); i.focus();
  d.querySelector("#key-x").onclick = () => d.remove();
  d.querySelector("form").onsubmit = async e => {
    e.preventDefault(); const k = i.value.trim(); if (!k || b.disabled) return; b.disabled = true; m.textContent = "Проверяю…";
    try {
      await GH.check(k);
      if (!BASE) await idbPut("backup_before_sync", clone(DB.data)).catch(() => {});
      if (VIEW) Object.assign(DB.data, GH.empty()); // чужие записи были только для просмотра
      GH.setKey(k); VIEW = false; PENDING = true; SYNC_ERR = ""; d.remove(); await sync(); NEED_RENDER = false; render(); syncUi();
    } catch (err) { m.textContent = err.status === 403 || err.status === 404 ? "У ключа нет права записи в репозиторий journal (Contents: Read and write)." : "Не получилось: " + err.message + "."; b.disabled = false; }
  };
}

// фото лежат на GitHub отдельными файлами, в записи — только их номера
const PHC = {}, BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
const phSrc = p => isData(p) ? `src="${esc(p)}"` : PHC[p] ? `src="${PHC[p]}"` : `src="${BLANK}" data-ph="${esc(p)}"`;
const phLoad = async id => PHC[id] || (PHC[id] = await GH.getPhoto(id));
function hydrate() { document.querySelectorAll("img[data-ph]").forEach(i => { const id = i.dataset.ph; i.removeAttribute("data-ph");
  phLoad(id).then(src => { i.src = src; }).catch(() => { i.alt = "Фото не загрузилось"; }); }); }
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function readPhoto(file, max = 1600) { // сжимаем: длинная сторона ≤ 1600 px, JPEG
  return new Promise(res => { const fr = new FileReader(); fr.onload = () => { const img = new Image();
    img.onload = () => { const k = Math.min(1, max / Math.max(img.width, img.height)); const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      res(c.toDataURL("image/jpeg", .85)); };
    img.onerror = () => res(null); img.src = fr.result; }; fr.onerror = () => res(null); fr.readAsDataURL(file); });
}
const gallery = (ph = []) => ph.length ? `<div class="gallery">${ph.map((p, i) => `<img ${phSrc(p)} alt="Фото ${i + 1}" data-zoom="${i}">`).join("")}</div>` : "";
function lightbox(src) {
  const d = document.createElement("div"); d.className = "lightbox"; d.innerHTML = `<img src="${src}" alt="">`;
  d.onclick = () => d.remove(); document.addEventListener("keydown", function k(e) { if (e.key === "Escape") { d.remove(); document.removeEventListener("keydown", k); } });
  document.body.appendChild(d);
}
function bindZoom(root = document) { root.querySelectorAll("img[data-zoom]").forEach(i => i.onclick = () => lightbox(i.src)); }

// форма записи (анализ / сетап)
const FORMS = {
  notes: { title: "Запись", fields: [["date", "Дата", "date"], ["title", "Заголовок", "text"], ["body", "Текст: что видишь, ошибки, выводы", "area"]] },
  setups: { title: "Сетап", fields: [["name", "Название", "text"], ["side", "Сторона", "side"], ["idea", "Идея — когда и почему вхожу", "area"],
    ["entry", "Вход", "text"], ["stop", "Стоп", "text"], ["take", "Тейк / выход", "text"], ["notes", "Заметки", "area"]] },
};
let EDIT = null; // {kind, item, isNew}
function startEdit(kind, item) {
  EDIT = { kind, isNew: !item, item: item ? JSON.parse(JSON.stringify(item)) : { id: uid(), photos: [], ...(kind === "notes" ? { date: dayKey(Date.now()) } : { side: "both" }) } };
  render(); const f = $("#ed-form"); if (f) { f.scrollIntoView({ block: "start", behavior: "smooth" }); const i = f.querySelector("input[type=text],textarea"); if (i) i.focus({ preventScroll: true }); }
}
function formHtml(kind) {
  if (!EDIT || EDIT.kind !== kind) return "";
  const it = EDIT.item;
  const fld = ([k, l, t]) => t === "area" ? `<label>${l}<textarea data-f="${k}" rows="${k === "body" ? 8 : 3}">${esc(it[k])}</textarea></label>`
    : t === "side" ? `<label>${l}<select data-f="${k}">${[["both", "Обе"], ["long", "Лонг"], ["short", "Шорт"]].map(([v, n]) => `<option value="${v}" ${it[k] === v ? "selected" : ""}>${n}</option>`).join("")}</select></label>`
    : `<label>${l}<input type="${t}" data-f="${k}" value="${esc(it[k])}"></label>`;
  return `<div class="card editor" id="ed-form"><h3>${EDIT.isNew ? "Новая запись" : "Изменить"} · ${FORMS[kind].title.toLowerCase()}</h3>
    <div class="form">${FORMS[kind].fields.map(fld).join("")}</div>
    <div class="photos-ed">${(it.photos || []).map((p, i) => `<div class="ph"><img ${phSrc(p)} alt="Фото ${i + 1}" data-zoom="${i}"><button data-rm="${i}" aria-label="Убрать фото">×</button></div>`).join("")}
      <label class="add-ph">+ фото<input type="file" accept="image/*" multiple id="ed-file" hidden></label></div>
    <p class="muted hint">Скриншот можно вставить сразу: Ctrl+V.</p>
    <div class="bar"><button class="btn pri" id="ed-save">Сохранить</button><button class="btn" id="ed-cancel">Отмена</button></div></div>`;
}
function bindForm(kind) {
  if (!EDIT || EDIT.kind !== kind) return;
  const f = $("#ed-form"), it = EDIT.item;
  f.querySelectorAll("[data-f]").forEach(i => i.oninput = i.onchange = () => { it[i.dataset.f] = i.value; });
  f.querySelectorAll("[data-rm]").forEach(b => b.onclick = () => { it.photos.splice(+b.dataset.rm, 1); render(); });
  bindZoom(f);
  $("#ed-file").onchange = async e => { await addPhotos([...e.target.files]); };
  $("#ed-cancel").onclick = () => { EDIT = null; render(); };
  $("#ed-save").onclick = async () => {
    const need = kind === "notes" ? (it.title || it.body || it.photos.length) : it.name;
    if (!need) { alert(kind === "notes" ? "Запись пустая." : "Укажи название сетапа."); return; }
    const arr = DB.data[kind], i = arr.findIndex(x => x.id === it.id);
    if (i >= 0) arr[i] = it; else arr.unshift(it);
    EDIT = null; await dbSave(kind); render();
  };
}
async function addPhotos(files) {
  if (!EDIT) return;
  for (const fl of files.filter(f => f.type.startsWith("image/"))) { const p = await readPhoto(fl); if (p) EDIT.item.photos.push(p); }
  render(); const f = $("#ed-form"); if (f) f.scrollIntoView({ block: "nearest" });
}
document.addEventListener("paste", e => {
  if (!EDIT) return;
  const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith("image/"));
  if (files.length) { e.preventDefault(); addPhotos(files); }
});
function itemActions(kind) {
  document.querySelectorAll(`[data-ed-${kind}]`).forEach(b => b.onclick = () => startEdit(kind, DB.data[kind].find(x => x.id === b.getAttribute(`data-ed-${kind}`))));
  document.querySelectorAll(`[data-del-${kind}]`).forEach(b => b.onclick = async () => {
    const id = b.getAttribute(`data-del-${kind}`), it = DB.data[kind].find(x => x.id === id);
    if (!confirm(`Удалить «${it.title || it.name || it.date}»? Вернуть можно только из резервной копии.`)) return;
    DB.data[kind] = DB.data[kind].filter(x => x.id !== id); await dbSave(kind); render(); });
  bindZoom($("#view"));
}
const noStore = () => DB.ok ? "" : `<div class="insight bad"><b>Браузер не даёт сохранять записи</b>Открой журнал в обычном (не приватном) окне.</div>`;

// ------------------------------------------------------------------ формат
const nf2 = new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (v, sign = true) => v == null || isNaN(v) ? "—" : (sign && v > 0 ? "+" : v < 0 ? "−" : "") + nf2.format(Math.abs(v));
const cls = v => v > 0 ? "pos" : v < 0 ? "neg" : "muted";
const pct = (v, d = 1) => v == null || !isFinite(v) ? "—" : (v * 100).toFixed(d).replace(".", ",") + "%";
const num = (v, d = 2) => v == null || !isFinite(v) ? "—" : Number(v).toFixed(d).replace(".", ",");
const price = v => v == null ? "—" : (v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));
const pad = n => String(n).padStart(2, "0");
const dayKey = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fDate = ms => { const d = new Date(ms); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)}`; };
const fTime = ms => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const fDT = ms => ms ? `${fDate(ms)} ${fTime(ms)}` : "—";
const dur = s => s < 60 ? `${s} с` : s < 3600 ? `${Math.round(s / 60)} мин` : s < 86400 ? `${(s / 3600).toFixed(1).replace(".", ",")} ч` : `${(s / 86400).toFixed(1).replace(".", ",")} д`;
const MONTHS = ["январь", "февраль", "март", "апрель", "май", "июнь", "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь"];
const WD = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
const wd = ms => (new Date(ms).getDay() + 6) % 7;

// ------------------------------------------------------------------ данные
const trades = () => ALL; // фильтр «Все / Ручные / САНЯ» убран — САНЯ больше не используется

// баланс до/после каждой сделки (восстановлен от текущего баланса; вводы и выводы не учтены)
function balances() {
  let after = META.balance ?? null;
  for (let i = ALL.length - 1; i >= 0; i--) {
    const t = ALL[i];
    t.balAfter = after; t.balBefore = after == null ? null : after - t.pnl;
    t.retPct = t.balBefore > 0 ? t.pnl / t.balBefore : null;
    if (after != null) after -= t.pnl;
  }
}
balances();

function stats(ts) {
  const w = ts.filter(t => t.pnl > 0), l = ts.filter(t => t.pnl < 0);
  const sum = a => a.reduce((s, t) => s + t.pnl, 0);
  const gw = sum(w), gl = -sum(l), pnl = gw - gl;
  let eq = 0, peak = 0, dd = 0, streak = 0, maxLs = 0;
  for (const t of ts) { eq += t.pnl; peak = Math.max(peak, eq); dd = Math.min(dd, eq - peak);
    streak = t.pnl < 0 ? streak + 1 : 0; maxLs = Math.max(maxLs, streak); }
  const avgW = w.length ? gw / w.length : 0, avgL = l.length ? gl / l.length : 0;
  return { n: ts.length, wins: w.length, losses: l.length, pnl, gw, gl,
    wr: ts.length ? w.length / ts.length : null, avgW, avgL, payoff: avgL ? avgW / avgL : null,
    pf: gl ? gw / gl : (gw ? Infinity : null), exp: ts.length ? pnl / ts.length : null, dd, maxLs,
    // оборот, как считает биржа: сумма цена × количество по всем исполнениям (и вход, и выход)
    vol: ts.reduce((s, t) => s + (t.fl && t.fl.length ? t.fl.reduce((a, f) => a + f[2] * f[3], 0) : 2 * (t.value || 0)), 0),
    fees: ts.reduce((s, t) => s + (t.fees || 0) + (t.funding || 0), 0),
    best: ts.reduce((b, t) => !b || t.pnl > b.pnl ? t : b, null), worst: ts.reduce((b, t) => !b || t.pnl < b.pnl ? t : b, null),
    avgDur: ts.length ? ts.reduce((s, t) => s + t.dur, 0) / ts.length : 0 };
}

function groupBy(ts, keyFn) {
  const m = new Map();
  for (const t of ts) { const k = keyFn(t); if (!m.has(k)) m.set(k, []); m.get(k).push(t); }
  return m;
}

// ------------------------------------------------------------------ графики (SVG)
function lineChart(points, { h = 220, zero = true } = {}) {
  if (points.length < 2) return `<div class="empty">Мало данных для графика</div>`;
  const W = 540, H = h, L = 54, R = 10, T = 12, B = 24;
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let y0 = Math.min(...ys, zero ? 0 : Infinity), y1 = Math.max(...ys, zero ? 0 : -Infinity);
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const X = x => L + (x1 === x0 ? 0 : (x - x0) / (x1 - x0)) * (W - L - R), Y = y => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
  const ticks = 4, gl = [];
  for (let i = 0; i <= ticks; i++) { const v = y0 + (y1 - y0) * i / ticks;
    gl.push(`<line class="grid-l" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${money(v, false)}</text>`); }
  const d = points.map((p, i) => `${i ? "L" : "M"}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join("");
  const last = ys[ys.length - 1], col = last >= 0 ? "var(--pos)" : "var(--neg)";
  const area = `${d}L${X(x1)},${Y(Math.max(y0, Math.min(0, y1)))}L${X(x0)},${Y(Math.max(y0, Math.min(0, y1)))}Z`;
  const lbl = [x0, (x0 + x1) / 2, x1].map((x, i) => `<text x="${X(x)}" y="${H - 6}" text-anchor="${["start", "middle", "end"][i]}">${fDate(x)}</text>`).join("");
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Кривая результата">${gl.join("")}
    <defs><linearGradient id="wash" x2="0" y2="1"><stop stop-color="${col}" stop-opacity=".04"/><stop offset="1" stop-color="${col}" stop-opacity=".36"/></linearGradient></defs><path d="${area}" fill="url(#wash)"/><path d="${d}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round"/>${lbl}</svg>`;
}

function barChart(items, { h = 200 } = {}) { // items: [label, value, title]
  if (!items.length) return `<div class="empty">Нет данных</div>`;
  const W = 540, H = h, L = 54, R = 6, T = 10, B = 22;
  const vals = items.map(i => i[1]);
  let y0 = Math.min(0, ...vals), y1 = Math.max(0, ...vals); if (y0 === y1) y1 = 1;
  const Y = y => T + (1 - (y - y0) / (y1 - y0)) * (H - T - B);
  const bw = (W - L - R) / items.length;
  const step = Math.ceil(items.length / 8);
  const bars = items.map((it, i) => { const y = Y(Math.max(0, it[1])), hgt = Math.max(1, Math.abs(Y(it[1]) - Y(0)));
    return `<rect x="${L + i * bw + bw * .12}" y="${y}" width="${Math.max(1, bw * .76)}" height="${hgt}" rx="2" fill="${it[1] >= 0 ? "var(--pos)" : "var(--neg)"}"><title>${esc(it[2] || it[0])}: ${money(it[1])}</title></rect>`
      + (i % step === 0 ? `<text x="${L + i * bw + bw / 2}" y="${H - 6}" text-anchor="middle">${esc(it[0])}</text>` : ""); }).join("");
  const gl = [y0, (y0 + y1) / 2, y1].map(v => `<line class="grid-l" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${money(v, false)}</text>`).join("");
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Результат по периодам">${gl}<line x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--muted)" stroke-width="1"/>${bars}</svg>`;
}

function hbars(rows) { // rows: {label, pnl, n, wr}
  if (!rows.length) return `<div class="empty">Нет данных</div>`;
  const mx = Math.max(...rows.map(r => Math.abs(r.pnl)), 1e-9);
  return rows.map(r => { const w = Math.abs(r.pnl) / mx * 50;
    const st = r.pnl >= 0 ? `left:50%;width:${w}%;background:var(--pos)` : `right:50%;width:${w}%;background:var(--neg)`;
    return `<div class="hbar"><span>${esc(r.label)}</span><div class="tr"><span class="mid"></span><i style="${st}"></i></div>
      <span class="n ${cls(r.pnl)}">${money(r.pnl)}</span><span class="c4 muted">${r.n} сд · ${pct(r.wr, 0)}</span></div>`; }).join("");
}

function kpis(s) {
  const k = (label, val, extra = "", c = "") => `<div class="kpi"><span>${label}</span><b class="${c}">${val}</b>${extra ? `<small>${extra}</small>` : ""}</div>`;
  return `<div class="grid kpis">
    ${k("Результат, USDT", money(s.pnl), `комиссии и фандинг ${money(-s.fees)}`, cls(s.pnl))}
    ${k("Сделок", s.n, `${s.wins} плюс · ${s.losses} минус`)}
    <div class="kpi rate"><span>Винрейт</span><b>${pct(s.wr)}</b><i aria-hidden="true" style="--win:${(s.wr || 0)*100}%"></i></div>
  </div><div class="details">
    ${k("Средняя прибыль / убыток", `${money(s.avgW, false)} / ${money(s.avgL, false)}`, `соотношение ${num(s.payoff)}`)}
    ${k("Профит-фактор", s.pf === Infinity ? "∞" : num(s.pf), "прибыль ÷ убыток")}
    ${k("Объём торгов, USDT", money(s.vol, false), "входы + выходы")}
    ${k("Средняя длительность", dur(Math.round(s.avgDur)))}
  </div>`;
}

// ------------------------------------------------------------------ вкладки
const TABS = {};
let TAB = store.get("tab", "stats");
if (location.hash) TAB = location.hash.slice(1);

function render() {
  document.querySelectorAll("#tabs button").forEach(b => b.classList.toggle("on", b.dataset.tab === TAB));
  const v = $("#view");
  if (!TABS[TAB]) TAB = "stats"; // убранные вкладки (Анализ, Риск-менеджмент) → Статистика
  const current = $("#tabs .on");
  if (current) {
    $("#page-title").textContent = current.textContent;
    const nav = $("#tabs");
    if (nav.scrollWidth > nav.clientWidth) nav.scrollLeft = current.offsetLeft - nav.offsetLeft - (nav.clientWidth - current.offsetWidth) / 2;
    document.querySelectorAll("#tabs button").forEach(b => b.setAttribute("aria-current", b === current ? "page" : "false"));
  }
  if (!ALL.length && !["setups", "psych", "thoughts"].includes(TAB)) {
    v.innerHTML = `<div class="card empty">${META.start_from ? `Журнал ведётся с ${fDay(META.start_from)}. После сброса закрытых сделок пока нет. Обновление каждые 10 минут.`
      : `Сделок пока нет. Запусти <b>journal\\sync.bat</b>, чтобы загрузить их с Bybit.`}</div>`; return; }
  v.innerHTML = (TABS[TAB] || TABS.stats)();
  (TABS[TAB + "_after"] || (() => {}))(); hydrate();
}

// ---- Статистика
let P = new URLSearchParams(location.search).get("p") || store.get("period", "month"), ANCHOR = Date.now();
function periodRange(p, a) {
  const d = new Date(a);
  if (p === "day") { const s = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return [s.getTime(), new Date(s.getFullYear(), s.getMonth(), s.getDate() + 1).getTime(),
    `${fDate(s.getTime())}, ${WD[wd(s.getTime())].toLowerCase()}`]; }
  if (p === "week") { const s = new Date(d.getFullYear(), d.getMonth(), d.getDate() - wd(a)); const e = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 7);
    return [s.getTime(), e.getTime(), `${fDate(s.getTime())} – ${fDate(e.getTime() - 1)}`]; }
  if (p === "month") { const s = new Date(d.getFullYear(), d.getMonth(), 1); return [s.getTime(), new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime(),
    `${MONTHS[d.getMonth()]} ${d.getFullYear()}`]; }
  return [-Infinity, Infinity, "всё время"];
}
function shift(p, a, k) {
  const d = new Date(a);
  if (p === "day") d.setDate(d.getDate() + k); else if (p === "week") d.setDate(d.getDate() + 7 * k); else if (p === "month") d.setMonth(d.getMonth() + k);
  return d.getTime();
}
function monthPicker() { // список месяцев: от первой сделки (или старта журнала) до текущего, с итогом месяца
  const now = new Date(), cur = new Date(ANCHOR), ts = trades();
  const first = new Date(Math.min(ts.length ? ts[0].close : Date.now(), META.start_from ? new Date(META.start_from.slice(0, 10) + "T00:00").getTime() : Date.now()));
  const byM = groupBy(ts, t => { const d = new Date(t.close); return d.getFullYear() * 12 + d.getMonth(); });
  const opts = [];
  for (let k = now.getFullYear() * 12 + now.getMonth(); k >= first.getFullYear() * 12 + first.getMonth(); k--) {
    const v = byM.get(k) || [], p = v.reduce((a, t) => a + t.pnl, 0);
    opts.push(`<option value="${k}" ${k === cur.getFullYear() * 12 + cur.getMonth() ? "selected" : ""}>${MONTHS[k % 12]} ${Math.floor(k / 12)}${v.length ? ` · ${money(p)} · ${v.length} сд` : ""}</option>`);
  }
  return `<select class="inp month-pick" id="mpick" aria-label="Выбрать месяц">${opts.join("")}</select>`;
}
TABS.stats = () => {
  const [s, e, label] = periodRange(P, ANCHOR);
  const ts = trades().filter(t => t.close >= s && t.close < e);
  const st = stats(ts);
  let eq = 0; const pts = ts.map(t => [t.close, eq += t.pnl]);
  if (pts.length) pts.unshift([ts[0].open, 0]);
  let bars;
  if (P === "day") bars = ts.map(t => [fTime(t.close), t.pnl, `${t.sym} ${t.side}`]);
  else if (P === "all") bars = null; // «по месяцам» не показываем — месяц выбирается списком
  else { const m = groupBy(ts, t => dayKey(t.close)); bars = [...m].map(([k, v]) => [k.slice(8) + "." + k.slice(5, 7), v.reduce((a, t) => a + t.pnl, 0), k]); }
  const side = ["long", "short"].map(sd => { const x = stats(ts.filter(t => t.side === sd));
    return `<tr><td><span class="tag ${sd}">${sd === "long" ? "Лонг" : "Шорт"}</span></td><td class="n">${x.n}</td><td class="n">${pct(x.wr)}</td><td class="n ${cls(x.pnl)}">${money(x.pnl)}</td><td class="n ${cls(x.exp)}">${money(x.exp)}</td></tr>`; }).join("");
  const top = (arr, title) => `<h3>${title}</h3>` + (arr.length ? `<table><tbody>${arr.map(t => `<tr><td>${esc(t.sym)}</td><td><span class="tag ${t.side}">${t.side === "long" ? "Л" : "Ш"}</span></td><td class="muted">${fDT(t.close)}</td><td class="n ${cls(t.pnl)}">${money(t.pnl)}</td></tr>`).join("")}</tbody></table>` : `<div class="empty">—</div>`);
  const sorted = ts.slice().sort((a, b) => b.pnl - a.pnl);
  return `<div class="bar"><div class="seg" id="per">${[["day", "День"], ["week", "Неделя"], ["month", "Месяц"], ["all", "Всё время"]].map(([k, l]) => `<button data-p="${k}" class="${P === k ? "on" : ""}">${l}</button>`).join("")}</div>
    ${P !== "all" ? `<button class="nav-btn" data-sh="-1" aria-label="Назад">‹</button>${P === "month" ? monthPicker() : `<span class="period-label">${label}</span>`}<button class="nav-btn" data-sh="1" aria-label="Вперёд">›</button><button class="nav-btn" data-sh="0">Сегодня</button>` : `<span class="period-label">${label}</span>`}</div>
    ${kpis(st)}
    ${bars ? `<div class="grid cols2"><div class="card"><h3>Кривая результата, USDT</h3>${lineChart(pts)}</div>
    <div class="card"><h3>${P === "day" ? "По сделкам" : "По дням"}</h3>${barChart(bars)}</div></div>` : `<div class="card"><h3>Кривая результата, USDT</h3>${lineChart(pts)}</div>`}
    <div class="grid cols3"><div class="card"><h3>Лонг и шорт</h3><table><thead><tr><th></th><th class="n">Сделок</th><th class="n">Винрейт</th><th class="n">USDT</th><th class="n">На сделку</th></tr></thead><tbody>${side}</tbody></table></div>
    <div class="card">${top(sorted.slice(0, 5).filter(t => t.pnl > 0), "Лучшие сделки")}</div><div class="card">${top(sorted.slice(-5).reverse().filter(t => t.pnl < 0), "Худшие сделки")}</div></div>`;
};
TABS.stats_after = () => {
  $("#per").onclick = e => { const b = e.target.closest("button"); if (!b) return; P = b.dataset.p; store.set("period", P); render(); };
  document.querySelectorAll("[data-sh]").forEach(b => b.onclick = () => { const k = +b.dataset.sh; ANCHOR = k ? shift(P, ANCHOR, k) : Date.now(); render(); });
  const mp = $("#mpick"); if (mp) mp.onchange = () => { const k = +mp.value; ANCHOR = new Date(Math.floor(k / 12), k % 12, 15).getTime(); render(); };
};

// ---- Журнал
// ---- окно сделки: свечной график (chart.js) + детали + ордера
let JLIST = [], TM = null; // TM: {id, tf, chart}
const CANDLE_ICON = `<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 2v3M4 11v3M12 1v4M12 10v5" stroke="currentColor" stroke-width="1.4"/><rect x="2.3" y="5" width="3.4" height="6" rx=".6" fill="currentColor"/><rect x="10.3" y="5" width="3.4" height="5" rx=".6" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>`;
const TF_NAME = { 1: "1m", 5: "5m", 15: "15m", 60: "1h", 240: "4h" };
function loadCandles(id) {
  if (window.CANDLES?.[id] && loadCandles.versions?.[id] === META.synced_at) return Promise.resolve(window.CANDLES[id]);
  return new Promise(res => { const s = document.createElement("script"); s.src = `data/candles/${id}.js?v=${META.synced_at || 0}`;
    s.onload = () => { (loadCandles.versions ??= {})[id] = META.synced_at; s.remove(); res(window.CANDLES?.[id] || null); }; s.onerror = () => { s.remove(); res(window.CANDLES?.[id] || null); }; document.head.appendChild(s); });
}
function pickTf(t, have) {
  const d = t.dur, want = d < 1800 ? 1 : d < 4 * 3600 ? 5 : d < 86400 ? 15 : d < 4 * 86400 ? 60 : 240;
  const tfs = Object.keys(have).map(Number).sort((a, b) => a - b);
  return tfs.find(x => x >= want) || tfs[tfs.length - 1];
}
function tradePanel(t) {
  const k = (l, v, c = "") => `<div><span>${l}</span><b class="${c}">${v}</b></div>`;
  const fills = (t.fl || []).map(f => ({ t: f[0], kind: f[1] > 0 ? "Покупка" : "Продажа", cls: f[1] > 0 ? "pos" : "neg", qty: f[3], px: f[2], sum: f[2] * f[3], fee: f[4] }))
    .concat((t.fund || []).map(f => ({ t: f[0], kind: "Фандинг", cls: "muted", fee: f[1] }))).sort((a, b) => a.t - b.t);
  return `<div class="tm-kpis">${k("Прибыль, USDT", money(t.pnl), cls(t.pnl))}${k("% депо", pct(t.retPct, 2), cls(t.retPct))}${k("Ход цены", t.move == null ? "—" : `${num(t.move)}%`, cls(t.move))}
    ${k("Вход → выход", `${price(t.entry)} → ${price(t.exit)}`)}${k("Объём (макс.)", `${num(t.value)} $`)}${k("Плечо", t.lev ? t.lev + "×" : "—")}
    ${k("Комиссии", money(-t.fees))}${k("Фандинг", money(-t.funding))}${k("В сделке", dur(t.dur))}
    ${k("Открыта", fDT(t.open))}${k("Закрыта", fDT(t.close))}${k("Входов / выходов", `${t.legsIn} / ${t.legsOut}`)}</div>
    <div class="tm-setup"><span class="muted">Сетап</span> ${setupSelect(t)}</div>
    <div class="tm-notes"><label>Описание<textarea data-memo="entry" placeholder="Что происходило в сделке?"></textarea></label>
    <label>Вывод<textarea data-memo="lesson" placeholder="Что стоит запомнить?"></textarea></label>
    <small>Заметки и рисунки хранятся в этом браузере</small></div>
    <h3>Ордера <span class="muted">${fills.length}</span></h3>
    <div class="tbl-wrap"><table class="tm-fills"><thead><tr><th>Сторона</th><th>Время</th><th class="n">Кол-во</th><th class="n">Цена</th><th class="n">Сумма, $</th><th class="n">Комиссия</th></tr></thead><tbody>
    ${fills.map(f => `<tr><td class="${f.cls}">● ${f.kind}</td><td>${fTime(f.t)}:${pad(new Date(f.t).getSeconds())}</td><td class="n">${f.qty == null ? "" : num(f.qty, f.qty < 10 ? 3 : 1)}</td>
      <td class="n">${f.px == null ? "" : price(f.px)}</td><td class="n">${f.sum == null ? "" : num(f.sum)}</td><td class="n">${money(-f.fee)}</td></tr>`).join("")}</tbody></table></div>`;
}
async function openTrade(id, tf) {
  const t = ALL.find(x => x.id === id); if (!t) return;
  let box = $("#tmodal");
  if (!box) { box = document.createElement("div"); box.id = "tmodal"; box.className = "tmodal"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); document.body.appendChild(box);
    box.addEventListener("click", e => { if (e.target === box) closeTrade(); }); document.body.classList.add("noscroll"); }
  if (TM && TM.chart) TM.chart.destroy();
  const list = JLIST.length ? JLIST : ALL, pos = list.findIndex(x => x.id === id);
  box.innerHTML = `<div class="tm-box"><div class="tm-head"><b><span class="tag ${t.side}">${t.side === "long" ? "LONG" : "SHORT"}</span> ${esc(t.sym)}</b>
    <div class="seg" id="tm-tf"></div><div class="tm-actions">
    <button data-act="volume" aria-pressed="true">Объём</button><button data-act="orders" aria-pressed="true">Вход / выход</button>
    <button data-act="out" title="Отдалить">−</button><button data-act="in" title="Приблизить">+</button><button data-act="reset" title="Исходный масштаб">⟲</button>
    </div><span class="grow"></span>
    <button class="nav-btn" id="tm-prev" ${pos > 0 ? "" : "disabled"} aria-label="Предыдущая сделка">‹</button><span class="muted">${pos + 1} из ${list.length}</span>
    <button class="nav-btn" id="tm-next" ${pos >= 0 && pos < list.length - 1 ? "" : "disabled"} aria-label="Следующая сделка">›</button>
    <button class="nav-btn" id="tm-wide" title="Показать или скрыть детали" aria-label="Детали сделки" aria-pressed="true">◫</button>
    <button class="nav-btn" id="tm-close" aria-label="Закрыть">✕</button></div>
    <div class="tm-body"><div class="tm-stage"><div id="tm-tools" role="toolbar" aria-label="Рисование"></div><div class="tm-chart" id="tm-chart"><div class="empty">Загружаю свечи…</div></div></div><aside class="tm-side">${tradePanel(t)}</aside></div>
    <div class="tm-hint muted">Рисование — две точки или протяжка · Колесо — масштаб · Двойной щелчок — сброс вида · Ctrl+Z — отменить · ← → — сделки · Esc — отменить инструмент или закрыть</div></div>`;
  TM = { id, tf: null, chart: null };
  box.classList.remove("wide");
  $("#tm-wide").onclick = e => e.currentTarget.setAttribute("aria-pressed", String(!box.classList.toggle("wide")));
  for (const input of box.querySelectorAll("[data-memo]")) {
    const key = "memo_" + id + "_" + input.dataset.memo;
    input.value = store.get(key, "");
    input.oninput = () => store.set(key, input.value);
  }
  for(const btn of box.querySelectorAll("[data-act]")) btn.onclick = () => {
    if(!TM.chart) return;
    TM.chart.action(btn.dataset.act);
    if(btn.hasAttribute("aria-pressed")) btn.setAttribute("aria-pressed",String(btn.getAttribute("aria-pressed") !== "true"));
  };
  $("#tm-close").onclick = closeTrade;
  $("#tm-prev").onclick = () => pos > 0 && openTrade(list[pos - 1].id);
  $("#tm-next").onclick = () => pos < list.length - 1 && openTrade(list[pos + 1].id);
  box.querySelectorAll("select[data-tag]").forEach(sel => sel.onchange = async () => {
    if (sel.value === "__new") { closeTrade(); TAB = "setups"; store.set("tab", TAB); history.replaceState(null, "", "#setups"); startEdit("setups"); return; }
    if (sel.value) DB.data.tags[t.id] = sel.value; else delete DB.data.tags[t.id];
    sel.classList.toggle("on", !!sel.value); await dbSave("tags"); });
  const cd = await loadCandles(id);
  if (!TM || TM.id !== id) return;
  if (!cd || !Object.keys(cd).length) { $("#tm-chart").innerHTML = `<div class="empty">Свечей для этой сделки ещё нет. Попробуйте открыть график после следующей синхронизации.</div>`; return; }
  const show = k => { TM.tf = k; if (TM.chart) TM.chart.destroy();
    $("#tm-tf").innerHTML = Object.keys(cd).map(Number).sort((a, b) => a - b).map(x => `<button data-tf="${x}" class="${x === k ? "on" : ""}">${TF_NAME[x] || x + "m"}</button>`).join("");
    $("#tm-tf").onclick = e => { const b = e.target.closest("button"); if (b) { store.set("tm_tf", null); show(+b.dataset.tf); } };
    for(const btn of box.querySelectorAll("[data-act][aria-pressed]")) btn.setAttribute("aria-pressed","true");
    TM.chart = new TradeChart($("#tm-chart"), { bars: cd[k], tf: k, trade: t }); };
  show(tf && cd[tf] ? tf : pickTf(t, cd));
}
function closeTrade() { if (TM && TM.chart) TM.chart.destroy(); TM = null; const b = $("#tmodal"); if (b) b.remove(); document.body.classList.remove("noscroll"); if (TAB === "journal") render(); }
document.addEventListener("keydown", e => {
  if (!TM || (e.target.closest && e.target.closest("input,textarea,select"))) return;
  if (e.key === "Escape" && TM.chart && TM.chart.tool !== "pan") TM.chart.action("pan");
  else if ((e.ctrlKey || e.metaKey) && ["KeyZ","KeyY"].includes(e.code)) {
    e.preventDefault(); TM.chart?.action(e.shiftKey || e.code === "KeyY" ? "redo" : "undo");
  }
  else if (e.key === "Escape") closeTrade();
  else if (e.key === "ArrowLeft") $("#tm-prev")?.click();
  else if (e.key === "ArrowRight") $("#tm-next")?.click();
});

const JF = { q: "", side: "", res: "", setup: "", from: "", to: "", sort: "close", dir: -1, page: 0, open: null };
TABS.journal = () => {
  let ts = trades().filter(t => (!JF.q || t.sym.toLowerCase().includes(JF.q.toLowerCase())) && (!JF.side || t.side === JF.side)
    && (!JF.res || (JF.res === "win" ? t.pnl > 0 : t.pnl < 0)) && (!JF.setup || (JF.setup === "none" ? !setupOf(t) : setupOf(t) === JF.setup)) && (!JF.from || dayKey(t.close) >= JF.from) && (!JF.to || dayKey(t.close) <= JF.to));
  const s = stats(ts);
  ts = ts.slice().sort((a, b) => ((a[JF.sort] ?? 0) > (b[JF.sort] ?? 0) ? 1 : -1) * JF.dir);
  JLIST = ts;
  const per = 50, pages = Math.max(1, Math.ceil(ts.length / per)); JF.page = Math.min(JF.page, pages - 1);
  const rows = ts.slice(JF.page * per, (JF.page + 1) * per).map(t => {
    const main = `<tr data-id="${t.id}" style="cursor:pointer"><td><button class="chart-btn" data-detail aria-label="Подробности сделки" aria-expanded="${JF.open===t.id}">${JF.open===t.id?"▾":"▸"}</button>${fDT(t.close)}</td><td><button class="chart-btn" data-chart="${t.id}" title="Открыть график сделки" aria-label="График ${esc(t.sym)}">${CANDLE_ICON}</button><b>${esc(t.sym.replace("USDT", ""))}</b></td><td class="su">${setupSelect(t)}</td>
      <td><span class="tag ${t.side}">${t.side === "long" ? "Лонг" : "Шорт"}</span></td><td class="n">${price(t.entry)}</td><td class="n">${price(t.exit)}</td>
      <td class="n">${num(t.value, 0)}</td><td class="n">${dur(t.dur)}</td><td class="n ${cls(t.move)}">${t.move == null ? "—" : num(t.move) + "%"}</td>
      <td class="n ${cls(t.pnl)}"><b>${money(t.pnl)}</b></td><td class="n ${cls(t.retPct)}">${pct(t.retPct, 2)}</td></tr>`;
    const det = JF.open === t.id ? `<tr class="detail"><td colspan="11"><div class="dl">
      <div><span class="muted">Открыта</span><br>${fDT(t.open)}</div><div><span class="muted">Закрыта</span><br>${fDT(t.close)}</div>
      <div><span class="muted">Объём (макс.)</span><br>${num(t.qty, 4)} · ${num(t.value)} USDT</div><div><span class="muted">Плечо</span><br>${t.lev ? t.lev + "×" : "—"}</div>
      <div><span class="muted">Входов / выходов</span><br>${t.legsIn} / ${t.legsOut}</div><div><span class="muted">Комиссии / фандинг</span><br>${money(-t.fees)} / ${money(-t.funding)}</div>
      <div><span class="muted">Мейкер-исполнений</span><br>${pct(t.maker, 0)}</div><div><span class="muted">Баланс до → после</span><br>${num(t.balBefore)} → ${num(t.balAfter)}</div>
      </div></td></tr>` : "";
    return main + det; }).join("");
  const th = (k, l, n) => `<th class="${n ? "n" : ""}" data-s="${k}">${l}${JF.sort === k ? (JF.dir > 0 ? " ▲" : " ▼") : ""}</th>`;
  return `<div class="filters"><input id="jq" placeholder="Монета" value="${esc(JF.q)}" aria-label="Поиск по монете">
    <select id="js" aria-label="Сторона"><option value="">Лонг и шорт</option><option value="long" ${JF.side === "long" ? "selected" : ""}>Лонг</option><option value="short" ${JF.side === "short" ? "selected" : ""}>Шорт</option></select>
    <select id="jr" aria-label="Результат"><option value="">Любой результат</option><option value="win" ${JF.res === "win" ? "selected" : ""}>Плюс</option><option value="loss" ${JF.res === "loss" ? "selected" : ""}>Минус</option></select>
    <select id="jsu" aria-label="Сетап"><option value="">Любой сетап</option><option value="none" ${JF.setup === "none" ? "selected" : ""}>Без сетапа</option>${DB.data.setups.map(x => `<option value="${x.id}" ${JF.setup === x.id ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select>
    <input type="date" id="jf" value="${JF.from}" aria-label="С даты"><input type="date" id="jt" value="${JF.to}" aria-label="По дату"></div>
    <div class="bar"><span>${s.n} сделок · <b class="${cls(s.pnl)}">${money(s.pnl)} USDT</b> · винрейт ${pct(s.wr)}</span></div>
    <div class="card tbl-wrap"><table><thead><tr>${th("close", "Закрыта")}${th("sym", "Монета")}<th>Сетап</th>${th("side", "Сторона")}${th("entry", "Вход", 1)}${th("exit", "Выход", 1)}
    ${th("value", "Объём", 1)}${th("dur", "Время", 1)}${th("move", "Ход цены", 1)}${th("pnl", "PnL", 1)}${th("retPct", "% депо", 1)}</tr></thead><tbody>${rows || `<tr><td colspan="11" class="empty">Нет сделок</td></tr>`}</tbody></table>
    <div class="pager"><button class="nav-btn" id="pp" ${JF.page ? "" : "disabled"}>‹</button><span>${JF.page + 1} / ${pages}</span><button class="nav-btn" id="pn" ${JF.page < pages - 1 ? "" : "disabled"}>›</button></div></div>`;
};
TABS.journal_after = () => {
  const re = () => { JF.page = 0; render(); };
  $("#jq").oninput = e => { JF.q = e.target.value; JF.page = 0; const pos = e.target.selectionStart; render(); const i = $("#jq"); i.focus(); i.setSelectionRange(pos, pos); };
  $("#js").onchange = e => { JF.side = e.target.value; re(); }; $("#jr").onchange = e => { JF.res = e.target.value; re(); };
  $("#jf").onchange = e => { JF.from = e.target.value; re(); }; $("#jt").onchange = e => { JF.to = e.target.value; re(); };
  document.querySelectorAll("th[data-s]").forEach(h => h.onclick = () => { const k = h.dataset.s; JF.dir = JF.sort === k ? -JF.dir : -1; JF.sort = k; render(); });
  $("#jsu").onchange = e => { JF.setup = e.target.value; re(); };
  document.querySelectorAll("select[data-tag]").forEach(sel => {
    sel.onclick = e => e.stopPropagation();
    sel.onchange = async () => {
      if (sel.value === "__new") { if (EDIT && !confirm("Есть несохранённая запись. Продолжить?")) { render(); return; }
        TAB = "setups"; store.set("tab", TAB); history.replaceState(null, "", "#setups"); startEdit("setups"); return; }
      if (sel.value) DB.data.tags[sel.dataset.tag] = sel.value; else delete DB.data.tags[sel.dataset.tag];
      sel.classList.toggle("on", !!sel.value); await dbSave("tags");
      if (JF.setup) render();
    };
  });
  document.querySelectorAll("[data-chart]").forEach(b => b.onclick = e => { e.stopPropagation(); openTrade(b.dataset.chart); });
  document.querySelectorAll("tr[data-id]").forEach(r => r.onclick = e => { if (e.target.closest("select")) return; if (!e.target.closest("[data-detail]")) return openTrade(r.dataset.id); JF.open = JF.open === r.dataset.id ? null : r.dataset.id; render(); });
  $("#pp").onclick = () => { JF.page--; render(); }; $("#pn").onclick = () => { JF.page++; render(); };
};

// ---- Календарь
let CAL = (() => { const d = new Date(); return [d.getFullYear(), d.getMonth()]; })();
TABS.calendar = () => {
  const [y, m] = CAL, first = new Date(y, m, 1), start = new Date(y, m, 1 - wd(first.getTime()));
  const byDay = groupBy(trades(), t => dayKey(t.close));
  const mts = trades().filter(t => { const d = new Date(t.close); return d.getFullYear() === y && d.getMonth() === m; });
  const ms = stats(mts);
  const dayVals = [...byDay.values()].map(v => Math.abs(v.reduce((a, t) => a + t.pnl, 0)));
  const mx = Math.max(1e-9, ...dayVals.length ? dayVals : [1]);
  let cells = WD.map(w => `<div class="h">${w}</div>`).join("") + `<div class="h wkh">Неделя</div>`;
  const today = dayKey(Date.now());
  let greenD = 0, redD = 0;
  for (let w = 0; w < 6; w++) {
    let wsum = 0, wn = 0;
    for (let i = 0; i < 7; i++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + w * 7 + i), k = dayKey(d.getTime());
      const ts = byDay.get(k) || [], p = ts.reduce((a, t) => a + t.pnl, 0), inM = d.getMonth() === m;
      if (inM) { wsum += p; wn += ts.length; if (ts.length) p >= 0 ? greenD++ : redD++; }
      const a = ts.length ? .1 + .45 * Math.min(1, Math.abs(p) / mx) : 0;
      const bg = ts.length ? `background:${p >= 0 ? `rgba(52,211,153,${a})` : `rgba(248,113,113,${a})`}` : "";
      cells += inM ? `<div class="d ${k === today ? "today" : ""}" style="${bg}"><span class="dn">${d.getDate()}</span>${ts.length ? `<b class="${cls(p)}">${money(p)}</b><small>${ts.length} сд</small>` : ""}</div>`
        : `<div class="d out" aria-hidden="true"></div>`;
    }
    cells += `<div class="d wk"><span class="dn">итог</span>${wn ? `<b class="${cls(wsum)}">${money(wsum)}</b><small>${wn} сд</small>` : ""}</div>`;
    if (new Date(start.getFullYear(), start.getMonth(), start.getDate() + (w + 1) * 7).getMonth() !== m && w >= 3) break;
  }
  return `<div class="bar"><button class="nav-btn" id="cp" aria-label="Предыдущий месяц">‹</button><span class="period-label">${MONTHS[m]} ${y}</span><button class="nav-btn" id="cn" aria-label="Следующий месяц">›</button>
    <span class="grow"></span><span>Итог: <b class="${cls(ms.pnl)}">${money(ms.pnl)} USDT</b> · ${ms.n} сд · дней в плюсе ${greenD}, в минусе ${redD}</span></div>
    <div class="cal">${cells}</div>`;
};
TABS.calendar_after = () => {
  $("#cp").onclick = () => { CAL = CAL[1] ? [CAL[0], CAL[1] - 1] : [CAL[0] - 1, 11]; render(); };
  $("#cn").onclick = () => { CAL = CAL[1] < 11 ? [CAL[0], CAL[1] + 1] : [CAL[0] + 1, 0]; render(); };
};

// ---- Монеты и время
let BP = store.get("bp", "90"), BMIN = store.get("bmin", 3);
function scope() { const ts = trades(); if (BP === "all") return ts; const s = Date.now() - +BP * 86400000; return ts.filter(t => t.close >= s); }
const rowsOf = (m, order) => [...m].map(([k, v]) => { const s = stats(v); return { label: k, pnl: s.pnl, n: s.n, wr: s.wr }; })
  .sort(order || ((a, b) => b.pnl - a.pnl));
const HOLD = [[60, "до 1 мин"], [300, "1–5 мин"], [900, "5–15 мин"], [3600, "15–60 мин"], [14400, "1–4 ч"], [Infinity, "больше 4 ч"]];
const COINS_MIN = 5, COINS_MAX = 20, COPEN = { best: false, worst: false }; // списки монет: 5 строк, по кнопке — до 20
const coinList = (k, rows) => hbars(rows.slice(0, COPEN[k] ? COINS_MAX : COINS_MIN)) + (rows.length > COINS_MIN
  ? `<button class="btn sm" data-copen="${k}" aria-expanded="${COPEN[k]}" style="margin-top:10px">${COPEN[k] ? "Свернуть ▲" : `Показать ещё ${Math.min(rows.length, COINS_MAX) - COINS_MIN} ▼`}</button>` : "");
TABS.breakdown = () => {
  const ts = scope();
  const coins = rowsOf(groupBy(ts, t => t.sym.replace("USDT", ""))).filter(r => r.n >= BMIN);
  const hours = rowsOf(groupBy(ts, t => new Date(t.open).getHours()), (a, b) => a.label - b.label).map(r => ({ ...r, label: `${pad(r.label)}:00` }));
  const days = rowsOf(groupBy(ts, t => wd(t.open)), (a, b) => a.label - b.label).map(r => ({ ...r, label: WD[r.label] }));
  const hold = rowsOf(groupBy(ts, t => HOLD.findIndex(h => t.dur < h[0])), (a, b) => a.label - b.label).map(r => ({ ...r, label: HOLD[r.label][1] }));
  const perDay = groupBy(ts, t => dayKey(t.close));
  const bucket = n => n <= 5 ? "1–5" : n <= 10 ? "6–10" : n <= 20 ? "11–20" : n <= 40 ? "21–40" : "больше 40";
  const dm = new Map();
  for (const [, v] of perDay) { const k = bucket(v.length); if (!dm.has(k)) dm.set(k, { pnl: 0, days: 0, n: 0, w: 0 }); const o = dm.get(k); o.pnl += v.reduce((a, t) => a + t.pnl, 0); o.days++; o.n += v.length; o.w += v.filter(t => t.pnl > 0).length; }
  const dRows = ["1–5", "6–10", "11–20", "21–40", "больше 40"].filter(k => dm.has(k)).map(k => { const o = dm.get(k); return { label: `${k} сд/день`, pnl: o.pnl / o.days, n: o.days, wr: o.w / o.n }; });
  return `<div class="bar"><div class="seg" id="bp">${[["30", "30 дней"], ["90", "90 дней"], ["all", "Всё время"]].map(([k, l]) => `<button data-v="${k}" class="${BP === k ? "on" : ""}">${l}</button>`).join("")}</div>
    <label class="muted">Монеты от <select class="inp" id="bmin">${[1, 3, 5, 10, 20].map(v => `<option ${v === BMIN ? "selected" : ""}>${v}</option>`).join("")}</select> сделок</label></div>
    <div class="grid cols2"><div class="card"><h3>Лучшие монеты</h3>${coinList("best", coins.filter(r => r.pnl > 0))}</div><div class="card"><h3>Худшие монеты</h3>${coinList("worst", coins.filter(r => r.pnl < 0).reverse())}</div>
    <div class="card"><h3>Час входа</h3>${hbars(hours)}</div><div class="card"><h3>День недели</h3>${hbars(days)}<h3 style="margin-top:16px">Сколько держал сделку</h3>${hbars(hold)}</div>
    <div class="card"><h3>Сколько сделок за день → средний итог дня</h3>${hbars(dRows).replace(/сд ·/g, "дн ·")}</div>
    <div class="card"><h3>Лонг и шорт</h3>${hbars(rowsOf(groupBy(ts, t => t.side === "long" ? "Лонг" : "Шорт")))}</div></div>`;
};
TABS.breakdown_after = () => {
  document.querySelectorAll("[data-copen]").forEach(b => b.onclick = () => { COPEN[b.dataset.copen] = !COPEN[b.dataset.copen]; render(); });
  $("#bp").onclick = e => { const b = e.target.closest("button"); if (!b) return; BP = b.dataset.v; store.set("bp", BP); render(); };
  $("#bmin").onchange = e => { BMIN = +e.target.value; store.set("bmin", BMIN); render(); };
};

// мини-разметка: пустая строка — абзац, «- » — пункт списка (пустые пункты не показываются), **жирный**
const md = s => esc(s).split(/\n\s*\n+/).map(p => {
  const inl = x => x.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>"), out = []; let tx = [], ul = [];
  const ft = () => { if (tx.length) out.push(`<p>${tx.map(inl).join("<br>")}</p>`); tx = []; };
  const fu = () => { if (ul.length) out.push(`<ul>${ul.map(l => `<li>${inl(l)}</li>`).join("")}</ul>`); ul = []; };
  for (const l of p.split("\n")) { if (/^\s*-(\s|$)/.test(l)) { ft(); const v = l.replace(/^\s*-\s?/, ""); if (v.trim()) ul.push(v); } else { fu(); tx.push(l); } }
  ft(); fu(); return out.join(""); }).join("");
const fDay = k => k ? k.slice(0, 10).split("-").reverse().join(".") + (k.length > 10 ? " " + k.slice(11, 16) : "") : "";
// ---- Сетапы (свои, с фото)
const SIDE = { long: ["Лонг", "long"], short: ["Шорт", "short"], both: ["Лонг и шорт", ""] };
function setupStats(st) {
  if (!st.n) return `<div class="sstats muted">Сделок по этому сетапу пока нет. Отмечай их во вкладке «Журнал» — выбери сетап рядом с монетой.</div>`;
  const k = (l, v, c = "") => `<div><span>${l}</span><b class="${c}">${v}</b></div>`;
  return `<div class="sstats">${k("Сделок", `${st.n} <small>${st.wins}+ / ${st.losses}−</small>`)}${k("Винрейт", pct(st.wr))}${k("Итог, USDT", money(st.pnl), cls(st.pnl))}
    ${k("Ср. прибыль / убыток", `${money(st.avgW, false)} / ${money(st.avgL, false)}`)}${k("Профит-фактор", st.pf === Infinity ? "∞" : num(st.pf))}
    ${k("Комиссии", money(-st.fees))}${k("Ср. время", dur(Math.round(st.avgDur)))}</div>`;
}
const SS = store.get("ss", { sort: "pnl", dir: -1 }); // сортировка таблицы сравнения сетапов
TABS.setups = () => {
  const by = groupBy(trades(), t => setupOf(t) || "none");
  const S = id => stats(by.get(id) || []);
  const rows = [...DB.data.setups.map(s => ({ name: s.name, html: esc(s.name), st: S(s.id), ts: by.get(s.id) || [] })),
    { name: "", html: "<span class=\"muted\">Без сетапа</span>", st: S("none"), ts: by.get("none") || [] }].filter(r => r.st.n);
  for (const r of rows) { const s = r.st; r.v = { name: r.name.toLowerCase(), n: s.n, wr: s.wr, pnl: s.pnl, ret: r.ts.reduce((a, t) => a + (t.retPct || 0), 0),
    exp: s.exp, avgW: s.avgW, avgL: s.avgL, pf: s.pf, fees: s.fees }; }
  const val = (r, k) => r.v[k] == null ? -Infinity : r.v[k];
  rows.sort((a, b) => { const x = val(a, SS.sort), y = val(b, SS.sort); return (x > y ? 1 : x < y ? -1 : 0) * SS.dir; });
  const th = (k, l, n = 1) => `<th class="${n ? "n" : ""}" data-ss="${k}" title="Сортировать">${l}${SS.sort === k ? (SS.dir > 0 ? " ▲" : " ▼") : ""}</th>`;
  const table = rows.length ? `<div class="card tbl-wrap"><h3>Сравнение сетапов <span class="muted hint">нажми на заголовок столбца, чтобы отсортировать</span></h3><table><thead><tr>
    ${th("name", "Сетап", 0)}${th("n", "Сделок")}${th("wr", "Винрейт")}${th("pnl", "Итог, USDT")}${th("ret", "Итог, % депо")}${th("exp", "На сделку")}${th("avgW", "Ср. прибыль")}${th("avgL", "Ср. убыток")}${th("pf", "Профит-фактор")}${th("fees", "Комиссии")}</tr></thead><tbody>
    ${rows.map(({ html, st, v }) => `<tr><td>${html}</td><td class="n">${st.n}</td><td class="n">${pct(st.wr)}</td><td class="n ${cls(st.pnl)}"><b>${money(st.pnl)}</b></td><td class="n ${cls(v.ret)}">${pct(v.ret, 2)}</td>
      <td class="n ${cls(st.exp)}">${money(st.exp)}</td><td class="n pos">${money(st.avgW, false)}</td><td class="n neg">${money(st.avgL, false)}</td><td class="n">${st.pf === Infinity ? "∞" : num(st.pf)}</td><td class="n">${money(-st.fees)}</td></tr>`).join("")}</tbody></table></div>` : "";
  const ord = new Map(rows.map((r, i) => [r.name, i])); // карточки идут в том же порядке, что и таблица; без сделок — в конце
  const list = DB.data.setups.slice().sort((a, b) => (ord.get(a.name) ?? 1e9) - (ord.get(b.name) ?? 1e9)).map(s => EDIT && EDIT.item.id === s.id ? "" : `<div class="card"><div class="item-h"><h2>${esc(s.name)} <span class="tag ${SIDE[s.side || "both"][1]}">${SIDE[s.side || "both"][0]}</span></h2>
    <span class="acts"><button class="btn sm" data-ed-setups="${s.id}">Изменить</button><button class="btn sm" data-del-setups="${s.id}">Удалить</button></span></div>
    ${setupStats(S(s.id))}
    ${s.idea ? `<div class="note-body">${md(s.idea)}</div>` : ""}
    ${[["Вход", s.entry], ["Стоп", s.stop], ["Тейк", s.take]].some(x => x[1]) ? `<dl class="kv">${[["Вход", s.entry], ["Стоп", s.stop], ["Тейк", s.take]].filter(x => x[1]).map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : ""}
    ${s.notes ? `<div class="note-body muted">${md(s.notes)}</div>` : ""}${gallery(s.photos)}</div>`).join("");
  return `<div class="bar"><h2 class="grow" style="margin:0">Мои сетапы</h2><button class="btn pri" id="add-setup">+ Новый сетап</button></div>${noStore()}
    ${formHtml("setups")}${table}${list || (EDIT ? "" : `<div class="card empty">Сетапов пока нет. Нажми «+ Новый сетап»: название, когда входишь, где стоп и тейк, и скриншоты примеров.</div>`)}`;
};
TABS.setups_after = () => { $("#add-setup").onclick = () => startEdit("setups"); bindForm("setups"); itemActions("setups");
  document.querySelectorAll("th[data-ss]").forEach(h => h.onclick = () => { const k = h.dataset.ss;
    SS.dir = SS.sort === k ? -SS.dir : (k === "name" || k === "avgL" ? 1 : -1); SS.sort = k; store.set("ss", SS); render(); }); };

// ---- Психология: свои разделы (тильт, FOMO, …), у каждого заголовок и текст
let RED = null, TED = null; // RED: редактируемый раздел психологии {item, isNew}; TED: id редактируемой мысли
const fStamp = ms => { const d = new Date(ms); return `${fDate(ms)} ${fTime(ms)}, ${WD[wd(ms)].toLowerCase()}`; };
const PSY_Q = `**Как это проявляется у меня?** (мысли, ощущения в теле, что делаю руками)
-

**Что это запускает?** (ситуации, суммы, время дня, события)
-

**Чего мне это уже стоило?** (конкретные сделки и суммы)
-

**Моё правило** (если …, то …)
- Если …, то …

**Что делаю в моменте** (план на 1–2 минуты)
-

**Как пойму, что справляюсь**
- `;
const PSY_PRESETS = {
  "Тильт": ["Злость и желание отыграться после убытка или серии убытков.", "**Мой стоп на день** (сумма или число минусов подряд, после которых закрываю терминал)\n- "],
  "FOMO": ["Страх упустить движение: вход без сигнала, догоняю цену, вхожу посреди импульса.", "**Чем мой вход по сетапу отличается от входа из FOMO?**\n- "],
  "Страх входа": ["Вижу свой сетап, но не нажимаю; захожу меньшим объёмом; закрываю раньше плана.", "**Что самое плохое случится, если сделка по сетапу уйдёт в стоп?**\n- "],
  "Пересиживание убытка": ["Двигаю или убираю стоп, усредняю, жду «сейчас вернётся».", "**Где ставлю стоп и когда его можно двигать?**\n- "],
  "После прибыли": ["Эйфория и переторговка после хорошей сделки или дня.", "**Что делаю после того, как дневная цель взята?**\n- "],
  "Режим и состояние": ["Сон, еда, усталость, настроение — когда я торгую лучше и хуже.", "**В каком состоянии я не торгую совсем?**\n- "],
};
const psyNew = (title = "") => { const p = PSY_PRESETS[title]; return { id: uid(), t: Date.now(), title, text: p ? `${p[0]}\n\n${PSY_Q}\n\n${p[1]}` : "" }; };
TABS.psych = () => {
  const S = DB.data.psy || [], have = new Set(S.map(s => s.title.trim().toLowerCase()));
  const editor = RED ? `<div class="card editor" id="pe-form"><h3>${RED.isNew ? "Новый раздел" : "Изменить раздел"}</h3><div class="form">
      <label>Название раздела<input type="text" id="pe-title" value="${esc(RED.item.title)}" placeholder="Например: Работа с тильтом"></label>
      <label>Текст. Пустая строка — новый абзац, «- » в начале строки — пункт списка, **текст** — жирный.
      <textarea id="pe-text" rows="20">${esc(RED.item.text)}</textarea></label></div>
      <div class="bar" style="margin-top:12px"><button class="btn pri" id="pe-save">Сохранить</button><button class="btn" id="pe-cancel">Отмена</button><span class="grow"></span><button class="btn sm" id="pe-q" title="Добавить в конец текста вопросы, на которые стоит ответить">+ вопросы-подсказки</button></div></div>` : "";
  const pre = Object.keys(PSY_PRESETS).filter(k => !have.has(k.toLowerCase()));
  const presets = canEdit() && pre.length && !RED ? `<div class="card"><h3>${S.length ? "Добавить ещё раздел" : "С чего начать"}</h3>
    ${S.length ? "" : `<p class="muted">Раздел — это одна проблема, с которой ты работаешь. Нажми на готовый: в нём уже будут вопросы, на которые нужно ответить своими словами. Или создай свой через «+ Новый раздел».</p>`}
    <div class="chips">${pre.map(k => `<button class="btn sm" data-psy-pre="${esc(k)}">+ ${esc(k)}</button>`).join("")}</div></div>` : "";
  const toc = S.length > 1 ? `<div class="chips toc">${S.map(s => `<a class="btn sm" href="#psy-${s.id}" data-psy-go="${s.id}">${esc(s.title || "Без названия")}</a>`).join("")}</div>` : "";
  const cards = S.map((s, i) => RED && RED.item.id === s.id ? "" : `<div class="card" id="psy-${s.id}"><div class="item-h"><h2>${esc(s.title || "Без названия")}</h2>
    <span class="acts"><button class="btn sm" data-psy-mv="${i},-1" ${i ? "" : "disabled"} aria-label="Выше">↑</button><button class="btn sm" data-psy-mv="${i},1" ${i < S.length - 1 ? "" : "disabled"} aria-label="Ниже">↓</button>
    <button class="btn sm" data-psy-ed="${s.id}">Изменить</button><button class="btn sm" data-psy-del="${s.id}">Удалить</button></span></div>
    ${s.text.trim() ? `<div class="note-body psych">${md(s.text)}</div>` : `<div class="empty">Пусто. Нажми «Изменить».</div>`}</div>`).join("");
  return `<div class="bar"><h2 class="grow" style="margin:0">Психология</h2><button class="btn pri" id="psy-add">+ Новый раздел</button></div>${noStore()}
    ${editor}${toc}${cards}${presets}`;
};
TABS.psych_after = () => {
  const edit = item => { RED = item; render(); const f = $("#pe-form"); if (f) { f.scrollIntoView({ block: "start", behavior: "smooth" }); $(item.isNew && !item.item.title ? "#pe-title" : "#pe-text").focus({ preventScroll: true }); } };
  $("#psy-add").onclick = () => edit({ isNew: true, item: psyNew() });
  document.querySelectorAll("[data-psy-pre]").forEach(b => b.onclick = () => edit({ isNew: true, item: psyNew(b.dataset.psyPre) }));
  document.querySelectorAll("[data-psy-ed]").forEach(b => b.onclick = () => edit({ isNew: false, item: { ...DB.data.psy.find(x => x.id === b.dataset.psyEd) } }));
  document.querySelectorAll("[data-psy-go]").forEach(a => a.onclick = e => { e.preventDefault(); const c = $("#psy-" + a.dataset.psyGo); if (c) c.scrollIntoView({ behavior: "smooth" }); });
  document.querySelectorAll("[data-psy-mv]").forEach(b => b.onclick = async () => { const [i, d] = b.dataset.psyMv.split(",").map(Number), a = DB.data.psy;
    [a[i], a[i + d]] = [a[i + d], a[i]]; await dbSave("psy"); render(); });
  document.querySelectorAll("[data-psy-del]").forEach(b => b.onclick = async () => { const s = DB.data.psy.find(x => x.id === b.dataset.psyDel);
    if (!confirm(`Удалить раздел «${s.title || "Без названия"}»? Вернуть можно только из резервной копии.`)) return;
    DB.data.psy = DB.data.psy.filter(x => x !== s); await dbSave("psy"); render(); });
  if (!RED) return;
  const sync = () => { RED.item.title = $("#pe-title").value; RED.item.text = $("#pe-text").value; };
  $("#pe-title").oninput = $("#pe-text").oninput = sync;
  $("#pe-q").onclick = () => { const t = $("#pe-text"); t.value = (t.value.trim() ? t.value.replace(/\s+$/, "") + "\n\n" : "") + PSY_Q; sync(); t.focus(); };
  $("#pe-cancel").onclick = () => { RED = null; render(); };
  $("#pe-save").onclick = async () => { sync(); const it = RED.item; it.title = it.title.trim();
    if (!it.title) { alert("Напиши название раздела."); return; }
    const a = DB.data.psy, i = a.findIndex(x => x.id === it.id);
    if (i >= 0) { it.edited = Date.now(); a[i] = it; } else a.push(it);
    RED = null; await dbSave("psy"); render(); };
};

// ---- Мысли: с датой и временем добавления
TABS.thoughts = () => {
  const th = (DB.data.thoughts || []).slice().sort((a, b) => b.t - a.t);
  const item = x => TED === x.id
    ? `<div class="card editor thought"><div class="form"><label>Дата и время мысли<input type="datetime-local" id="th-edate" value="${dayKey(x.t)}T${fTime(x.t)}"></label>
      <textarea id="th-edit" rows="5">${esc(x.text)}</textarea></div>
      <div class="bar" style="margin-top:8px"><button class="btn pri sm" id="th-esave">Сохранить</button><button class="btn sm" id="th-ecancel">Отмена</button></div></div>`
    : `<div class="card thought"><div class="item-h"><span class="badge th-date">${fStamp(x.t)}</span>
      <span class="acts"><button class="btn sm" data-th-ed="${x.id}">Изменить</button><button class="btn sm" data-th-del="${x.id}">Удалить</button></span></div>
      <div class="note-body">${md(x.text)}</div>${x.edited ? `<div class="muted hint">изменено ${fStamp(x.edited)}</div>` : ""}</div>`;
  return `<div class="narrow">${noStore()}<div class="card own"><h3>Новая мысль</h3><div class="form"><textarea id="th-new" rows="4" placeholder="Что сейчас в голове? Дата и время сохранятся сами."></textarea></div>
      <div class="bar" style="margin-top:8px"><button class="btn pri" id="th-add">Добавить</button><span class="muted hint">Ctrl+Enter — добавить</span></div></div>
    ${th.length ? th.map(item).join("") : `<div class="card empty">Мыслей пока нет.</div>`}</div>`;
};
TABS.thoughts_after = () => {
  const add = async () => { const v = $("#th-new").value.trim(); if (!v) return;
    DB.data.thoughts = [{ id: uid(), t: Date.now(), text: v }, ...(DB.data.thoughts || [])]; await dbSave("thoughts"); render(); };
  $("#th-add").onclick = add;
  $("#th-new").onkeydown = e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); } };
  document.querySelectorAll("[data-th-ed]").forEach(b => b.onclick = () => { TED = b.dataset.thEd; render(); const i = $("#th-edit"); if (i) i.focus(); });
  document.querySelectorAll("[data-th-del]").forEach(b => b.onclick = async () => {
    if (!confirm("Удалить эту мысль? Вернуть можно только из резервной копии.")) return;
    DB.data.thoughts = DB.data.thoughts.filter(x => x.id !== b.dataset.thDel); await dbSave("thoughts"); render(); });
  if (TED) {
    $("#th-ecancel").onclick = () => { TED = null; render(); };
    $("#th-esave").onclick = async () => { const x = DB.data.thoughts.find(y => y.id === TED), v = $("#th-edit").value.trim();
      const dv = $("#th-edate").value, t = dv ? new Date(dv).getTime() : NaN; // datetime-local → местное время
      if (dv && !isFinite(t)) { alert("Не получилось прочитать дату."); return; }
      if (x && v) { if (x.text !== v) x.edited = Date.now(); x.text = v; if (isFinite(t)) x.t = t; await dbSave("thoughts"); } TED = null; render(); };
  }
};

// ------------------------------------------------------------------ запуск
const glass = $("#glass");
glass.value = store.get("glass", 55);
function applyGlass() {
  document.documentElement.style.setProperty("--opacity", 1 - glass.valueAsNumber / 100);
}
applyGlass();
glass.oninput = applyGlass;
glass.onchange = () => store.set("glass", glass.valueAsNumber);
const settings = $("#glass-settings");
document.addEventListener("click", e => { if (!settings.contains(e.target)) settings.open = false; });
settings.onkeydown = e => { if (e.key === "Escape") { settings.open = false; settings.querySelector("summary").focus(); } };

function applyTheme(t) { document.documentElement.dataset.theme = t; }
applyTheme(store.get("theme", "dark"));
$("#theme-btn").onclick = () => { const t = document.documentElement.dataset.theme === "dark" ? "light" : "dark"; store.set("theme", t); applyTheme(t); };
$("#tabs").onclick = e => { const b = e.target.closest("button"); if (!b) return;
  if ((EDIT || RED || TED) && b.dataset.tab !== TAB && !confirm("Есть несохранённая запись. Уйти без сохранения?")) return;
  if (b.dataset.tab !== TAB) { EDIT = null; RED = null; TED = null; }
  TAB = b.dataset.tab; store.set("tab", TAB); history.replaceState(null, "", "#" + TAB); render(); window.scrollTo(0, 0); };
function showSyncInfo() {
  $("#sync-info").textContent = META.synced_at ? `обновлено ${fDT(META.synced_at)} · ${ALL.length} сделок${META.start_from ? ` с ${fDay(META.start_from)}` : ""} · баланс ${num(META.balance)} USDT` : "данные ещё не загружены";
}
showSyncInfo();

async function readSnapshot(file, name, version) {
  const response = await fetch("data/" + file + ".js?v=" + version, {cache: "no-store"});
  if (!response.ok) throw Error(file);
  const text = (await response.text()).trim();
  const prefix = "window." + name + " = ";
  if (!text.startsWith(prefix)) throw Error(file);
  return JSON.parse(text.slice(prefix.length).replace(/;$/, ""));
}

let updatingTrades = false;
function busyWithTrade() {
  return document.hidden || EDIT || RED || TED || TM || document.activeElement.matches("input:not([type=range]),textarea,[contenteditable]");
}
async function refreshTrades() {
  if (updatingTrades || busyWithTrade()) return;
  updatingTrades = true;
  try {
    const meta = await readSnapshot("meta", "META", Math.floor(Date.now() / 60000));
    if (!meta.synced_at || meta.synced_at < (META.synced_at || 0)) return;
    if (meta.synced_at === META.synced_at && ALL.length === meta.trades) return;
    const rows = await readSnapshot("trades", "TRADES", meta.synced_at);
    if (!Array.isArray(rows) || rows.length !== meta.trades || busyWithTrade()) return;
    ALL = window.TRADES = rows.sort((a, b) => a.close - b.close);
    META = window.META = meta;
    balances();
    showSyncInfo();
    if (TAB !== "psych" && TAB !== "thoughts") render();
  } catch (error) {
    console.warn("Не удалось обновить сделки", error);
  } finally {
    updatingTrades = false;
  }
}
if (location.protocol.startsWith("http")) {
  setInterval(refreshTrades, 60000);
  document.addEventListener("visibilitychange", refreshTrades);
  window.addEventListener("pageshow", refreshTrades);
}


// резервная копия моих записей (вместе с фото) в файл и обратно
$("#bk-save").onclick = async () => {
  try {
    const d = clone(DB.data);
    for (const x of [...d.setups, ...d.notes]) for (let i = 0; i < (x.photos || []).length; i++) if (!isData(x.photos[i])) x.photos[i] = await phLoad(x.photos[i]);
    const blob = new Blob([JSON.stringify({ app: "trading_journal", v: 2, saved: new Date().toISOString(), data: d })], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `журнал-записи-${dayKey(Date.now())}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  } catch (e) { alert("Не получилось собрать копию: " + e.message); }
};
// загрузка копии ДОБАВЛЯЕТ недостающие записи к уже имеющимся (одинаковые не задваиваются)
$("#bk-file").onchange = async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (j.app !== "trading_journal" || !j.data) throw new Error("это не копия журнала");
    if (VIEW) { Object.assign(DB.data, GH.empty()); VIEW = false; }
    const d = j.data, psy = (d.psy || []).length || !(d.psych || "").trim() ? d.psy || [] : [{ id: "psych-old", t: Date.now(), title: "Общее", text: d.psych }];
    if (!confirm(`Добавить записи из копии от ${(j.saved || "").slice(0, 10)}? Сетапов: ${(d.setups || []).length}, разделов психологии: ${psy.length}, мыслей: ${(d.thoughts || []).length}. Записи, которые уже есть, останутся.`)) return;
    const merge = (cur, add) => [...cur, ...add.filter(x => !cur.some(y => y.id === x.id))];
    for (const k of ["notes", "setups", "thoughts"]) DB.data[k] = merge(DB.data[k], d[k] || []);
    DB.data.psy = merge(DB.data.psy, psy); DB.data.tags = { ...(d.tags || {}), ...DB.data.tags };
    EDIT = null; RED = null; TED = null;
    for (const k of GH.KINDS) await dbSave(k);
    render(); syncUi();
  } catch (err) { alert("Не получилось загрузить: " + err.message); }
};
$("#key-btn").onclick = () => { if (!GH.key) return keyDialog();
  if (PENDING && !confirm("Последние записи ещё не отправлены, они останутся только на этом устройстве. Отключить?")) return;
  if (!PENDING && !confirm("Отключить это устройство? Записи на GitHub останутся, но чтобы писать отсюда, ключ нужно будет ввести снова.")) return;
  GH.setKey(null); SYNC_ERR = ""; syncUi(); };
setInterval(() => { if (!document.hidden) sync(); }, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) sync(); });
window.addEventListener("online", () => sync());
window.addEventListener("beforeunload", e => { if (EDIT || RED || TED) { e.preventDefault(); e.returnValue = ""; } });
// Сброс журнала по команде из journal/config.json (reset_id): записи, отметки сделок и правила стираются,
// сетапы остаются. Перед очисткой всё копируется в IndexedDB под ключом backup_<reset_id>.
async function applyReset() {
  const id = META.reset_id; if (!id || !DB.ok || BASE || GH.key || store.get("reset_done", null) === id) return; // общие записи сброс не трогает
  try {
    const db = await idb();
    await new Promise((res, rej) => { const tx = db.transaction("kv", "readwrite"); tx.objectStore("kv").put(JSON.parse(JSON.stringify(DB.data)), "backup_" + id); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
    DB.data.notes = []; DB.data.tags = {}; DB.data.rules = null;
    for (const k of ["notes", "tags", "rules"]) await dbSave(k);
    for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && k.startsWith("tj_ck_")) localStorage.removeItem(k); }
    store.set("reset_done", id);
  } catch (e) { console.warn("reset failed", e); }
}
async function start() {
  await dbLoad(); await applyReset();
  const own = GH.KINDS.some(k => Object.keys(DB.data[k] || {}).length);
  VIEW = !GH.key && !own; render(); syncUi();
  if (GH.key) await sync();
  else if (VIEW) try { Object.assign(DB.data, (await GH.read()).data); if (VIEW) render(); } catch { /* нет связи — сделки всё равно видны */ }
}
start();

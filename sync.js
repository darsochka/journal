"use strict";
/* Общие записи (сетапы, отметки, психология, мысли) в репозитории GitHub, ветка notes:
   db.json — все записи, photos/<id>.jpg — фото. Читать может любой, писать — только устройство с ключом.
   Ключ вводится один раз и хранится только в этом браузере. */
window.GH = (() => {
  const API = "https://api.github.com/repos/darsochka/journal", RAW = "https://raw.githubusercontent.com/darsochka/journal/notes/", BR = "notes";
  const KINDS = ["notes", "setups", "tags", "psy", "thoughts"];
  const G = { key: null, KINDS };
  try { G.key = localStorage.getItem("tj_ghkey") || null; } catch { /* хранилище недоступно */ }
  G.setKey = k => { G.key = k; try { k ? localStorage.setItem("tj_ghkey", k) : localStorage.removeItem("tj_ghkey"); } catch { /* ок */ } };

  const b64 = s => { const u = new TextEncoder().encode(s); let r = ""; for (let i = 0; i < u.length; i += 8192) r += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(r); };
  const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, "")), c => c.charCodeAt(0)));
  async function call(path, { method = "GET", body, raw, key = G.key } = {}) {
    let r;
    try {
      r = await fetch(API + path, { method, cache: "no-store", body: body && JSON.stringify(body),
        headers: { Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json", ...(key ? { Authorization: "Bearer " + key } : {}) } });
    } catch { throw Object.assign(new Error("нет связи с GitHub"), { status: 0 }); }
    if (!r.ok) throw Object.assign(new Error(r.status === 401 ? "ключ не подходит или истёк" : r.status === 403 || r.status === 429 ? "GitHub отказал в доступе" : "ошибка GitHub " + r.status), { status: r.status });
    return r;
  }
  // проверка ключа: создаём «ничейный» кусочек данных — это требует права записи, но ничего не меняет
  G.check = key => call("/git/blobs", { method: "POST", body: { content: "ok" }, key });

  const empty = () => ({ notes: [], setups: [], tags: {}, psy: [], thoughts: [] });
  const norm = d => ({ ...empty(), ...Object.fromEntries(KINDS.filter(k => d && d[k]).map(k => [k, d[k]])) });
  G.norm = norm; G.empty = empty;
  G.read = async () => {
    if (!G.key) { // просмотр без ключа
      try { return { data: norm(await (await call("/contents/db.json?ref=" + BR, { raw: true })).json()) }; }
      catch { const r = await fetch(RAW + "db.json", { cache: "no-store" }); if (!r.ok) throw new Error("записи не загрузились"); return { data: norm(await r.json()) }; }
    }
    const j = await (await call("/contents/db.json?ref=" + BR)).json();
    const s = j.content ? unb64(j.content) : await (await call("/git/blobs/" + j.sha, { raw: true })).text(); // больше 1 МБ — отдельным запросом
    return { data: norm(JSON.parse(s)), sha: j.sha };
  };
  G.write = (data, sha) => call("/contents/db.json", { method: "PUT", body: { message: "записи журнала", content: b64(JSON.stringify(data)), sha, branch: BR } });

  const toUrl = blob => new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(blob); });
  G.putPhoto = async (id, dataUrl) => { await call(`/contents/photos/${id}.jpg`, { method: "PUT", body: { message: "фото", content: dataUrl.slice(dataUrl.indexOf(",") + 1), branch: BR } }); };
  G.getPhoto = async id => {
    if (!/^[\w-]{1,64}$/.test(id)) throw new Error("неверный номер фото");
    let b;
    if (G.key) b = await (await call(`/contents/photos/${id}.jpg?ref=${BR}`, { raw: true })).blob();
    else { const r = await fetch(`${RAW}photos/${id}.jpg`); if (!r.ok) throw new Error("фото не загрузилось"); b = await r.blob(); }
    return toUrl(new Blob([b], { type: "image/jpeg" }));
  };

  // Слияние: берём то, что на GitHub, и накладываем только мои изменения относительно последней общей версии (base).
  // Поэтому записи, добавленные в это время с другого устройства, не затираются. base = null — первое подключение.
  const list = (k, d) => k === "tags" ? Object.entries(d.tags).map(([id, v]) => ({ id, v })) : d[k];
  G.merge = (base, mine, remote) => {
    const out = {};
    for (const k of KINDS) {
      const B = new Map(base ? list(k, base).map(x => [x.id, JSON.stringify(x)]) : []), M = list(k, mine), R = new Map(list(k, remote).map(x => [x.id, x]));
      const had = new Set(M.map(x => x.id));
      for (const x of M) if (base ? B.get(x.id) !== JSON.stringify(x) : !R.has(x.id)) R.set(x.id, x);
      for (const id of B.keys()) if (!had.has(id)) R.delete(id);
      if (k === "tags") { out.tags = Object.fromEntries([...R.values()].map(x => [x.id, x.v])); continue; }
      let ids = [...R.keys()];
      if (base && M.map(x => x.id).join() !== [...B.keys()].join()) { // я менял порядок или состав — мой порядок главный
        const mineIds = M.map(x => x.id).filter(id => R.has(id)), s = new Set(mineIds); ids = [...ids.filter(id => !s.has(id)), ...mineIds]; }
      out[k] = ids.map(id => R.get(id));
    }
    return out;
  };
  return G;
})();

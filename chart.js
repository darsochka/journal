"use strict";
/* Свечной график сделки на canvas, без внешних библиотек.
   bars: [[t,o,h,l,c,v], ...], tf: минуты, trade: {side, open, close, entry, exit, move, fl:[[t,side,px,qty,fee,maker]]}.
   Колесо — зум, перетаскивание — сдвиг, двойной клик — исходный вид. */
(function () {
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim() || "#888";
  const pad2 = n => String(n).padStart(2, "0");
  const fmtP = (v, ref) => { const a = Math.abs(ref || v); const d = a >= 1000 ? 1 : a >= 100 ? 2 : a >= 1 ? 4 : a >= 0.01 ? 5 : 7; return v.toFixed(d); };
  const fmtV = v => v >= 1e9 ? (v / 1e9).toFixed(2) + "B" : v >= 1e6 ? (v / 1e6).toFixed(2) + "M" : v >= 1e3 ? (v / 1e3).toFixed(1) + "K" : v.toFixed(0);
  function niceStep(range, n) { const raw = range / n, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p; }

  class TradeChart {
    constructor(host, { bars, tf, trade }) {
      this.host = host; this.bars = bars; this.tf = tf; this.ms = tf * 60000; this.t = trade;
      this.cv = document.createElement("canvas"); this.cv.className = "tc-canvas"; host.innerHTML = ""; host.appendChild(this.cv);
      this.ctx = this.cv.getContext("2d"); this.mouse = null; this.ptrs = new Map();
      this.oi = this.idx(trade.open); this.ci = this.idx(trade.close || trade.open);
      this.reset(); this.bind();
      this.ro = new ResizeObserver(() => this.draw()); this.ro.observe(host);
    }
    destroy() { this.ro.disconnect(); this.host.innerHTML = ""; }
    idx(t) { // индекс свечи, в которую попадает время t (бинарный поиск)
      const b = this.bars; let lo = 0, hi = b.length - 1;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (b[m][0] <= t) lo = m; else hi = m - 1; }
      return lo + Math.min(0.999, Math.max(0, (t - b[lo][0]) / this.ms));
    }
    reset() {
      const span = Math.max(1, this.ci - this.oi), pad = Math.max(25, span * 0.7);
      this.n = Math.min(Math.max(40, span + pad * 1.7), this.bars.length + 20);
      this.i0 = Math.floor(this.oi) - pad; this.clamp(); this.draw();
    }
    clamp() {
      const N = this.bars.length; this.n = Math.max(15, Math.min(this.n, N + 60));
      this.i0 = Math.max(-this.n * 0.8, Math.min(this.i0, N - this.n * 0.2));
    }
    bind() {
      const cv = this.cv;
      cv.addEventListener("wheel", e => { e.preventDefault(); const r = cv.getBoundingClientRect(), L = this.layout();
        const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / L.pw)), at = this.i0 + fx * this.n;
        this.n *= e.deltaY > 0 ? 1.15 : 1 / 1.15; this.i0 = at - fx * this.n; this.clamp(); this.draw(); }, { passive: false });
      cv.addEventListener("pointerdown", e => { cv.setPointerCapture(e.pointerId); this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this.drag = { x: e.clientX, i0: this.i0, n: this.n, d: this.pinchDist() }; });
      cv.addEventListener("pointermove", e => {
        const r = cv.getBoundingClientRect(); this.mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
        if (this.ptrs.has(e.pointerId)) {
          this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
          const L = this.layout();
          if (this.ptrs.size >= 2 && this.drag.d) { const k = this.drag.d / Math.max(10, this.pinchDist()); const c = this.drag.i0 + this.drag.n / 2;
            this.n = this.drag.n * k; this.i0 = c - this.n / 2; }
          else this.i0 = this.drag.i0 - (e.clientX - this.drag.x) / (L.pw / this.n);
          this.clamp();
        }
        this.draw();
      });
      const up = e => { this.ptrs.delete(e.pointerId); if (this.ptrs.size) { const p = [...this.ptrs.values()][0]; this.drag = { x: p.x, i0: this.i0, n: this.n, d: 0 }; } };
      cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
      cv.addEventListener("pointerleave", () => { this.mouse = null; this.draw(); });
      cv.addEventListener("dblclick", () => this.reset());
    }
    pinchDist() { const p = [...this.ptrs.values()]; return p.length >= 2 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0; }
    layout() {
      const W = this.host.clientWidth, H = this.host.clientHeight, AX = 70, BT = 22;
      return { W, H, pw: W - AX, ph: H - BT, AX, BT, vh: (H - BT) * 0.16 };
    }
    draw() {
      const L = this.layout(); if (L.W < 50 || L.H < 50) return;
      const dpr = window.devicePixelRatio || 1, cv = this.cv, g = this.ctx;
      if (cv.width !== L.W * dpr || cv.height !== L.H * dpr) { cv.width = L.W * dpr; cv.height = L.H * dpr; cv.style.width = L.W + "px"; cv.style.height = L.H + "px"; }
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, L.W, L.H);
      const C = { pos: css("--pos"), neg: css("--neg"), line: css("--line"), muted: css("--muted"), text: css("--text"), acc: css("--acc"), panel: css("--panel2") };
      const b = this.bars, t = this.t, bw = L.pw / this.n, X = i => (i - this.i0) * bw;
      const a = Math.max(0, Math.floor(this.i0)), z = Math.min(b.length - 1, Math.ceil(this.i0 + this.n));
      if (z < a) return;
      let lo = Infinity, hi = -Infinity, vmax = 0;
      for (let i = a; i <= z; i++) { lo = Math.min(lo, b[i][3]); hi = Math.max(hi, b[i][2]); vmax = Math.max(vmax, b[i][5]); }
      const inView = i => i >= this.i0 && i <= this.i0 + this.n;
      if (inView(this.oi) || inView(this.ci)) for (const p of [t.entry, t.exit]) if (p) { lo = Math.min(lo, p); hi = Math.max(hi, p); }
      const padP = (hi - lo) * 0.08 || hi * 0.01; lo -= padP; hi += padP;
      const top = 8, bot = L.ph - 4, Y = p => top + (hi - p) / (hi - lo) * (bot - top);
      g.font = "11px system-ui, sans-serif"; g.textBaseline = "middle";
      // сетка и шкала цен
      const st = niceStep(hi - lo, 7);
      g.strokeStyle = C.line; g.fillStyle = C.muted; g.lineWidth = 1; g.textAlign = "left";
      for (let p = Math.ceil(lo / st) * st; p <= hi; p += st) { const y = Math.round(Y(p)) + .5;
        g.globalAlpha = .6; g.beginPath(); g.moveTo(0, y); g.lineTo(L.pw, y); g.stroke(); g.globalAlpha = 1; g.fillText(fmtP(p, hi), L.pw + 6, y); }
      // шкала времени
      const minPx = 90, every = Math.max(1, Math.ceil(minPx / bw)), stepNice = [1, 2, 3, 5, 6, 10, 12, 15, 20, 30, 60, 120, 240, 288, 480, 1440].find(s => s >= every) || every;
      g.textAlign = "center";
      for (let i = Math.ceil(a / stepNice) * stepNice; i <= z; i += stepNice) { const x = Math.round(X(i + .5)) + .5, d = new Date(b[i][0]);
        g.globalAlpha = .35; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, L.ph); g.stroke(); g.globalAlpha = 1;
        const lbl = (d.getHours() === 0 && d.getMinutes() === 0) || this.tf >= 240 ? `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}` : `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
        g.fillText(lbl, x, L.ph + 11); }
      // зона сделки
      const xo = X(this.oi), xc = X(this.ci), good = (t.pnl ?? 0) >= 0;
      g.fillStyle = good ? C.pos : C.neg; g.globalAlpha = .07; g.fillRect(Math.max(0, xo), 0, Math.min(L.pw, xc) - Math.max(0, xo), L.ph); g.globalAlpha = 1;
      // объём
      for (let i = a; i <= z; i++) { const k = b[i], h = vmax ? k[5] / vmax * L.vh : 0;
        g.fillStyle = k[4] >= k[1] ? C.pos : C.neg; g.globalAlpha = .28; g.fillRect(X(i) + bw * .15, L.ph - h, Math.max(1, bw * .7), h); }
      g.globalAlpha = 1;
      // свечи
      for (let i = a; i <= z; i++) { const k = b[i], up = k[4] >= k[1], x = X(i), cx = Math.round(x + bw / 2) + .5;
        g.strokeStyle = g.fillStyle = up ? C.pos : C.neg;
        g.beginPath(); g.moveTo(cx, Y(k[2])); g.lineTo(cx, Y(k[3])); g.stroke();
        const y1 = Y(Math.max(k[1], k[4])), y2 = Y(Math.min(k[1], k[4]));
        g.fillRect(x + bw * .15, y1, Math.max(1, bw * .7), Math.max(1, y2 - y1)); }
      // линии входа и выхода
      const hline = (p, x0, col, label) => { if (!p) return; const y = Math.round(Y(p)) + .5;
        g.strokeStyle = col; g.setLineDash([6, 4]); g.lineWidth = 1.2; g.beginPath(); g.moveTo(Math.max(0, x0), y); g.lineTo(L.pw, y); g.stroke(); g.setLineDash([]); g.lineWidth = 1;
        this.tag(g, L, y, fmtP(p, hi), col, "#fff"); if (label) { g.fillStyle = col; g.textAlign = "right"; g.fillText(label, L.pw - 6, y - 9); } };
      hline(t.entry, xo, C.acc, "вход");
      if (t.exit) {
        const mv = t.move != null ? t.move : (t.exit / t.entry - 1) * 100 * (t.side === "long" ? 1 : -1);
        hline(t.exit, xc, good ? C.pos : C.neg, `выход ${mv >= 0 ? "+" : "−"}${Math.abs(mv).toFixed(2)}%`);
        g.strokeStyle = good ? C.pos : C.neg; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(xo, Y(t.entry)); g.lineTo(xc, Y(t.exit)); g.stroke(); g.setLineDash([]);
      }
      // исполнения: покупка ▲ снизу свечи, продажа ▼ сверху
      for (const f of t.fl || []) { const i = Math.floor(this.idx(f[0])); if (i < a || i > z) continue;
        const cx = X(i) + bw / 2, k = b[i], s = Math.max(5, Math.min(9, bw * .45)), buy = f[1] > 0;
        const y = buy ? Y(k[3]) + 6 : Y(k[2]) - 6;
        g.fillStyle = buy ? C.pos : C.neg; g.strokeStyle = "rgba(0,0,0,.5)";
        g.beginPath(); if (buy) { g.moveTo(cx, y); g.lineTo(cx - s, y + s * 1.3); g.lineTo(cx + s, y + s * 1.3); } else { g.moveTo(cx, y); g.lineTo(cx - s, y - s * 1.3); g.lineTo(cx + s, y - s * 1.3); }
        g.closePath(); g.fill(); g.stroke();
        // точная цена исполнения — короткая черта
        g.strokeStyle = buy ? C.pos : C.neg; g.beginPath(); g.moveTo(cx - bw * .6, Y(f[2])); g.lineTo(cx + bw * .6, Y(f[2])); g.stroke(); }
      // перекрестие и OHLC
      let k = b[Math.max(a, Math.min(z, Math.round(this.i0 + this.n - 1)))];
      if (this.mouse && this.mouse.x < L.pw && this.mouse.y < L.ph) {
        const i = Math.floor(this.i0 + this.mouse.x / bw);
        if (i >= 0 && i < b.length) k = b[i];
        g.strokeStyle = C.muted; g.setLineDash([3, 3]); g.beginPath();
        const cx = Math.round(X(Math.floor(this.i0 + this.mouse.x / bw)) + bw / 2) + .5, cy = Math.round(this.mouse.y) + .5;
        g.moveTo(cx, 0); g.lineTo(cx, L.ph); g.moveTo(0, cy); g.lineTo(L.pw, cy); g.stroke(); g.setLineDash([]);
        this.tag(g, L, cy, fmtP(hi - (cy - top) / (bot - top) * (hi - lo), hi), C.panel, C.text);
        if (i >= 0 && i < b.length) { const d = new Date(b[i][0]), s = `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
          g.font = "11px system-ui, sans-serif"; const w = g.measureText(s).width + 12;
          g.fillStyle = C.panel; g.fillRect(cx - w / 2, L.ph + 1, w, L.BT - 2); g.fillStyle = C.text; g.textAlign = "center"; g.fillText(s, cx, L.ph + 11); }
      }
      if (k) { const ch = (k[4] / k[1] - 1) * 100, d = new Date(k[0]);
        const s = `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}   O ${fmtP(k[1], hi)}  H ${fmtP(k[2], hi)}  L ${fmtP(k[3], hi)}  C ${fmtP(k[4], hi)}  V ${fmtV(k[5])}  `;
        g.textAlign = "left"; g.fillStyle = C.muted; g.fillText(s, 8, 14); const w = g.measureText(s).width;
        g.fillStyle = ch >= 0 ? C.pos : C.neg; g.fillText(`${ch >= 0 ? "+" : ""}${ch.toFixed(2)}%`, 8 + w, 14); }
    }
    tag(g, L, y, text, bg, fg) {
      g.font = "11px system-ui, sans-serif"; g.fillStyle = bg; g.fillRect(L.pw + 1, y - 9, L.AX - 2, 18);
      g.fillStyle = fg; g.textAlign = "left"; g.fillText(text, L.pw + 6, y);
    }
  }
  window.TradeChart = TradeChart;
})();

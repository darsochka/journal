"use strict";
/* Свечной график сделки на canvas, без внешних библиотек.
   bars: [[t,o,h,l,c,v], ...], tf: минуты, trade: {side, open, close, entry, exit, move, fl:[[t,side,px,qty,fee,maker]]}.
   Колесо — зум, перетаскивание — сдвиг, двойной клик — исходный вид. */
(function () {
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
      this.setupTools(); this.reset(); this.bind();
      this.ro = new ResizeObserver(() => this.draw()); this.ro.observe(host);
    }
    destroy() { this.ro.disconnect(); this.host.innerHTML = ""; }
    idx(t) { // индекс свечи, в которую попадает время t (бинарный поиск)
      const b = this.bars; let lo = 0, hi = b.length - 1;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (b[m][0] <= t) lo = m; else hi = m - 1; }
      return lo + Math.min(0.999, Math.max(0, (t - b[lo][0]) / this.ms));
    }
    reset() {
      const span = Math.max(1, this.ci - this.oi), pad = Math.max(this.host.clientWidth < 600 ? 22 : 65, span * 0.85);
      this.n = Math.min(Math.max(40, span + pad * 1.95), this.bars.length + 20);
      this.i0 = Math.floor(this.oi) - pad; this.clamp(); this.draw();
    }
    clamp() {
      const N = this.bars.length; this.n = Math.max(15, Math.min(this.n, N + 60));
      this.i0 = Math.max(-this.n * 0.8, Math.min(this.i0, N - this.n * 0.2));
    }
    setupTools() {
      const defs = [
        ["pan","Курсор и сдвиг","M12 2V9M12 15V22M2 12H9M15 12H22"],
        ["line","Линия тренда","M5 19L19 5M3 19a2 2 0 1 0 4 0a2 2 0 1 0-4 0M17 5a2 2 0 1 0 4 0a2 2 0 1 0-4 0"],
        ["hRay","Горизонтальный луч","M5 12H22M1 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0"],
        ["level","Горизонтальный уровень","M2 12H22M7 9V15"],
        ["ray","Луч","M3 19L21 5M15 5H21V11M3 16V19H6"],
        ["channel","Параллельный канал · линия, затем ширина","M3 14L18 3M6 21L21 10M5 17L19 7"],
        ["box","Прямоугольник","M4 5H20V19H4ZM2 3H6V7H2ZM18 17H22V21H18Z"],
        ["fib","Уровни Фибоначчи","M3 4H21M3 9H16M3 12H19M3 15H16M3 20H21"],
        ["pen","Кисть","M4 16Q2 8 7 9T10 15Q12 21 15 11T21 6"],
        ["arrow","Стрелка","M4 20L20 4M10 4H20V14"],
        ["measure","Линейка · цена и время","M2 16L16 2L22 8L8 22ZM7 11L10 14M11 7L14 10M15 3L18 6"],
        ["magnet","Привязка к OHLC","M4 4V14a8 8 0 0 0 16 0V4H15V14a3 3 0 0 1-6 0V4ZM4 9H9M15 9H20"],
        ["eye","Скрыть или показать рисунки","M2 12Q12 -2 22 12Q12 26 2 12ZM9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0"],
        ["undo","Отменить · Ctrl+Z","M8 5L2 11L8 17M3 11H15Q21 11 21 20"],
        ["redo","Повторить · Ctrl+Y","M16 5L22 11L16 17M21 11H9Q3 11 3 20"],
        ["clear","Удалить рисунки этой сделки","M3 6H21M9 6V3H15V6M6 6L7 21H17L18 6M10 10V17M14 10V17"]
      ];
      this.key = "ka4ok.chart." + this.t.id;
      this.marks = [];
      try { const saved = JSON.parse(localStorage.getItem(this.key)); if (Array.isArray(saved)) this.marks = saved; } catch {}
      this.past = []; this.future = [];
      this.tool = "pan";
      this.rail = document.getElementById("tm-tools");
      this.rail.innerHTML = defs.map(([key,title,d]) =>
        '<button type="button" data-tool="'+key+'" title="'+title+'" aria-label="'+title+'"><svg viewBox="0 0 24 24"><path d="'+d+'"/></svg></button>').join("") +
        '<input type="color" value="#60bcff" title="Цвет новых линий" aria-label="Цвет новых линий">';
      this.rail.onwheel = e => { if(this.rail.scrollWidth>this.rail.clientWidth){ this.rail.scrollLeft+=e.deltaY; e.preventDefault(); } };
      this.rail.onclick = e => {
        const name = e.target.closest("button")?.dataset.tool;
        if (name) this.action(name);
      };
      this.syncTools();
    }
    syncTools() {
      for (const b of this.rail.querySelectorAll("button")) {
        const k = b.dataset.tool;
        b.disabled = k === "undo" ? !this.past.length : k === "redo" ? !this.future.length : k === "clear" && !this.marks.length;
        b.setAttribute("aria-pressed", String(k === this.tool || (k === "magnet" && !!this.snap) || (k === "eye" && !!this.hidden)));
      }
    }
    change(next, history = true) {
      if (history) {
        this.past.push(this.marks);
        if (this.past.length > 50) this.past.shift();
        this.future = [];
      }
      this.marks = next;
      try { localStorage.setItem(this.key, JSON.stringify(next)); }
      catch { document.querySelector(".tm-hint").textContent = "Память браузера недоступна. Рисунки не сохранены."; }
      this.syncTools(); this.draw();
    }
    action(k) {
      this.draft = null; this.drawing = null; this.widthStep = false;
      if (k === "undo" && this.past.length) { this.future.push(this.marks); this.change(this.past.pop(), false); }
      else if (k === "redo" && this.future.length) { this.past.push(this.marks); this.change(this.future.pop(), false); }
      else if (k === "clear") { if (this.marks.length && confirm("Удалить все рисунки этой сделки?")) this.change([]); }
      else if (k === "eye") this.hidden = !this.hidden;
      else if (k === "magnet") this.snap = !this.snap;
      else if (k === "reset") this.reset();
      else if (k === "volume") this.noVolume = !this.noVolume;
      else if (k === "orders") this.noOrders = !this.noOrders;
      else if (k === "in" || k === "out") {
        const center = this.i0 + this.n/2;
        this.n *= k === "in" ? .8 : 1.25; this.clamp(); this.i0 = center - this.n/2; this.clamp();
      } else if (!["undo","redo"].includes(k)) {
        this.tool = k;
        if (k !== "pan") this.hidden = false;
      }
      this.syncTools(); this.draw();
    }
    point(e) {
      const r = this.cv.getBoundingClientRect(), l = this.layout();
      const x = Math.max(0, Math.min(l.pw, e.clientX-r.left)), y = Math.max(0, Math.min(l.ph,e.clientY-r.top));
      const i = this.i0 + x*this.n/l.pw, j = Math.floor(i), b = this.bars[j], price = this.priceAt(y);
      if (this.snap && b) return [b[0]+this.ms/2, b.slice(1,5).reduce((a,v)=>Math.abs(v-price)<Math.abs(a-price)?v:a)];
      const a = Math.max(0,Math.min(j,this.bars.length-1));
      return [this.bars[a][0] + (i-a)*this.ms, price];
    }
    drawStart(e) {
      if (this.drawing != null || !this.priceAt) return;
      this.cv.setPointerCapture(e.pointerId);
      this.drawing = e.pointerId;
      this.startXY = [e.clientX,e.clientY];
      this.second = !!this.draft;
      const p = this.point(e);
      if (this.draft) this.draft.points[this.widthStep ? 2 : 1] = p;
      else this.draft = {kind:this.tool, color:this.rail.querySelector("input").value, points:[p,p]};
      this.draw();
    }
    drawMove(e) {
      if (!this.draft || (this.drawing != null && this.drawing !== e.pointerId)) return;
      const p = this.point(e);
      if (this.tool === "pen") this.draft.points.push(p);
      else this.draft.points[this.widthStep ? 2 : 1] = p;
    }
    drawEnd(e) {
      if (this.drawing !== e.pointerId) return;
      this.drawing = null;
      if (e.type === "pointercancel") { this.action("pan"); return; }
      this.drawMove(e);
      if (!this.second && !["level","hRay","pen"].includes(this.tool) && Math.hypot(e.clientX-this.startXY[0], e.clientY-this.startXY[1]) < 4) return;
      if (this.tool === "channel" && !this.widthStep) {
        this.widthStep = true;
        this.draw();
        return;
      }
      this.widthStep = false;
      const item = this.draft;
      this.draft = null; this.tool = "pan";
      this.change([...this.marks,item]);
    }
    paintMarks(g,L,X,Y) {
      if (this.hidden) return;
      const bars=this.bars, last=bars.at(-1), first=bars[0];
      const px = t => X(t<first[0] ? (t-first[0])/this.ms : t>=last[0] ? bars.length-1+(t-last[0])/this.ms : this.idx(t));
      g.save(); g.beginPath(); g.rect(0,0,L.pw,L.ph); g.clip();
      g.lineWidth=1.65; g.lineCap="round"; g.lineJoin="round"; g.textAlign="left";
      const line=(x,y,u,v)=>{g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.stroke();};
      const label=(s,x,y)=>{
        const w=g.measureText(s).width+12;
        x=Math.max(1,Math.min(x,L.pw-w)); y=Math.max(11,Math.min(y,L.ph-11));
        g.fillStyle="#101b30";g.fillRect(x,y-10,w,20);g.fillStyle="#eef5ff";g.fillText(s,x+6,y);
      };
      for(const m of this.draft ? [...this.marks,this.draft] : this.marks) {
        const [a,b]=m.points, x=px(a[0]), y=Y(a[1]), u=px(b[0]), v=Y(b[1]), dx=u-x, dy=v-y;
        g.strokeStyle=m.color;g.fillStyle=m.color+"28";
        switch(m.kind) {
          case "hRay": case "level": line(m.kind==="hRay"?x:0,y,L.pw,y);label(fmtP(a[1]),L.pw-76,y);break;
          case "pen": g.beginPath(); for(const [t,p] of m.points) g.lineTo(px(t),Y(p)); g.stroke();break;
          case "box": case "measure":
            g.fillRect(x,y,dx,dy);g.strokeRect(x,y,dx,dy);
            if(m.kind==="measure"){
              const pct=(b[1]/a[1]-1)*100, mins=Math.round(Math.abs(b[0]-a[0])/60000);
              label((pct>=0?"+":"")+pct.toFixed(2)+"% · "+fmtP(b[1]-a[1],a[1])+" · "+mins+" мин",x+dx/2-72,Math.min(y,v)-14);
            } break;
          case "fib":
            for(const f of [0,.236,.382,.5,.618,.786,1]) {
              const h=y+dy*f;line(x,h,u,h);label(f+"  "+fmtP(a[1]+(b[1]-a[1])*f),Math.max(x,u)+3,h);
            } break;
          case "ray": {
            const k=Math.hypot(L.pw,L.ph)/Math.max(.001,Math.hypot(dx,dy))+1;
            line(x,y,x+dx*k,y+dy*k);break;
          }
          case "channel": {
            const c=m.points[2];
            const offset=c ? Y(c[1])-y-(px(c[0])-x)*dy/(dx || 1) : 26;
            line(x,y,u,v);line(x,y+offset,u,v+offset);
            g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.lineTo(u,v+offset);g.lineTo(x,y+offset);g.fill();break;
          }
          case "arrow": {
            const angle=Math.atan2(dy,dx);
            line(x,y,u,v);
            for(const d of [-.5,.5]) line(u,v,u-12*Math.cos(angle+d),v-12*Math.sin(angle+d));break;
          }
          default:line(x,y,u,v);
        }
        if(m===this.draft){g.fillStyle=m.color;g.beginPath();g.arc(x,y,4,0,Math.PI*2);g.fill();}
      }
      g.restore();
    }

    bind() {
      const cv = this.cv;
      cv.addEventListener("wheel", e => { e.preventDefault(); if(this.draft) return; const r = cv.getBoundingClientRect(), L = this.layout();
        const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / L.pw)), at = this.i0 + fx * this.n;
        this.n *= e.deltaY > 0 ? 1.15 : 1 / 1.15; this.i0 = at - fx * this.n; this.clamp(); this.draw(); }, { passive: false });
      cv.addEventListener("pointerdown", e => { if(this.tool !== "pan") return this.drawStart(e); cv.setPointerCapture(e.pointerId); this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this.drag = { x: e.clientX, i0: this.i0, n: this.n, d: this.pinchDist() }; });
      cv.addEventListener("pointermove", e => {
        const r = cv.getBoundingClientRect(); this.mouse = { x: e.clientX - r.left, y: e.clientY - r.top };
        this.drawMove(e);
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
      const up = e => { this.drawEnd(e); this.ptrs.delete(e.pointerId); if (this.ptrs.size) { const p = [...this.ptrs.values()][0]; this.drag = { x: p.x, i0: this.i0, n: this.n, d: 0 }; } };
      cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
      cv.addEventListener("pointerleave", () => { this.mouse = null; this.draw(); });
      cv.addEventListener("dblclick", () => { if(!this.draft && this.tool==="pan") this.reset(); });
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
      const C = {pos:"#20c499",neg:"#fa4266",line:"#334259",muted:"#a2b1c8",text:"#edf4ff",panel:"#354761"};
      const b = this.bars, t = this.t, bw = L.pw / this.n, X = i => (i - this.i0) * bw;
      const a = Math.max(0, Math.floor(this.i0)), z = Math.min(b.length - 1, Math.ceil(this.i0 + this.n));
      if (z < a) return;
      let lo = Infinity, hi = -Infinity, vmax = 0;
      for (let i = a; i <= z; i++) { lo = Math.min(lo, b[i][3]); hi = Math.max(hi, b[i][2]); vmax = Math.max(vmax, b[i][5]); }
      const inView = i => i >= this.i0 && i <= this.i0 + this.n;
      if (inView(this.oi) || inView(this.ci)) for (const p of [t.entry, t.exit]) if (p) { lo = Math.min(lo, p); hi = Math.max(hi, p); }
      const padP = (hi - lo) * 0.08 || hi * 0.01; lo -= padP; hi += padP;
      const top = 34, bot = L.ph - (this.noVolume ? 12 : L.vh*.72), Y = p => top + (hi - p) / (hi - lo) * (bot - top);
      g.font = "11px system-ui, sans-serif"; g.textBaseline = "middle";
      this.priceAt = y => hi - (y-top)/(bot-top)*(hi-lo);
      g.setLineDash([2,4]);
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
      g.setLineDash([]);
      const xo=X(this.oi), xc=X(this.ci), good=t.pnl>=0;
      g.save(); g.beginPath(); g.rect(0,0,L.pw,L.ph); g.clip();
      if(!this.noVolume)
      for (let i = a; i <= z; i++) { const k = b[i], h = vmax ? k[5] / vmax * L.vh : 0;
        g.fillStyle = k[4] >= k[1] ? C.pos : C.neg; g.globalAlpha = .28; g.fillRect(X(i) + bw * .15, L.ph - h, Math.max(1, bw * .7), h); }
      g.globalAlpha = 1;
      // свечи
      for (let i = a; i <= z; i++) { const k = b[i], up = k[4] >= k[1], x = X(i), cx = Math.round(x + bw / 2) + .5;
        g.strokeStyle = g.fillStyle = up ? C.pos : C.neg;
        g.beginPath(); g.moveTo(cx, Y(k[2])); g.lineTo(cx, Y(k[3])); g.stroke();
        const y1 = Y(Math.max(k[1], k[4])), y2 = Y(Math.min(k[1], k[4]));
        g.fillRect(x + bw * .15, y1, Math.max(1, bw * .7), Math.max(1, y2 - y1)); }
      g.restore();
      if(!this.noOrders) {
      // линии входа и выхода
      const hline = (p, x0, col, label) => { if (!p || x0 > L.pw || Y(p)<0 || Y(p)>L.ph) return; const y = Math.round(Y(p)) + .5;
        g.strokeStyle = col; g.setLineDash([6, 4]); g.lineWidth = 1.2; g.beginPath(); g.moveTo(Math.max(0, x0), y); g.lineTo(L.pw, y); g.stroke(); g.setLineDash([]); g.lineWidth = 1;
        this.tag(g, L, y, fmtP(p, hi), col, "#071224"); if (label) { g.fillStyle = col; g.textAlign = "right"; g.fillText(label, L.pw - 6, y - 9); } };
      hline(t.entry, xo, t.side==="short"?C.neg:C.pos, "вход");
      if (t.exit) {
        const mv = t.move != null ? t.move : (t.exit / t.entry - 1) * 100 * (t.side === "long" ? 1 : -1);
        hline(t.exit, xc, good ? C.pos : C.neg, `выход ${mv >= 0 ? "+" : "−"}${Math.abs(mv).toFixed(2)}%`);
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
      }
      this.paintMarks(g,L,X,Y);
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
        const s = L.W<530 ? `C ${fmtP(k[4],hi)}  V ${fmtV(k[5])}  ` : `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}   O ${fmtP(k[1], hi)}  H ${fmtP(k[2], hi)}  L ${fmtP(k[3], hi)}  C ${fmtP(k[4], hi)}  V ${fmtV(k[5])}  `;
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

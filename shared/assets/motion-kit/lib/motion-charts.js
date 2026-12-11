/* ============================================================
   MotionKit · motion-charts.js
   图表 10 个引擎 + 表格 10 种样式（供 presets 调用，也可单独用）
   依赖 motion-kit.js / motion-data.js
   ============================================================ */
(function () {
  'use strict';
  const MK = window.MotionKit;
  if (!MK) throw new Error('motion-charts.js needs motion-kit.js');
  const { clamp, lerp, P, E } = MK;

  const money = (v, o) => (o.prefix || '') + (o.decimals ? v.toFixed(o.decimals) : Math.round(v).toLocaleString('en-US')) + (o.suffix || '');
  const hostOf = (mk, sel) => (typeof sel === 'string' ? mk.root.querySelector(sel) : sel);
  const sizeOf = (host, w, h) => ({ w: host.clientWidth || w || 1000, h: host.clientHeight || h || 420 });

  /* ---------------- 样式配置 ---------------- */
  const STYLES = {
    accent: { hot: 'var(--accent)', bar: '#2B3038', text: 'var(--fg)', label: 'var(--muted)' },
    mono: { hot: '#C9CDD4', bar: '#33383F', text: 'var(--fg)', label: '#6E747D' },
    outline: { hot: 'transparent', bar: 'transparent', text: 'var(--accent)', label: 'var(--muted)' },
    dual: { hot: 'var(--accent)', bar: 'var(--accent2, #F2C14E)', text: 'var(--fg)', label: 'var(--muted)' },
    bold: { hot: 'var(--accent)', bar: '#3A404A', text: 'var(--fg)', label: '#9AA0A8' }
  };
  const styleOf = (name) => STYLES[name] || STYLES.accent;

  /* ---------------- 环形表盘（gauge） ---------------- */
  MK.prototype.gauge = function (sel, o = {}) {
    const host = hostOf(this, sel);
    const { w, h } = sizeOf(host, 460, 460);
    const size = Math.min(w, h), r = size / 2 - 34, cx = w / 2, cy = h / 2;
    const C = Math.PI * r; // 半圆
    const st = styleOf(o.style);
    const v = clamp((o.value || 0) / (o.max || 100));
    host.textContent = '';
    const NS = 'http://www.w3.org/2000/svg';
    const svgG = document.createElementNS(NS, 'svg');
    svgG.setAttribute('width', w); svgG.setAttribute('height', h); svgG.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    const arcPath = (cls, stroke) => {
      const pth = document.createElementNS(NS, 'path');
      pth.setAttribute('d', 'M ' + (cx - r) + ' ' + cy + ' A ' + r + ' ' + r + ' 0 0 1 ' + (cx + r) + ' ' + cy);
      pth.setAttribute('fill', 'none'); pth.setAttribute('stroke', stroke);
      pth.setAttribute('stroke-width', '26'); pth.setAttribute('stroke-linecap', 'round');
      if (cls) pth.setAttribute('class', cls);
      return pth;
    };
    svgG.append(arcPath(null, '#23272E'), arcPath('g-arc', st.hot));
    const midG = document.createElement('div');
    midG.style.cssText = 'position:absolute;left:0;right:0;top:' + (cy - size * .12) + 'px;text-align:center';
    const gVal = document.createElement('div');
    gVal.className = 'mk-num g-val';
    gVal.style.cssText = 'font-size:' + Math.round(size * .17) + 'px;font-weight:600';
    gVal.textContent = '0';
    const gLab = document.createElement('div');
    gLab.style.cssText = 'margin-top:6px;font-size:20px;color:var(--muted);letter-spacing:.08em';
    gLab.textContent = o.label == null ? '' : String(o.label);
    midG.append(gVal, gLab);
    host.append(svgG, midG);
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    const arc = host.querySelector('.g-arc');
    arc.style.strokeDasharray = C + ' ' + (C * 2);
    const at = o.at || 0, dur = o.dur || 1.3;
    this.add(t => {
      const p = E.outExpo(P(t, at, dur));
      arc.style.strokeDashoffset = (C * (1 - v * p)).toFixed(2);
      host.querySelector('.g-val').textContent = money((o.value || 0) * p, o);
    });
    return this;
  };

  /* ---------------- 堆叠条（stacked） ---------------- */
  MK.prototype.stacked = function (sel, o = {}) {
    const host = hostOf(this, sel);
    const rows = o.rows || []; // [{label, parts:[{value,label}]}]
    const st = styleOf(o.style);
    const colors = [st.hot, st.bar, 'var(--accent2, #F2C14E)', '#5B6270', '#8A9099'];
    host.textContent = '';
    rows.forEach((r, i) => {
      const rowEl = document.createElement('div');
      rowEl.className = 'st-row';
      rowEl.style.marginBottom = '26px';
      const head = document.createElement('div');
      head.style.cssText = 'display:flex;justify-content:space-between;font-size:22px;color:var(--muted);margin-bottom:12px';
      const name = document.createElement('span');
      name.textContent = r.label == null ? '' : String(r.label);
      const total = document.createElement('span');
      total.className = 'st-total mk-num';
      total.textContent = '0';
      head.append(name, total);
      const bar = document.createElement('div');
      bar.style.cssText = 'display:flex;gap:3px;height:26px;border-radius:6px;overflow:hidden';
      r.parts.forEach((pp, j) => {
        const seg = document.createElement('div');
        seg.className = 'st-part st-' + i + '-' + j;
        seg.style.background = colors[j % colors.length];
        seg.style.width = '0%';
        bar.appendChild(seg);
      });
      rowEl.append(head, bar);
      host.appendChild(rowEl);
    });
    const at = o.at || 0, dur = o.dur || 1;
    this.add(t => {
      const p = E.outExpo(P(t, at, dur));
      rows.forEach((r, i) => {
        const total = r.parts.reduce((s, x) => s + x.value, 0) || 1;
        r.parts.forEach((part, j) => {
          const el = host.querySelector('.st-' + i + '-' + j);
          el.style.width = (part.value / total * 100 * p).toFixed(2) + '%';
        });
        const tot = host.querySelectorAll('.st-total')[i];
        if (tot) tot.textContent = Math.round(total * p).toLocaleString('en-US');
      });
    });
    return this;
  };

  /* ---------------- 漏斗（funnel） ---------------- */
  MK.prototype.funnel = function (sel, o = {}) {
    const host = hostOf(this, sel);
    const data = o.data || [];
    const st = styleOf(o.style);
    const max = Math.max.apply(null, data.map(d => d.value)) || 1;
    host.textContent = '';
    data.forEach((d, i) => {
      const rowEl = document.createElement('div');
      rowEl.className = 'fn-row';
      rowEl.style.cssText = 'display:flex;align-items:center;gap:22px;margin-bottom:18px';
      const lab = document.createElement('div');
      lab.style.cssText = 'width:180px;font-size:22px;color:var(--muted);text-align:right';
      lab.textContent = d.label == null ? '' : String(d.label);
      const bar = document.createElement('div');
      bar.className = 'fn-bar';
      bar.style.cssText = 'height:52px;border-radius:4px;width:0%';
      bar.style.backgroundColor = i === 0 ? st.hot : st.bar;
      const val = document.createElement('div');
      val.className = 'fn-val mk-num';
      val.style.cssText = 'font-size:26px;opacity:0';
      val.textContent = '0';
      rowEl.append(lab, bar, val);
      host.appendChild(rowEl);
    });
    const at = o.at || 0, dur = o.dur || .9, stagger = o.stagger == null ? .16 : o.stagger;
    const bars = [...host.querySelectorAll('.fn-bar')];
    const vals = [...host.querySelectorAll('.fn-val')];
    this.add(t => {
      data.forEach((d, i) => {
        const p = E.outExpo(P(t, at + i * stagger, dur));
        bars[i].style.width = (d.value / max * 74 * p).toFixed(2) + '%';
        vals[i].textContent = Math.round(d.value * p).toLocaleString('en-US');
        vals[i].style.opacity = clamp(p * 2).toFixed(2);
      });
    });
    return this;
  };

  /* ---------------- 热力格子（heat） ---------------- */
  MK.prototype.heat = function (sel, o = {}) {
    const host = hostOf(this, sel);
    const rows = o.rows || [], cols = o.cols || [];
    const cells = o.data || [];
    host.textContent = '';
    const gridEl = document.createElement('div');
    gridEl.style.cssText = 'display:grid;grid-template-columns:120px repeat(' + cols.length + ',1fr);gap:6px';
    gridEl.appendChild(document.createElement('div'));
    cols.forEach(c => {
      const head = document.createElement('div');
      head.style.cssText = 'font-size:18px;color:var(--muted);text-align:center';
      head.textContent = c == null ? '' : String(c);
      gridEl.appendChild(head);
    });
    rows.forEach((r, i) => {
      const rowName = document.createElement('div');
      rowName.style.cssText = 'font-size:20px;color:var(--muted);display:flex;align-items:center';
      rowName.textContent = r == null ? '' : String(r);
      gridEl.appendChild(rowName);
      cols.forEach((c, j) => {
        const v = (cells[i] || [])[j] || 0;
        const cell = document.createElement('div');
        cell.className = 'ht-cell';
        cell.style.cssText = 'aspect-ratio:2/1;border-radius:4px;background:var(--accent);opacity:0';
        cell.dataset.v = String(v);
        gridEl.appendChild(cell);
      });
    });
    host.appendChild(gridEl);
    const all = [...host.querySelectorAll('.ht-cell')];
    const max = Math.max.apply(null, all.map(e => +e.dataset.v)) || 1;
    const at = o.at || 0, dur = o.dur || 1.1;
    this.add(t => {
      all.forEach((e, i) => {
        const p = E.outCubic(P(t, at + i * .012, dur * .6));
        e.style.opacity = (clamp(p) * (0.08 + +e.dataset.v / max * 0.82)).toFixed(3);
      });
    });
    return this;
  };

  /* ---------------- 迷你走势（spark） ---------------- */
  MK.prototype.spark = function (sel, o = {}) {
    const host = hostOf(this, sel);
    const data = o.data || [], st = styleOf(o.style);
    const { w, h } = sizeOf(host, 420, 120);
    const max = Math.max.apply(null, data.map(d => d.value)) || 1;
    const min = Math.min.apply(null, data.map(d => d.value));
    const X = i => i * (w - 12) / Math.max(1, data.length - 1) + 6;
    const Y = v => h - 10 - (v - min) / (max - min || 1) * (h - 26);
    const d = data.map((p, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.value).toFixed(1)).join(' ');
    host.textContent = '';
    const NS2 = 'http://www.w3.org/2000/svg';
    const svgS = document.createElementNS(NS2, 'svg');
    svgS.setAttribute('width', w); svgS.setAttribute('height', h);
    const spPath = document.createElementNS(NS2, 'path');
    spPath.setAttribute('class', 'sp-p'); spPath.setAttribute('d', d);
    spPath.setAttribute('fill', 'none'); spPath.setAttribute('stroke', st.hot);
    spPath.setAttribute('stroke-width', '4'); spPath.setAttribute('stroke-linecap', 'round');
    svgS.appendChild(spPath);
    const spVal = document.createElement('div');
    spVal.className = 'sp-v mk-num';
    spVal.style.cssText = 'position:absolute;right:0;top:-6px;font-size:' + Math.round(o.size || 46) + 'px;font-weight:600';
    spVal.textContent = '0';
    host.append(svgS, spVal);
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    const path = host.querySelector('.sp-p');
    const len = path.getTotalLength ? path.getTotalLength() : 1000;
    path.style.strokeDasharray = len + ' ' + len;
    const at = o.at || 0, dur = o.dur || 1.2;
    this.add(t => {
      const p = E.inOutCubic(P(t, at, dur));
      path.style.strokeDashoffset = (len * (1 - p)).toFixed(2);
      const last = data[data.length - 1];
      if (last) host.querySelector('.sp-v').textContent = money(last.value * p, o);
    });
    return this;
  };

  /* ---------------- 统一入口：mk.chart(kind, sel, data, opts) ---------------- */
  MK.prototype.chart = function (kind, sel, data, o = {}) {
    const host = hostOf(this, sel);
    switch (kind) {
      case 'barsV': return this.bars(host, Object.assign({ data }, o));
      case 'barsH': return this.bars(host, Object.assign({ data, horizontal: true }, o));
      case 'line': return this.line(host, Object.assign({ data }, o));
      case 'area': return this.line(host, Object.assign({ data, areaOpacity: o.areaOpacity || .28 }, o));
      case 'donut': return this.donut(host, Object.assign({ value: data, max: o.max || 100 }, o));
      case 'gauge': return this.gauge(host, Object.assign({ value: data, max: o.max || 100 }, o));
      case 'stacked': return this.stacked(host, Object.assign({ rows: data }, o));
      case 'funnel': return this.funnel(host, Object.assign({ data }, o));
      case 'heat': return this.heat(host, o);
      case 'spark': return this.spark(host, Object.assign({ data }, o));
      default: return this.bars(host, Object.assign({ data }, o));
    }
  };

  /* ---------------- 表格 10 种样式 ---------------- */
  const TSTYLES = {
    plain: {},
    zebra: { zebra: true },
    ruled: { bordered: false, ruled: true },
    card: { card: true },
    pill: { pill: true },
    heat: { heat: true },
    barcell: { cellBar: 2 },
    rank: { rank: true },
    delta: { delta: true },
    matrix: { matrix: true }
  };

  MK.prototype.tableStyle = function (style, sel, o = {}) {
    const host = hostOf(this, sel);
    const spec = TSTYLES[style] || {};
    const head = o.head || [], rows = o.rows || [];
    const density = o.density || 'normal';
    const pad = density === 'compact' ? '12px 16px' : density === 'airy' ? '26px 20px' : '18px 20px';
    const fs = density === 'compact' ? 22 : 25;

    host.textContent = '';
    const tableEl = document.createElement('table');
    tableEl.className = 'mk-table';
    tableEl.style.fontSize = fs + 'px';
    if (head.length) {
      const thead = document.createElement('thead');
      const htr = document.createElement('tr');
      head.forEach(hd => {
        const th = document.createElement('th');
        th.textContent = hd == null ? '' : String(hd);
        htr.appendChild(th);
      });
      thead.appendChild(htr);
      tableEl.appendChild(thead);
    }
    const tbody = document.createElement('tbody');
    rows.forEach((r, i) => {
      const tr = document.createElement('tr');
      if (spec.pill && i === (o.hot == null ? 1 : o.hot)) tr.className = 'hotrow';
      r.forEach((c, j) => {
        const td = document.createElement('td');
        td.style.padding = pad;
        if (j === 0) td.className = 'cn';
        if (spec.rank && j === 0) {
          const rk = document.createElement('span');
          rk.className = 'rk';
          rk.textContent = String(i + 1);
          td.appendChild(rk);
        } else if (spec.delta && j === 1) {
          const text = c == null ? '' : String(c);
          const num = parseFloat(text.replace(/[^0-9.+-]/g, '')) || 0;
          const span = document.createElement('span');
          span.style.color = num >= 0 ? 'var(--ok, #4CC38A)' : 'var(--accent)';
          span.textContent = (num >= 0 ? '+' : '') + text;
          td.appendChild(span);
        } else {
          td.textContent = c == null ? '' : String(c);
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    tableEl.appendChild(tbody);
    host.appendChild(tableEl);

    const table = host.querySelector('table');
    const trs = [...host.querySelectorAll('tbody tr')];
    if (spec.zebra) trs.forEach((tr, i) => { if (i % 2) tr.style.background = 'rgba(255,255,255,.025)'; });
    if (spec.card) {
      table.style.background = 'var(--panel)';
      table.style.borderRadius = '18px';
      table.style.overflow = 'hidden';
      table.style.padding = '8px 6px';
    }
    if (spec.ruled) host.querySelectorAll('td').forEach((td, i) => { td.style.borderRight = '1px solid var(--line)'; });
    if (spec.pill) {
      host.querySelectorAll('tr.hotrow td').forEach(td => {
        td.style.background = 'rgba(232,86,58,.12)';
      });
      const hotRow = host.querySelector('tr.hotrow');
      if (hotRow) { hotRow.querySelector('td:first-child').style.borderRadius = '10px 0 0 10px'; hotRow.querySelector('td:last-child').style.borderRadius = '0 10px 10px 0'; }
    }
    if (spec.pill) host.querySelectorAll('tr.hotrow td').forEach(td => { td.style.color = 'var(--accent)'; });
    if (spec.rank) host.querySelectorAll('.rk').forEach(s => { s.style.cssText = 'display:inline-flex;width:34px;height:34px;align-items:center;justify-content:center;border:1px solid var(--line);border-radius:50%;font-size:18px;color:var(--muted)'; });
    if (spec.heat) {
      const nums = rows.map(r => parseFloat(String(r[1]).replace(/[^0-9.]/g, '')) || 0);
      const mx = Math.max.apply(null, nums) || 1;
      trs.forEach((tr, i) => { tr.querySelectorAll('td').forEach(td => { td.style.background = 'rgba(232,86,58,' + (nums[i] / mx * .18).toFixed(3) + ')'; }); });
    }

    const at = o.at || 0, dur = o.dur || .5, stagger = o.stagger == null ? .09 : o.stagger;
    this.add(t => {
      trs.forEach((tr, i) => {
        const p = clamp(P(t, at + i * stagger, dur));
        tr.style.opacity = (0.001 + E.outCubic(p)).toFixed(3);
        tr.style.transform = 'translateY(' + ((1 - E.outCubic(p)) * 16).toFixed(2) + 'px)';
      });
      const th = host.querySelector('thead');
      if (th) th.style.opacity = clamp(P(t, at - .1, .3) * 1.4).toFixed(2);
    });
    return this;
  };

  MK.STYLES = STYLES;
})();

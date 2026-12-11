/* ============================================================
   MotionKit v2 · motion-data.js
   数据可视化组件：柱状 / 折线（面积）/ 环形 / KPI / 表格 / 时间轴
   依赖 motion-kit.js（先加载）+ motion-kit.css
   所有数值都由 t 推导：进度 p = (t-at)/dur。
   ============================================================ */
(function () {
  'use strict';
  const MK = window.MotionKit;
  if (!MK) throw new Error('motion-data.js needs motion-kit.js first');
  const { clamp, lerp, P, E } = MK;

  const fmtNum = (v, o) => {
    const dec = o.decimals == null ? 0 : o.decimals;
    const n = (o.sep === false ? v : v).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    return (o.prefix || '') + n + (o.suffix || '');
  };
  const sizeOf = (host, w, h) => ({ w: host.clientWidth || w || 1200, h: host.clientHeight || h || 480 });

  /* ---------------- 柱状 ---------------- */
  MK.prototype.bars = function (sel, o = {}) {
    const host = typeof sel === 'string' ? this.root.querySelector(sel) : sel;
    const data = o.data || [];
    const max = o.max == null ? Math.max.apply(null, data.map(d => d.value)) * 1.12 : o.max;
    const horizontal = !!o.horizontal;
    host.innerHTML = '';
    host.style.setProperty('--gap', (o.gap || 34) + 'px');
    host.style.setProperty('--bar', o.barColor || '#2B3038');

    if (horizontal) {
      host.textContent = '';
      const row = document.createElement('div');
      row.className = 'mk-bars-h';
      row.style.cssText = '--lw:' + (o.labelWidth || 240) + 'px;--vw:' + (o.valueWidth || 130) + 'px';
      host.appendChild(row);
      const items = data.map((d) => {
        const r = document.createElement('div');
        r.className = 'mk-row';
        const lab = document.createElement('div');
        lab.className = 'mk-lab';
        lab.textContent = d.label == null ? '' : String(d.label);
        const track = document.createElement('div');
        track.className = 'mk-track';
        const fill = document.createElement('i');
        if (d.hot) fill.className = 'hot';
        track.appendChild(fill);
        const val = document.createElement('div');
        val.className = 'mk-val mk-num';
        val.textContent = '0';
        r.append(lab, track, val);
        row.appendChild(r);
        return r;
      });
      const at = o.at || 0, dur = o.dur || .7, stagger = o.stagger == null ? .13 : o.stagger;
      this.add(t => {
        items.forEach((r, i) => {
          const p = E.outExpo(P(t, at + i * stagger, dur));
          const v = data[i].value * p;
          r.querySelector('i').style.width = (v / max * 100).toFixed(2) + '%';
          r.querySelector('.mk-val').textContent = fmtNum(v, o);
          r.style.opacity = clamp(P(t, at + i * stagger, .25) * 1.4).toFixed(2);
          r.style.transform = 'translateX(' + ((1 - clamp(P(t, at + i * stagger, .5))) * -18).toFixed(2) + 'px)';
        });
      });
      return this;
    }

    host.textContent = '';
    const row = document.createElement('div');
    row.className = 'mk-bars';
    row.style.paddingBottom = '44px';
    host.appendChild(row);
    const items = data.map((d) => {
      const b = document.createElement('div');
      b.className = 'mk-bar';
      const track = document.createElement('div');
      track.className = 'mk-bar-track';
      track.style.cssText = 'flex:1;width:100%;display:flex;align-items:flex-end;position:relative';
      const val = document.createElement('div');
      val.className = 'mk-bar-val mk-num';
      val.style.cssText = 'position:absolute;left:0;right:0;text-align:center;margin:0;bottom:0;transform:translateY(-12px)';
      val.textContent = '0';
      const fill = document.createElement('div');
      fill.className = 'mk-bar-fill' + (d.hot ? ' hot' : '');
      track.append(val, fill);
      const lab = document.createElement('div');
      lab.className = 'mk-bar-lab';
      lab.textContent = d.label == null ? '' : String(d.label);
      b.append(track, lab);
      b.style.height = '100%';
      b.style.display = 'flex';
      b.style.flexDirection = 'column';
      b.style.justifyContent = 'flex-end';
      row.appendChild(b);
      return b;
    });
    if (o.axis !== false) {
      const ax = document.createElement('div');
      ax.className = 'mk-axis';
      ax.style.bottom = '40px';
      host.appendChild(ax);
    }
    const at = o.at || 0, dur = o.dur || .7, stagger = o.stagger == null ? .12 : o.stagger;
    this.add(t => {
      items.forEach((b, i) => {
        const p = E.outExpo(P(t, at + i * stagger, dur));
        const v = data[i].value * p;
        const pct = (v / max * 100);
        const fill = b.querySelector('.mk-bar-fill');
        fill.style.height = pct.toFixed(2) + '%';
        const lab = b.querySelector('.mk-bar-val');
        lab.textContent = fmtNum(v, o);
        lab.style.bottom = pct.toFixed(2) + '%';
        lab.style.opacity = clamp(p * 2).toFixed(2);
        b.style.opacity = clamp(P(t, at + i * stagger, .2) * 1.5).toFixed(2);
      });
    });
    return this;
  };

  /* ---------------- 折线 / 面积 ---------------- */
  MK.prototype.line = function (sel, o = {}) {
    const host = typeof sel === 'string' ? this.root.querySelector(sel) : sel;
    const data = o.data || [];
    const { w, h } = sizeOf(host, o.w, o.h);
    const padT = o.padTop == null ? 60 : o.padTop, padB = o.padBottom == null ? 70 : o.padBottom;
    const padL = o.padLeft == null ? 24 : o.padLeft, padR = o.padRight == null ? 24 : o.padRight;
    const max = o.max == null ? Math.max.apply(null, data.map(d => d.value)) * 1.1 : o.max;
    const min = o.min == null ? 0 : o.min;
    const X = i => padL + (data.length === 1 ? 0 : i * (w - padL - padR) / (data.length - 1));
    const Y = v => h - padB - (v - min) / (max - min) * (h - padT - padB);
    const pts = data.map((d, i) => [X(i), Y(d.value)]);
    const dLine = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    const dArea = dLine + ' L' + pts[pts.length - 1][0].toFixed(1) + ' ' + (h - padB) + ' L' + pts[0][0].toFixed(1) + ' ' + (h - padB) + ' Z';
    const color = MK.color(o.color, 'var(--accent)');
    const NSL = 'http://www.w3.org/2000/svg';

    host.textContent = '';
    const svg = document.createElementNS(NSL, 'svg');
    svg.setAttribute('width', w); svg.setAttribute('height', h);
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.style.overflow = 'visible';
    for (let i = 0; i <= 4; i++) {
      const y = padT + i * (h - padT - padB) / 4;
      const gridLine = document.createElementNS(NSL, 'line');
      gridLine.setAttribute('x1', padL); gridLine.setAttribute('y1', y);
      gridLine.setAttribute('x2', w - padR); gridLine.setAttribute('y2', y);
      gridLine.setAttribute('stroke', '#22262d'); gridLine.setAttribute('stroke-width', '1');
      svg.appendChild(gridLine);
    }
    const areaElNew = document.createElementNS(NSL, 'path');
    areaElNew.setAttribute('class', 'mk-area'); areaElNew.setAttribute('d', dArea);
    areaElNew.setAttribute('fill', color); areaElNew.setAttribute('opacity', '0');
    const lineElNew = document.createElementNS(NSL, 'path');
    lineElNew.setAttribute('class', 'mk-linepath'); lineElNew.setAttribute('d', dLine);
    lineElNew.setAttribute('fill', 'none'); lineElNew.setAttribute('stroke', color);
    lineElNew.setAttribute('stroke-width', '5'); lineElNew.setAttribute('stroke-linecap', 'round');
    lineElNew.setAttribute('stroke-linejoin', 'round');
    svg.append(areaElNew, lineElNew);
    host.appendChild(svg);
    const lineEl = svg.querySelector('.mk-linepath'), areaEl = svg.querySelector('.mk-area');
    const len = pts.reduce((s, p, i) => i ? s + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0, 0);
    lineEl.style.strokeDasharray = len + ' ' + len;
    lineEl.style.strokeDashoffset = len;

    const dots = pts.map((p, i) => {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      const anchor = i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle';
      const NS = 'http://www.w3.org/2000/svg';
      const dot = document.createElementNS(NS, 'circle');
      dot.setAttribute('cx', p[0]); dot.setAttribute('cy', p[1]); dot.setAttribute('r', '9');
      dot.setAttribute('fill', 'var(--bg)'); dot.setAttribute('stroke', color); dot.setAttribute('stroke-width', '4');
      const vTxt = document.createElementNS(NS, 'text');
      vTxt.setAttribute('x', i === 0 ? p[0] + 2 : p[0]); vTxt.setAttribute('y', p[1] - 26);
      vTxt.setAttribute('text-anchor', anchor); vTxt.setAttribute('font-family', 'Avenir Next,Helvetica Neue,sans-serif');
      vTxt.setAttribute('font-size', '26'); vTxt.setAttribute('font-weight', '600'); vTxt.setAttribute('fill', 'var(--fg)');
      vTxt.textContent = fmtNum(data[i].value, o);
      const lTxt = document.createElementNS(NS, 'text');
      lTxt.setAttribute('x', p[0]); lTxt.setAttribute('y', h - padB + 46);
      lTxt.setAttribute('text-anchor', anchor); lTxt.setAttribute('font-family', 'PingFang SC,sans-serif');
      lTxt.setAttribute('font-size', '24'); lTxt.setAttribute('fill', 'var(--muted)');
      lTxt.textContent = data[i].label == null ? '' : String(data[i].label);
      g.append(dot, vTxt, lTxt);
      g.style.opacity = '0';
      svg.appendChild(g);
      return g;
    });

    const at = o.at || 0, dur = o.dur || 1.4;
    this.add(t => {
      const p = E.inOutCubic(P(t, at, dur));
      lineEl.style.strokeDashoffset = (len * (1 - p)).toFixed(2);
      areaEl.style.opacity = (clamp((p - .35) / .65) * (o.areaOpacity == null ? .16 : o.areaOpacity)).toFixed(3);
      dots.forEach((g, i) => {
        const q = clamp((p - i / Math.max(1, dots.length) * .75) / .25);
        g.style.opacity = q.toFixed(2);
        g.style.transform = 'translateY(' + ((1 - q) * 8).toFixed(2) + 'px)';
      });
    });
    return this;
  };

  /* ---------------- 环形 ---------------- */
  MK.prototype.donut = function (sel, o = {}) {
    const host = typeof sel === 'string' ? this.root.querySelector(sel) : sel;
    const { w, h } = sizeOf(host, o.w, o.h);
    const size = Math.min(w, h), r = size / 2 - (o.thickness || 26) / 2 - 8;
    const cx = w / 2, cy = h / 2, C = 2 * Math.PI * r;
    const value = o.value || 0, max = o.max || 100;
    const color = MK.color(o.color, 'var(--accent)');
    host.textContent = '';
    const NS = 'http://www.w3.org/2000/svg';
    const svgD = document.createElementNS(NS, 'svg');
    svgD.setAttribute('width', w); svgD.setAttribute('height', h); svgD.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    const ring = document.createElementNS(NS, 'circle');
    ring.setAttribute('cx', cx); ring.setAttribute('cy', cy); ring.setAttribute('r', r);
    ring.setAttribute('fill', 'none'); ring.setAttribute('stroke', '#23272E'); ring.setAttribute('stroke-width', o.thickness || 26);
    const arcD = document.createElementNS(NS, 'circle');
    arcD.setAttribute('class', 'mk-arc'); arcD.setAttribute('cx', cx); arcD.setAttribute('cy', cy); arcD.setAttribute('r', r);
    arcD.setAttribute('fill', 'none'); arcD.setAttribute('stroke', color); arcD.setAttribute('stroke-width', o.thickness || 26);
    arcD.setAttribute('stroke-linecap', 'round'); arcD.setAttribute('transform', 'rotate(-90 ' + cx + ' ' + cy + ')');
    svgD.append(ring, arcD);
    const mid = document.createElement('div');
    mid.style.cssText = 'position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center';
    const num = document.createElement('div');
    num.className = 'mk-num mk-donut-v';
    num.style.cssText = 'font-size:' + Math.round(size * .2) + 'px;font-weight:600';
    num.textContent = '0';
    mid.appendChild(num);
    if (o.label) {
      const lab = document.createElement('div');
      lab.style.cssText = 'margin-top:10px;font-size:24px;color:var(--muted);letter-spacing:.04em';
      lab.textContent = String(o.label);
      mid.appendChild(lab);
    }
    host.append(svgD, mid);
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    const arc = host.querySelector('.mk-arc');
    arc.style.strokeDasharray = C + ' ' + C;
    const at = o.at || 0, dur = o.dur || 1.4;
    this.add(t => {
      const p = E.outExpo(P(t, at, dur));
      const v = value * p;
      arc.style.strokeDashoffset = (C * (1 - clamp(v / max))).toFixed(2);
      host.querySelector('.mk-donut-v').textContent = fmtNum(v, o);
    });
    return this;
  };

  /* ---------------- KPI 组 ---------------- */
  MK.prototype.kpis = function (sel, o = {}) {
    const host = typeof sel === 'string' ? this.root.querySelector(sel) : sel;
    const items = o.items || [];
    host.classList.add('mk-kpis');
    host.style.setProperty('--cols', o.cols || items.length);
    host.style.setProperty('--g', (o.gap || 64) + 'px');
    host.textContent = '';
    items.forEach(it => {
      const cell = document.createElement('div');
      cell.className = 'mk-kpi' + (it.hot ? ' hot' : '');
      const v = document.createElement('div');
      v.className = 'v';
      const n = document.createElement('span');
      n.className = 'n';
      n.textContent = '0';
      v.appendChild(n);
      if (it.suffix) {
        const small = document.createElement('small');
        small.textContent = String(it.suffix);
        v.appendChild(small);
      }
      const k = document.createElement('div');
      k.className = 'k';
      k.textContent = it.label == null ? '' : String(it.label);
      cell.append(v, k);
      host.appendChild(cell);
    });
    const at = o.at || 0, dur = o.dur || 1.3, stagger = o.stagger == null ? .14 : o.stagger;
    const nodes = [...host.children];
    this.add(t => {
      nodes.forEach((el, i) => {
        const p = E.outExpo(P(t, at + i * stagger, dur));
        el.querySelector('.n').textContent = fmtNum(items[i].value * p, { decimals: items[i].decimals, sep: items[i].sep });
        el.style.opacity = clamp(P(t, at + i * stagger, .3) * 1.6).toFixed(2);
        el.style.transform = 'translateY(' + ((1 - clamp(P(t, at + i * stagger, .5))) * 14).toFixed(2) + 'px)';
        el.style.borderTopColor = items[i].hot && P(t, at + i * stagger, .4) > .5 ? 'var(--accent)' : '';
      });
    });
    return this;
  };

  /* ---------------- 表格 ---------------- */
  MK.prototype.table = function (sel, o = {}) {
    const host = typeof sel === 'string' ? this.root.querySelector(sel) : sel;
    const head = o.head || [], rows = o.rows || [];
    const barsCol = o.cellBar; // 列号：在该列下面画数值条
    host.textContent = '';
    const tableEl = document.createElement('table');
    tableEl.className = 'mk-table';
    const thead = document.createElement('thead');
    const htr = document.createElement('tr');
    head.forEach(hd => {
      const th = document.createElement('th');
      const isObj = hd && typeof hd === 'object';
      if (isObj && hd.align) th.style.textAlign = 'right';
      th.textContent = String(isObj ? (hd.label == null ? '' : hd.label) : (hd == null ? '' : hd));
      htr.appendChild(th);
    });
    thead.appendChild(htr);
    const tbody = document.createElement('tbody');
    tableEl.append(thead, tbody);
    host.appendChild(tableEl);
    const colMax = {};
    if (barsCol != null) {
      const vals = rows.map(r => parseFloat(String(r[barsCol]).replace(/[^0-9.\-]/g, '')) || 0);
      colMax[barsCol] = Math.max.apply(null, vals) || 1;
    }
    const trs = rows.map((r, i) => {
      const tr = document.createElement('tr');
      if (o.hot === i || (Array.isArray(o.hot) && o.hot.includes(i))) tr.className = 'hot';
      r.forEach((c, j) => {
        const td = document.createElement('td');
        if (j === 0) td.className = 'cn';
        td.textContent = c == null ? '' : String(c);
        if (barsCol === j) {
          const bar = document.createElement('i');
          bar.className = 'cellbar-el';
          bar.style.cssText = 'position:absolute;left:20px;bottom:6px;height:3px;background:var(--accent);opacity:.5;width:0';
          td.appendChild(bar);
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
      return tr;
    });

    const at = o.at || 0, dur = o.dur || .55, stagger = o.stagger == null ? .1 : o.stagger;
    const headEl = host.querySelector('thead tr');
    this.add(t => {
      headEl.style.opacity = clamp(P(t, at - .1, .3) * 1.4).toFixed(2);
      trs.forEach((tr, i) => {
        const p = clamp(P(t, at + i * stagger, dur));
        const e = E.outCubic(p);
        tr.style.opacity = (0.001 + e).toFixed(3);
        tr.style.transform = 'translateY(' + ((1 - e) * 20).toFixed(2) + 'px)';
        const ce = tr.querySelector('.cellbar-el');
        if (ce) {
          const v = parseFloat(String(rows[i][barsCol]).replace(/[^0-9.\-]/g, '')) || 0;
          ce.style.width = (v / colMax[barsCol] * 62).toFixed(2) + '%';
        }
      });
      if (o.markAt != null) {
        const k = P(t, o.markAt, .4);
        trs.forEach((tr, i) => {
          if (o.hot === i || (Array.isArray(o.hot) && o.hot.includes(i))) {
            tr.style.background = 'rgba(232,86,58,' + (k * .1).toFixed(3) + ')';
          }
        });
      }
    });
    return this;
  };

  /* ---------------- 有序清单 ---------------- */
  MK.prototype.list = function (sel, o = {}) {
    const host = typeof sel === 'string' ? this.root.querySelector(sel) : sel;
    const items = o.items || [];
    host.textContent = '';
    items.forEach((it, i) => {
      const row = document.createElement('div');
      row.className = 'mk-li';
      row.style.cssText = 'display:grid;grid-template-columns:88px 1fr;gap:24px;align-items:baseline;padding:26px 0;border-top:1px solid var(--line)';
      const idx = document.createElement('div');
      idx.className = 'mk-num';
      idx.style.cssText = 'font-size:22px;color:var(--accent);letter-spacing:.12em';
      idx.textContent = String(i + 1).padStart(2, '0');
      const right = document.createElement('div');
      const title = document.createElement('div');
      title.style.cssText = 'font-size:34px;font-weight:600;letter-spacing:-.01em';
      title.textContent = (it || {}).title == null ? '' : String(it.title);
      right.appendChild(title);
      if (it && it.body) {
        const body = document.createElement('div');
        body.style.cssText = 'margin-top:12px;font-size:24px;color:var(--muted);line-height:1.5';
        body.textContent = String(it.body);
        right.appendChild(body);
      }
      row.append(idx, right);
      host.appendChild(row);
    });
    const nodes = [...host.children];
    const at = o.at || 0, stagger = o.stagger == null ? .18 : o.stagger;
    nodes.forEach((n, i) => this.reveal(n, { at: at + i * stagger, dur: .6, kind: 'up', dist: 26 }));
    return this;
  };

  /* ---------------- 年份轴 ---------------- */
  MK.prototype.timeline = function (sel, o = {}) {
    const host = typeof sel === 'string' ? this.root.querySelector(sel) : sel;
    const items = o.items || [];
    host.textContent = '';
    const wrapTl = document.createElement('div');
    wrapTl.style.cssText = 'position:relative;height:100%;display:flex;align-items:center';
    const ruleEl = document.createElement('div');
    ruleEl.className = 'mk-tl-rule';
    ruleEl.style.cssText = 'position:absolute;left:0;right:0;top:50%;height:2px;background:var(--line);transform-origin:left';
    wrapTl.appendChild(ruleEl);
    items.forEach(it => {
      const cell = document.createElement('div');
      cell.className = 'mk-tl-item';
      cell.style.cssText = 'flex:1;position:relative;display:flex;flex-direction:column;align-items:center;gap:22px;text-align:center';
      const title = document.createElement('div');
      title.style.cssText = 'font-size:30px;font-weight:600;order:1';
      title.textContent = (it || {}).title == null ? '' : String(it.title);
      const dot = document.createElement('div');
      dot.style.cssText = 'width:14px;height:14px;border-radius:50%;background:var(--accent);order:2;position:relative;top:-8px';
      const year = document.createElement('div');
      year.className = 'mk-num';
      year.style.cssText = 'font-size:22px;color:var(--muted);letter-spacing:.1em;order:3';
      year.textContent = (it || {}).year == null ? '' : String(it.year);
      cell.append(title, dot, year);
      wrapTl.appendChild(cell);
    });
    host.appendChild(wrapTl);
    const rule = host.querySelector('.mk-tl-rule');
    const nodes = [...host.querySelectorAll('.mk-tl-item')];
    const at = o.at || 0;
    this.add(t => {
      const p = E.inOutExpo(P(t, at, o.dur || 1.1));
      rule.style.transform = 'scaleX(' + p.toFixed(4) + ')';
      nodes.forEach((n, i) => {
        const q = clamp((p - i / nodes.length * .8) / .2);
        n.style.opacity = q.toFixed(2);
        n.style.transform = 'translateY(' + ((1 - q) * 10).toFixed(2) + 'px)';
      });
    });
    return this;
  };
})();

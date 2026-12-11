/* ============================================================
   MotionKit · motion-presets.js
   50 个版面 / 50 个转场 / 50 种质感 + 预设总入口 mk.use(id)
   依赖：motion-kit.js, motion-data.js, motion-charts.js, presets.data.js
   ============================================================ */
(function () {
  'use strict';
  const MK = window.MotionKit;
  if (!MK) throw new Error('motion-presets.js needs motion-kit.js');
  const { clamp, lerp, P, E } = MK;
  const hostOf = (mk, sel) => (typeof sel === 'string' ? mk.root.querySelector(sel) : sel);

  /* ============================================================
     版面卡（10 种 × 5 种排布）
     ============================================================ */
  const ALIGN = {
    left: { pad: 'left', align: 'left', anchor: '0%' },
    center: { pad: 'left', align: 'center', anchor: '50%' },
    right: { pad: 'left', align: 'right', anchor: '100%' },
    split: { pad: 'left', align: 'left', anchor: '0%' },
    stack: { pad: 'left', align: 'left', anchor: '0%' }
  };

  /* 建元素的小工具：所有用户文本一律走 textContent，绝不拼进 innerHTML */
  function el(tag, cls, style, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (style) n.style.cssText = style;
    if (text != null) n.textContent = String(text);
    return n;
  }
  const asText = (v) => (v == null ? '' : String(v));

  MK.prototype.card = function (kind, sel, d = {}, o = {}) {
    const host = typeof sel === 'string' ? this.root.querySelector(sel) : sel;
    const st = ALIGN[o.style] || ALIGN.left;
    const d2 = d || {};
    const K = o.style === 'big' ? 1.16 : o.style === 'small' ? 0.84 : 1;
    const SZ = v => Math.round((o.size || v) * K);
    const center = st.align === 'center';

    host.textContent = '';
    const box = el('div', 'mk-card');
    box.style.cssText = 'position:absolute;inset:0;display:flex;flex-direction:column;justify-content:' +
      (o.style === 'center' ? 'center' : 'flex-start') + ';text-align:' + st.align;
    host.appendChild(box);

    switch (kind) {
      case 'title': {
        const k = el('div', 'c-kicker mk-kicker', (center ? 'margin:0 auto;' : '') + 'margin-top:' + (o.style === 'center' ? '0' : '14vh'));
        k.appendChild(el('i'));
        k.appendChild(document.createTextNode(asText(d2.kicker || 'KICKER')));
        box.appendChild(k);
        box.appendChild(el('h1', 'c-h mk-h1', 'font-size:' + SZ(132) + 'px;margin-top:28px;max-width:1500px', d2.title || '标题'));
        if (d2.lead) box.appendChild(el('p', 'c-lead mk-lead', 'margin-top:34px;max-width:900px;' + (center ? 'margin-left:auto;margin-right:auto' : ''), d2.lead));
        break;
      }
      case 'chapter': {
        box.appendChild(el('div', 'c-no mk-num', 'font-size:26px;letter-spacing:.3em;color:var(--accent)', d2.n || '01'));
        box.appendChild(el('div', 'c-rule', 'width:96px;height:2px;background:var(--accent);margin:26px 0 40px;transform-origin:' + (o.style === 'right' ? 'right' : 'left')));
        box.appendChild(el('h2', 'c-h mk-h1', 'font-size:' + SZ(108) + 'px;max-width:1300px', d2.title || '章节'));
        if (d2.sub) box.appendChild(el('p', 'c-lead mk-lead', 'margin-top:30px;max-width:880px', d2.sub));
        break;
      }
      case 'quote': {
        box.appendChild(el('p', 'c-q mk-quote', 'font-size:' + SZ(68) + 'px;max-width:1450px', d2.text || '一句话。'));
        if (d2.by) box.appendChild(el('div', 'c-by mk-meta', 'margin-top:44px', d2.by));
        break;
      }
      case 'bigNumber': {
        box.appendChild(el('div', 'c-bn mk-num', 'font-size:' + SZ(320) + 'px;line-height:.86;font-weight:600;letter-spacing:-.05em', d2.value || '00'));
        box.appendChild(el('div', 'c-bl', 'margin-top:26px;font-size:34px;color:var(--muted);letter-spacing:.02em', d2.label || '说明'));
        break;
      }
      case 'kpiWall': {
        const items = d2.items || [];
        const wall = el('div', 'c-kw', 'display:grid;grid-template-columns:repeat(' + items.length + ',1fr);gap:56px;width:100%;' + (o.style === 'stack' ? 'max-width:1200px' : ''));
        items.forEach(it => {
          const cell = el('div', 'c-kpi', 'border-top:2px solid var(--line);padding-top:24px;text-align:left');
          cell.appendChild(el('div', 'v mk-num', 'font-size:78px;font-weight:600', (it || {}).value));
          cell.appendChild(el('div', '', 'margin-top:14px;font-size:22px;color:var(--muted)', (it || {}).label));
          wall.appendChild(cell);
        });
        box.appendChild(wall);
        if (d2.cap) box.appendChild(el('p', 'c-cap mk-lead', 'margin-top:56px;max-width:900px', d2.cap));
        break;
      }
      case 'list': {
        if (d2.title) box.appendChild(el('h2', 'c-h mk-h2', 'font-size:' + SZ(64) + 'px;margin-bottom:44px', d2.title));
        const wrapList = el('div', '', 'width:100%;max-width:1200px');
        (d2.items || []).forEach((it, i) => {
          const row = el('div', 'c-li', 'display:grid;grid-template-columns:84px 1fr;gap:22px;padding:24px 0;border-top:1px solid var(--line);text-align:left');
          row.appendChild(el('div', 'mk-num', 'color:var(--accent);font-size:21px;letter-spacing:.14em', String(i + 1).padStart(2, '0')));
          const right = el('div');
          right.appendChild(el('div', '', 'font-size:33px;font-weight:600', (it || {}).title));
          if (it && it.body) right.appendChild(el('div', '', 'margin-top:10px;font-size:23px;color:var(--muted);line-height:1.5', it.body));
          row.appendChild(right);
          wrapList.appendChild(row);
        });
        box.appendChild(wrapList);
        break;
      }
      case 'timeline': {
        const row = el('div', '', 'width:100%;max-width:1400px;display:flex;align-items:center;position:relative;height:280px');
        row.appendChild(el('div', 'c-tl-rule', 'position:absolute;left:0;right:0;top:50%;height:2px;background:var(--line);transform-origin:left'));
        (d2.items || []).forEach(it => {
          const cell = el('div', 'c-tl', 'flex:1;text-align:center;display:flex;flex-direction:column;align-items:center;gap:18px');
          cell.appendChild(el('div', '', 'font-size:26px;font-weight:600', (it || {}).title));
          cell.appendChild(el('div', '', 'width:13px;height:13px;border-radius:50%;background:var(--accent)'));
          cell.appendChild(el('div', 'mk-num', 'font-size:20px;color:var(--muted);letter-spacing:.1em', (it || {}).year));
          row.appendChild(cell);
        });
        box.appendChild(row);
        break;
      }
      case 'compare': {
        const row = el('div', '', 'display:grid;grid-template-columns:1fr 1px 1fr;gap:60px;width:100%;max-width:1500px;align-items:start');
        const side = (data, accent) => {
          const col = el('div');
          col.appendChild(el('div', 'mk-meta', 'margin-bottom:22px;color:' + accent, (data || {}).label));
          col.appendChild(el('div', '', 'font-size:44px;font-weight:600;line-height:1.25', (data || {}).text));
          return col;
        };
        row.appendChild(side(d2.left, 'var(--muted)'));
        row.appendChild(el('div', '', 'background:var(--line);height:100%;min-height:260px'));
        row.appendChild(side(d2.right, 'var(--accent)'));
        box.appendChild(row);
        break;
      }
      case 'endcard': {
        const inner = el('div', '', 'margin-top:34vh');
        inner.appendChild(el('div', 'c-mark mk-num', 'font-size:26px;letter-spacing:.4em;color:var(--accent)', d2.mark || 'OPENFILM'));
        inner.appendChild(el('div', 'c-line', 'width:64px;height:2px;background:var(--line);margin:30px 0;' + (center ? 'margin-left:auto;margin-right:auto' : '')));
        inner.appendChild(el('div', '', 'font-size:24px;color:var(--muted);letter-spacing:.14em', d2.meta || 'MADE WITH MOTIONKIT'));
        box.appendChild(inner);
        break;
      }
      case 'lowerThird': {
        const row = el('div', '', 'position:absolute;left:0;bottom:0;display:flex;align-items:stretch;gap:0');
        row.appendChild(el('div', 'c-lt-bar', 'width:6px;background:var(--accent);transform-origin:top'));
        const body = el('div', '', 'padding:16px 30px 16px 24px;background:rgba(10,11,14,.82);backdrop-filter:blur(6px)');
        body.appendChild(el('div', '', 'font-size:38px;font-weight:600', d2.name || '姓名'));
        body.appendChild(el('div', '', 'margin-top:6px;font-size:20px;color:var(--muted);letter-spacing:.1em', d2.role || '身份'));
        row.appendChild(body);
        host.appendChild(row);
        break;
      }
      default:
        box.appendChild(el('h1', 'mk-h1', null, d2.title));
    }

    const at = o.at || 0;
    const q = s => host.querySelector(s);
    if (kind === 'lowerThird') {
      this.reveal(host.firstElementChild.firstElementChild, { at, dur: .5, kind: 'drawX', ease: 'outQuart' });
      this.reveal(host.firstElementChild.lastElementChild, { at: at + .1, dur: .55, kind: 'left', dist: 40 });
      return this;
    }
    if (q('.c-kicker')) { this.type(host.querySelector('.c-kicker'), { at, dur: .7, kind: 'tracking' }); this.reveal(host.querySelector('.c-kicker i'), { at: at + .35, dur: .6, kind: 'drawX' }); }
    if (q('.c-h')) this.type(q('.c-h'), { at: at + .12, dur: o.dur || .8, kind: o.hkind || 'maskUp', split: 'chars', stagger: .03 });
    if (q('.c-lead') || q('.c-cap')) this.reveal(q('.c-lead') || q('.c-cap'), { at: at + .55, dur: .65, kind: 'up', dist: 22 });
    if (q('.c-no')) this.reveal(q('.c-no'), { at, dur: .5, kind: 'fade' });
    if (q('.c-rule')) this.reveal(q('.c-rule'), { at: at + .1, dur: .7, kind: 'drawX', ease: 'inOutExpo' });
    if (q('.c-q')) this.type(q('.c-q'), { at, dur: .9, kind: 'maskUp', split: 'lines', stagger: .14 });
    if (q('.c-by')) this.reveal(q('.c-by'), { at: at + .7, dur: .6, kind: 'fade' });
    if (q('.c-bn')) { this.reveal(q('.c-bn'), { at, dur: .9, kind: 'slam' }); this.reveal(q('.c-bl'), { at: at + .3, dur: .6, kind: 'up', dist: 18 }); }
    if (q('.c-kpi')) this.reveal(host.querySelectorAll('.c-kpi'), { at, dur: .6, kind: 'up', dist: 20, each: .12 });
    if (q('.c-li')) this.reveal(host.querySelectorAll('.c-li'), { at, dur: .55, kind: 'up', dist: 18, each: .12 });
    if (q('.c-tl')) {
      this.reveal(q('.c-tl-rule'), { at, dur: 1, kind: 'drawX', ease: 'inOutExpo' });
      this.reveal(host.querySelectorAll('.c-tl'), { at: at + .2, dur: .5, kind: 'fade', each: .12 });
    }
    if (kind === 'compare') {
      this.reveal(host.querySelectorAll('.mk-card > div > div'), { at, dur: .6, kind: 'up', dist: 20, each: .14 });
    }
    if (q('.c-mark')) { this.reveal(q('.c-mark'), { at, dur: .7, kind: 'tracking' }); this.reveal(q('.c-line'), { at: at + .4, dur: .6, kind: 'drawX' }); }
    return this;
  };

  /* ============================================================
     质感（10 种 × 5 档）
     ============================================================ */
  MK.prototype.texture = function (kind, o = {}) {
    const op = o.opacity == null ? 1 : o.opacity;
    const mk = this;
    const add = (html, extra) => {
      const el = mk.build('<div class="mk-tex" style="position:absolute;inset:0;pointer-events:none;' + (extra || '') + '">' + html + '</div>', mk.root);
      el.style.opacity = String(op);
      return el;
    };
    switch (kind) {
      case 'grain': this.grain({ opacity: (o.opacity == null ? .05 : o.opacity), amount: o.amount || 26 }); break;
      case 'vignette': this.vignette({ strength: o.opacity }); break;
      case 'grid': {
        const s = o.size || 64;
        add('<div style="position:absolute;inset:0;background-image:linear-gradient(var(--line) 1px,transparent 1px),linear-gradient(90deg,var(--line) 1px,transparent 1px);background-size:' + s + 'px ' + s + 'px;opacity:' + (o.opacity == null ? .5 : o.opacity) + ';mask-image:radial-gradient(70% 70% at 50% 50%,#000 30%,transparent 100%)"></div>', 'opacity:1');
        break;
      }
      case 'dots': {
        const s = o.size || 28;
        add('<div style="position:absolute;inset:0;background-image:radial-gradient(var(--line) 1.6px,transparent 1.6px);background-size:' + s + 'px ' + s + 'px;opacity:' + (o.opacity == null ? .7 : o.opacity) + '"></div>', 'opacity:1');
        break;
      }
      case 'scanlines': {
        add('<div style="position:absolute;inset:0;background:repeating-linear-gradient(180deg,rgba(255,255,255,.06) 0 1px,transparent 1px ' + (o.gap || 4) + 'px);opacity:' + (o.opacity == null ? .5 : o.opacity) + '"></div>', 'opacity:1');
        break;
      }
      case 'gradient': {
        const ang = o.angle == null ? 20 : o.angle;
        add('<div style="position:absolute;inset:0;background:linear-gradient(' + ang + 'deg,var(--accent)0%,transparent 42%,transparent 100%);opacity:' + (o.opacity == null ? .16 : o.opacity) + '"></div>', 'opacity:1');
        break;
      }
      case 'paper': {
        const el = add('<div style="position:absolute;inset:0;background:radial-gradient(120% 90% at 20% 0%,rgba(255,255,255,.06),transparent 60%)"></div>', 'opacity:1');
        this.grain({ opacity: (o.opacity == null ? .03 : o.opacity), amount: 34 });
        break;
      }
      case 'halation': {
        add('<div style="position:absolute;inset:0;box-shadow:inset 0 0 160px 40px rgba(232,86,58,.22);opacity:' + (o.opacity == null ? 1 : o.opacity) + '"></div>', 'opacity:1');
        break;
      }
      case 'chromatic': {
        add('<div style="position:absolute;inset:0;box-shadow:inset 3px 0 0 rgba(255,40,80,.18),inset -3px 0 0 rgba(40,180,255,.18)"></div>', 'opacity:' + (o.opacity == null ? 1 : o.opacity));
        break;
      }
      case 'wash': {
        add('<div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.55),transparent 38%,transparent 70%,rgba(0,0,0,.45));opacity:' + (o.opacity == null ? 1 : o.opacity) + '"></div>', 'opacity:1');
        break;
      }
      default: break;
    }
    return this;
  };

  /* ============================================================
     转场（10 种 × 方向/色）
     ============================================================ */
  MK.prototype.transition2 = function (kind, o = {}) {
    const at = o.at || 0, inD = o.inDur == null ? .34 : o.inDur, hold = o.hold == null ? .06 : o.hold, outD = o.outDur == null ? .38 : o.outDur;
    const color = MK.color(o.color, '#08090C');
    const cover = t => clamp(1 - P(t, at, inD) + P(t, at + inD + hold, outD));
    const layer = (css) => {
      const d = document.createElement('div');
      d.style.cssText = 'position:absolute;inset:0;' + (css || '');
      d.style.backgroundColor = color;
      this.root.appendChild(d);
      return d;
    };
    switch (kind) {
      case 'push': {
        const el = layer();
        this.add(t => { el.style.transform = 'translateY(' + (-100 + E.inOutQuint(cover(t)) * 100).toFixed(2) + '%)'; });
        return this;
      }
      case 'zoom': {
        const el = layer('transform-origin:50% 50%');
        this.add(t => { el.style.transform = 'scale(' + (0.2 + cover(t) * 0.8).toFixed(3) + ')'; el.style.opacity = (cover(t) > .01 ? 1 : 0); });
        return this;
      }
      case 'curtain': {
        const wrap = document.createElement('div');
        wrap.style.cssText = 'position:absolute;inset:0;display:flex;flex-direction:column';
        const a = document.createElement('i');
        a.style.cssText = 'flex:1'; a.style.transformOrigin = 'top';
        const b = document.createElement('i');
        b.style.cssText = 'flex:1'; b.style.transformOrigin = 'bottom';
        a.style.backgroundColor = color; b.style.backgroundColor = color;
        wrap.append(a, b);
        this.root.appendChild(wrap);
        this.add(t => { const c = cover(t); a.style.transform = 'scaleY(' + c.toFixed(3) + ')'; b.style.transform = 'scaleY(' + c.toFixed(3) + ')'; });
        return this;
      }
      case 'grid': {
        const n = o.n || 6;
        const el = document.createElement('div');
        el.style.cssText = 'position:absolute;inset:0;display:grid;grid-template-columns:repeat(' + n + ',1fr);grid-template-rows:repeat(' + n + ',1fr)';
        for (let i = 0; i < n * n; i++) {
          const tile = document.createElement('i');
          tile.style.backgroundColor = color;
          tile.style.transform = 'scale(0)';
          el.appendChild(tile);
        }
        this.root.appendChild(el);
        const cells = [...el.children];
        this.add(t => {
          const c = cover(t);
          cells.forEach((cell, i) => {
            const d = (i % n + Math.floor(i / n)) / (2 * n) * .25;
            cell.style.transform = 'scale(' + clamp(c * 1.35 - d).toFixed(3) + ')';
          });
        });
        return this;
      }
      case 'pixel': {
        const el = layer('clip-path:inset(0 0 0 0)');
        this.add(t => {
          const c = cover(t);
          const step = (1 - c) * 8;
          el.style.clipPath = 'inset(' + (step * 8).toFixed(1) + '% ' + (step * 6).toFixed(1) + '% ' + (step * 8).toFixed(1) + '% ' + (step * 6).toFixed(1) + '%)';
          el.style.transform = 'scale(1.02)';
        });
        return this;
      }
      case 'dissolve': {
        const el = document.createElement('canvas');
        el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;opacity:0';
        this.root.appendChild(el);
        const c = el.getContext('2d');
        const img = c.createImageData(160, 90);
        let last = -1;
        this.add(t => {
          const p = cover(t);
          el.style.opacity = p > .02 ? '1' : '0';
          const frame = Math.floor(t * 30);
          if (frame === last) return;
          last = frame;
          const d = img.data;
          for (let i = 0; i < d.length; i += 4) {
            const on = (Math.sin(i * .37 + frame * 1.7) * .5 + .5) < p ? 255 : 0;
            d[i] = 8; d[i + 1] = 9; d[i + 2] = 12; d[i + 3] = on;
          }
          c.putImageData(img, 0, 0);
        });
        return this;
      }
      default:
        return this.transition({ kind: kind === 'wipe' ? 'wipe' : kind, at, inDur: inD, hold, outDur: outD, color, dir: o.dir });
    }
  };

  /* ============================================================
     预设总入口
     ============================================================ */
  MK.prototype.use = function (id, sel, data, opts = {}) {
    const all = window.MK_PRESETS || {};
    let entry = null;
    for (const cat of Object.keys(all)) {
      const hit = (all[cat] || []).find(p => p.id === id);
      if (hit) { entry = hit; break; }
    }
    if (!entry) { console.warn('[motion-kit] unknown preset ' + id); return this; }
    const p = Object.assign({}, entry.params, opts);
    switch (entry.cat) {
      case 'type': return this.type(sel, p);
      case 'layout': return this.card(p.kind, sel, data, p);
      case 'chart': return this.chart(p.kind, sel, data, p);
      case 'table': return this.tableStyle(p.kind, sel, Object.assign({}, data, p));
      case 'transition': return this.transition2(p.kind, Object.assign({ at: opts.at || 0 }, p, opts));
      case 'texture': return this.texture(p.kind, Object.assign({}, p, opts));
      case 'scene': return this.scene(entry.id, sel, data, opts);
      default: return this;
    }
  };

  /* ============================================================
     场景配方：2–3 个 beat 的时间线（数据来自 presets/scene.json）
     ============================================================ */
  const SCENE_BOX = {
    head: [.06, .10, .88, .28],
    full: [.058, .058, .884, .884],
    chart: [.06, .36, .88, .50],
    note: [.06, .78, .88, .16],
    lower: [.06, .60, .60, .26]
  };
  const sceneVal = (v, d) => {
    if (typeof v === 'string' && v.charAt(0) === '$') return d[v.slice(1)];
    if (Array.isArray(v)) return v.map(x => sceneVal(x, d));
    if (v && typeof v === 'object') {
      const o = {};
      for (const k of Object.keys(v)) o[k] = sceneVal(v[k], d);
      return o;
    }
    return v;
  };

  MK.prototype._sceneHead = function (layer, d, at, W) {
    d = d || {};
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center;text-align:left';
    const kicker = document.createElement('div');
    kicker.className = 'c-kicker mk-kicker';
    kicker.style.cssText = 'font-size:22px;letter-spacing:.16em';
    const tick = document.createElement('i');
    tick.style.cssText = 'display:inline-block;width:46px;height:1px;background:var(--accent);margin-right:16px;vertical-align:middle';
    kicker.appendChild(tick);
    kicker.appendChild(document.createTextNode(d.kicker == null ? '' : String(d.kicker)));
    const title = document.createElement('h1');
    title.className = 'mk-h1';
    title.style.cssText = 'font-size:' + Math.max(48, Math.min(Math.round(W * .064), 132)) + 'px;margin:26px 0 0;max-width:92%;line-height:1.02';
    title.textContent = d.title == null ? '' : String(d.title);
    const rule = document.createElement('div');
    rule.style.cssText = 'width:96px;height:2px;background:var(--accent);margin-top:30px;transform-origin:left';
    wrap.append(kicker, title, rule);
    let lead = null;
    if (d.lead) {
      lead = document.createElement('p');
      lead.className = 'mk-lead';
      lead.style.cssText = 'margin:26px 0 0;max-width:62%;font-size:' + Math.max(20, Math.min(Math.round(W * .017), 34)) + 'px;line-height:1.55';
      lead.textContent = String(d.lead);
      wrap.appendChild(lead);
    }
    layer.appendChild(wrap);
    this.reveal(kicker, { at, dur: .5, kind: 'fade' });
    this.type(kicker, { at: at + .05, dur: .7, kind: 'tracking' });
    this.type(title, { at: at + .12, dur: .8, kind: 'maskUp', split: 'chars', stagger: .03 });
    this.reveal(rule, { at: at + .5, dur: .65, kind: 'drawX', ease: 'inOutExpo' });
    if (lead) this.reveal(lead, { at: at + .62, dur: .6, kind: 'up', dist: 18 });
  };

  MK.prototype._sceneChart = function (layer, kind, data, at, opts) {
    const o = Object.assign({ at }, opts || {});
    if (kind === 'heat') { this.chart('heat', layer, null, Object.assign({}, data || {}, o)); return; }
    if (kind === 'donut' || kind === 'gauge') { this.chart(kind, layer, Number(data) || 0, o); return; }
    this.chart(kind, layer, data, o);
  };

  MK.prototype._sceneNote = function (layer, text, at, W) {
    if (text == null || text === '') return;
    const wrap = document.createElement('div');
    wrap.style.cssText = 'position:absolute;inset:0;display:flex;flex-direction:column;justify-content:center';
    const rule = document.createElement('div');
    rule.style.cssText = 'width:72px;height:2px;background:var(--accent);transform-origin:left';
    const p = document.createElement('p');
    p.className = 'mk-lead';
    p.style.cssText = 'margin:18px 0 0;max-width:86%;font-size:' + Math.max(20, Math.min(Math.round(W * .017), 32)) + 'px;line-height:1.5';
    p.textContent = String(text);
    wrap.append(rule, p);
    layer.appendChild(wrap);
    this.reveal(rule, { at, dur: .5, kind: 'drawX', ease: 'inOutExpo' });
    this.type(p, { at: at + .1, dur: .6, kind: 'maskUp', split: 'lines', stagger: .1 });
  };

  MK.prototype.scene = function (id, sel, data, opts = {}) {
    const all = window.MK_PRESETS || {};
    const entry = (all.scene || []).find(p => p.id === id);
    if (!entry) { console.warn('[motion-kit] unknown scene ' + id); return this; }
    const host = typeof sel === 'string' ? this.root.querySelector(sel) : (sel || this.root);
    if (!host) return this;
    const d = Object.assign({}, entry.sample || {}, data || {});
    const at0 = opts.at || 0;
    if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    host.textContent = '';
    const W = opts.w || host.clientWidth || this.w;
    const H = opts.h || host.clientHeight || this.h;
    const stage = document.createElement('div');
    stage.className = 'mk-scene';
    stage.style.cssText = 'position:absolute;inset:0;overflow:hidden';
    host.appendChild(stage);
    (entry.beats || []).forEach((b) => {
      const layer = document.createElement('div');
      layer.className = 'mk-scene-layer';
      const box = SCENE_BOX[b.box || 'full'] || SCENE_BOX.full;
      layer.style.cssText = 'position:absolute;left:' + (box[0] * 100) + '%;top:' + (box[1] * 100) + '%;width:' + (box[2] * 100) + '%;height:' + (box[3] * 100) + '%;opacity:0';
      stage.appendChild(layer);
      const at = at0 + (b.at || 0);
      const dur = b.dur == null ? 3 : b.dur;
      const bd = sceneVal(b.data, d);
      const bo = sceneVal(b.opts, d) || {};
      if (b.type === 'head') this._sceneHead(layer, bd, at, W);
      else if (b.type === 'card') this.card(b.kind, layer, bd || {}, Object.assign({ at }, bo, b.cardOpts || {}));
      else if (b.type === 'chart') this._sceneChart(layer, b.kind, bd, at, bo);
      else if (b.type === 'table') this.tableStyle(b.style || b.kind || 'plain', layer, Object.assign({}, bd || {}, bo, { at }));
      else if (b.type === 'note') this._sceneNote(layer, sceneVal(b.text, d), at, W);
      const fin = b.in == null ? (b.at ? .28 : 0) : b.in, fout = b.out == null ? .28 : b.out;
      this.add(t => {
        const a = fin ? clamp((t - at) / fin) : (t >= at ? 1 : 0);
        layer.style.opacity = clamp(a - clamp((t - (at + dur)) / (fout || .001))).toFixed(3);
      });
    });
    this.lastScene = { id, duration: Math.max.apply(null, (entry.beats || []).map(b => (b.at || 0) + (b.dur == null ? 3 : b.dur))) };
    return this;
  };

  /* 按关键词找预设：mk.find('砸落') → [entry…] */
  MK.prototype.find = function (q) {
    const all = window.MK_PRESETS || {};
    const out = [];
    const s = String(q || '').toLowerCase();
    for (const cat of Object.keys(all)) {
      (all[cat] || []).forEach(p => {
        const hay = (p.id + ' ' + p.name + ' ' + (p.tags || []).join(' ')).toLowerCase();
        if (!s || hay.indexOf(s) >= 0) out.push(p);
      });
    }
    return out;
  };
})();
/* ============================================================
   MotionKit v2 · motion-kit.js        （零依赖 · 全部动效是 t 的纯函数）
   ------------------------------------------------------------
   设计约定
   1. 页面只做一件事：把每一时刻画出来。所有字段都由 t 决定，
      所以 Studio 预览、look 抽帧、render 逐帧三者完全一致。
   2. 不要用 CSS transition / requestAnimationFrame / Date.now()。
   3. 一个画面里只让「一个东西」动；静止 ≥50%。
   ------------------------------------------------------------
   最小用法
     const mk = new MotionKit(document.body);
     mk.type('#title', { at:.2, kind:'slam', split:'chars', stagger:.045 });
     mk.bars('#chart', { at:1.2, data:[{label:'苹果', value:78}, ...] });
     window.film = { duration: 8, frame(t){ mk.tick(t); }, ready: mk.ready() };
   ============================================================ */
(function (global) {
  'use strict';

  /* ---------------- 数学 ---------------- */
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  const lerp = (a, b, x) => a + (b - a) * x;
  const P = (t, at, dur) => (dur <= 0 ? (t >= at ? 1 : 0) : clamp((t - at) / dur));
  const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (t, seed = 0) => {
    const x = t + seed * 13.7, i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
    return lerp(hash(i), hash(i + 1), u) * 2 - 1;
  };

  const E = {
    linear: x => x,
    inQuad: x => x * x,
    inCubic: x => x * x * x,
    outQuad: x => 1 - (1 - x) * (1 - x),
    outCubic: x => 1 - Math.pow(1 - x, 3),
    outQuart: x => 1 - Math.pow(1 - x, 4),
    outQuint: x => 1 - Math.pow(1 - x, 5),
    outExpo: x => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x)),
    inExpo: x => (x <= 0 ? 0 : Math.pow(2, 10 * x - 10)),
    inOutCubic: x => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
    inOutQuint: x => (x < .5 ? 16 * x ** 5 : 1 - Math.pow(-2 * x + 2, 5) / 2),
    inOutExpo: x => (x <= 0 ? 0 : x >= 1 ? 1 : x < .5 ? Math.pow(2, 20 * x - 10) / 2 : (2 - Math.pow(2, -20 * x + 10)) / 2),
    outBack: x => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); },
    softSpring: x => (x >= 1 ? 1 : 1 - Math.exp(-9 * x) * Math.cos(11 * x)),
    spring: x => (x >= 1 ? 1 : 1 - Math.exp(-7.5 * x) * Math.cos(9 * x) * (1 - x * .15))
  };

  /* ---------------- 颜色：只接受有效的 CSS 颜色，非法值回退默认；绝不拼进 HTML ---------------- */
  let colorProbeEl = null;
  function safeColor(value, fallback) {
    if (typeof value === 'string' && value.trim()) {
      const probe = colorProbeEl || (colorProbeEl = document.createElement('div'));
      probe.style.color = '';
      probe.style.color = value;
      const ok = probe.style.color !== '';
      probe.style.color = '';
      if (ok) return value.trim();
    }
    return fallback;
  }

  /* ---------------- 文本切分（中文按字，英文按词，emoji 不拆） ---------------- */
  function segment(text, mode) {
    if (global.Intl && Intl.Segmenter) {
      const seg = new Intl.Segmenter('zh', { granularity: mode === 'chars' ? 'grapheme' : 'word' });
      return [...seg.segment(text)].map(s => s.segment);
    }
    return mode === 'chars' ? [...text] : text.split(/(\s+)/).filter(Boolean);
  }

  function splitInto(el, mode) {
    if (el._mkSpans) return el._mkSpans;
    // 保留 <br> 与行内元素（<em>/<span class="accent">）：它们不参与逐字拆分
    const nodes = [...el.childNodes].map(n =>
      n.nodeType === 3 ? { text: n.nodeValue }
        : n.nodeName === 'BR' ? { br: true }
          : { node: n });
    el.textContent = '';
    const out = [];
    const cls = mode === 'chars' ? 'mk-ch' : 'mk-word';

    if (mode === 'lines') {
      let line = [];
      const flush = () => {
        const wrap = document.createElement('span');
        wrap.className = 'mk-line';
        const inner = document.createElement('span');
        inner.style.display = 'inline-block';
        line.forEach(n => inner.appendChild(n));
        wrap.appendChild(inner);
        el.appendChild(wrap);
        out.push(inner);
        line = [];
      };
      nodes.forEach(nd => {
        if (nd.br) return flush();
        if (nd.node) { line.push(nd.node); return; }
        String(nd.text).split(/\n/).forEach((txt, i) => {
          if (i) flush();
          if (txt) line.push(document.createTextNode(txt));
        });
      });
      if (line.length) flush();
      el._mkSpans = out; el._mkMode = mode; return out;
    }

    nodes.forEach(nd => {
      if (nd.br) { el.appendChild(document.createElement('br')); return; }
      if (nd.node) {
        nd.node.style.display = 'inline-block';
        el.appendChild(nd.node);
        out.push(nd.node);
        return;
      }
      const pieces = segment(String(nd.text), mode);
      pieces.forEach(piece => {
        if (mode === 'words' && /^\s+$/.test(piece)) { el.appendChild(document.createTextNode(piece)); return; }
        const s = document.createElement('span');
        s.className = cls;
        s.textContent = piece;
        el.appendChild(s);
        out.push(s);
      });
    });
    el._mkSpans = out;
    el._mkMode = mode;
    return out;
  }

  const K = {
    rise:   (e, p, s) => ({ y: (1 - e) * 34, o: clamp(p * 2.6), b: (1 - e) * 6 }),
    slam:   (e, p, s) => ({ sc: 1 + (1 - E.outQuint(p)) * 2.2, o: clamp(p * 7), b: (1 - p) * 8 }),
    fade:   (e, p) => ({ o: clamp(p * 1.6) }),
    blur:   (e, p) => ({ o: clamp(p * 1.8), b: (1 - e) * 16 }),
    maskUp: (e, p) => ({ y: (1 - e) * 40, o: 1, clip: 'inset(' + ((1 - e) * 100).toFixed(1) + '% 0 -10% 0)' }),
    flip:   (e, p) => ({ rx: -(1 - e) * 92, o: clamp(p * 1.8) }),
    wave:   (e, p, i) => ({ y: (1 - e) * 26, o: clamp(p * 2), r: (1 - e) * (i % 2 ? 6 : -6) }),
    cascade:(e, p) => ({ ry: (1 - e) * 62, y: (1 - e) * 18, o: clamp(p * 2) })
  };

  /* ---------------- 主类 ---------------- */
  class MotionKit {
    constructor(root, opts = {}) {
      this.root = root || document.body;
      this.opts = opts;
      this.w = opts.w || this.root.clientWidth || 1920;
      this.h = opts.h || this.root.clientHeight || 1080;
      this.updaters = [];
      this.waits = [];
      this.t = 0;
      this.root.classList.add('mk');
      if (!this.root.querySelector('.mk-stage')) {
        this.stageEl = document.createElement('div');
        this.stageEl.className = 'mk-stage';
        this.root.appendChild(this.stageEl);
      } else this.stageEl = this.root.querySelector('.mk-stage');
      if (opts.theme) this.theme(opts.theme);
    }

    /* 主题：直接把变量写到 root 上 */
    theme(t) {
      Object.keys(t).forEach(k => {
        const v = t[k];
        if (v && typeof v === 'object') Object.keys(v).forEach(kk => this.root.style.setProperty('--' + k + '-' + kk, v[kk]));
        else this.root.style.setProperty('--' + k, v);
      });
      return this;
    }

    add(fn) { this.updaters.push(fn); return this; }
    tick(t) { this.t = t; for (let i = 0; i < this.updaters.length; i++) this.updaters[i](t); return this; }
    ready() { return Promise.all(this.waits).then(() => undefined); }

    all(sel) {
      if (!sel) return [];
      if (typeof sel === 'string') return [...this.root.querySelectorAll(sel)];
      if (sel.nodeType === 1) return [sel];
      return [...sel];
    }

    build(html, parent) {
      const d = document.createElement('div');
      d.innerHTML = html.trim();
      const el = d.firstElementChild;
      (parent ? (typeof parent === 'string' ? this.root.querySelector(parent) : parent) : this.stageEl).appendChild(el);
      return el;
    }

    /* ---------------- 通用位移合成 ---------------- */
    static place(el, o) {
      const s = o.sc == null ? 1 : o.sc;
      const sx = (o.sx == null ? 1 : o.sx) * s, sy = (o.sy == null ? 1 : o.sy) * s;
      el.style.transform =
        'translate3d(' + (o.x || 0).toFixed(2) + 'px,' + (o.y || 0).toFixed(2) + 'px,0)' +
        ' rotate(' + (o.r || 0).toFixed(3) + 'deg)' +
        ' rotateX(' + (o.rx || 0).toFixed(2) + 'deg)' +
        ' rotateY(' + (o.ry || 0).toFixed(2) + 'deg)' +
        ' scale(' + sx.toFixed(4) + ',' + sy.toFixed(4) + ')';
      el.style.transformOrigin = (o.ox == null ? 50 : o.ox) + '% ' + (o.oy == null ? 100 : o.oy) + '%';
      const op = o.o == null ? 1 : o.o;
      el.style.opacity = op.toFixed(3);
      el.style.filter = o.b ? 'blur(' + o.b.toFixed(2) + 'px)' : '';
      if (o.clip != null) el.style.clipPath = o.clip; else el.style.clipPath = '';
    }

    /* ---------------- 入场 ---------------- */
    reveal(sel, o = {}) {
      const els = this.all(sel), at = o.at || 0, dur = o.dur || .6;
      const kind = o.kind || 'up', ease = E[o.ease || 'outExpo'], dist = o.dist == null ? 56 : o.dist;
      els.forEach((el, idx) => {
        const a = at + idx * (o.each || 0);
        this.add(t => {
          const p = P(t, a, dur), e = ease(p);
          let x = 0, y = 0, sc = 1, b = 0, oo = 1, clip = null, r = 0;
          switch (kind) {
            case 'up': y = (1 - e) * dist; b = (1 - e) * 5; oo = clamp(p * 3); break;
            case 'down': y = -(1 - e) * dist; b = (1 - e) * 5; oo = clamp(p * 3); break;
            case 'left': x = -(1 - e) * (o.dist || 160); oo = clamp(p * 3); break;
            case 'right': x = (1 - e) * (o.dist || 160); oo = clamp(p * 3); break;
            case 'pop': sc = .6 + .4 * E.spring(p); oo = clamp(p * 5); break;
            case 'zoom': sc = 1 + (1 - e) * .12; b = (1 - e) * 12; oo = clamp(p * 2.4); break;
            case 'slam': sc = 1 + (1 - E.outQuint(p)) * 1.15; oo = clamp(p * 6); b = (1 - p) * 9; break;
            case 'blur': b = (1 - e) * 16; sc = 1 + (1 - e) * .03; oo = clamp(p * 2); break;
            case 'mask': clip = 'inset(' + ((1 - e) * 100).toFixed(2) + '% 0 0 0)'; y = (1 - e) * 30; break;
            case 'wipe': clip = 'inset(0 ' + ((1 - e) * 100).toFixed(2) + '% 0 0)'; break;
            case 'iris': clip = 'circle(' + (e * 120).toFixed(1) + '% at 50% 50%)'; break;
            case 'drawX': sc = 1; x = 0; break;
            case 'none': break;
            default: y = (1 - e) * dist; oo = clamp(p * 3);
          }
          if (o.outAt != null) {
            const q = P(t, o.outAt, o.outDur || .34);
            oo *= 1 - q; y -= E.inQuad(q) * (o.outDist || 20); b += q * 5;
          }
          MotionKit.place(el, { x: (o.x || 0) + x, y: (o.y || 0) + y, sc: sc * (o.sc || 1), r: (o.r || 0) + r, o: oo * (o.o == null ? 1 : o.o), b });
          if (kind === 'drawX') el.style.transform = 'scaleX(' + e.toFixed(4) + ')';
          if (clip) el.style.clipPath = clip;
        });
      });
      return this;
    }

    /* ---------------- 字效 ---------------- */
    type(sel, o = {}) {
      const els = this.all(sel);
      const mode0 = o.split || 'auto';
      els.forEach(el => {
        const text = el.textContent || '';
        const cjk = /[\u4e00-\u9fa5]/.test(text);
        const mode = mode0 === 'auto' ? (cjk ? 'chars' : 'words') : mode0;
        const at = o.at || 0, dur = o.dur || .55, stagger = o.stagger == null ? .042 : o.stagger;
        const kind = o.kind || 'rise', fn = K[kind] || K.rise, ease = E[o.ease || 'outExpo'];
        // 颜色只接受有效 CSS 颜色；非法值不设，沿用元素原本的色
        const colorTo = o.color == null ? null : safeColor(o.color, null);
        const colorFrom = o.colorFrom == null ? null : safeColor(o.colorFrom, null);

        if (kind === 'tracking') {
          const from = o.from == null ? .34 : o.from, to = o.to == null ? -.03 : o.to;
          el.style.letterSpacing = '0em';
          this.add(t => {
            const p = P(t, at, dur), e = ease(p);
            el.style.letterSpacing = (lerp(from, to, e)).toFixed(4) + 'em';
            el.style.opacity = clamp(p * 2.4).toFixed(3);
          });
          return;
        }
        if (kind === 'wipe' || kind === 'maskBlock') {
          this.add(t => {
            const p = P(t, at, dur), e = ease(p);
            el.style.clipPath = kind === 'wipe'
              ? 'inset(0 ' + ((1 - e) * 100).toFixed(2) + '% 0 0)'
              : 'inset(' + ((1 - e) * 100).toFixed(2) + '% 0 -12% 0)';
            el.style.transform = 'translate3d(0,' + ((1 - e) * 24).toFixed(2) + 'px,0)';
          });
          return;
        }

        const spans = splitInto(el, mode);
        if (mode === 'chars' && kind === 'typewriter') {
          const cps = o.cps || 16;                       // 每秒字数
          const cursor = document.createElement('span');
          cursor.textContent = '▌';
          cursor.style.cssText = 'display:inline-block;margin-left:.06em;transform:translateY(-.04em)';
          el.appendChild(cursor);
          spans.forEach(s => { s.style.opacity = '0'; });
          this.add(t => {
            const n = Math.floor(clamp((t - at) * cps, 0, spans.length));
            for (let i = 0; i < spans.length; i++) spans[i].style.opacity = i < n ? '1' : '0';
            cursor.style.opacity = (t >= at && (Math.floor(t * 3.2) % 2 === 0)) ? '1' : '0';
          });
          return;
        }

        this.add(t => {
          for (let i = 0; i < spans.length; i++) {
            const d = at + i * stagger;
            const p = P(t, d, dur), e = ease(p);
            const s = fn(e, p, i);
            MotionKit.place(spans[i], {
              x: (s.x || 0), y: (s.y || 0), sc: s.sc, r: s.r, rx: s.rx, ry: s.ry,
              o: (s.o == null ? 1 : s.o) * (o.o == null ? 1 : o.o), b: s.b,
              clip: s.clip, ox: 50, oy: 60
            });
            if (colorFrom && p < 1) spans[i].style.color = colorFrom;
            else if (colorTo) spans[i].style.color = colorTo;
          }
        });
      });
      return this;
    }

    /* ---------------- 数字滚动 ---------------- */
    counter(sel, o = {}) {
      const els = this.all(sel), at = o.at || 0, dur = o.dur || 1.3;
      els.forEach(el => {
        const from = o.from == null ? 0 : o.from, to = o.to == null ? 100 : o.to;
        const dec = o.decimals || 0, ease = E[o.ease || 'outExpo'];
        const fmt = v => {
          const n = o.sep === false ? v.toFixed(dec) : v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
          return (o.prefix || '') + n + (o.suffix || '');
        };
        this.add(t => {
          const p = P(t, at, dur);
          el.textContent = fmt(lerp(from, to, ease(p)));
        });
      });
      return this;
    }

    /* ---------------- 章节卡 ---------------- */
    chapter(sel, o = {}) {
      const host = typeof sel === 'string' ? this.root.querySelector(sel) : sel;
      const accent = safeColor(o.color, 'var(--accent)');
      host.textContent = '';
      const wrap = document.createElement('div');
      wrap.className = 'mk-chapter';
      wrap.style.cssText = 'position:absolute;left:var(--pad);top:var(--pad);right:var(--pad);bottom:var(--pad);display:flex;flex-direction:column;justify-content:center';
      const no = document.createElement('div');
      no.className = 'mk-chapter-no mk-num';
      no.style.cssText = 'font-size:26px;letter-spacing:.3em';
      no.style.color = accent;
      no.textContent = o.n == null ? '01' : String(o.n);
      const rule = document.createElement('div');
      rule.className = 'mk-chapter-rule';
      rule.style.cssText = 'height:2px;width:96px;margin:28px 0 44px;transform-origin:left';
      rule.style.backgroundColor = accent;
      const h2 = document.createElement('h2');
      h2.className = 'mk-h1';
      h2.style.cssText = 'font-size:112px;max-width:1250px';
      h2.textContent = o.title == null ? '' : String(o.title);
      wrap.append(no, rule, h2);
      if (o.sub) {
        const sub = document.createElement('p');
        sub.className = 'mk-lead';
        sub.style.cssText = 'margin-top:36px;max-width:900px';
        sub.textContent = String(o.sub);
        wrap.appendChild(sub);
      }
      host.appendChild(wrap);
      const at = o.at || 0;
      this.reveal(host.querySelector('.mk-chapter-no'), { at, dur: .5, kind: 'fade' });
      this.reveal(host.querySelector('.mk-chapter-rule'), { at: at + .1, dur: .7, kind: 'drawX', ease: 'inOutExpo' });
      this.type(host.querySelector('.mk-h1'), { at: at + .18, dur: .7, kind: o.kind || 'maskUp', split: 'lines', stagger: .12 });
      if (o.sub) this.reveal(host.querySelector('.mk-lead'), { at: at + .55, dur: .6, kind: 'up' });
      return this;
    }

    /* ---------------- 镜头：推 / 抖 / 冲击 ---------------- */
    camera(o = {}) {
      const el = this.stageEl, at = o.at || 0, dur = o.dur || 6;
      const from = o.from == null ? 1 : o.from, to = o.to == null ? 1.06 : o.to;
      this.add(t => {
        const p = (E[o.ease || 'inOutCubic'])(P(t, at, dur));
        el.style.transform = 'scale(' + lerp(from, to, p).toFixed(5) + ')';
        el.style.transformOrigin = '50% 50%';
      });
      return this;
    }

    shake(sel, o = {}) {
      const els = this.all(sel), at = o.at || 0, dur = o.dur || .4, amp = o.amp || 10;
      els.forEach((el, idx) => {
        this.add(t => {
          const p = P(t, at, dur);
          if (p <= 0 || p >= 1) { el.style.translate = '0px 0px'; return; }
          const k = (1 - p) * amp;
          el.style.translate = (noise(t * 22, idx) * k).toFixed(2) + 'px ' + (noise(t * 19, idx + 5) * k).toFixed(2) + 'px';
        });
      });
      return this;
    }

    punch(sel, o = {}) {
      const els = this.all(sel), at = o.at || 0, dur = o.dur || .38, amt = o.amt == null ? .05 : o.amt;
      els.forEach(el => {
        el.style.transformOrigin = '50% 50%';
        this.add(t => {
          const p = P(t, at, dur);
          const s = 1 + Math.sin(Math.PI * p) * amt;
          el.style.scale = s.toFixed(4);
        });
      });
      return this;
    }

    /* ---------------- 转场层（页面内换场用） ---------------- */
    transition(o = {}) {
      const kind = o.kind || 'wipe', at = o.at || 0, inD = o.inDur == null ? .4 : o.inDur;
      const hold = o.hold == null ? .1 : o.hold, outD = o.outDur == null ? .45 : o.outDur;
      const color = safeColor(o.color, '#08090C');
      const layer = (cls) => {
        const d = document.createElement('div');
        if (cls) d.className = cls;
        d.style.backgroundColor = color;
        this.root.appendChild(d);
        return d;
      };
      let el;
      if (kind === 'flash') {
        el = document.createElement('div');
        el.className = 'mk-flash';
        this.root.appendChild(el);
        this.add(t => {
          const p = P(t, at, o.dur || .3);
          el.style.opacity = Math.sin(Math.PI * p).toFixed(3);
        });
        return this;
      }
      if (kind === 'iris') {
        el = layer('mk-veil');
        el.style.opacity = '1';
        this.add(t => {
          const cover = 1 - P(t, at, inD) + P(t, at + inD + hold, outD);
          el.style.clipPath = 'circle(' + (clamp(cover) * 75).toFixed(2) + '% at 50% 50%)';
        });
        return this;
      }
      if (kind === 'blinds') {
        const n = o.n || 8;
        el = document.createElement('div');
        el.className = 'mk-veil';
        for (let i = 0; i < n; i++) {
          const col = document.createElement('i');
          col.style.cssText = 'position:absolute;top:0;bottom:0;width:' + (100 / n) + '%;left:' + (i * 100 / n) + '%';
          col.style.backgroundColor = color;
          el.appendChild(col);
        }
        this.root.appendChild(el);
        const items = [...el.children];
        this.add(t => {
          const cover = 1 - P(t, at, inD) + P(t, at + inD + hold, outD);
          items.forEach((c, i) => {
            const d = (i / n) * .12;
            const p = clamp(cover * (1 + .12) - d);
            c.style.transform = 'scaleY(' + p.toFixed(3) + ')';
            c.style.transformOrigin = '50% 0';
          });
        });
        return this;
      }
      el = layer('mk-wipe');
      const dir = o.dir || 'right';
      this.add(t => {
        const cover = clamp(1 - P(t, at, inD) + P(t, at + inD + hold, outD));
        const e = E.inOutQuint(cover);
        if (dir === 'right') { el.style.transform = 'translateX(' + (-100 + e * 100).toFixed(2) + '%)'; }
        else if (dir === 'left') { el.style.transform = 'translateX(' + (100 - e * 100).toFixed(2) + '%)'; }
        else if (dir === 'up') { el.style.transform = 'translateY(' + (100 - e * 100).toFixed(2) + '%)'; }
        else { el.style.transform = 'translateY(' + (-100 + e * 100).toFixed(2) + '%)'; }
      });
      return this;
    }

    /* ---------------- 质感 ---------------- */
    grain(o = {}) {
      const cv = this.build('<canvas class="mk-grain" width="420" height="236"></canvas>', this.root);
      const c = cv.getContext('2d', { willReadFrequently: true });
      const img = c.createImageData(420, 236);
      let last = -1;
      const amt = o.amount == null ? 26 : o.amount;
      cv.style.opacity = String(o.opacity == null ? .07 : o.opacity);
      this.add(t => {
        const frame = Math.floor(t * 24);
        if (frame === last) return;
        last = frame;
        const d = img.data;
        for (let i = 0; i < d.length; i += 4) {
          const n = (hash(i * .017 + frame * 9.13) - .5) * amt;
          const v = clamp(128 + n, 0, 255);
          d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255;
        }
        c.putImageData(img, 0, 0);
      });
      return this;
    }

    vignette(o = {}) {
      const el = this.build('<div class="mk-vignette"></div>', this.root);
      if (o.strength) el.style.opacity = String(o.strength);
      return this;
    }

    /* ---------------- 波形（peaks 由 scripts/beats.mjs 产出） ---------------- */
    wave(sel, o = {}) {
      const host = typeof sel === 'string' ? this.root.querySelector(sel) : sel;
      const peaks = o.peaks || [];
      const n = o.bars || Math.min(peaks.length, 96);
      const color = safeColor(o.color, 'var(--accent)');
      host.textContent = '';
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;align-items:center;gap:' + (o.gap || 4) + 'px;height:100%';
      host.appendChild(row);
      const picked = [];
      for (let i = 0; i < n; i++) picked.push(peaks[Math.floor(i / n * peaks.length)] || 0);
      const max = Math.max.apply(null, picked) || 1;
      const bars = picked.map((v, i) => {
        const b = document.createElement('i');
        b.style.cssText = 'flex:1;border-radius:2px;height:' + Math.max(4, (v / max) * 100) + '%;transform-origin:50% 50%;opacity:.5';
        b.style.backgroundColor = color;
        row.appendChild(b);
        return b;
      });
      const at = o.at || 0, dur = o.dur || 1.2;
      this.add(t => {
        const p = E.outExpo(P(t, at, dur));
        bars.forEach((b, i) => {
          const local = clamp((p - i / bars.length * .55) / .45);
          b.style.transform = 'scaleY(' + (0.12 + local * .88).toFixed(3) + ')';
          b.style.opacity = (0.25 + local * .75).toFixed(2);
        });
      });
      return this;
    }

    /* ---------------- Lottie（逐帧受 t 控制；播放器与动画都必须来自本项目） ---------------- */
    lottie(sel, src, o = {}) {
      const host = typeof sel === 'string' ? this.root.querySelector(sel) : sel;
      // 播放器不动态加载：页面自己用 <script src="lottie.min.js"> 预载；缺了立刻报错，不发出任何请求
      if (!global.lottie) {
        throw new Error('motion-kit: preload the Lottie player in the page (<script src="lottie.min.js"></script>); motion-kit does not load it');
      }
      // 项目目录：预览把每个项目放在同一个源的一个 token 下（/p/<token>/…），编辑器是 /projects/<id>/…
      // 只比域名不够——同源下还有别的项目；取路径前缀，页面在子目录时也要回到项目根
      const projectRoot = (() => {
        const p = location.pathname || '/';
        const m = p.match(/^\/(?:p\/[^/]+|projects\/[^/]+)(?=\/|$)/);
        if (m) return m[0] + '/';
        return p.slice(0, p.lastIndexOf('/') + 1) || '/';
      })();
      // 按浏览器的规则解析，再判断是否仍在本项目目录内；返回 URL，出界返回 null
      const inProject = (target, base) => {
        let u;
        try { u = new URL(target, base); } catch (e) { return null; }
        if (u.protocol !== location.protocol || u.host !== location.host) return null;
        if (!u.pathname.startsWith(projectRoot)) return null;
        return u;
      };
      // 动画 json 自己的地址也要过同一条规则（重定向另由 fetch 的 redirect:'error' 拦）
      const jsonUrl = typeof src === 'string' ? inProject(src, location.href) : null;
      if (typeof src === 'string' && !jsonUrl) {
        throw new Error('motion-kit: the animation must be a path inside this project: ' + src);
      }
      // 按 lottie-web 的规则算最终地址：e 为真直接用 p，否则 u + p；内联的 data: 图片不发出请求，放行
      const inlineImage = /^data:image\/(?:png|jpe?g|gif|webp|svg\+xml);base64,/i;
      const checkAssets = (json) => {
        const bad = [];
        // 播放器按文档地址解析相对资源（不是按 json 的地址），这里照它来
        const base = location.href;
        (json && json.assets || []).forEach((a) => {
          if (!a || typeof a !== 'object') return;
          const p = typeof a.p === 'string' ? a.p : '';
          const u = typeof a.u === 'string' ? a.u : '';
          const path = a.e ? p : u + p;
          if (!path) return;
          if (/^data:/i.test(path)) {
            if (!inlineImage.test(path)) bad.push(path.slice(0, 60));
            return;
          }
          if (!inProject(path, base)) bad.push(path.slice(0, 60));
        });
        if (bad.length) throw new Error('motion-kit: the animation refers to assets outside the project: ' + bad.slice(0, 3).join(', '));
      };

      const url = jsonUrl ? jsonUrl.href : null;
      const job = (async () => {
        let data = src;
        if (url) {
          // redirect: 'error' —— 跟随跳转就等于逃出项目，直接失败
          const res = await fetch(url, { redirect: 'error', credentials: 'same-origin' });
          if (!res.ok) throw new Error('motion-kit: cannot read ' + url + ' (' + res.status + ')');
          data = await res.json();
        }
        checkAssets(data);
        const anim = global.lottie.loadAnimation({ container: host, renderer: 'svg', loop: false, autoplay: false, animationData: data });
        anim.setSubframe(false);
        await new Promise(res => anim.addEventListener('DOMLoaded', res));
        const total = anim.getDuration(false) || 1;
        const at = o.at || 0, dur = o.dur || total, loop = !!o.loop;
        this.add(t => {
          const local = t - at;
          if (local < 0) { anim.goToAndStop(0, false); return; }
          const f = loop ? (local % dur) / dur * total : Math.min(local / dur * total, total);
          anim.goToAndStop(f, false);
        });
      })();
      this.waits.push(job);
      return this;
    }
  }

  MotionKit.E = E;
  MotionKit.color = safeColor;
  MotionKit.P = P;
  MotionKit.clamp = clamp;
  MotionKit.lerp = lerp;
  MotionKit.split = splitInto;
  global.MotionKit = MotionKit;
})(typeof window !== 'undefined' ? window : globalThis);
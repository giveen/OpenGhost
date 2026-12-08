(() => {
'use strict';
const D = window.Diagram;
if (!D?.kit) return;
const { PAD, cleanLabel, splitList, wrap, truncate, textWidth, f, clamp } = D.kit;

const WF_SECTIONS = {
 nav: 'nav', navbar: 'nav', header: 'nav', menu: 'nav', navigation: 'nav', topbar: 'nav',
 hero: 'hero', banner: 'hero', intro: 'hero', jumbotron: 'hero', welcome: 'hero',
 logos: 'logos', clients: 'logos', partners: 'logos', brands: 'logos', trust: 'logos',
 features: 'features', benefits: 'features', advantages: 'features', services: 'features', pains: 'features', problems: 'features', grid: 'features', why: 'features',
 cards: 'cards', cases: 'cards', products: 'cards', portfolio: 'cards', projects: 'cards', team: 'cards', blog: 'cards', articles: 'cards', catalog: 'cards',
 steps: 'steps', process: 'steps', how: 'steps', workflow: 'steps', timeline: 'steps',
 stats: 'stats', numbers: 'stats', metrics: 'stats', facts: 'stats', kpi: 'stats',
 reviews: 'reviews', testimonials: 'reviews', quotes: 'reviews', feedback: 'reviews',
 pricing: 'pricing', plans: 'pricing', prices: 'pricing', tariffs: 'pricing',
 faq: 'faq', questions: 'faq', accordion: 'faq',
 cta: 'cta', offer: 'cta', action: 'cta', callout: 'cta',
 form: 'form', contact: 'form', contacts: 'form', signup: 'form', subscribe: 'form', lead: 'form', login: 'form', newsletter: 'form',
 gallery: 'gallery', images: 'gallery', photos: 'gallery', showcase: 'gallery',
 section: 'section', about: 'section', content: 'section', split: 'section', block: 'section', story: 'section', feature: 'section',
 footer: 'footer',
};
const WF_TYPES = ['nav', 'hero', 'logos', 'features', 'cards', 'steps', 'stats', 'reviews', 'pricing', 'faq', 'cta', 'form', 'gallery', 'section', 'footer'];
const WF_LISTS = new Set(['nav', 'logos', 'steps', 'form', 'footer', 'gallery']);
const WF_MEDIA = { image: 'image', img: 'image', photo: 'image', picture: 'image', screenshot: 'image', illustration: 'image', video: 'video', map: 'map' };
const WF = { max: 1040, phone: 390, bar: 46, status: 46, home: 30, radius: 14, phoneRadius: 44, btn: 40, gap: 16 };
const WT = {
 brand: [15, 650, 20], link: [12.5, 500, 16], h1: [34, 650, 40], h1s: [25, 650, 30], lead: [15, 450, 22], leads: [14, 450, 20],
 h2: [22, 620, 28], h2s: [18, 620, 24], sub: [13.5, 450, 20], title: [14, 600, 20], body: [12.5, 450, 18], small: [12, 500, 16],
 tag: [11, 600, 14], value: [28, 650, 32], price: [24, 650, 28], btn: [13, 600, 18], logo: [15, 650, 18], quote: [13.5, 450, 20], q: [13.5, 600, 20],
};
const WF_ICONS = ['spark', 'bolt', 'shield', 'chart', 'heart', 'clock', 'star', 'check'];
const WF_AREA = /(comment|message|question|details|коммент|сообщ|вопрос|описан|задач|пожелан|текст|коментар|повідомл|питанн|опис|завданн|побажан)/i;

function wfItem(text) {
 const s = cleanLabel(text), at = s.search(/:\s/);
 return at > 0 ? { title: s.slice(0, at).trim(), desc: s.slice(at + 1).trim() } : { title: s, desc: '' };
}

function wfLine(sec, word, rest, line) {
 const list = text => splitList(text).map(cleanLabel).filter(Boolean);
 if (WF_MEDIA[word]) { sec.media = WF_MEDIA[word]; return; }
 switch (word) {
  case 'title': case 'heading': case 'h1': case 'h2': sec.heading = cleanLabel(rest); return;
  case 'text': case 'subtitle': case 'p': case 'description': case 'lead': if (rest) sec.text.push(cleanLabel(rest)); return;
  case 'button': case 'btn': if (rest) sec.buttons.push(cleanLabel(rest)); return;
  case 'buttons': sec.buttons.push(...list(rest)); return;
  case 'badge': case 'tag': case 'eyebrow': sec.badge = cleanLabel(rest); return;
  case 'links': case 'fields': case 'items': case 'list': sec.items.push(...list(rest).map(wfItem)); return;
  case 'link': case 'field': case 'input': case 'item': if (rest) sec.items.push(wfItem(rest)); return;
 }
 if (WF_LISTS.has(sec.type) && !/:\s/.test(line) && line.includes(',')) sec.items.push(...list(line).map(wfItem));
 else sec.items.push(wfItem(line));
}

function parseWireframe(lines) {
 const page = { title: '', mobile: /\b(mobile|phone|iphone|android|app)\b/i.test(lines[0]), sections: [] };
 const counts = {};
 let base = -1, current = null;
 const open = (type, rest) => {
  const parts = rest.split(/\s+\|\s+/);
  counts[type] = (counts[type] ?? -1) + 1;
  current = { type, key: `${type}${counts[type]}`, n: counts[type], heading: cleanLabel(parts[0] || ''), text: [], items: [], buttons: [], media: '', badge: '' };
  if (parts[1]) current.items.push(...splitList(parts[1]).map(wfItem));
  if (parts[2]) current.buttons.push(...splitList(parts[2]).map(cleanLabel).filter(Boolean));
  page.sections.push(current);
 };
 for (const raw of lines.slice(1)) {
  const indent = raw.match(/^\s*/)[0].replace(/\t/g, '  ').length;
  const line = raw.trim().replace(/^[-*•]\s+/, '');
  if (!line) continue;
  const m = /^([a-z][a-z0-9-]*)(?:\s+(.*))?$/.exec(line);
  const word = m ? m[1] : '', rest = m ? (m[2] || '').trim() : '';
  if (!current && word === 'title') { page.title = cleanLabel(rest); continue; }
  if (!current && (word === 'device' || word === 'mobile' || word === 'desktop')) { page.mobile = /mobile|phone/i.test(`${word} ${rest}`); continue; }
  if (WF_SECTIONS[word] && (!current || indent <= base)) { base = indent; open(WF_SECTIONS[word], rest); continue; }
  if (!current) { base = indent - 1; open('section', ''); }
  wfLine(current, word, rest, line);
 }
 return page.sections.length ? page : null;
}

function wireframeScene(page, tones, { width }) {
 if (!page) return null;
 const phone = page.mobile, room = Math.max(240, width - PAD * 2);
 const W = Math.round(phone ? Math.min(WF.phone, room) : Math.min(WF.max, room));
 const gutter = W >= 720 ? 48 : W >= 520 ? 32 : 20, cw = Math.min(W - gutter * 2, 960), x0 = (W - cw) / 2, cx = W / 2;
 const wide = cw >= 620, pad = wide ? 56 : 36, tone = tones[0], items = [], tips = new Map();
 let scope = 'wf', base = 0, corner = null;

 const add = (name, type, props, fixed, d = 0, layer) => {
  const item = { key: `${scope}:${name}`, type, order: base + d, props, fixed: { ...fixed, tone } };
  if (layer) item.layer = layer;
  items.push(item);
  return item;
 };
 const lines = (str, style, maxW, cap = 0) => {
  let out = wrap(String(str), Math.max(40, maxW), style[0], style[1]);
  if (cap && out.length > cap) { out = out.slice(0, cap); out[cap - 1] = truncate(`${out[cap - 1]}…`, maxW, style[0], style[1]); }
  return out;
 };
 const tall = (str, style, maxW, cap) => str ? lines(str, style, maxW, cap).length * style[2] : 0;
 const text = (name, str, style, cls, x, top, maxW, { anchor = 'start', cap = 0, d = 0 } = {}) => {
  if (!str) return 0;
  const ls = lines(str, style, maxW, cap), h = ls.length * style[2];
  add(name, 'label', { x, y: top + h / 2 }, { lines: ls, cls, anchor, lineHeight: style[2], size: style[0], weight: style[1] }, d);
  return h;
 };
 const box = (name, x, y, w, h, cls, rx = 12, d = 0, layer = 'edges') => add(name, 'wbox', { x, y, w, h }, { cls, rx }, d, layer);
 const glyph = (name, icon, x, y, s, cls = '', d = 0) => add(name, 'wglyph', { x, y, s }, { icon, cls }, d, 'labels');
 const skel = (name, x, y, w, h = 9, d = 0, cls = '') => box(name, x, y, w, h, `dg-wf-skel${cls}`, h / 2, d, 'nodes');
 const rule = (name, x1, y, x2, d = 0) => add(name, 'line', { x1, y1: y, x2, y2: y }, { cls: 'dg-wf-rule' }, d, 'edges');
 const shift = (from, dy, to = items.length) => {
  for (let i = from; i < to; i++) {
   const p = items[i].props;
   if ('y' in p) p.y += dy;
   if ('y1' in p) { p.y1 += dy; p.y2 += dy; }
  }
 };
 const btnW = label => label ? Math.ceil(textWidth(label, WT.btn[0], WT.btn[1])) + 40 : 112;
 const button = (name, label, x, y, w, primary, h = WF.btn, d = 0.2) => {
  box(name, x, y, w, h, `dg-wf-btn${primary ? ' is-primary' : ''}`, h / 2, d, 'nodes');
  if (label) add(`${name}t`, 'label', { x: x + w / 2, y: y + h / 2 }, { lines: [truncate(label, w - 24, WT.btn[0], WT.btn[1])], cls: primary ? 'dg-wf-on' : 'dg-wf-strong', anchor: 'middle', lineHeight: WT.btn[2], size: WT.btn[0], weight: WT.btn[1] }, d + 0.02);
  else skel(`${name}s`, x + w / 2 - 28, y + h / 2 - 4, 56, 8, d + 0.02, primary ? ' is-on' : '');
 };
 const buttons = (name, labels, x, top, maxW, align, d = 0.2) => {
  if (!labels.length) return 0;
  const ws = labels.map(btnW), total = ws.reduce((a, b) => a + b, 0) + 10 * (ws.length - 1);
  if (total <= maxW) {
   let bx = align === 'middle' ? x - total / 2 : x;
   labels.forEach((label, i) => { button(`${name}${i}`, label, bx, top, ws[i], i === 0, WF.btn, d + i * 0.03); bx += ws[i] + 10; });
   return WF.btn;
  }
  const w = Math.min(maxW, 360), left = align === 'middle' ? x - w / 2 : x;
  labels.forEach((label, i) => button(`${name}${i}`, label, left, top + i * (WF.btn + 10), w, i === 0, WF.btn, d + i * 0.03));
  return labels.length * (WF.btn + 10) - 10;
 };
 const pill = (name, label, x, y, align) => {
  const w = Math.ceil(textWidth(label, WT.tag[0], WT.tag[1])) + 22, left = align === 'middle' ? x - w / 2 : x;
  box(name, left, y, w, 24, 'dg-wf-pill', 12, 0, 'nodes');
  add(`${name}t`, 'label', { x: left + w / 2, y: y + 12 }, { lines: [label], cls: 'dg-wf-pill-text', anchor: 'middle', lineHeight: 14, size: WT.tag[0], weight: WT.tag[1] }, 0.02);
  return 24;
 };
 const media = (name, x, y, w, h, kind = 'image', d = 0.15) => {
  box(name, x, y, w, h, 'dg-wf-media', Math.min(14, h / 4), d);
  glyph(`${name}g`, kind === 'video' ? 'play' : kind === 'map' ? 'pin' : 'image', x + w / 2, y + h / 2, Math.min(34, h * 0.35), 'is-media', d + 0.05);
 };
 const header = (s, y, align = 'middle', maxW = Math.min(cw, 640), x = align === 'middle' ? cx : x0) => {
  const start = y;
  if (s.badge) y += pill('badge', s.badge, x, y, align) + 16;
  const h = text('h', s.heading, wide ? WT.h2 : WT.h2s, 'dg-wf-strong', x, y, maxW, { anchor: align });
  y += h;
  const sub = s.text.join(' ');
  if (sub) { if (h) y += 10; y += text('t', sub, WT.sub, 'dg-wf-text', x, y, maxW, { anchor: align, d: 0.05 }); }
  return y > start ? y + (wide ? 32 : 24) : y;
 };
 const colsFor = min => Math.max(1, Math.min(4, Math.floor((cw + WF.gap) / (min + WF.gap))));
 const grid = (name, list, y, maxCols, card) => {
  const n = list.length;
  if (!n) return y;
  const rows = Math.ceil(n / Math.min(maxCols, n)), per = Math.ceil(n / rows), w = (cw - WF.gap * (per - 1)) / per;
  for (let r = 0; r < rows; r++) {
   const row = list.slice(r * per, r * per + per), h = Math.max(...row.map(item => card.measure(item, w)));
   let x = cx - (row.length * w + WF.gap * (row.length - 1)) / 2;
   row.forEach((item, k) => { card.draw(`${name}${r * per + k}`, item, x, y, w, h, r * per + k); x += w + WF.gap; });
   y += h + (r < rows - 1 ? WF.gap : 0);
  }
  return y;
 };
 const blank = n => Array.from({ length: n }, () => ({ title: '', desc: '' }));
 const titleOrSkel = (key, str, style, cls, x, y, w, opts = {}) => {
  if (str) return text(key, str, style, cls, x, y, w, opts);
  skel(key, opts.anchor === 'middle' ? x - w * 0.3 : x, y + 5, w * 0.6, 10, opts.d);
  return 20;
 };

 const cards = {
  feature: {
   measure: (item, w) => 20 + 36 + 16 + (item.title ? tall(item.title, WT.title, w - 40) : 20) + (item.desc ? 6 + tall(item.desc, WT.body, w - 40) : item.title ? 0 : 22) + 24,
   draw(key, item, x, y, w, h, i) {
    const d = 0.08 + i * 0.04;
    box(`${key}c`, x, y, w, h, 'dg-wf-card', 16, d);
    box(`${key}i`, x + 20, y + 20, 36, 36, 'dg-wf-icon', 10, d + 0.02, 'nodes');
    glyph(`${key}g`, WF_ICONS[i % WF_ICONS.length], x + 38, y + 38, 18, 'is-icon', d + 0.03);
    let ty = y + 72;
    ty += titleOrSkel(`${key}t`, item.title, WT.title, 'dg-wf-strong', x + 20, ty, w - 40, { d: d + 0.03 });
    if (item.desc) text(`${key}d`, item.desc, WT.body, 'dg-wf-text', x + 20, ty + 6, w - 40, { d: d + 0.05 });
    else if (!item.title) skel(`${key}d`, x + 20, ty + 8, (w - 40) * 0.85, 8, d + 0.05);
   },
  },
  image: {
   measure: (item, w) => 8 + Math.round((w - 16) * 0.6) + 16 + (item.title ? tall(item.title, WT.title, w - 32) : 20) + (item.desc ? 6 + tall(item.desc, WT.body, w - 32) : 0) + 20,
   draw(key, item, x, y, w, h, i) {
    const d = 0.08 + i * 0.04, mh = Math.round((w - 16) * 0.6);
    box(`${key}c`, x, y, w, h, 'dg-wf-card', 16, d);
    media(`${key}m`, x + 8, y + 8, w - 16, mh, 'image', d + 0.02);
    let ty = y + 8 + mh + 16;
    ty += titleOrSkel(`${key}t`, item.title, WT.title, 'dg-wf-strong', x + 16, ty, w - 32, { d: d + 0.03 });
    if (item.desc) text(`${key}d`, item.desc, WT.body, 'dg-wf-text', x + 16, ty + 6, w - 32, { d: d + 0.05 });
   },
  },
  review: {
   split(item) {
    const quote = item.desc || item.title, who = item.desc ? item.title : '';
    const at = who.indexOf(',');
    return { quote, name: at > 0 ? who.slice(0, at).trim() : who, role: at > 0 ? who.slice(at + 1).trim() : '' };
   },
   measure(item, w) { const r = this.split(item); return 20 + 30 + (r.quote ? tall(r.quote, WT.quote, w - 40) : 40) + 20 + 34 + 20; },
   draw(key, item, x, y, w, h, i) {
    const d = 0.08 + i * 0.05, r = this.split(item);
    box(`${key}c`, x, y, w, h, 'dg-wf-card', 16, d);
    add(`${key}q`, 'label', { x: x + 18, y: y + 40 }, { lines: ['“'], cls: 'dg-wf-quote', anchor: 'start', lineHeight: 40, size: 44, weight: 600 }, d + 0.02);
    if (r.quote) text(`${key}t`, r.quote, WT.quote, 'dg-wf-strong is-soft', x + 20, y + 50, w - 40, { d: d + 0.03 });
    else { skel(`${key}t`, x + 20, y + 56, w - 60, 8, d + 0.03); skel(`${key}u`, x + 20, y + 72, (w - 60) * 0.7, 8, d + 0.04); }
    const ay = y + h - 20 - 17;
    add(`${key}a`, 'dot', { x: x + 37, y: ay, r: 17 }, { cls: 'dg-wf-avatar' }, d + 0.05, 'nodes');
    if (r.name) text(`${key}n`, r.name, [13, 600, 17], 'dg-wf-strong', x + 62, ay - (r.role ? 17 : 8.5), w - 82, { cap: 1, d: d + 0.06 });
    else skel(`${key}n`, x + 62, ay - 4, 90, 8, d + 0.06);
    if (r.role) text(`${key}r`, r.role, WT.small, 'dg-wf-muted', x + 62, ay + 1, w - 82, { cap: 1, d: d + 0.07 });
   },
  },
  plan: {
   split(item) {
    const featured = /(\*|★)\s*$|\((popular|популяр|хит|хіт|best|рекоменд)[^)]*\)\s*$/i.test(item.title);
    const name = item.title.replace(/\s*(\*+|★)\s*$|\s*\((popular|популяр|хит|хіт|best|рекоменд)[^)]*\)\s*$/i, '').trim();
    const parts = item.desc.split(/\s*[·|;]\s*|,\s+/).map(part => part.trim()).filter(Boolean);
    return { featured, name, price: parts[0] || '', features: parts.slice(1) };
   },
   measure(item, w) {
    const p = this.split(item);
    return 24 + 20 + 8 + WT.price[2] + 20 + p.features.reduce((sum, t) => sum + tall(t, WT.body, w - 72) + 8, 0) + 16 + WF.btn + 24;
   },
   draw(key, item, x, y, w, h, i, s) {
    const d = 0.08 + i * 0.05, p = this.split(item);
    box(`${key}c`, x, y, w, h, `dg-wf-card${p.featured ? ' is-featured' : ''}`, 18, d);
    let ty = y + 24;
    ty += titleOrSkel(`${key}n`, p.name, WT.title, 'dg-wf-text', x + 24, ty, w - 48, { cap: 1, d: d + 0.02 }) + 8;
    ty += p.price ? text(`${key}p`, p.price, WT.price, 'dg-wf-strong', x + 24, ty, w - 48, { cap: 1, d: d + 0.03 }) : (skel(`${key}p`, x + 24, ty + 6, 90, 18, d + 0.03), WT.price[2]);
    ty += 20;
    p.features.forEach((feature, k) => {
     glyph(`${key}k${k}`, 'check', x + 32, ty + WT.body[2] / 2, 15, 'is-check', d + 0.04 + k * 0.02);
     ty += text(`${key}f${k}`, feature, WT.body, 'dg-wf-text', x + 48, ty, w - 72, { d: d + 0.04 + k * 0.02 }) + 8;
    });
    button(`${key}b`, s.buttons[p.featured ? 0 : s.buttons.length - 1] || '', x + 24, y + h - 24 - WF.btn, w - 48, p.featured, WF.btn, d + 0.08);
   },
  },
 };

 const lay = {
  nav(s, y) {
   const h = wide ? 64 : 56, mid = y + h / 2, brand = s.heading;
   box('mark', x0, mid - 11, 22, 22, 'dg-wf-mark', 7, 0, 'nodes');
   let left = x0 + 32, right = x0 + cw;
   if (brand) {
    const bw = Math.min(Math.ceil(textWidth(brand, WT.brand[0], WT.brand[1])), cw * 0.42);
    text('b', brand, WT.brand, 'dg-wf-strong', left, mid - WT.brand[2] / 2, bw + 1, { cap: 1 });
    left += bw;
   } else { skel('b', left, mid - 5, 70, 10); left += 70; }
   left += 28;
   const links = s.items.map(item => item.title).filter(Boolean);
   if (!wide && links.length) { glyph('menu', 'menu', right - 10, mid, 22, '', 0.1); right -= 36; }
   const navButtons = s.buttons.slice(0, wide ? 2 : 1), ws = navButtons.map(label => Math.ceil(textWidth(label, 12.5, 600)) + 30);
   const need = ws.reduce((sum, w) => sum + w + 8, 0);
   if (need && right - need >= left) {
    for (let i = navButtons.length - 1; i >= 0; i--) {
     right -= ws[i];
     const primary = i === navButtons.length - 1;
     box(`n${i}`, right, mid - 16, ws[i], 32, `dg-wf-btn${primary ? ' is-primary' : ''}`, 16, 0.12, 'nodes');
     add(`n${i}t`, 'label', { x: right + ws[i] / 2, y: mid }, { lines: [navButtons[i]], cls: primary ? 'dg-wf-on' : 'dg-wf-strong', anchor: 'middle', lineHeight: 16, size: 12.5, weight: 600 }, 0.14);
     right -= 8;
    }
    right -= 20;
   }
   if (wide && links.length) {
    const lw = links.map(t => Math.ceil(textWidth(t, WT.link[0], WT.link[1]))), gap = 26;
    let n = links.length;
    const span = k => lw.slice(0, k).reduce((sum, w) => sum + w, 0) + gap * (k - 1);
    while (n > 0 && span(n) > right - left) n--;
    let lx = clamp(cx - span(n) / 2, left, right - span(n));
    for (let i = 0; i < n; i++) { text(`l${i}`, links[i], WT.link, 'dg-wf-text', lx, mid - WT.link[2] / 2, lw[i] + 2, { cap: 1, d: 0.05 + i * 0.02 }); lx += lw[i] + gap; }
   }
   rule('rule', 0, y + h, W, 0.1);
   return y + h;
  },
  hero(s, y) {
   const top = y + (wide ? 64 : 40), split = !!s.media && cw >= 700, mark = items.length;
   const colW = split ? Math.floor(cw * 0.5) : Math.min(cw, 720), align = split ? 'start' : 'middle', ax = split ? x0 : cx;
   let ty = top;
   if (s.badge) ty += pill('badge', s.badge, ax, ty, align) + 18;
   if (s.heading) ty += text('h', s.heading, wide ? WT.h1 : WT.h1s, 'dg-wf-strong', ax, ty, colW, { anchor: align });
   else {
    skel('h', split ? ax : ax - colW * 0.4, ty + 4, colW * 0.8, 22);
    skel('h2', split ? ax : ax - colW * 0.28, ty + 36, colW * 0.56, 22, 0.02);
    ty += 60;
   }
   const lead = s.text.join(' ');
   if (lead) ty += 16 + text('t', lead, wide ? WT.lead : WT.leads, 'dg-wf-text', ax, ty + 16, split ? colW - 24 : Math.min(cw, 560), { anchor: align, d: 0.08 });
   if (s.buttons.length) ty += 28 + buttons('b', s.buttons, ax, ty + 28, colW, align, 0.16);
   const trust = s.items.map(item => item.desc ? `${item.title} ${item.desc}` : item.title).filter(Boolean).join('   ·   ');
   if (trust) ty += 18 + text('n', trust, WT.small, 'dg-wf-muted', ax, ty + 18, colW, { anchor: align, d: 0.22 });
   let bottom = ty;
   if (split) {
    const mw = Math.floor(cw * 0.45), mh = Math.round(mw * 0.76), block = ty - top;
    if (mh > block) shift(mark, (mh - block) / 2);
    media('m', x0 + cw - mw, top + Math.max(0, (block - mh) / 2), mw, mh, s.media);
    bottom = top + Math.max(mh, block);
   } else if (s.media) {
    const mh = Math.round(Math.min(cw * 0.5, 420));
    media('m', x0, ty + 40, cw, mh, s.media);
    bottom = ty + 40 + mh;
   }
   return bottom + (wide ? 64 : 40);
  },
  logos(s, y) {
   y += wide ? 40 : 28;
   if (s.heading) y += text('h', s.heading, WT.small, 'dg-wf-muted', cx, y, cw, { anchor: 'middle' }) + 22;
   const names = s.items.map(item => item.title).filter(Boolean);
   const count = names.length === 1 && /^\d+$/.test(names[0]) ? +names[0] : names.length ? 0 : parseInt(s.heading, 10) || 5;
   const entries = count ? Array.from({ length: clamp(count, 1, 12) }, () => '') : names.slice(0, 16);
   const size = entries.map(name => name ? Math.min(160, Math.ceil(textWidth(name, WT.logo[0], WT.logo[1]))) : 86);
   const gap = wide ? 44 : 26, rows = [];
   entries.forEach((_, i) => {
    const row = rows[rows.length - 1];
    if (row && row.w + gap + size[i] <= cw) { row.list.push(i); row.w += gap + size[i]; }
    else rows.push({ list: [i], w: size[i] });
   });
   rows.forEach((row, r) => {
    let x = cx - row.w / 2;
    for (const i of row.list) {
     if (entries[i]) text(`l${i}`, entries[i], WT.logo, 'dg-wf-logo', x, y + 5, size[i] + 2, { cap: 1, d: 0.05 + i * 0.02 });
     else skel(`l${i}`, x, y + 6, size[i], 16, 0.05 + i * 0.02);
     x += size[i] + gap;
    }
    y += 28 + (r < rows.length - 1 ? 14 : 0);
   });
   return y + (wide ? 40 : 28);
  },
  features: (s, y) => grid('c', s.items.length ? s.items : blank(3), header(s, y + pad), colsFor(200), cards.feature) + pad,
  cards: (s, y) => grid('c', s.items.length ? s.items : blank(3), header(s, y + pad), colsFor(220), cards.image) + pad,
  reviews: (s, y) => grid('c', s.items.length ? s.items : blank(3), header(s, y + pad), colsFor(250), cards.review) + pad,
  pricing(s, y) {
   const plan = { measure: (item, w) => cards.plan.measure(item, w), draw: (...args) => cards.plan.draw(...args, s) };
   return grid('c', s.items.length ? s.items : blank(3), header(s, y + pad), colsFor(220), plan) + pad;
  },
  gallery(s, y) {
   const named = s.items.filter(item => item.title && !/^\d+$/.test(item.title));
   const count = s.items.length === 1 && /^\d+$/.test(s.items[0].title) ? clamp(+s.items[0].title, 1, 12) : 6;
   const cell = {
    measure: (item, w) => Math.round(w * 0.72) + (item.title ? 10 + tall(item.title, WT.small, w) : 0),
    draw(key, item, x, y0, w, h, i) {
     media(`${key}m`, x, y0, w, Math.round(w * 0.72), 'image', 0.08 + i * 0.04);
     if (item.title) text(`${key}t`, item.title, WT.small, 'dg-wf-text', x + w / 2, y0 + Math.round(w * 0.72) + 10, w, { anchor: 'middle', d: 0.12 + i * 0.04 });
    },
   };
   return grid('g', named.length ? named : blank(count), header(s, y + pad), cw >= 700 ? 3 : 2, cell) + pad;
  },
  steps(s, y) {
   y = header(s, y + pad);
   const list = (s.items.length ? s.items : blank(3)).map((item, i) => {
    const m = /^(\d{1,2})[.)]?\s+(.+)$/.exec(item.title);
    return { n: m ? String(+m[1]) : String(i + 1), title: m ? m[2] : item.title, desc: item.desc };
   });
   const n = list.length, col = cw / n;
   const circle = (i, x, cy, d) => {
    add(`c${i}`, 'dot', { x, y: cy, r: 19 }, { cls: 'dg-wf-step' }, d, 'nodes');
    add(`n${i}`, 'label', { x, y: cy }, { lines: [list[i].n], cls: 'dg-wf-strong', anchor: 'middle', lineHeight: 16, size: 13, weight: 600 }, d + 0.02);
   };
   let bottom = y;
   if (col >= 140) {
    const cy = y + 19;
    list.forEach((step, i) => {
     const mx = x0 + col * (i + 0.5), d = 0.08 + i * 0.07;
     if (i < n - 1) add(`k${i}`, 'line', { x1: mx + 29, y1: cy, x2: mx + col - 29, y2: cy }, { cls: 'dg-wf-rule is-step', draw: true }, d + 0.05, 'edges');
     circle(i, mx, cy, d);
     let ty = cy + 35;
     ty += titleOrSkel(`t${i}`, step.title, WT.title, 'dg-wf-strong', mx, ty, col - 24, { anchor: 'middle', d: d + 0.03 });
     if (step.desc) ty += 6 + text(`d${i}`, step.desc, WT.body, 'dg-wf-text', mx, ty + 6, col - 24, { anchor: 'middle', d: d + 0.05 });
     bottom = Math.max(bottom, ty);
    });
    return bottom + pad;
   }
   let ty = y;
   list.forEach((step, i) => {
    const d = 0.08 + i * 0.07, cy = ty + 19;
    circle(i, x0 + 19, cy, d);
    let h = titleOrSkel(`t${i}`, step.title, WT.title, 'dg-wf-strong', x0 + 56, ty + 9, cw - 56, { d: d + 0.03 });
    if (step.desc) h += 4 + text(`d${i}`, step.desc, WT.body, 'dg-wf-text', x0 + 56, ty + 13 + h, cw - 56, { d: d + 0.05 });
    const block = Math.max(38, 9 + h);
    if (i < n - 1) add(`k${i}`, 'line', { x1: x0 + 19, y1: cy + 25, x2: x0 + 19, y2: ty + block + 22 - 6 }, { cls: 'dg-wf-rule is-step', draw: true }, d + 0.05, 'edges');
    ty += block + 22;
   });
   return ty - 22 + pad;
  },
  stats(s, y) {
   y = header(s, y + pad);
   const list = (s.items.length ? s.items : blank(3)).map(item => {
    if (item.desc) return { value: item.title, label: item.desc };
    const m = /^(\S*\d\S*)\s+(.+)$/.exec(item.title);
    return m ? { value: m[1], label: m[2] } : { value: item.title, label: '' };
   });
   const rows = Math.ceil(list.length / Math.min(list.length, wide ? 4 : 2)), per = Math.ceil(list.length / rows), col = cw / per;
   for (let r = 0; r < rows; r++) {
    const row = list.slice(r * per, r * per + per);
    let h = 0;
    row.forEach((stat, k) => {
     const i = r * per + k, mx = cx + (k - (row.length - 1) / 2) * col, d = 0.08 + i * 0.05;
     let ty = y;
     if (stat.value) ty += text(`v${i}`, stat.value, WT.value, 'dg-wf-strong', mx, ty, col - 16, { anchor: 'middle', cap: 1, d });
     else { skel(`v${i}`, mx - 36, ty + 6, 72, 22, d); ty += WT.value[2]; }
     if (stat.label) ty += 6 + text(`l${i}`, stat.label, WT.small, 'dg-wf-text', mx, ty + 6, col - 24, { anchor: 'middle', d: d + 0.03 });
     h = Math.max(h, ty - y);
    });
    y += h + (r < rows - 1 ? 28 : 0);
   }
   return y + pad;
  },
  faq(s, y) {
   y = header(s, y + pad);
   const w = Math.min(cw, 720), x = cx - w / 2;
   rule('r0', x, y, x + w, 0.05);
   (s.items.length ? s.items : blank(4)).forEach((item, i) => {
    let q = item.title, a = item.desc;
    const k = q.indexOf('?');
    if (!a && k > 0 && k < q.length - 1) { a = q.slice(k + 1).trim(); q = q.slice(0, k + 1); }
    const open = i === 0 && !!a, d = 0.08 + i * 0.05;
    let ty = y + 18;
    const qh = q ? text(`q${i}`, q, WT.q, 'dg-wf-strong', x + 4, ty, w - 56, { d }) : (skel(`q${i}`, x + 4, ty + 6, w * 0.5, 9, d), WT.q[2]);
    glyph(`g${i}`, open ? 'minus' : 'plus', x + w - 14, ty + WT.q[2] / 2, 17, '', d + 0.02);
    ty += qh;
    if (open) ty += 8 + text(`a${i}`, a, WT.body, 'dg-wf-text', x + 4, ty + 8, w - 56, { d: d + 0.03 });
    y = ty + 18;
    rule(`r${i + 1}`, x, y, x + w, d + 0.04);
   });
   return y + pad;
  },
  cta(s, y) {
   const top = y + (wide ? 40 : 24), inner = wide ? 52 : 32, maxW = Math.min(cw - inner * 2, 620);
   const bg = box('bg', x0, top, cw, 0, 'dg-wf-banner', 24, 0);
   let ty = top + inner;
   if (s.heading) ty += text('h', s.heading, wide ? WT.h2 : WT.h2s, 'dg-wf-strong', cx, ty, maxW, { anchor: 'middle', d: 0.04 });
   else { skel('h', cx - maxW * 0.3, ty + 4, maxW * 0.6, 18, 0.04); ty += 26; }
   const sub = s.text.join(' ');
   if (sub) ty += 10 + text('t', sub, WT.sub, 'dg-wf-text', cx, ty + 10, maxW, { anchor: 'middle', d: 0.08 });
   if (s.buttons.length) ty += 26 + buttons('b', s.buttons, cx, ty + 26, cw - inner * 2, 'middle', 0.14);
   bg.props.h = ty + inner - top;
   return ty + inner + (wide ? 40 : 24);
  },
  form(s, y) {
   y += pad;
   const side = cw >= 760 && !!(s.heading || s.text.length), mark = items.length;
   const fw = side ? Math.min(420, Math.floor(cw * 0.46)) : Math.min(cw, 440), fx = side ? x0 + cw - fw : cx - fw / 2;
   const head = side ? header(s, y, 'start', Math.floor(cw * 0.44), x0) - 32 : 0, headEnd = items.length;
   let ty = side ? y : header(s, y);
   (s.items.length ? s.items : blank(2)).forEach((field, i) => {
    const area = WF_AREA.test(field.title), h = area ? 92 : 46, d = 0.1 + i * 0.04;
    box(`f${i}`, fx, ty, fw, h, 'dg-wf-input', 12, d, 'nodes');
    if (field.title) text(`p${i}`, field.title, WT.body, 'dg-wf-muted', fx + 16, ty + (area ? 14 : (h - WT.body[2]) / 2), fw - 32, { cap: 1, d: d + 0.02 });
    else skel(`p${i}`, fx + 16, ty + h / 2 - 4, fw * 0.3, 8, d + 0.02);
    ty += h + 10;
   });
   button('b', s.buttons[0] || '', fx, ty + 4, fw, true, 46, 0.3);
   ty += 50;
   if (side) {
    const headH = head - y, formH = ty - y;
    if (headH < formH) shift(mark, (formH - headH) / 2, headEnd);
    ty = Math.max(ty, head);
   }
   return ty + pad;
  },
  section(s, y) {
   y += pad;
   const split = !!s.media && cw >= 700, mark = items.length;
   const bullets = (x, ty, w, d) => {
    s.items.forEach((item, k) => {
     const str = item.desc ? `${item.title}: ${item.desc}` : item.title;
     glyph(`k${k}`, 'check', x + 7, ty + WT.body[2] / 2, 15, 'is-check', d + k * 0.03);
     ty += text(`i${k}`, str, WT.body, 'dg-wf-text', x + 24, ty, w - 24, { d: d + k * 0.03 }) + 8;
    });
    return ty;
   };
   if (split) {
    const flip = s.n % 2 === 1, tw = Math.floor(cw * 0.48), mw = Math.floor(cw * 0.45);
    const tx = flip ? x0 + cw - tw : x0, mx = flip ? x0 : x0 + cw - mw;
    let ty = y;
    if (s.badge) ty += pill('badge', s.badge, tx, ty, 'start') + 16;
    ty += titleOrSkel('h', s.heading, WT.h2, 'dg-wf-strong', tx, ty, tw, { d: 0.02 });
    s.text.forEach((para, k) => { ty += 12 + text(`p${k}`, para, WT.sub, 'dg-wf-text', tx, ty + 12, tw, { d: 0.05 + k * 0.03 }); });
    if (s.items.length) ty = bullets(tx, ty + 18, tw, 0.1) - 8;
    if (s.buttons.length) ty += 26 + buttons('b', s.buttons, tx, ty + 26, tw, 'start', 0.18);
    const block = ty - y, mh = Math.round(mw * 0.74);
    if (mh > block) shift(mark, (mh - block) / 2);
    media('m', mx, y + Math.max(0, (block - mh) / 2), mw, mh, s.media);
    return y + Math.max(block, mh) + pad;
   }
   const w = Math.min(cw, 600), list = Math.min(w, 460);
   let ty = y;
   const gap = size => { if (ty > y) ty += size; };
   if (s.badge) ty += pill('badge', s.badge, cx, ty, 'middle') + 16;
   if (s.heading) ty += text('h', s.heading, wide ? WT.h2 : WT.h2s, 'dg-wf-strong', cx, ty, w, { anchor: 'middle' });
   s.text.forEach((para, k) => { gap(12); ty += text(`p${k}`, para, WT.sub, 'dg-wf-text', cx, ty, w, { anchor: 'middle', d: 0.05 + k * 0.03 }); });
   if (s.items.length) { gap(24); ty = bullets(cx - list / 2, ty, list, 0.1) - 8; }
   if (s.buttons.length) { gap(26); ty += buttons('b', s.buttons, cx, ty, cw, 'middle', 0.18); }
   if (s.media) { gap(32); const mh = Math.round(Math.min(cw * 0.46, 380)); media('m', x0, ty, cw, mh, s.media); ty += mh; }
   if (ty === y) { skel('h', cx - 120, ty + 4, 240, 16); skel('p', cx - 170, ty + 34, 340, 9, 0.03); ty += 48; }
   return ty + pad;
  },
  footer(s, y) {
   rule('r', 0, y, W);
   y += wide ? 36 : 28;
   const links = s.items.map(item => item.title).filter(Boolean);
   let left = y;
   left += s.heading ? text('b', s.heading, WT.title, 'dg-wf-strong', x0, left, wide ? cw * 0.35 : cw, { cap: 1 }) : 0;
   if (s.text.length) left += 6 + text('t', s.text.join(' '), WT.small, 'dg-wf-muted', x0, left + 6, wide ? cw * 0.4 : cw, { d: 0.05 });
   let right = wide ? y : left + (left > y ? 20 : 0);
   if (links.length) {
    const lw = links.map(t => Math.ceil(textWidth(t, WT.small[0], WT.small[1]))), gap = 24, maxW = wide ? cw * 0.55 : cw, rows = [];
    lw.forEach((w, i) => { const row = rows[rows.length - 1]; if (row && row.w + gap + w <= maxW) { row.list.push(i); row.w += gap + w; } else rows.push({ list: [i], w }); });
    rows.forEach(row => {
     let lx = wide ? x0 + cw - row.w : x0;
     for (const i of row.list) { text(`l${i}`, links[i], WT.small, 'dg-wf-text', lx, right, lw[i] + 2, { cap: 1, d: 0.05 + i * 0.02 }); lx += lw[i] + gap; }
     right += WT.small[2] + 10;
    });
    right -= 10;
   }
   if (!s.heading && !links.length && !s.text.length) { skel('b', x0, y + 4, 90, 10); left = y + 18; }
   return Math.max(left, right) + (wide ? 36 : 28);
  },
 };

 let y = phone ? WF.status : WF.bar;
 page.sections.forEach((s, i) => {
  scope = s.key;
  base = 0.3 + i * 0.5;
  const top = y, mark = items.length;
  y = (lay[s.type] || lay.section)(s, y);
  const band = add('band', 'wbox', { x: 4, y: top + 2, w: W - 8, h: Math.max(8, y - top - 4) }, { cls: 'dg-wf-band', rx: 10 }, -0.02, 'back');
  const label = I18n.t(`wf.${s.type}`), lw = Math.ceil(textWidth(label, 11, 600)) + 18;
  const tag = add('tag', 'label', { x: cx, y: top + 14 }, { lines: [label], pill: true, w: lw, h: 20, cls: 'dg-wf-sectag', anchor: 'middle', lineHeight: 14 }, 0, 'front');
  const hot = [band.key, tag.key];
  for (let k = mark; k < items.length; k++) tips.set(items[k].key, { silent: true, hot });
 });

 scope = 'wf';
 base = 0;
 const H = Math.round(y + (phone ? WF.home : 0));
 box('window', 0, 0, W, H, `dg-wf-window${phone ? ' is-phone' : ''}`, phone ? WF.phoneRadius : WF.radius, -0.2, 'back');
 items.unshift(items.pop());
 if (phone) {
  add('time', 'label', { x: 34, y: WF.status / 2 }, { lines: ['9:41'], cls: 'dg-wf-strong', anchor: 'start', lineHeight: 16, size: 13.5, weight: 600 }, -0.1);
  box('island', cx - 52, 10, 104, 28, 'dg-wf-island', 14, -0.1, 'nodes');
  box('battery', W - 52, WF.status / 2 - 6, 24, 12, 'dg-wf-battery', 4, -0.1, 'nodes');
  box('charge', W - 50, WF.status / 2 - 4, 16, 8, 'dg-wf-charge', 2, -0.1, 'nodes');
  box('home', cx - 62, H - 14, 124, 5, 'dg-wf-home', 2.5, -0.1, 'nodes');
 } else {
  for (let i = 0; i < 3; i++) add(`light${i}`, 'dot', { x: 20 + i * 17, y: WF.bar / 2, r: 5.5 }, { cls: 'dg-wf-light' }, -0.12 + i * 0.02, 'nodes');
  const aw = Math.round(Math.min(340, Math.max(150, W * 0.36))), url = page.title || page.sections.find(s => s.type === 'nav')?.heading || '';
  box('address', cx - aw / 2, WF.bar / 2 - 13, aw, 26, 'dg-wf-address', 9, -0.1, 'nodes');
  if (url) {
   const shown = truncate(url, aw - 48, 12, 500), tw = textWidth(shown, 12, 500);
   glyph('lock', 'lock', cx - tw / 2 - 5, WF.bar / 2, 13, 'is-lock', -0.06);
   add('url', 'label', { x: cx + 5, y: WF.bar / 2 }, { lines: [shown], cls: 'dg-wf-muted', anchor: 'middle', lineHeight: 14, size: 12, weight: 500 }, -0.06);
  } else skel('url', cx - 50, WF.bar / 2 - 4, 100, 8, -0.06);
  rule('bar', 0, WF.bar, W, -0.1);
  corner = { x: cx + aw / 2 + 12, h: WF.bar, inset: 7 };
 }
 return { kind: 'wireframe', width: W, height: H, items, tips, corner, mobile: phone };
}

D.kit.WF_TYPES = WF_TYPES;
D.kit.WF_LISTS = WF_LISTS;
D.kit.parseWireframe = parseWireframe;
D.addKind(/^(wireframe|mockup)\b/i, (lines, tones, options) => wireframeScene(parseWireframe(lines), tones, options), 'plain');
})();

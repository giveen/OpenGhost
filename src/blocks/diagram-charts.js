(() => {
'use strict';
const D = window.Diagram;
if (!D?.kit) return;
const { CHART, DAY, FONT, NODE, OHLC, PAD, RADAR, SERIES, bare, caps, capsWidth, chips, clamp, clamp01, cleanLabel, decimalsFor, f, format, indentOf, niceCeil, niceStep, number, parseDate, polyline, ring, slot, smoothPts, splitList, textWidth, titleOf, truncate, unquote, widthOf, wrap } = D.kit;

const CANDLE = { maxWidth: 1000, price: 236, volume: 46, gap: 12, head: 46, body: 0.6, maxBody: 12 };
const TIMELINE = { col: 200, minCol: 140, line: 17 };
const GANTT = { row: 30, section: 28, bar: 8, axis: 28, maxWidth: 1000, label: 230 };
const MIND = { gapX: 46, gapY: 8, branch: 14 };
const QUAD = { max: 480, min: 280 };
const SECTION = { blue: 0, orange: 1, turquoise: 2, lilac: 3, yellow: 4, pink: 5, green: 6 };

function parseCandles(lines) {
 const data = { title: '', rows: [], ma: [] };
 let order = ['o', 'h', 'l', 'c', 'v'];
 for (const raw of lines.slice(1)) {
  const line = raw.trim();
  let m;
  if ((m = line.match(/^title(?:\s*:\s*|\s+)(.+)$/i))) { data.title = unquote(m[1]); continue; }
  if ((m = line.match(/^(?:ma|sma)\s+([\d\s,]+)$/i))) { data.ma.push(...m[1].split(/[\s,]+/).map(Number).filter(n => n > 1 && n < 400)); continue; }
  let cells = line.split(/\s*[,;|\t]\s*/).filter(Boolean);
  if (cells.length < 5) {
   const words = line.split(/\s+/);
   let k = words.length;
   while (k > 0 && Number.isFinite(number(words[k - 1])) && words.length - k < 5) k--;
   cells = [words.slice(0, k).join(' '), ...words.slice(k)];
  }
  const head = cells.slice(1).map(cell => OHLC[cell.toLowerCase()]);
  if (head.length >= 4 && head.every(Boolean)) { order = head; continue; }
  const values = cells.slice(1).map(number);
  if (values.length < 4 || !values.slice(0, 4).every(Number.isFinite)) continue;
  const row = { label: unquote(cells[0].replace(/:$/, '')) };
  order.forEach((key, i) => { row[key] = values[i]; });
  row.h = Math.max(row.o, row.h, row.l, row.c);
  row.l = Math.min(row.o, row.h, row.l, row.c);
  row.v = Number.isFinite(row.v) ? Math.max(0, row.v) : 0;
  data.rows.push(row);
 }
 return data.rows.length ? data : null;
}

function parseTimeline(lines) {
 const data = { title: '', periods: [] };
 let section = '';
 for (const raw of lines.slice(1)) {
  const line = raw.trim();
  let m;
  if ((m = line.match(/^title(?:\s*:\s*|\s+)(.+)$/i))) { data.title = unquote(m[1]); continue; }
  if ((m = line.match(/^section\s+(.+)$/i))) { section = unquote(m[1]); continue; }
  const last = data.periods[data.periods.length - 1];
  if (line.startsWith(':')) {
   if (last) last.events.push(...line.slice(1).split(/\s*:\s+/).map(unquote).filter(Boolean));
   continue;
  }
  const [period, ...events] = line.split(/\s*:\s+/);
  data.periods.push({ label: unquote(period), events: events.map(unquote).filter(Boolean), section });
 }
 return data.periods.length ? data : null;
}

const UNIT = { ms: 1, s: 1e3, m: 6e4, min: 6e4, h: 36e5, d: DAY, w: DAY * 7, M: DAY * 30.44, mo: DAY * 30.44, y: DAY * 365.25 };

function parseDuration(text) {
 const m = text.trim().match(/^(\d+(?:[.,]\d+)?)\s*(ms|min|mo|s|m|h|d|w|M|y)$/);
 return m ? number(m[1]) * UNIT[m[2]] : null;
}

function parseGantt(lines) {
 const data = { title: '', tasks: [] };
 const ids = new Map();
 let fmt = 'YYYY-MM-DD', section = '', prev = null;
 for (const raw of lines.slice(1)) {
  const line = raw.trim();
  let m;
  if ((m = line.match(/^title(?:\s*:\s*|\s+)(.+)$/i))) { data.title = unquote(m[1]); continue; }
  if ((m = line.match(/^dateFormat\s+(.+)$/i))) { fmt = m[1].trim(); continue; }
  if ((m = line.match(/^section\s+(.+)$/i))) { section = unquote(m[1]); continue; }
  if ((m = line.match(/^todayMarker\s+off\b/i))) { data.noToday = true; continue; }
  if (/^(axisFormat|tickInterval|excludes|includes|weekday|weekend|inclusiveEndDates|topAxis|displayMode|todayMarker|accTitle|accDescr)\b/i.test(line)) continue;
  if (!(m = line.match(/^(.+?)\s*:\s*(.*)$/))) continue;
  const tokens = m[2].split(',').map(token => token.trim()).filter(Boolean), tags = [];
  while (tokens.length && /^(done|active|crit|milestone)$/i.test(tokens[0])) tags.push(tokens.shift().toLowerCase());
  let id = null, from = null, to = null;
  if (tokens.length >= 3) [id, from, to] = tokens;
  else if (tokens.length === 2) [from, to] = tokens;
  else to = tokens[0] || '1d';
  if (from && !/^after\s/i.test(from) && parseDate(from, fmt) === null) { id = from; from = null; }
  let start = null;
  if (from && /^after\s/i.test(from)) {
   const ends = from.slice(6).split(/\s+/).map(ref => ids.get(ref)?.end).filter(Number.isFinite);
   start = ends.length ? Math.max(...ends) : prev?.end ?? null;
  } else if (from) start = parseDate(from, fmt);
  start ??= prev?.end ?? Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
  let end = null;
  if (to) {
   const until = to.match(/^until\s+(\S+)/i);
   end = until ? ids.get(until[1])?.start ?? null : parseDuration(to) !== null ? start + parseDuration(to) : parseDate(to, fmt);
  }
  if (end === null || end < start) end = start + (tags.includes('milestone') ? 0 : DAY);
  if (tags.includes('milestone')) end = start;
  const task = { name: cleanLabel(m[1]), section, tags, start, end };
  if (id) ids.set(id, task);
  data.tasks.push(task);
  prev = task;
 }
 return data.tasks.length ? data : null;
}

function mindLabel(text) {
 const s = text.replace(/:::[\w\s-]+$/, '').trim();
 const m = s.match(/^[\p{L}\p{N}_-]*\s*(\(\(|\)\)|\{\{|\(|\)|\[)([\s\S]*?)(\)\)|\(\(|\}\}|\)|\(|\])$/u);
 return cleanLabel(m ? m[2] : s);
}

function parseMindmap(lines) {
 const top = { children: [] }, stack = [{ indent: -1, node: top }];
 for (const raw of lines.slice(1)) {
  const text = raw.trim();
  if (/^::icon\(|^:::|^%%/.test(text)) continue;
  const indent = raw.match(/^\s*/)[0].replace(/\t/g, '    ').length;
  const node = { label: mindLabel(text), children: [] };
  while (stack.length > 1 && stack[stack.length - 1].indent >= indent) stack.pop();
  stack[stack.length - 1].node.children.push(node);
  stack.push({ indent, node });
 }
 const [root, ...rest] = top.children;
 if (!root) return null;
 root.children.push(...rest);
 return root;
}

function parseQuadrant(lines) {
 const data = { title: '', x: ['', ''], y: ['', ''], q: ['', '', '', ''], points: [] };
 for (const raw of lines.slice(1)) {
  const line = raw.trim();
  let m;
  if ((m = line.match(/^title(?:\s*:\s*|\s+)(.+)$/i))) { data.title = unquote(m[1]); continue; }
  if ((m = line.match(/^([xy])-axis\s+(.+?)(?:\s*-->\s*(.+))?$/i))) { data[m[1].toLowerCase()] = [unquote(m[2]), m[3] ? unquote(m[3]) : '']; continue; }
  if ((m = line.match(/^quadrant-([1-4])\s+(.+)$/i))) { data.q[m[1] - 1] = unquote(m[2]); continue; }
  if ((m = line.match(/^(.+?)\s*(?::::[\w-]+)?\s*:\s*\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]/))) {
   const x = number(m[2]), y = number(m[3]);
   if (Number.isFinite(x) && Number.isFinite(y)) data.points.push({ label: unquote(m[1]), x, y });
  }
 }
 const max = Math.max(1, ...data.points.flatMap(p => [p.x, p.y]));
 if (max > 1) for (const p of data.points) { p.x /= max > 10 ? 100 : 10; p.y /= max > 10 ? 100 : 10; }
 return data.points.length || data.q.some(Boolean) ? data : null;
}

const RADAR_ENTRY = /^([\p{L}\p{N}_-]+)(?:\s*\[\s*"?([^"\]]*)"?\s*\])?$/u;

function parseRadar(lines) {
 const data = { title: '', axes: [], curves: [], min: null, max: null, levels: RADAR.levels, circle: false };
 for (const raw of lines.slice(1)) {
  const line = raw.trim();
  let m;
  if ((m = line.match(/^title(?:\s*:\s*|\s+)(.+)$/i))) { data.title = unquote(m[1]); continue; }
  if ((m = line.match(/^axis\s+(.+)$/i))) {
   for (const entry of splitList(m[1])) {
    const e = entry.match(RADAR_ENTRY);
    if (e) data.axes.push({ id: e[1], label: cleanLabel(e[2] || e[1]) });
   }
   continue;
  }
  if ((m = line.match(/^curve\s+([\p{L}\p{N}_-]+)(?:\s*\[\s*"?([^"\]]*)"?\s*\])?\s*\{(.*)\}\s*$/u))) {
   const values = new Map(), list = [];
   for (const part of splitList(m[3])) {
    const kv = part.match(/^([\p{L}\p{N}_-]+)\s*:\s*(.+)$/u);
    if (kv) values.set(kv[1], number(kv[2]));
    else list.push(number(part));
   }
   data.curves.push({ label: cleanLabel(m[2] || m[1]), values, list });
   continue;
  }
  if ((m = line.match(/^(max|min)\s+([-\d.]+)$/i))) { data[m[1].toLowerCase()] = number(m[2]); continue; }
  if ((m = line.match(/^ticks\s+(\d+)$/i))) { data.levels = clamp(+m[1], 2, 8); continue; }
  if (/^graticule\s+circle/i.test(line)) data.circle = true;
 }
 for (const curve of data.curves) curve.data = data.axes.map((axis, i) => curve.values.has(axis.id) ? curve.values.get(axis.id) : curve.list[i] ?? 0).map(v => Number.isFinite(v) ? v : 0);
 return data.axes.length >= 3 && data.curves.length ? data : null;
}


function candleScene(data, tones, { width }) {
 if (!data) return null;
 const rows = data.rows, n = rows.length, first = rows[0], last = rows[n - 1];
 const W = Math.max(340, Math.min(CANDLE.maxWidth, width - PAD * 2));
 const dir = r => r.c >= r.o ? 'is-up' : 'is-down';
 let lo = Math.min(...rows.map(r => r.l)), hi = Math.max(...rows.map(r => r.h));
 const room = (hi - lo) * 0.08 || Math.abs(hi) * 0.02 || 1;
 lo -= room;
 hi += room;
 const step = niceStep(hi - lo), digits = decimalsFor(step);
 const tickFmt = new Intl.NumberFormat(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits });
 const priceFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: Math.abs(last.c) >= 1 ? 2 : 6 });
 const pctFmt = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
 const volFmt = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 2 });
 const signed = (v, fmt) => `${v >= 0 ? '+' : '−'}${fmt.format(Math.abs(v))}`;
 const times = rows.map(r => parseDate(r.label));
 if (times.every(Number.isFinite)) {
  const intraday = times[n - 1] - times[0] < 3 * DAY, timed = times.some(t => t % DAY);
  const axis = new Intl.DateTimeFormat(undefined, intraday ? { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' } : { timeZone: 'UTC', day: 'numeric', month: 'short' });
  const full = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric', ...(timed ? { hour: '2-digit', minute: '2-digit' } : {}) });
  rows.forEach((r, i) => { r.axis = axis.format(times[i]); r.full = full.format(times[i]); });
 }
 const items = [];
 let y0 = 0, titleW = 0;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  titleW = title.width;
  y0 = 26;
 }
 const change = last.c - first.o, pct = first.o ? change / first.o * 100 : 0;
 const priceText = priceFmt.format(last.c), priceW = widthOf(priceText, FONT.figure);
 const changeText = `${signed(change, priceFmt)} · ${signed(pct, pctFmt)}%`;
 items.push({ key: 'price', type: 'label', order: 0.1, props: { x: 0, y: y0 + 16 }, fixed: { lines: [priceText], anchor: 'start', cls: 'dg-price' } });
 items.push({ key: 'change', type: 'label', order: 0.2, props: { x: priceW + 10, y: y0 + 19 }, fixed: { lines: [changeText], anchor: 'start', cls: `dg-change ${change >= 0 ? 'is-up' : 'is-down'}` } });
 let headW = priceW + 10 + widthOf(changeText, FONT.amount);
 if (data.ma.length) {
  const row = chips(data.ma.map((p, i) => ({ text: `MA ${p}`, tone: slot(tones, i), mark: 'line' })), headW + 22, y0 + 19, Infinity);
  items.push(...row.items);
  headW += 22 + row.width;
 }
 const corner = { x: Math.max(titleW, headW) + 16, h: y0 + 32 };
 const top = y0 + CANDLE.head;
 const ticks = [];
 for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) ticks.push(+v.toFixed(10));
 const tagText = priceFmt.format(last.c), tagW = widthOf(tagText, FONT.value) + 12;
 const axisW = Math.ceil(Math.max(tagW, ...ticks.map(t => widthOf(tickFmt.format(t), FONT.tick)))) + 12;
 const plotW = W - axisW, hasVol = rows.some(r => r.v > 0), maxV = Math.max(1e-9, ...rows.map(r => r.v));
 const volTop = top + CANDLE.price + CANDLE.gap, bottom = hasVol ? volTop + CANDLE.volume : top + CANDLE.price;
 const y = v => top + (hi - v) / (hi - lo) * CANDLE.price;
 const band = plotW / n, bodyW = clamp(band * CANDLE.body, 1.5, CANDLE.maxBody), ly = y(last.c);
 for (const t of ticks) {
  items.push({ key: `g:${t}`, type: 'line', layer: 'back', order: 0, props: { x1: 0, y1: y(t), x2: plotW, y2: y(t) }, fixed: { cls: 'dg-grid' } });
  if (Math.abs(y(t) - ly) > 13) items.push({ key: `t:${t}`, type: 'label', layer: 'back', order: 0, props: { x: plotW + 10, y: y(t) }, fixed: { lines: [tickFmt.format(t)], anchor: 'start', cls: 'dg-tick' } });
 }
 if (hasVol) items.push({ key: 'vsep', type: 'line', layer: 'back', order: 0, props: { x1: 0, y1: volTop - CANDLE.gap / 2, x2: plotW, y2: volTop - CANDLE.gap / 2 }, fixed: { cls: 'dg-grid is-zero' } });
 const labelW = Math.max(...rows.map(r => widthOf(r.axis || r.label, FONT.tick)));
 const every = Math.max(1, Math.ceil((labelW + 16) / band));
 rows.forEach((r, i) => {
  if (i % every || band * (i + 0.5) + labelW / 2 > W) return;
  items.push({ key: `x:${i}`, type: 'label', layer: 'back', order: 0, props: { x: band * (i + 0.5), y: bottom + 9 }, fixed: { lines: [r.axis || r.label], baseline: 'below', cls: 'dg-tick' } });
 });
 rows.forEach((r, i) => {
  const x = band * (i + 0.5), order = 0.5 + i * (4 / n);
  items.push({ key: `k:${i}`, type: 'candle', order, props: { x, o: y(r.o), h: y(r.h), l: y(r.l), c: y(r.c), w: bodyW }, fixed: { cls: dir(r) } });
  if (hasVol) items.push({ key: `vol:${i}`, type: 'column', layer: 'back', order: order + 0.15, props: { x: x - bodyW / 2, top: bottom - CANDLE.volume * r.v / maxV, w: bodyW, base: bottom }, fixed: { cls: `dg-vol ${dir(r)}`, r: 1 } });
 });
 data.ma.forEach((p, k) => {
  const points = [];
  for (let i = p - 1; i < n; i++) {
   let sum = 0;
   for (let j = i - p + 1; j <= i; j++) sum += rows[j].c;
   points.push([band * (i + 0.5), y(sum / p)]);
  }
  if (points.length > 1) items.push({ key: `ma:${p}`, type: 'edge', order: 4.6 + k * 0.2, props: { pts: smoothPts(points) }, fixed: { style: 'solid', head: 'none', tone: slot(tones, k), cls: 'dg-stroke is-ma', draw: 800 } });
 });
 items.push({ key: 'last', type: 'line', layer: 'back', order: 4.8, props: { x1: 0, y1: ly, x2: plotW, y2: ly }, fixed: { cls: `dg-last ${dir(last)}`, draw: true } });
 items.push({ key: 'tag', type: 'label', order: 5.2, props: { x: plotW + 4 + tagW / 2, y: ly }, fixed: { lines: [tagText], pill: true, rx: 4, w: tagW, h: 18, cls: `dg-last-tag ${dir(last)}`, pop: true } });
 const probe = {
  x0: 0, x1: plotW, y0: top, y1: bottom,
  xs: rows.map((_, i) => band * (i + 0.5)),
  tip: i => {
   const r = rows[i], cls = dir(r);
   return {
    title: r.full || r.label,
    rows: [
     { name: I18n.t('chart.open'), value: priceFmt.format(r.o) },
     { name: I18n.t('chart.high'), value: priceFmt.format(r.h) },
     { name: I18n.t('chart.low'), value: priceFmt.format(r.l) },
     { name: I18n.t('chart.close'), value: priceFmt.format(r.c), cls },
     { name: I18n.t('chart.change'), value: `${signed(r.o ? (r.c - r.o) / r.o * 100 : 0, pctFmt)}%`, cls },
     ...(r.v ? [{ name: I18n.t('chart.volume'), value: volFmt.format(r.v) }] : []),
    ],
   };
  },
  keys: i => [`k:${i}`, `vol:${i}`],
 };
 return { kind: 'candles', width: W, height: bottom + 28, items, probe, corner };
}

function timelineScene(data, tones, { width }) {
 if (!data) return null;
 const accent = tones[0], room = Math.max(280, width - PAD * 2), periods = data.periods, n = periods.length;
 const items = [];
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, room - 80);
  items.push(title.item);
  top = CHART.head + 4;
  corner = { x: title.width + 16, h: 28 };
 }
 const colW = Math.min(TIMELINE.col, room / n);
 if (colW >= TIMELINE.minCol) {
  const W = colW * n;
  if (periods.some(p => p.section)) {
   let k = 0;
   for (let i = 0; i < n;) {
    let j = i;
    while (j + 1 < n && periods[j + 1].section === periods[i].section) j++;
    if (periods[i].section) {
     const x0 = i * colW + 12, x1 = (j + 1) * colW - 12;
     items.push({ key: `ts:${k}`, type: 'label', layer: 'back', order: i * 0.6, props: { x: x0, y: top + 6 }, fixed: { lines: [caps(periods[i].section, x1 - x0)], anchor: 'start', cls: 'dg-eyebrow' } });
     items.push({ key: `tb:${k}`, type: 'line', layer: 'back', order: i * 0.6, props: { x1: x0, y1: top + 19, x2: x1, y2: top + 19 }, fixed: { cls: 'dg-bracket', draw: true } });
     k++;
    }
    i = j + 1;
   }
   top += 34;
  }
  const labels = periods.map(p => wrap(p.label, colW - 16, ...FONT.period).slice(0, 2));
  const labelH = Math.max(...labels.map(l => l.length)) * 18;
  const axisY = top + labelH + 15;
  items.push({ key: 'axis', type: 'line', layer: 'back', order: 0, props: { x1: colW * 0.5, y1: axisY, x2: W - colW * 0.5, y2: axisY }, fixed: { cls: 'dg-axis-line', draw: true } });
  let bottom = axisY;
  periods.forEach((p, i) => {
   const cx = colW * (i + 0.5), order = 0.3 + i * 0.6;
   items.push({ key: `tp:${i}`, type: 'label', order, props: { x: cx, y: axisY - 15 }, fixed: { lines: labels[i], baseline: 'above', lineHeight: 18, cls: 'dg-period' } });
   items.push({ key: `td:${i}`, type: 'dot', order: order + 0.1, props: { x: cx, y: axisY, r: 4 }, fixed: { cls: 'dg-tl-dot', tone: accent } });
   let ey = axisY + 20;
   p.events.forEach((event, j) => {
    const lines = wrap(event, colW - 22, ...FONT.event);
    items.push({ key: `te:${i}:${j}`, type: 'label', order: order + 0.25 + j * 0.12, props: { x: cx, y: ey }, fixed: { lines, baseline: 'below', lineHeight: TIMELINE.line, cls: j ? 'dg-event' : 'dg-event is-lead' } });
    ey += lines.length * TIMELINE.line + 7;
   });
   bottom = Math.max(bottom, ey - 7);
  });
  return { kind: 'timeline', width: W, height: bottom + 4, items, corner };
 }
 const labelW = Math.min(170, Math.max(...periods.map(p => widthOf(p.label, FONT.period))));
 const lineX = labelW + 20, textX = lineX + 20, W = Math.min(room, 720), textW = W - textX;
 let y = top + 4, section = '', dotTop = null, dotBottom = 0;
 periods.forEach((p, i) => {
  const order = i * 0.5;
  if (p.section && p.section !== section) {
   section = p.section;
   items.push({ key: `ts:${i}`, type: 'label', layer: 'back', order, props: { x: textX, y: y + 6 }, fixed: { lines: [caps(p.section, textW)], anchor: 'start', cls: 'dg-eyebrow' } });
   y += 26;
  }
  const plines = wrap(p.label, labelW, ...FONT.period);
  items.push({ key: `tp:${i}`, type: 'label', order, props: { x: labelW, y }, fixed: { lines: plines, anchor: 'end', baseline: 'below', lineHeight: 18, cls: 'dg-period' } });
  items.push({ key: `td:${i}`, type: 'dot', order: order + 0.1, props: { x: lineX, y: y + 8, r: 4 }, fixed: { cls: 'dg-tl-dot', tone: accent } });
  dotTop ??= y + 8;
  dotBottom = y + 8;
  let ey = y;
  p.events.forEach((event, j) => {
   const lines = wrap(event, textW, ...FONT.event);
   items.push({ key: `te:${i}:${j}`, type: 'label', order: order + 0.2 + j * 0.1, props: { x: textX, y: ey + 1 }, fixed: { lines, anchor: 'start', baseline: 'below', lineHeight: 18, cls: j ? 'dg-event' : 'dg-event is-lead' } });
   ey += lines.length * 18 + 4;
  });
  y = Math.max(ey, y + plines.length * 18) + 14;
 });
 if (n > 1) items.push({ key: 'axis', type: 'line', layer: 'back', order: 0, props: { x1: lineX, y1: dotTop, x2: lineX, y2: dotBottom }, fixed: { cls: 'dg-axis-line', draw: true } });
 return { kind: 'timeline', width: W, height: y - 14, items, corner };
}

function timeTicks(lo, hi, plotW) {
 const span = hi - lo, max = Math.max(2, Math.floor(plotW / 78)), out = [];
 const fmt = opts => new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...opts });
 if (span <= 2 * DAY) {
  const hours = [1, 2, 3, 6, 12, 24].find(h => span / (h * 36e5) <= max) || 24, step = hours * 36e5, time = fmt({ hour: '2-digit', minute: '2-digit' });
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) out.push({ t, label: time.format(t) });
 } else if (span <= max * DAY * 1.5) {
  const days = Math.max(1, Math.ceil(span / DAY / max)), day = fmt({ day: 'numeric', month: 'short' });
  for (let t = Math.ceil(lo / DAY) * DAY; t <= hi; t += days * DAY) out.push({ t, label: day.format(t) });
 } else if (span <= max * 7 * DAY) {
  const weeks = Math.max(1, Math.ceil(span / (7 * DAY) / max)), day = fmt({ day: 'numeric', month: 'short' });
  let t = Math.ceil(lo / DAY) * DAY;
  while (new Date(t).getUTCDay() !== 1) t += DAY;
  for (; t <= hi; t += weeks * 7 * DAY) out.push({ t, label: day.format(t) });
 } else if (span <= max * 186 * DAY) {
  const months = [1, 2, 3, 6].find(k => span / (k * 30.44 * DAY) <= max) || 12;
  const month = fmt({ month: 'short' }), year = fmt({ month: 'short', year: 'numeric' }), d = new Date(lo);
  for (let k = 1; ; k++) {
   const t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + k, 1);
   if (t > hi) break;
   const m = new Date(t).getUTCMonth();
   if (m % months) continue;
   out.push({ t, label: (m === 0 || !out.length ? year : month).format(t) });
  }
 } else {
  const years = Math.max(1, Math.ceil(span / (365.25 * DAY) / max)), year = fmt({ year: 'numeric' });
  for (let y = new Date(lo).getUTCFullYear() + 1; Date.UTC(y, 0, 1) <= hi; y += years) out.push({ t: Date.UTC(y, 0, 1), label: year.format(Date.UTC(y, 0, 1)) });
 }
 return out;
}

function ganttScene(data, tones, { width }) {
 if (!data) return null;
 const tasks = data.tasks, accent = tones[0];
 let lo = Math.min(...tasks.map(t => t.start)), hi = Math.max(...tasks.map(t => t.end));
 if (hi - lo < 36e5) hi = lo + DAY;
 const pad = (hi - lo) * 0.02;
 lo -= pad;
 hi += pad;
 const W = Math.max(440, Math.min(GANTT.maxWidth, width - PAD * 2));
 const labelW = Math.min(GANTT.label, Math.max(96, ...tasks.map(t => widthOf(t.name, FONT.task))) + 26);
 const plotW = W - labelW, x = t => labelW + (t - lo) / (hi - lo) * plotW;
 const hourly = hi - lo <= 2 * DAY;
 const when = new Intl.DateTimeFormat(undefined, hourly ? { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' } : { timeZone: 'UTC', day: 'numeric', month: 'short' });
 const unit = (value, name) => new Intl.NumberFormat(undefined, { style: 'unit', unit: name, unitDisplay: 'short', maximumFractionDigits: 1 }).format(value);
 const dur = ms => ms >= DAY ? unit(ms / DAY, 'day') : unit(ms / 36e5, 'hour');
 const items = [], tips = new Map();
 let head = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  head = CHART.head;
  corner = { x: title.width + 16, h: 28 };
 }
 const rowsTop = head + GANTT.axis;
 let y = rowsTop, section = null, si = 0;
 tasks.forEach((t, i) => {
  if (t.section !== section) {
   section = t.section;
   if (section) {
    if (y > rowsTop) items.push({ key: `gr:${si}`, type: 'line', layer: 'back', order: i * 0.3, props: { x1: 0, y1: y + 4, x2: W, y2: y + 4 }, fixed: { cls: 'dg-sep' } });
    // The name of a section has its line to itself and may run over the plot, past the column of names.
    items.push({ key: `gs:${si}`, type: 'label', order: i * 0.3, props: { x: 0, y: y + GANTT.section / 2 + 6 }, fixed: { lines: [caps(section, Math.max(labelW - 16, W * 0.6))], anchor: 'start', cls: 'dg-eyebrow is-over' } });
    si++;
    y += GANTT.section;
   }
  }
  const cy = y + GANTT.row / 2, order = 0.4 + i * 0.3, tag = name => t.tags.includes(name);
  const cls = `dg-task${tag('done') ? ' is-done' : ''}${tag('crit') ? ' is-crit' : ''}${tag('active') ? ' is-active' : ''}`;
  items.push({ key: `gn:${i}`, type: 'label', order, props: { x: 0, y: cy }, fixed: { lines: [truncate(t.name, labelW - 20, ...FONT.task)], anchor: 'start', cls: `dg-task-name${tag('done') ? ' is-done' : ''}` } });
  const x0 = x(t.start), x1 = Math.max(x0 + 6, x(t.end)), key = `gb:${i}`, milestone = tag('milestone');
  items.push({ key, type: 'span', order: order + 0.1, props: { x: x0, y: cy, w: milestone ? 0 : x1 - x0, h: milestone ? 11 : GANTT.bar }, fixed: { cls, tone: accent, milestone } });
  const last = t.end - t.start >= DAY && !hourly ? t.end - 1 : t.end;
  const text = milestone ? when.format(t.start) : dur(t.end - t.start), tw = widthOf(text, FONT.tick);
  const after = milestone ? x0 + 11 : x1 + 8;
  if (after + tw <= W) items.push({ key: `gd:${i}`, type: 'label', order: order + 0.6, props: { x: after, y: cy }, fixed: { lines: [text], anchor: 'start', cls: 'dg-task-meta' } });
  else if (x0 - 8 - tw >= labelW) items.push({ key: `gd:${i}`, type: 'label', order: order + 0.6, props: { x: x0 - 8, y: cy }, fixed: { lines: [text], anchor: 'end', cls: 'dg-task-meta' } });
  const tip = { title: t.name, rows: [{ name: milestone ? '' : `${when.format(t.start)} – ${when.format(last)}`, value: milestone ? when.format(t.start) : dur(t.end - t.start) }], hot: [key, `gn:${i}`] };
  tips.set(key, tip);
  tips.set(`gn:${i}`, tip);
  y += GANTT.row;
 });
 for (const tick of timeTicks(lo, hi, plotW)) {
  const tx = x(tick.t);
  if (tx < labelW || tx + 6 + widthOf(tick.label, FONT.tick) > W) continue;
  items.push({ key: `gt:${tick.t}`, type: 'line', layer: 'back', order: 0, props: { x1: tx, y1: rowsTop - 8, x2: tx, y2: y }, fixed: { cls: 'dg-grid' } });
  items.push({ key: `gl:${tick.t}`, type: 'label', layer: 'back', order: 0, props: { x: tx + 6, y: head + 11 }, fixed: { lines: [tick.label], anchor: 'start', cls: 'dg-tick' } });
 }
 const now = Date.now();
 if (!data.noToday && !hourly && now > lo && now < hi) {
  const tx = x(now), text = caps(I18n.t('chart.today')), tw = capsWidth(text);
  items.push({ key: 'today', type: 'line', layer: 'nodes', order: 3, props: { x1: tx, y1: rowsTop - 8, x2: tx, y2: y + 2 }, fixed: { cls: 'dg-today', draw: true } });
  items.push({ key: 'today-tag', type: 'label', layer: 'labels', order: 3.4, props: { x: clamp(tx, labelW + tw / 2, W - tw / 2), y: y + 13 }, fixed: { lines: [text], cls: 'dg-today-tag' } });
  y += 22;
 }
 return { kind: 'gantt', width: W, height: y + 4, items, tips, corner };
}

const MIND_TEXT = [[13.5, 650, 19, 220, 30, 18], [12.5, 600, 17, 180, 24, 12], [12.5, 450, 17, 220, 14, 5]];

function mindScene(root, tones) {
 if (!root) return null;
 const measure = (node, depth, path) => {
  const [size, weight, line, max, padX, padY] = MIND_TEXT[Math.min(depth, 2)];
  node.depth = depth;
  node.path = path;
  node.lines = wrap(node.label, max, size, weight);
  node.w = Math.ceil(Math.max(...node.lines.map(l => textWidth(l, size, weight))) + padX);
  node.h = node.lines.length * line + padY;
  node.children.forEach((child, i) => { child.parent = node; measure(child, depth + 1, `${path}.${i}`); });
  node.leaves = node.children.length ? node.children.reduce((sum, child) => sum + child.leaves, 0) : 1;
 };
 measure(root, 0, 'r');
 const right = [], left = [];
 let acc = 0;
 for (const child of root.children) {
  if (acc < root.leaves / 2) { right.push(child); acc += child.leaves; }
  else left.push(child);
 }
 const nodes = [];
 const side = (kids, dir) => {
  if (!kids.length) return;
  const colW = [];
  const walk = node => { colW[node.depth] = Math.max(colW[node.depth] || 0, node.w); node.children.forEach(walk); };
  kids.forEach(walk);
  const colX = [0, root.w / 2 + MIND.gapX];
  for (let d = 2; d < colW.length; d++) colX[d] = colX[d - 1] + colW[d - 1] + MIND.gapX * (d === 2 ? 1 : 0.75);
  let y = 0;
  const place = (node, tone, order) => {
   node.tone = tone;
   node.dir = dir;
   node.ax = dir * colX[node.depth];
   node.order = order;
   if (!node.children.length) { node.y = y + node.h / 2; y += node.h + MIND.gapY; return; }
   node.children.forEach((child, j) => place(child, tone, order + 0.35 + j * 0.12));
   node.y = (node.children[0].y + node.children[node.children.length - 1].y) / 2;
  };
  kids.forEach((kid, i) => {
   if (i) y += MIND.branch;
   place(kid, tones[root.children.indexOf(kid) % tones.length], 0.5 + root.children.indexOf(kid) * 0.4);
  });
  const shift = -(y - MIND.gapY) / 2;
  const fix = node => { node.y += shift; nodes.push(node); node.children.forEach(fix); };
  kids.forEach(fix);
 };
 side(right, 1);
 side(left, -1);
 root.y = 0;
 let minX = -root.w / 2, maxX = root.w / 2, minY = -root.h / 2, maxY = root.h / 2;
 for (const node of nodes) {
  const far = node.ax + node.dir * node.w;
  minX = Math.min(minX, node.ax, far);
  maxX = Math.max(maxX, node.ax, far);
  minY = Math.min(minY, node.y - node.h / 2);
  maxY = Math.max(maxY, node.y + node.h / 2);
 }
 const ox = -minX, oy = -minY, items = [];
 items.push({ key: 'm:r', type: 'node', order: 0, props: { x: ox, y: oy, w: root.w, h: root.h }, fixed: { shape: 'round', lines: root.lines, tone: tones[0], id: 'r', cls: 'is-root' } });
 for (const node of nodes) {
  const p = node.parent, dir = node.dir;
  const sx = ox + (p === root ? dir * root.w / 2 : p.ax + dir * p.w), sy = oy + (p === root ? clamp(node.y * 0.2, -root.h / 4, root.h / 4) : p.y);
  const ex = ox + node.ax, ey = oy + node.y, mid = (ex - sx) / 2;
  items.push({ key: `mb:${node.path}`, type: 'edge', order: node.order - 0.1, props: { pts: [sx, sy, sx + mid, sy, ex - mid, ey, ex, ey] }, fixed: { style: 'solid', head: 'none', tone: node.tone, cls: `dg-branch is-d${Math.min(node.depth, 3)}`, draw: 420 } });
  if (node.depth === 1) {
   items.push({ key: `m:${node.path}`, type: 'node', order: node.order, props: { x: ox + node.ax + dir * node.w / 2, y: ey, w: node.w, h: node.h }, fixed: { shape: 'round', lines: node.lines, tone: node.tone, id: node.path, cls: 'is-branch' } });
  } else {
   items.push({ key: `md:${node.path}`, type: 'dot', order: node.order, props: { x: ex, y: ey, r: 3 }, fixed: { cls: 'dg-mind-dot', tone: node.tone } });
   items.push({ key: `m:${node.path}`, type: 'label', order: node.order + 0.05, props: { x: ex + dir * 9, y: ey }, fixed: { lines: node.lines, anchor: dir > 0 ? 'start' : 'end', lineHeight: 17, cls: 'dg-mind-leaf' } });
  }
 }
 return { kind: 'mindmap', width: maxX - minX, height: maxY - minY, items };
}

function quadrantScene(data, tones, { width }) {
 if (!data) return null;
 const accent = tones[0], items = [], tips = new Map();
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, Math.max(160, width - 80));
  items.push(title.item);
  top = CHART.head + 4;
  corner = { x: title.width + 16, h: 28 };
 }
 // Two hairlines cross in the middle; the corner worth going for lies under a faint wash, the rest stay bare.
 const ax = data.y.some(Boolean) ? 24 : 0;
 const S = clamp(width - ax, QUAD.min, QUAD.max), half = S / 2;
 const px = v => ax + clamp01(v) * S, py = v => top + (1 - clamp01(v)) * S;
 items.push({ key: 'q:wash', type: 'rect', layer: 'back', order: 0, props: { x: ax + half, y: top, w: half, h: half }, fixed: { cls: 'dg-quad', rx: 0 } });
 items.push({ key: 'q:h', type: 'line', layer: 'back', order: 0.1, props: { x1: ax, y1: top + half, x2: ax + S, y2: top + half }, fixed: { cls: 'dg-quad-axis', draw: true } });
 items.push({ key: 'q:v', type: 'line', layer: 'back', order: 0.1, props: { x1: ax + half, y1: top + S, x2: ax + half, y2: top }, fixed: { cls: 'dg-quad-axis', draw: true } });
 const cells = [[1, ax + half, top, 'end', 'top'], [2, ax, top, 'start', 'top'], [3, ax, top + half, 'start', 'bottom'], [4, ax + half, top + half, 'end', 'bottom']];
 cells.forEach(([q, x, y, anchor, edge], i) => {
  if (!data.q[q - 1]) return;
  items.push({ key: `ql:${q}`, type: 'label', layer: 'back', order: 0.3 + i * 0.15, props: { x: anchor === 'start' ? x + 10 : x + half - 10, y: edge === 'top' ? y + 14 : y + half - 14 }, fixed: { lines: [caps(data.q[q - 1], half - 24)], anchor, cls: `dg-quad-label${q === 1 ? ' is-lead' : ''}` } });
 });
 const bottom = top + S;
 if (data.x[0]) items.push({ key: 'x0', type: 'label', layer: 'back', order: 0.5, props: { x: ax, y: bottom + 15 }, fixed: { lines: [data.x[0]], anchor: 'start', cls: 'dg-axis-title' } });
 if (data.x[1]) items.push({ key: 'x1', type: 'label', layer: 'back', order: 0.5, props: { x: ax + S, y: bottom + 15 }, fixed: { lines: [`${data.x[1]} →`], anchor: 'end', cls: 'dg-axis-title' } });
 if (data.y[0]) items.push({ key: 'y0', type: 'label', layer: 'back', order: 0.5, props: { x: 8, y: bottom }, fixed: { lines: [data.y[0]], anchor: 'start', rotate: -90, cls: 'dg-axis-title' } });
 if (data.y[1]) items.push({ key: 'y1', type: 'label', layer: 'back', order: 0.5, props: { x: 8, y: top }, fixed: { lines: [`${data.y[1]} →`], anchor: 'end', rotate: -90, cls: 'dg-axis-title' } });
 const boxes = data.points.map(p => ({ x: px(p.x) - 7, y: py(p.y) - 7, w: 14, h: 14 }));
 const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
 data.points.forEach((p, i) => {
  const x = px(p.x), y = py(p.y), tw = widthOf(p.label, FONT.point);
  const options = [[x + 10, y, 'start', x + 10], [x - 10, y, 'end', x - 10 - tw], [x, y - 15, 'middle', x - tw / 2], [x, y + 16, 'middle', x - tw / 2]];
  let pick = options[0];
  for (const option of options) {
   const box = { x: option[3], y: option[1] - 8, w: tw, h: 16 };
   if (box.x < ax || box.x + box.w > ax + S || box.y < top || box.y + box.h > bottom) continue;
   if (boxes.some((other, k) => k !== i && hit(box, other))) continue;
   pick = option;
   break;
  }
  boxes.push({ x: pick[3], y: pick[1] - 8, w: tw, h: 16 });
  const key = `qp:${i}`, order = 1 + i * 0.25;
  items.push({ key, type: 'dot', order, props: { x, y, r: 4.5 }, fixed: { cls: 'dg-q-point', tone: accent } });
  items.push({ key: `qn:${i}`, type: 'label', order: order + 0.1, props: { x: pick[0], y: pick[1] }, fixed: { lines: [p.label], anchor: pick[2], cls: 'dg-q-name' } });
  const tip = { title: p.label, rows: [{ name: data.x[1] || 'x', value: format(p.x) }, { name: data.y[1] || 'y', value: format(p.y) }], hot: [key, `qn:${i}`] };
  tips.set(key, tip);
  tips.set(`qn:${i}`, tip);
 });
 return { kind: 'quadrant', width: ax + S, height: bottom + (data.x.some(Boolean) ? 26 : 4), items, tips, corner, flush: true };
}

function radarScene(data, tones, { width }) {
 if (!data) return null;
 const n = data.axes.length, items = [], tips = new Map();
 const labelW = Math.min(150, Math.max(...data.axes.map(a => widthOf(a.label, FONT.legend))));
 const R = clamp((Math.min(620, width) - 2 * (labelW + 16)) / 2, RADAR.min, RADAR.max);
 const values = data.curves.flatMap(c => c.data);
 const lo = data.min ?? 0, hi = data.max ?? niceCeil(Math.max(...values, lo + 1));
 const legend = data.curves.length > 1 ? chips(data.curves.map((c, i) => ({ text: c.label, tone: slot(SERIES, i), mark: 'line' })), 0, 0, 600) : null;
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, Math.max(160, width - 80));
  items.push(title.item);
  top = CHART.head;
  corner = { x: title.width + 16, h: 28 };
 }
 const W = Math.max(2 * (labelW + 16 + R), legend ? legend.width : 0), cx = W / 2, cy = top + 22 + R;
 const angle = i => -Math.PI / 2 + i * 2 * Math.PI / n;
 const at = (i, r) => [cx + Math.cos(angle(i)) * r, cy + Math.sin(angle(i)) * r];
 const outline = r => data.circle ? Array.from({ length: 64 }, (_, k) => [cx + Math.cos(k / 64 * 2 * Math.PI) * r, cy + Math.sin(k / 64 * 2 * Math.PI) * r]).flat() : data.axes.flatMap((_, i) => at(i, r));
 for (let k = 1; k <= data.levels; k++) {
  items.push({ key: `rg:${k}`, type: 'poly', layer: 'back', order: k * 0.1, props: { vs: outline(R * k / data.levels) }, fixed: { cx, cy, cls: `dg-radar-grid${k === data.levels ? ' is-outer' : ''}` } });
  if (k < data.levels) items.push({ key: `rt:${k}`, type: 'label', layer: 'front', order: 0.6, props: { x: cx + 5, y: cy - R * k / data.levels - 6 }, fixed: { lines: [format(lo + (hi - lo) * k / data.levels)], anchor: 'start', cls: 'dg-tick is-radar' } });
 }
 let low = cy + R;
 data.axes.forEach((axis, i) => {
  const [x, y] = at(i, R), [lx, ly] = at(i, R + 12), cos = Math.cos(angle(i)), sin = Math.sin(angle(i));
  items.push({ key: `rs:${i}`, type: 'line', layer: 'back', order: 0.2, props: { x1: cx, y1: cy, x2: x, y2: y }, fixed: { cls: 'dg-radar-spoke', draw: true } });
  items.push({ key: `ra:${i}`, type: 'label', layer: 'labels', order: 0.4 + i * 0.05, props: { x: lx, y: ly + sin * 5 }, fixed: { lines: [truncate(axis.label, labelW, ...FONT.legend)], anchor: cos > 0.3 ? 'start' : cos < -0.3 ? 'end' : 'middle', cls: 'dg-radar-axis' } });
  low = Math.max(low, ly + sin * 5 + 8);
 });
 data.curves.forEach((curve, c) => {
  const tone = slot(ring(tones, data.curves.length), c), order = 1 + c * 0.5;
  const points = curve.data.map((v, i) => at(i, R * clamp01((v - lo) / (hi - lo))));
  items.push({ key: `rc:${c}`, type: 'poly', order, props: { vs: points.flat() }, fixed: { cx, cy, tone, cls: 'dg-radar-curve' } });
  points.forEach(([x, y], i) => {
   const key = `rp:${c}:${i}`;
   items.push({ key, type: 'dot', layer: 'labels', order: order + 0.6, props: { x, y, r: 2.75 }, fixed: { cls: 'dg-point', tone } });
   tips.set(key, { title: data.axes[i].label, rows: [{ tone, mark: 'line', name: curve.label, value: format(curve.data[i]) }] });
  });
 });
 // The legend clears the lowest label, whatever the number of axes puts there.
 let H = low + 10;
 if (legend) {
  for (const item of legend.items) { item.props.x += (W - legend.width) / 2; item.props.y += H + 12; item.order += 2; }
  items.push(...legend.items);
  H += legend.height + 8;
 }
 return { kind: 'radar', width: W, height: H, items, tips, corner, flush: true };
}

Object.assign(D.kit, { parseCandles, parseTimeline, parseGantt, parseMindmap, parseQuadrant, parseRadar });
D.addKind(/^(candlestick|candles|ohlc)\b/i, (lines, tones, options) => candleScene(parseCandles(lines), tones, options));
D.addKind(/^timeline\b/i, (lines, tones, options) => timelineScene(parseTimeline(lines), tones, options));
D.addKind(/^gantt\b/i, (lines, tones, options) => ganttScene(parseGantt(lines), tones, options));
D.addKind(/^mindmap\b/i, (lines, tones, options) => mindScene(parseMindmap(lines), tones, options));
D.addKind(/^quadrantChart\b/i, (lines, tones, options) => quadrantScene(parseQuadrant(lines), tones, options), 'column');
D.addKind(/^radar(-beta)?\b/i, (lines, tones, options) => radarScene(parseRadar(lines), tones, options), 'column');
})();

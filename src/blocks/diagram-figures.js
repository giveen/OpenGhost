(() => {
'use strict';
const D = window.Diagram;
if (!D?.kit) return;
const { ARROW, BOARD, BRACKET, CELLS, CHART, CHECK, DAY, FACTS, FONT, FOOD, GIT, HEAT, LEDGER, MATCH, METRICS, OUTLINE, PAD, RANGES, SANKEY, SCATTER, SERIES, STATE, STEPS, TOTAL_WORD, TREE, amount, bare, caps, capsWidth, cellsOf, chips, clamp, clamp01, cleanLabel, f, indentOf, minus, niceStep, number, numeric, parseDate, polyline, pop, ring, rowCells, slot, smoothPts, splitList, straight, sumName, sumRow, textWidth, titleOf, truncate, unquote, widthOf, withUnit, wrap } = D.kit;

function parseMetrics(lines) {
 const data = { title: '', tiles: [] };
 for (const raw of lines.slice(1)) {
  const line = bare(raw);
  let m;
  if (!line.includes('|') && (m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  const cells = rowCells(line);
  // Without bars a row is told from a line of prose by its number: `Note: the figures are rounded` is not a figure.
  if (!cells[0] || !cells[1] || (!line.includes('|') && !/\d/.test(cells[1]))) continue;
  const tile = { label: unquote(cells[0]), value: unquote(cells[1]).replace(/^-(?=\d)/, '−'), change: null, target: null, trend: null, note: '' };
  let mood = '';
  for (const cell of cells.slice(2).filter(Boolean)) {
   const run = cell.split(/[\s,;]+/).filter(Boolean).map(number);
   // good or bad in a cell of its own says which way the change is welcome; it is not a note to print.
   if (/^(?:good|bad|warn)$/i.test(cell)) mood = cell.toLowerCase();
   else if (!tile.target && (m = /^(?:of|out of|from|из|\/)\s*(.+)$/i.exec(cell)) && amount(m[1])) tile.target = { value: amount(m[1]).value, text: unquote(cell) };
   else if (!tile.trend && run.length >= 3 && run.every(Number.isFinite)) tile.trend = run;
   else if (!tile.change && (m = /^([+\-−–▲▼↑↓])\s*(.*?)(?:\s+(good|bad))?$/i.exec(cell)) && /\d/.test(m[2])) tile.change = { text: `${'+▲↑'.includes(m[1]) ? '+' : '−'}${m[2]}`, mood: (m[3] || '').toLowerCase() };
   else tile.note = tile.note ? `${tile.note} · ${unquote(cell)}` : unquote(cell);
  }
  // The figure is the leading run with digits in it; what follows it is the unit.
  const split = /^(\S*\d\S*(?:[ \u00a0\u202f]\d\S*)*)\s*(.*)$/.exec(tile.value);
  // A value of several numbers, 7 h 40 min, is one figure: nothing in it is a unit to set small.
  const whole = !split || /\d/.test(split[2]);
  tile.figure = whole ? tile.value : split[1];
  tile.unit = whole ? '' : split[2];
  // Said of a change, it colours the change; said of the figure alone, it puts a mark by its name.
  if (mood && mood !== 'warn' && tile.change && !tile.change.mood) tile.change.mood = mood;
  else if (mood && !tile.change?.mood) tile.mood = mood;
  data.tiles.push(tile);
 }
 return data.tiles.length ? data : null;
}

function metricsScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 260, METRICS.max), n = data.tiles.length, items = [];
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = METRICS.head;
  corner = { x: title.width + 16, h: 28 };
 }
 // Tiles stand in rows of equal columns, parted by hairlines; the last row may be shorter, never a lone tile wider.
 const fit = Math.max(1, Math.min(n, 4, Math.floor((W + METRICS.gap) / (METRICS.min + METRICS.gap))));
 const rows = Math.ceil(n / fit), cols = Math.ceil(n / rows), colW = (W - METRICS.gap * (cols - 1)) / cols;
 let y = top + 2;
 for (let r = 0; r < rows; r++) {
  const row = data.tiles.slice(r * cols, r * cols + cols);
  const tall = Math.max(...row.map(tile => 57 + (tile.change || tile.note ? 20 : 0) + (tile.target ? 24 : 0) + (tile.trend ? 36 : 0)));
  if (r) items.push({ key: `mr:${r}`, type: 'line', layer: 'back', order: r, props: { x1: 0, y1: y - 12, x2: W, y2: y - 12 }, fixed: { cls: 'dg-grid', draw: true } });
  row.forEach((tile, k) => {
   const i = r * cols + k, x0 = k * (colW + METRICS.gap), order = 0.2 + i * 0.35, key = `mt:${i}`;
   if (k) items.push({ key: `${key}:rule`, type: 'line', layer: 'back', order, props: { x1: x0 - METRICS.gap / 2, y1: y + 2, x2: x0 - METRICS.gap / 2, y2: y + tall - 6 }, fixed: { cls: 'dg-grid', draw: true } });
   const name = truncate(tile.label, colW - (tile.mood ? 12 : 0), ...FONT.legend);
   items.push({ key: `${key}:name`, type: 'label', order, props: { x: x0, y: y + 8 }, fixed: { lines: [name], anchor: 'start', cls: 'dg-metric-name' } });
   if (tile.mood) items.push({ key: `${key}:mood`, type: 'dot', order: order + 0.03, props: { x: x0 + widthOf(name, FONT.legend) + 9, y: y + 8.5, r: 3.5 }, fixed: { cls: `dg-state is-${tile.mood}` } });
   // The figure keeps its size while it fits the tile, and steps down when it does not.
   const size = METRICS.sizes.find(s => textWidth(tile.figure, s, FONT.figure[1]) + (tile.unit ? textWidth(tile.unit, 12, 450) + 5 : 0) <= colW) || METRICS.sizes[METRICS.sizes.length - 1];
   items.push({ key: `${key}:figure`, type: 'figure', order: order + 0.05, props: { x: x0, y: y + 41 }, fixed: { figure: tile.figure, unit: tile.unit, size } });
   let ty = y + 63;
   if (tile.change || tile.note) {
    let tx = x0;
    if (tile.change) {
     items.push({ key: `${key}:change`, type: 'label', order: order + 0.15, props: { x: tx, y: ty }, fixed: { lines: [tile.change.text], anchor: 'start', cls: `dg-metric-change${tile.change.mood ? ` is-${tile.change.mood}` : ''}` } });
     tx += widthOf(tile.change.text, FONT.change) + 8;
    }
    if (tile.note && colW - (tx - x0) > 30) items.push({ key: `${key}:note`, type: 'label', order: order + 0.2, props: { x: tx, y: ty }, fixed: { lines: [truncate(tile.note, colW - (tx - x0), ...FONT.tick)], anchor: 'start', cls: 'dg-metric-note' } });
    ty += 20;
   }
   const now = amount(tile.figure)?.value;
   if (tile.target && Number.isFinite(now) && tile.target.value > 0) {
    // How far along: a thin track of the accent, filled up to the share reached.
    const part = now / tile.target.value, percent = `${format(Math.round(part * 100))}%`;
    items.push({ key: `${key}:track`, type: 'rect', layer: 'nodes', order: order + 0.2, props: { x: x0, y: ty - 4, w: colW, h: 4 }, fixed: { cls: 'dg-meter-track', tone: tones[0], rx: 2 } });
    items.push({ key: `${key}:fill`, type: 'span', order: order + 0.25, props: { x: x0, y: ty - 2, w: Math.max(3, colW * clamp01(part)), h: 4 }, fixed: { cls: 'dg-meter-fill', tone: tones[0], rx: 2 } });
    items.push({ key: `${key}:part`, type: 'label', order: order + 0.3, props: { x: x0, y: ty + 11 }, fixed: { lines: [percent], anchor: 'start', cls: 'dg-value' } });
    items.push({ key: `${key}:goal`, type: 'label', order: order + 0.3, props: { x: x0 + colW, y: ty + 11 }, fixed: { lines: [truncate(tile.target.text, colW - widthOf(percent, FONT.value) - 10, ...FONT.tick)], anchor: 'end', cls: 'dg-metric-note' } });
    ty += 24;
   }
   if (tile.trend) {
    const v = tile.trend, low = Math.min(...v), high = Math.max(...v), sw = Math.min(colW - 6, 150), sh = 22, base = ty + 4;
    const points = v.map((value, j) => [x0 + sw * j / (v.length - 1), base + sh - (high > low ? (value - low) / (high - low) : 0.5) * sh]);
    items.push({ key: `${key}:trend`, type: 'edge', order: order + 0.3, props: { pts: smoothPts(points) }, fixed: { style: 'solid', head: 'none', tone: tones[0], cls: 'dg-stroke dg-spark', draw: 700 } });
    items.push({ key: `${key}:now`, type: 'dot', order: order + 0.6, props: { x: points[v.length - 1][0], y: points[v.length - 1][1], r: 3 }, fixed: { cls: 'dg-point', tone: tones[0] } });
   }
  });
  y += tall + 18;
 }
 return { kind: 'metrics', width: W, height: y - 18, items, corner, flush: true };
}

// Values against what is normal for them. A row is a name, the value and the range: 130-170, or <5.2, or >30.
// A bound may be said in words, up to 15 or не менее 4,2; the longer sayings come first, so that `не более` is
// not read as `более`.
const BOUND_HIGH = /^(?:<=?|≤|до|не более|не больше|не выше|менее|меньше|ниже|макс\.?|max\.?|under|below|up to|at most|less than|no more than|not more than)\s*(.+)$/i;
const BOUND_LOW = /^(?:>=?|≥|от|не менее|не меньше|не ниже|более|больше|выше|мин\.?|min\.?|over|above|from|at least|more than|no less than|not less than)\s*(.+)$/i;
const RANGE = /^([+\-−]?\d[\d.,]*?)\s*(?:-|–|—|\.{2,}|\s(?:to|до)\s)\s*([+\-−]?\d[\d.,]*)(?![\d.,])/i;

function parseRanges(lines) {
 const data = { title: '', rows: [] };
 for (const raw of lines.slice(1)) {
  const line = bare(raw);
  let m;
  if (!line.includes('|') && (m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  const cells = rowCells(line), value = amount(cells[1] || ''), range = (cells[2] || '').replace(/^(?:norm|normal|норма|ref\.?|reference|референс)[:\s]*/i, ''), both = range.replace(/^(?:от|from)\s+/i, '');
  if (!cells[0] || !value) continue;
  let low = null, high = null, unit = '';
  if ((m = RANGE.exec(both))) { low = amount(m[1])?.value ?? null; high = amount(m[2])?.value ?? null; unit = both.slice(m[0].length).trim(); }
  else if ((m = BOUND_HIGH.exec(range))) { high = amount(m[1])?.value ?? null; unit = amount(m[1])?.after || ''; }
  else if ((m = BOUND_LOW.exec(range))) { low = amount(m[1])?.value ?? null; unit = amount(m[1])?.after || ''; }
  if (low === null && high === null) continue;
  if (low !== null && high !== null && low > high) [low, high] = [high, low];
  // A unit written only beside the range belongs to the value as well.
  const text = unquote(cells[1]).replace(/^-(?=\s*\d)/, '−');
  data.rows.push({ label: unquote(cells[0]), value: value.value, text: !value.before && !value.after && /^[^\d(]{1,12}$/.test(unit) ? `${text} ${unit}` : text, low, high });
 }
 return data.rows.length ? data : null;
}

function rangesScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 300, RANGES.max), items = [], tips = new Map();
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = RANGES.head;
  corner = { x: title.width + 16, h: 28 };
 }
 const labelW = Math.min(W * 0.34, 220, Math.max(...data.rows.map(row => widthOf(row.label, FONT.row))));
 const valueW = Math.max(...data.rows.map(row => widthOf(row.text, FONT.amount))) + 16;
 const x0 = labelW + 20, x1 = W - valueW - 14, span = x1 - x0, [za, zb] = RANGES.zone;
 // Every normal range lies on the same stretch of its track, so the rows read as one column: left of it is low,
 // right of it is high.
 const at = row => {
  const { low, high, value } = row;
  if (low !== null && high !== null) return clamp(za + (value - low) / (high - low || 1) * (zb - za), 0.02, 0.98);
  if (high !== null) return value <= high ? clamp(zb * value / (high || 1), 0.02, zb) : clamp(zb + (value - high) / (Math.abs(high) || 1) * (zb - za), zb, 0.98);
  return value >= low ? clamp(za + (value - low) / (Math.abs(low) || 1) * (zb - za), za, 0.98) : clamp(za * value / (low || 1), 0.02, za);
 };
 let y = top + 2;
 data.rows.forEach((row, i) => {
  const cy = y + 16, order = 0.3 + i * 0.3, key = `rg:${i}`, t = at(row), out = (row.low !== null && row.value < row.low) || (row.high !== null && row.value > row.high);
  const from = row.low === null ? 0 : za, to = row.high === null ? 1 : zb;
  items.push({ key: `${key}:hit`, type: 'hit', layer: 'back', order, props: { x: -8, y: y - 2, w: W + 16, h: RANGES.row - 4 }, fixed: {} });
  tips.set(`${key}:hit`, { silent: true });
  items.push({ key: `${key}:name`, type: 'label', order, props: { x: 0, y: cy }, fixed: { lines: [truncate(row.label, labelW, ...FONT.row)], anchor: 'start', cls: 'dg-row-name' } });
  items.push({ key: `${key}:track`, type: 'line', layer: 'back', order, props: { x1: x0, y1: cy, x2: x1, y2: cy }, fixed: { cls: 'dg-range-track', draw: true } });
  items.push({ key: `${key}:zone`, type: 'span', layer: 'edges', order: order + 0.1, props: { x: x0 + span * from, y: cy, w: span * (to - from), h: 6 }, fixed: { cls: 'dg-range-zone', rx: 3 } });
  if (row.low !== null) items.push({ key: `${key}:low`, type: 'label', layer: 'back', order: order + 0.15, props: { x: x0 + span * za, y: cy + 15 }, fixed: { lines: [format(row.low)], cls: 'dg-tick' } });
  if (row.high !== null) items.push({ key: `${key}:high`, type: 'label', layer: 'back', order: order + 0.15, props: { x: x0 + span * zb, y: cy + 15 }, fixed: { lines: [format(row.high)], cls: 'dg-tick' } });
  items.push({ key: `${key}:mark`, type: 'dot', order: order + 0.3, props: { x: x0 + span * t, y: cy, r: 5 }, fixed: { cls: `dg-range-mark${out ? ' is-out' : ''}`, tone: tones[0] } });
  items.push({ key: `${key}:value`, type: 'label', order: order + 0.2, props: { x: W, y: cy }, fixed: { lines: [row.text], anchor: 'end', cls: 'dg-row-value' } });
  // Out of range says so twice: the mark changes colour, and an arrow by the number tells which way.
  if (out) items.push({ key: `${key}:way`, type: 'label', order: order + 0.35, props: { x: W - widthOf(row.text, FONT.amount) - 6, y: cy }, fixed: { lines: [row.high !== null && row.value > row.high ? '↑' : '↓'], anchor: 'end', cls: 'dg-range-way' } });
  y += RANGES.row;
 });
 return { kind: 'ranges', width: W, height: y - 8, items, tips, corner, flush: true };
}

/* Plans: what goes where, and what follows what */

// Columns with cards: the days of a week with what to do, stages with their tasks, options side by side.
// A line at the left edge opens a column: its name and, after · or a colon, what it is about. The lines indented
// under it are its cards: a text, then notes after |. Mermaid's kanban is read the same way.
function parseBoard(lines) {
 const data = { title: '', columns: [] };
 let base = null, card = null, deep = 0, plain = null;
 for (const raw of lines.slice(1)) {
  const indent = indentOf(raw), bullet = /^\s*[-*•]\s/.test(raw);
  let line = bare(raw), m, extra = [];
  if (!line) continue;
  if (!data.columns.length && (m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  base ??= indent;
  // Mermaid writes a card as id[Text]@{ assigned: 'anna', priority: 'High' }.
  if ((m = /@\{(.*)\}\s*$/.exec(line))) {
   extra = [...m[1].matchAll(/[\w-]+\s*:\s*(?:'([^']*)'|"([^"]*)"|([^,}]+))/g)].map(e => (e[1] ?? e[2] ?? e[3]).trim()).filter(Boolean);
   line = line.slice(0, m.index).trim();
  }
  if ((m = /^[\w-]*\[(.*)\]$/.exec(line))) line = m[1];
  // In a list written flat, without indents, the bullets tell the cards from the columns they belong to.
  if (indent <= base && !(bullet && plain && data.columns.length)) {
   const parts = /^(.+?)\s+(?:·|—|–|\|)\s+(.+)$/.exec(line) || /^([^:]{1,24}):\s+(.+)$/.exec(line);
   data.columns.push({ title: cleanLabel(parts ? parts[1] : line), sub: parts ? cleanLabel(parts[2]) : '', cards: [] });
   plain ??= !bullet;
   card = null;
   continue;
  }
  const column = data.columns[data.columns.length - 1];
  if (card && indent > deep) { card.meta.push(cleanLabel(line)); continue; }
  const cells = cellsOf(line), head = /^([^:|]{1,22}):\s+(.+)$/.exec(cells[0]);
  card = { head: head ? cleanLabel(head[1]) : '', text: cleanLabel(head ? head[2] : cells[0]), meta: [...cells.slice(1).filter(Boolean).map(cleanLabel), ...extra] };
  deep = indent;
  column.cards.push(card);
 }
 return data.columns.length ? data : null;
}

function boardScene(data, tones, { width }) {
 if (!data) return null;
 const room = Math.max(260, width - PAD * 2), n = data.columns.length, items = [], tips = new Map();
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, room - 80);
  items.push(title.item);
  top = BOARD.head;
  corner = { x: title.width + 16, h: 28 };
 }
 // As many columns in a row as fit at a width that reads; more wrap into rows of equal length.
 const fit = Math.max(1, Math.min(n, Math.floor((room + BOARD.gap) / (BOARD.min + BOARD.gap))));
 const rows = Math.ceil(n / fit), per = Math.ceil(n / rows);
 const colW = Math.min(BOARD.max, (room - BOARD.gap * (per - 1)) / per), inner = colW - BOARD.pad * 2;
 let y = top;
 for (let r = 0; r < rows; r++) {
  let tall = 0;
  data.columns.slice(r * per, r * per + per).forEach((column, k) => {
   const c = r * per + k, x0 = k * (colW + BOARD.gap), order = 0.2 + c * 0.3;
   const name = truncate(column.title, colW, ...FONT.strong), nameW = widthOf(name, FONT.strong);
   items.push({ key: `bc:${c}`, type: 'label', order, props: { x: x0, y: y + 9 }, fixed: { lines: [name], anchor: 'start', cls: 'dg-col-name' } });
   let cy = y + 23;
   if (column.sub) {
    // What a column is about stands beside its name when there is room, and under it when there is not.
    const beside = colW - nameW - 8 >= Math.min(64, widthOf(column.sub, FONT.tick));
    items.push({ key: `bc:${c}:sub`, type: 'label', order: order + 0.03, props: { x: beside ? x0 + nameW + 8 : x0, y: beside ? y + 9.5 : y + 26 }, fixed: { lines: [truncate(column.sub, beside ? colW - nameW - 8 : colW, ...FONT.tick)], anchor: 'start', cls: 'dg-col-sub' } });
    if (!beside) cy += 16;
   }
   items.push({ key: `bc:${c}:rule`, type: 'line', layer: 'back', order: order + 0.05, props: { x1: x0, y1: cy, x2: x0 + colW, y2: cy }, fixed: { cls: 'dg-line', draw: true } });
   cy += 10;
   column.cards.forEach((card, j) => {
    const key = `bk:${c}:${j}`, at = order + 0.1 + j * 0.06;
    const text = wrap(card.text, inner, ...FONT.row), meta = card.meta.flatMap(line => wrap(line, inner, ...FONT.tick));
    const h = BOARD.pad * 2 - 2 + (card.head ? 16 : 0) + text.length * 17 + (meta.length ? 3 + meta.length * 15 : 0);
    items.push({ key, type: 'wbox', layer: 'edges', order: at, props: { x: x0, y: cy, w: colW, h }, fixed: { cls: 'dg-plate', rx: 8 } });
    let ty = cy + BOARD.pad - 1;
    if (card.head) {
     items.push({ key: `${key}:h`, type: 'label', order: at + 0.02, props: { x: x0 + BOARD.pad, y: ty + 6 }, fixed: { lines: [caps(card.head, inner)], anchor: 'start', cls: 'dg-eyebrow' } });
     ty += 16;
    }
    items.push({ key: `${key}:t`, type: 'label', order: at + 0.03, props: { x: x0 + BOARD.pad, y: ty }, fixed: { lines: text, anchor: 'start', baseline: 'below', lineHeight: 17, cls: 'dg-row-name' } });
    ty += text.length * 17;
    if (meta.length) items.push({ key: `${key}:m`, type: 'label', order: at + 0.04, props: { x: x0 + BOARD.pad, y: ty + 3 }, fixed: { lines: meta, anchor: 'start', baseline: 'below', lineHeight: 15, cls: 'dg-row-note' } });
    for (const part of [key, `${key}:h`, `${key}:t`, `${key}:m`]) tips.set(part, { silent: true, hot: [key] });
    cy += h + 8;
   });
   tall = Math.max(tall, cy - (column.cards.length ? 8 : 10) - y);
  });
  y += tall + 24;
 }
 return { kind: 'board', width: per * colW + BOARD.gap * (per - 1), height: y - 24, items, tips, corner };
}

// Mermaid's journey: its sections become columns and its tasks cards, each with how it goes, out of five, and who is in it.
function parseJourney(lines) {
 const data = { title: '', columns: [] };
 for (const raw of lines.slice(1)) {
  const line = raw.trim();
  let m;
  if ((m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  if ((m = /^section\s+(.+)$/i.exec(line))) { data.columns.push({ title: cleanLabel(m[1]), sub: '', cards: [] }); continue; }
  const parts = line.split(/\s*:\s*/), score = clamp(Math.round(number(parts[1] ?? '')), 0, 5);
  if (!parts[0]) continue;
  if (!data.columns.length) data.columns.push({ title: '', sub: '', cards: [] });
  const rating = Number.isFinite(score) ? `${'●'.repeat(score)}${'○'.repeat(5 - score)}` : '';
  data.columns[data.columns.length - 1].cards.push({ head: '', text: cleanLabel(parts[0]), meta: [[rating, parts.slice(2).join(', ')].filter(Boolean).join(' · ')].filter(Boolean) });
 }
 return data.columns.some(column => column.cards.length) ? data : null;
}

// A procedure: steps in order. A line at the left edge is a step, and after | what it takes: time, tools, a torque.
// The lines indented under it are remarks; one that starts with ! is a warning. A step that starts with [x] is done.
function parseSteps(lines) {
 const data = { title: '', steps: [] };
 let base = null;
 for (const raw of lines.slice(1)) {
  const indent = indentOf(raw), line = bare(raw);
  let m;
  if (!line) continue;
  if (!data.steps.length && !line.includes('|') && (m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  base ??= indent;
  const last = data.steps[data.steps.length - 1];
  if (indent > base && last) {
   const warn = /^(?:!+|⚠️?|warning:|caution:|внимание:|осторожно:)\s*/i.exec(line);
   last.notes.push({ text: cleanLabel(line.slice(warn ? warn[0].length : 0)), warn: !!warn });
   continue;
  }
  const cells = cellsOf(line.replace(/^\d{1,2}[.)]\s+/, '')), box = /^(?:\[([ xXvV✓✔])\]|([✓✔✅]))\s*/.exec(cells[0]);
  const text = cleanLabel(box ? cells[0].slice(box[0].length) : cells[0]);
  if (text) data.steps.push({ text, done: !!box && (box[1] ?? 'x') !== ' ', meta: cells.slice(1).filter(Boolean).map(cleanLabel), notes: [] });
 }
 return data.steps.length ? data : null;
}

function stepsScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 280, STEPS.max), items = [], R = STEPS.mark, textX = R * 2 + 14;
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = STEPS.head;
  corner = { x: title.width + 16, h: 28 };
 }
 let y = top + 2;
 data.steps.forEach((step, i) => {
  const order = 0.3 + i * 0.45, key = `st:${i}`, cy = y + R;
  // What a step takes stands at the right of its first line; a long list of it goes under the step instead.
  const meta = step.meta.join(' · '), aside = meta && widthOf(meta, FONT.tick) <= W * 0.42;
  const lines = wrap(step.text, W - textX - (aside ? widthOf(meta, FONT.tick) + 18 : 0), ...FONT.step);
  // A step keeps its number until it is done; then a tick takes its place and the step steps back.
  items.push({ key: `${key}:mark`, type: 'dot', layer: 'nodes', order, props: { x: R, y: cy, r: R }, fixed: { cls: step.done ? 'dg-step-mark is-done' : 'dg-step-mark', tone: tones[0] } });
  if (step.done) items.push({ key: `${key}:tick`, type: 'wglyph', order: order + 0.05, props: { x: R, y: cy, s: 15 }, fixed: { icon: 'check', cls: 'is-done', tone: tones[0] } });
  else items.push({ key: `${key}:n`, type: 'label', order: order + 0.05, props: { x: R, y: cy }, fixed: { lines: [String(i + 1)], cls: 'dg-step-n' } });
  items.push({ key: `${key}:t`, type: 'label', order: order + 0.1, props: { x: textX, y: cy - 7 }, fixed: { lines, anchor: 'start', baseline: 'below', lineHeight: 18, cls: step.done ? 'dg-step-text is-done' : 'dg-step-text' } });
  if (aside) items.push({ key: `${key}:meta`, type: 'label', order: order + 0.15, props: { x: W, y: cy }, fixed: { lines: [meta], anchor: 'end', cls: 'dg-step-meta' } });
  let ty = cy - 7 + lines.length * 18;
  if (meta && !aside) {
   const under = wrap(meta, W - textX, ...FONT.tick);
   items.push({ key: `${key}:meta`, type: 'label', order: order + 0.15, props: { x: textX, y: ty + 2 }, fixed: { lines: under, anchor: 'start', baseline: 'below', lineHeight: 15, cls: 'dg-step-meta' } });
   ty += 2 + under.length * 15;
  }
  step.notes.forEach((note, j) => {
   const shift = note.warn ? 20 : 0, text = wrap(note.text, W - textX - shift, ...FONT.note);
   if (note.warn) items.push({ key: `${key}:w${j}`, type: 'wglyph', order: order + 0.2 + j * 0.05, props: { x: textX + 7, y: ty + 12, s: 15 }, fixed: { icon: 'warn', cls: 'is-warn' } });
   items.push({ key: `${key}:o${j}`, type: 'label', order: order + 0.2 + j * 0.05, props: { x: textX + shift, y: ty + 4 }, fixed: { lines: text, anchor: 'start', baseline: 'below', lineHeight: 16, cls: note.warn ? 'dg-step-warn' : 'dg-step-note' } });
   ty += 4 + text.length * 16;
  });
  const bottom = Math.max(ty, cy + R);
  if (i < data.steps.length - 1) items.push({ key: `${key}:rail`, type: 'line', layer: 'back', order: order + 0.2, props: { x1: R, y1: cy + R + 4, x2: R, y2: bottom + STEPS.gap - 4 }, fixed: { cls: 'dg-rail', draw: true } });
  y = bottom + STEPS.gap;
 });
 return { kind: 'steps', width: W, height: y - STEPS.gap, items, corner, flush: true };
}

/* Money and flows */

// How a number comes about: where it starts, what adds to it and what takes away, and where it lands.
// The first row is the start, a signed or a plain number after it is a change, and `total` puts the running sum.
function parseWaterfall(lines) {
 const data = { title: '', unit: '', rows: [] }, units = new Set();
 for (const raw of lines.slice(1)) {
  const line = bare(raw);
  let m;
  if (!line.includes('|')) {
   if ((m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
   if ((m = /^unit(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.unit = unquote(m[1]); continue; }
  }
  const cells = rowCells(line), total = /^(?:=|total|sum|subtotal|итого|итог|всего)\s*(.*)$/i.exec(cells[1] || '');
  const a = amount(total ? total[1] : cells[1] || '');
  if (cells[0] && (a || total)) data.rows.push({ label: unquote(cells[0]), value: a ? a.value : null, total: !!total, signed: !!a?.signed });
  if (cells[0] && a) units.add(a.before || a.after);
 }
 // The unit every number carries stands once, over the scale.
 if (!data.unit && units.size === 1) data.unit = [...units][0];
 return data.rows.length > 1 ? data : null;
}

function waterfallScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 300, CHART.max), items = [], n = data.rows.length;
 let level = 0;
 const bars = data.rows.map((row, i) => {
  // A bar stands on the floor when it is the start, when it is called a total, and when a model wrote the sum out
  // itself: a last plain number that is the sum so far, or a row named as one.
  const sum = i > 0 && !row.signed && row.value !== null && (sumRow(row.label, row.value, level) || (i === n - 1 && Math.abs(row.value - level) <= Math.abs(level) * 0.005));
  const whole = row.total || sum || (i === 0 && !row.signed), from = whole ? 0 : level, to = whole ? row.value ?? level : level + row.value;
  level = to;
  return { label: row.label, from, to, kind: whole ? 'total' : to >= from ? 'up' : 'down' };
 });
 const all = bars.flatMap(bar => [bar.from, bar.to]);
 let lo = Math.min(0, ...all), hi = Math.max(0, ...all);
 if (hi === lo) hi = lo + 1;
 const step = niceStep(hi - lo);
 lo = Math.floor(lo / step + 1e-9) * step;
 hi = Math.ceil(hi / step - 1e-9) * step;
 const ticks = [];
 for (let v = lo; v <= hi + step * 1e-6; v += step) ticks.push(+v.toFixed(10));
 let head = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  head = CHART.head;
  corner = { x: title.width + 16, h: 28 };
 }
 if (data.unit) items.push({ key: 'yt', type: 'label', layer: 'back', order: 0, props: { x: 0, y: head + 8 }, fixed: { lines: [data.unit], anchor: 'start', cls: 'dg-unit' } });
 const top = head + (data.unit ? 18 : 0) + 18, plotH = CHART.plot;
 const left = Math.ceil(Math.max(...ticks.map(t => widthOf(format(t), FONT.tick)))) + 10, plotW = W - left - 4, band = plotW / n;
 const y = v => top + plotH - (v - lo) / (hi - lo) * plotH;
 for (const t of ticks) {
  items.push({ key: `g:${t}`, type: 'line', layer: 'back', order: 0, props: { x1: left, y1: y(t), x2: left + plotW, y2: y(t) }, fixed: { cls: t === 0 ? 'dg-grid is-zero' : 'dg-grid' } });
  items.push({ key: `t:${t}`, type: 'label', layer: 'back', order: 0, props: { x: left - 8, y: y(t) }, fixed: { lines: [format(t)], anchor: 'end', cls: 'dg-tick' } });
 }
 const barW = Math.min(34, band * 0.56), names = bars.map(bar => wrap(bar.label, band - 8, ...FONT.tick).slice(0, 2));
 const signed = v => `${v >= 0 ? '+' : '−'}${format(Math.abs(v))}`;
 bars.forEach((bar, i) => {
  const x = left + band * (i + 0.5) - barW / 2, order = 0.3 + i * 0.35;
  items.push({ key: `wb:${i}`, type: 'bar', order, props: { x, top: y(bar.to), w: barW, base: y(bar.from) }, fixed: bar.kind === 'total' ? { tone: tones[0], r: 3 } : { cls: `is-${bar.kind}`, r: 3 } });
  items.push({ key: `wv:${i}`, type: 'label', layer: 'labels', order: order + 0.4, props: { x: x + barW / 2, y: y(Math.max(bar.from, bar.to)) - 6 }, fixed: { lines: [bar.kind === 'total' ? format(bar.to) : signed(bar.to - bar.from)], baseline: 'above', cls: 'dg-value' } });
  // A hairline carries each level over to the next bar, so the eye follows the sum.
  if (i < n - 1) items.push({ key: `wl:${i}`, type: 'line', layer: 'back', order: order + 0.3, props: { x1: x + barW, y1: y(bar.to), x2: left + band * (i + 1.5) - barW / 2, y2: y(bar.to) }, fixed: { cls: 'dg-bridge', draw: true } });
  // A word longer than its bar's place is cut like the rest: it must not run into the name beside it.
  items.push({ key: `x:${i}`, type: 'label', layer: 'back', order: 0, props: { x: left + band * (i + 0.5), y: top + plotH + 9 }, fixed: { lines: names[i].map(line => truncate(line, band - 4, ...FONT.tick)), baseline: 'below', lineHeight: 14, cls: 'dg-tick' } });
 });
 const probe = {
  x0: left, x1: left + plotW, y0: top, y1: top + plotH,
  xs: bars.map((_, i) => left + band * (i + 0.5)),
  tip: i => ({ title: bars[i].label, rows: bars[i].kind === 'total' ? [{ name: I18n.t('chart.total'), value: format(bars[i].to) }] : [{ name: I18n.t('chart.change'), value: signed(bars[i].to - bars[i].from), cls: `is-${bars[i].kind}` }, { name: I18n.t('chart.total'), value: format(bars[i].to) }] }),
  keys: i => [`wb:${i}`],
 };
 return { kind: 'waterfall', width: W, height: top + plotH + 14 + Math.max(...names.map(lines => lines.length)) * 14, items, probe, corner, flush: true };
}

// Stages that each keep a part of the one before: visitors, sign-ups, payments.
function parseFunnel(lines) {
 const data = { title: '', rows: [] };
 for (const raw of lines.slice(1)) {
  const line = bare(raw);
  let m;
  if (!line.includes('|') && (m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  const cells = rowCells(line), a = amount(cells[1] || '');
  if (cells[0] && a && a.value >= 0) data.rows.push({ label: unquote(cells[0]), value: a.value, text: withUnit(a.value, a.before, a.after) });
 }
 return data.rows.length > 1 ? data : null;
}

function funnelScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 300, 640), rows = data.rows, items = [], tips = new Map();
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = CHART.head;
  corner = { x: title.width + 16, h: 28 };
 }
 const most = Math.max(...rows.map(row => row.value)) || 1, first = rows[0].value || 1;
 const part = (value, of) => `${format(Math.round(value / (of || 1) * 1000) / 10)}%`;
 const labelW = Math.min(W * 0.3, Math.max(...rows.map(row => widthOf(row.label, FONT.row))));
 const valueW = Math.max(...rows.map(row => widthOf(row.text, FONT.amount))), shareW = Math.max(...rows.map(row => widthOf(part(row.value, first), FONT.tick))) + 12;
 const x0 = labelW + 18, x1 = W - valueW - shareW - 18, cx = (x0 + x1) / 2;
 let y = top + 2;
 rows.forEach((row, i) => {
  const cy = y + 10, w = Math.max(6, (x1 - x0) * row.value / most), order = 0.3 + i * 0.4, key = `fn:${i}`;
  // One colour for every stage: where a stage stands and how wide it is already say the rest.
  items.push({ key, type: 'span', order, props: { x: cx - w / 2, y: cy, w, h: 20 }, fixed: { cls: 'dg-funnel-bar', tone: tones[0], rx: 4, mid: true } });
  items.push({ key: `${key}:name`, type: 'label', order, props: { x: 0, y: cy }, fixed: { lines: [truncate(row.label, labelW, ...FONT.row)], anchor: 'start', cls: 'dg-row-name' } });
  items.push({ key: `${key}:value`, type: 'label', order: order + 0.2, props: { x: W - shareW, y: cy }, fixed: { lines: [row.text], anchor: 'end', cls: 'dg-row-value' } });
  items.push({ key: `${key}:share`, type: 'label', order: order + 0.25, props: { x: W, y: cy }, fixed: { lines: [part(row.value, first)], anchor: 'end', cls: 'dg-row-share' } });
  if (i) items.push({ key: `${key}:rate`, type: 'label', layer: 'back', order: order - 0.1, props: { x: cx, y: y - 9 }, fixed: { lines: [`↓ ${part(row.value, rows[i - 1].value)}`], cls: 'dg-funnel-rate' } });
  tips.set(key, { title: row.label, rows: [{ name: I18n.t('edit.value'), value: row.text }, { name: I18n.t('files.share'), value: part(row.value, first) }] });
  y += 38;
 });
 return { kind: 'funnel', width: W, height: y - 18, items, tips, corner, flush: true };
}

// Where something comes from and where it goes: income into spending, traffic into orders.
// Mermaid's lines of source,target,value; `A -> B: 10` and `A | B | 10` are read too.
function parseSankey(lines) {
 const data = { title: '', links: [] };
 for (const raw of lines.slice(1)) {
  const line = raw.trim();
  let m;
  if ((m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  const arrow = /^(.+?)\s*(?:-->|->|→)\s*(.+?)\s*[:|,]\s*([^:|,]+)$/.exec(line);
  const cells = arrow ? arrow.slice(1) : line.includes('|') ? cellsOf(line) : splitList(line);
  const value = cells.length >= 3 ? amount(cells[2])?.value : null;
  if (value > 0) data.links.push({ from: unquote(cells[0]), to: unquote(cells[1]), value });
 }
 return data.links.length ? data : null;
}

function sankeyScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 320, SANKEY.max), items = [], tips = new Map(), nodes = new Map();
 const node = name => nodes.get(name) || nodes.set(name, { name, ins: [], outs: [], layer: 0 }).get(name);
 const links = data.links.map((link, i) => ({ ...link, i, a: node(link.from), b: node(link.to) })).filter(link => link.a !== link.b);
 if (!links.length) return null;
 for (const link of links) { link.a.outs.push(link); link.b.ins.push(link); }
 // A node stands one step right of the farthest thing that flows into it; a loop stops pushing after a full round.
 for (let round = 0; round < nodes.size; round++) {
  let moved = false;
  for (const link of links) if (link.b.layer <= link.a.layer && link.a.layer + 1 < nodes.size) { link.b.layer = link.a.layer + 1; moved = true; }
  if (!moved) break;
 }
 const all = [...nodes.values()], depth = Math.max(...all.map(n => n.layer)) + 1;
 const layers = Array.from({ length: depth }, () => []);
 const total = list => list.reduce((sum, link) => sum + link.value, 0);
 for (const n of all) { n.value = Math.max(total(n.ins), total(n.outs)); layers[n.layer].push(n); }
 const H = clamp(Math.max(...layers.map(layer => layer.length)) * SANKEY.lane, 190, 420);
 const scale = Math.min(...layers.map(layer => (H - SANKEY.gap * (layer.length - 1)) / layer.reduce((sum, n) => sum + n.value, 0)));
 const stack = layer => {
  let y = (H - layer.reduce((sum, n) => sum + Math.max(2, n.value * scale), 0) - SANKEY.gap * (layer.length - 1)) / 2;
  for (const n of layer) { n.y = y; n.h = Math.max(2, n.value * scale); y += n.h + SANKEY.gap; }
 };
 layers.forEach(stack);
 // Each node moves toward the middle of what it is tied to, a few passes each way, so bands cross as little as they can.
 for (let sweep = 0; sweep < 6; sweep++) {
  const forward = sweep % 2 === 0;
  for (const layer of forward ? layers.slice(1) : layers.slice(0, -1).reverse()) {
   for (const n of layer) {
    const near = forward ? n.ins.map(link => [link.a, link.value]) : n.outs.map(link => [link.b, link.value]);
    const weight = near.reduce((sum, [, v]) => sum + v, 0);
    n.pull = weight ? near.reduce((sum, [other, v]) => sum + (other.y + other.h / 2) * v, 0) / weight : n.y + n.h / 2;
   }
   layer.sort((p, q) => p.pull - q.pull);
   stack(layer);
  }
 }
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = CHART.head + 4;
  corner = { x: title.width + 16, h: 28 };
 }
 const x = layer => depth > 1 ? layer * (W - SANKEY.node) / (depth - 1) : 0;
 for (const n of all) {
  n.outs.sort((p, q) => p.b.y - q.b.y);
  n.ins.sort((p, q) => p.a.y - q.a.y);
  let out = n.y, into = n.y;
  for (const link of n.outs) { link.y0 = out; out += link.value * scale; }
  for (const link of n.ins) { link.y1 = into; into += link.value * scale; }
 }
 for (const link of links) {
  const key = `sk:${link.i}`, h = link.value * scale, x0 = x(link.a.layer) + SANKEY.node, x1 = x(link.b.layer);
  items.push({ key, type: 'ribbon', layer: 'edges', order: 0.4 + link.a.layer * 0.8 + link.y0 / H * 0.5, props: { band: [x0, top + link.y0, top + link.y0 + h, x1, top + link.y1, top + link.y1 + h] }, fixed: { tone: tones[0] } });
  tips.set(key, { title: `${link.from} → ${link.to}`, rows: [{ name: I18n.t('edit.value'), value: format(link.value) }, { name: I18n.t('files.share'), value: `${format(Math.round(link.value / link.a.value * 1000) / 10)}%` }] });
 }
 // Names stand beside their nodes, inside the drawing: to the right of all but the last column.
 const room = depth > 1 ? (W - SANKEY.node) / (depth - 1) - SANKEY.node - 16 : W - 20;
 const shown = n => truncate(n.name, Math.max(40, room - widthOf(format(n.value), FONT.tick) - 8), ...FONT.legend);
 // The names of the last column stand in the same gap as those of the column before it. Where two would meet,
 // the one before gives way: it is cut short, then loses its number, then is left to the pointer.
 const facing = depth > 2 ? layers[depth - 1].map(n => ({ y: top + n.y + n.h / 2, left: x(depth - 1) - 8 - widthOf(format(n.value), FONT.tick) - 6 - widthOf(shown(n), FONT.legend) })) : [];
 for (const n of all) {
  const key = `sn:${n.name}`, nx = x(n.layer), last = n.layer === depth - 1 && depth > 1, cy = top + n.y + n.h / 2, order = 0.2 + n.layer * 0.8;
  items.push({ key, type: 'rect', layer: 'nodes', order, props: { x: nx, y: top + n.y, w: SANKEY.node, h: n.h }, fixed: { cls: 'dg-sankey-node', tone: tones[0], rx: 2 } });
  const text = format(n.value), from = nx + SANKEY.node + 8;
  const span = n.layer === depth - 2 ? Math.min(Infinity, ...facing.filter(box => Math.abs(box.y - cy) < 16).map(box => box.left - 10)) - from : Infinity;
  if (span < 30) continue;
  const valued = span >= widthOf(text, FONT.tick) + 6 + 30;
  const name = Number.isFinite(span) ? truncate(n.name, Math.min(Math.max(40, room - widthOf(text, FONT.tick) - 8), valued ? span - widthOf(text, FONT.tick) - 6 : span), ...FONT.legend) : shown(n), nameW = widthOf(name, FONT.legend);
  items.push({ key: `${key}:name`, type: 'label', order: order + 0.3, props: { x: last ? nx - 8 - widthOf(text, FONT.tick) - 6 : from, y: cy }, fixed: { lines: [name], anchor: last ? 'end' : 'start', cls: 'dg-sankey-name' } });
  if (valued) items.push({ key: `${key}:value`, type: 'label', order: order + 0.35, props: { x: last ? nx - 8 : from + nameW + 6, y: cy }, fixed: { lines: [text], anchor: last ? 'end' : 'start', cls: 'dg-sankey-value' } });
 }
 return { kind: 'sankey', width: W, height: top + H, items, tips, corner, flush: true };
}

/* Tables of marks */

// A value for every day, drawn as a calendar, or a table of rows and columns whose cells are numbers or marks.
// Days are lines of `2026-09-01 | 45`; a table starts with `cols A, B, C` and goes on with `Row | 1 | 0 | 3`.
const MARK_ON = /^(?:x|х|✓|✔|✅|☑|v|yes|y|да|true|on|\+|●|•|★)$/i, MARK_OFF = /^(?:-|–|—|−|✗|✘|✕|×|❌|☐|○|no|n|нет|false|off|·|)$/i;
// An emoji is often followed by a sign that asks for its coloured form; a mark is told without it.
const EMOJI_FORM = new RegExp(String.fromCharCode(0xfe0f), 'g');

function parseHeat(lines) {
 const data = { title: '', unit: '', cols: null, rows: [], days: [] };
 for (const raw of lines.slice(1)) {
  const line = bare(raw);
  let m;
  if (!line.includes('|')) {
   if ((m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) data.title = unquote(m[1]);
   else if ((m = /^unit(?:\s*:\s*|\s+)(.+)$/i.exec(line))) data.unit = unquote(m[1]);
   else if ((m = /^(?:cols|columns)(?:\s*:\s*|\s+)(.+)$/i.exec(line))) data.cols = splitList(m[1]).map(unquote);
   continue;
  }
  const cells = cellsOf(line), day = data.cols ? null : parseDate(cells[0]);
  if (day !== null) { const a = amount(cells[1] || ''); data.days.push({ t: Math.floor(day / DAY) * DAY, value: a ? Math.max(0, a.value) : 0 }); }
  else if (cells[0]) data.rows.push({ label: unquote(cells[0]), cells: cells.slice(1).map(cell => unquote(cell).replace(EMOJI_FORM, '')) });
 }
 if (data.days.length > 1) return { ...data, cols: null };
 if (!data.rows.length) return null;
 const count = Math.max(...data.rows.map(row => row.cells.length));
 data.cols = Array.from({ length: count }, (_, i) => data.cols?.[i] ?? '');
 return data;
}

function heatScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 280, 720), items = [], tips = new Map(), accent = tones[0];
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = CHART.head;
  corner = { x: title.width + 16, h: 28 };
 }
 // How strong a cell is: nothing, then four steps of one colour up to the largest value.
 const levelOf = (value, most) => value > 0 ? clamp(Math.ceil(value / most * HEAT.levels), 1, HEAT.levels) : 0;
 if (!data.cols) {
  const days = new Map(data.days.map(day => [day.t, day.value])), times = [...days.keys()].sort((a, b) => a - b);
  const monday = t => t - ((new Date(t).getUTCDay() + 6) % 7) * DAY, start = monday(times[0]), end = times[times.length - 1];
  const weeks = Math.round((monday(end) - start) / (7 * DAY)) + 1, most = Math.max(...days.values()) || 1;
  const gutter = 30, cell = clamp(Math.floor((W - gutter) / weeks) - HEAT.gap, 8, HEAT.cell), pitch = cell + HEAT.gap;
  const weekday = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'short' }), month = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', month: 'short' });
  const full = new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
  const gridTop = top + 20;
  for (const row of [0, 2, 4]) items.push({ key: `hw:${row}`, type: 'label', layer: 'back', order: 0.1, props: { x: 0, y: gridTop + row * pitch + cell / 2 }, fixed: { lines: [weekday.format(start + row * DAY)], anchor: 'start', cls: 'dg-tick' } });
  let named = -Infinity;
  for (let w = 0; w < weeks; w++) {
   const first = start + w * 7 * DAY, x = gutter + w * pitch;
   // A month is named over the week it begins in, when there is room since the last name.
   const turn = Array.from({ length: 7 }, (_, d) => first + d * DAY).find(t => new Date(t).getUTCDate() === 1) ?? (w === 0 ? first : null);
   if (turn !== null && turn <= end && x - named >= 30) { items.push({ key: `hm:${w}`, type: 'label', layer: 'back', order: 0.1, props: { x, y: top + 8 }, fixed: { lines: [month.format(turn)], anchor: 'start', cls: 'dg-tick' } }); named = x; }
   for (let d = 0; d < 7; d++) {
    const t = first + d * DAY;
    if (t < times[0] || t > end) continue;
    const value = days.get(t) || 0, key = `hd:${t}`;
    items.push({ key, type: 'rect', layer: 'nodes', order: 0.3 + w * 0.06 + d * 0.01, props: { x, y: gridTop + d * pitch, w: cell, h: cell }, fixed: { cls: `dg-cell is-l${levelOf(value, most)}`, tone: accent, rx: 3 } });
    tips.set(key, { title: full.format(t), rows: [{ name: data.unit || I18n.t('edit.value'), value: format(value) }] });
   }
  }
  const bottom = gridTop + 7 * pitch - HEAT.gap, less = I18n.t('heat.less'), more = I18n.t('heat.more');
  const scaleW = widthOf(less, FONT.tick) + 8 + (HEAT.levels + 1) * (10 + 3) + 5 + widthOf(more, FONT.tick), gridW = gutter + weeks * pitch - HEAT.gap;
  let lx = Math.max(gutter, gridW - scaleW);
  items.push({ key: 'hs:less', type: 'label', layer: 'back', order: 1, props: { x: lx, y: bottom + 18 }, fixed: { lines: [less], anchor: 'start', cls: 'dg-tick' } });
  lx += widthOf(less, FONT.tick) + 8;
  for (let level = 0; level <= HEAT.levels; level++) { items.push({ key: `hs:${level}`, type: 'rect', layer: 'nodes', order: 1 + level * 0.05, props: { x: lx, y: bottom + 13, w: 10, h: 10 }, fixed: { cls: `dg-cell is-l${level}`, tone: accent, rx: 2.5 } }); lx += 13; }
  items.push({ key: 'hs:more', type: 'label', layer: 'back', order: 1.3, props: { x: lx + 5, y: bottom + 18 }, fixed: { lines: [more], anchor: 'start', cls: 'dg-tick' } });
  return { kind: 'heatmap', width: Math.max(gridW, gutter + scaleW), height: bottom + 28, items, tips, corner, flush: true };
 }
 const cols = data.cols, n = cols.length, values = data.rows.flatMap(row => row.cells);
 const marks = values.every(cell => MARK_ON.test(cell) || MARK_OFF.test(cell)), numbers = values.map(cell => amount(cell)?.value).filter(Number.isFinite), most = Math.max(1e-9, ...numbers);
 const labelW = Math.min(W * 0.4, 240, Math.max(...data.rows.map(row => widthOf(row.label, FONT.row)))) + 14;
 const cellW = clamp((W - labelW) / n, 30, 88), gridW = labelW + cellW * n, named = cols.some(Boolean);
 if (named) cols.forEach((name, c) => items.push({ key: `hc:${c}`, type: 'label', layer: 'back', order: 0.1 + c * 0.03, props: { x: labelW + cellW * (c + 0.5), y: top + 8 }, fixed: { lines: [truncate(name, cellW - 6, ...FONT.tick)], cls: 'dg-tick' } }));
 let y = top + (named ? 22 : 2);
 data.rows.forEach((row, r) => {
  const cy = y + HEAT.row / 2, order = 0.3 + r * 0.15, key = `hr:${r}`;
  items.push({ key, type: 'hit', layer: 'back', order, props: { x: -8, y, w: gridW + 16, h: HEAT.row }, fixed: {} });
  tips.set(key, { silent: true });
  if (r) items.push({ key: `${key}:rule`, type: 'line', layer: 'back', order, props: { x1: 0, y1: y, x2: gridW, y2: y }, fixed: { cls: 'dg-grid' } });
  items.push({ key: `${key}:name`, type: 'label', order, props: { x: 0, y: cy }, fixed: { lines: [truncate(row.label, labelW - 14, ...FONT.row)], anchor: 'start', cls: 'dg-row-name' } });
  for (const part of [`${key}:name`, ...cols.map((_, c) => `${key}:${c}`), ...cols.map((_, c) => `${key}:${c}:t`)]) tips.set(part, { silent: true, hot: [key] });
  cols.forEach((_, c) => {
   const cell = row.cells[c] ?? '', cx = labelW + cellW * (c + 0.5), value = amount(cell)?.value;
   if (marks) {
    // A yes is a dot, a no a short dash: a schedule reads at a glance.
    if (MARK_ON.test(cell)) items.push({ key: `${key}:${c}`, type: 'dot', layer: 'nodes', order: order + 0.05 + c * 0.02, props: { x: cx, y: cy, r: 4 }, fixed: { cls: 'dg-cell-dot', tone: accent } });
    else items.push({ key: `${key}:${c}`, type: 'line', layer: 'back', order: order + 0.05, props: { x1: cx - 3, y1: cy, x2: cx + 3, y2: cy }, fixed: { cls: 'dg-cell-off' } });
   } else {
    if (Number.isFinite(value)) items.push({ key: `${key}:${c}`, type: 'rect', layer: 'nodes', order: order + 0.05 + c * 0.02, props: { x: cx - cellW / 2 + 1.5, y: y + 2.5, w: cellW - 3, h: HEAT.row - 5 }, fixed: { cls: `dg-cell is-soft is-l${levelOf(value, most)}`, tone: accent, rx: 4 } });
    if (cell) items.push({ key: `${key}:${c}:t`, type: 'label', order: order + 0.1 + c * 0.02, props: { x: cx, y: cy }, fixed: { lines: [truncate(cell, cellW - 8, ...FONT.value)], cls: 'dg-cell-text' } });
   }
  });
  y += HEAT.row;
 });
 return { kind: 'heatmap', width: gridW, height: y, items, tips, corner, flush: true };
}

// Things placed by two numbers: risk against return, price against mileage. A row is a name, x, y and, if wanted,
// a size and a group; `x-axis` and `y-axis` name the axes, `trend` draws the line the points lean to.
function parseScatter(lines) {
 const data = { title: '', x: '', y: '', trend: false, points: [] };
 for (const raw of lines.slice(1)) {
  const line = bare(raw);
  let m;
  if (!line.includes('|')) {
   if ((m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) data.title = unquote(m[1]);
   else if ((m = /^([xy])-axis(?:\s*:\s*|\s+)(.+)$/i.exec(line))) data[m[1].toLowerCase()] = unquote(m[2]);
   else if (/^trend\b/i.test(line)) data.trend = true;
   continue;
  }
  const cells = cellsOf(line), x = amount(cells[1] || '')?.value, y = amount(cells[2] || '')?.value, size = amount(cells[3] || '')?.value;
  if (cells[0] && Number.isFinite(x) && Number.isFinite(y)) data.points.push({ label: unquote(cells[0]), x, y, size: Number.isFinite(size) ? Math.max(0, size) : null, group: unquote(cells[Number.isFinite(size) ? 4 : 3] || '') });
 }
 return data.points.length ? data : null;
}

function scatterScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 300, SCATTER.max), items = [], tips = new Map(), points = data.points;
 // Any two points may end up side by side, so only three groups get a colour of their own; the rest go grey.
 const groups = [...new Set(points.map(p => p.group).filter(Boolean))], hues = ring(tones, groups.length), toneOf = p => { const k = groups.indexOf(p.group); return k < 0 ? tones[0] : k < 3 ? hues[k] : 'mute'; };
 const axis = values => {
  let lo = Math.min(...values), hi = Math.max(...values);
  if (lo >= 0 && lo < hi * 0.5) lo = 0;
  if (hi === lo) { hi += 1; lo -= lo > 0 ? Math.min(1, lo) : 0; }
  const step = niceStep(hi - lo), ticks = [];
  lo = Math.floor(lo / step + 1e-9) * step;
  hi = Math.ceil(hi / step - 1e-9) * step;
  for (let v = lo; v <= hi + step * 1e-6; v += step) ticks.push(+v.toFixed(10));
  return { lo, hi, ticks };
 };
 const ax = axis(points.map(p => p.x)), ay = axis(points.map(p => p.y));
 let head = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  head = CHART.head;
  corner = { x: title.width + 16, h: 28 };
 }
 if (groups.length > 1) {
  // The grey points are named too: by their group when it is the only one left, as the rest when there are more.
  const named = groups.slice(0, 3).map((name, k) => ({ text: name, tone: hues[k] }));
  if (groups.length > 3) named.push({ text: groups.length === 4 ? groups[3] : I18n.t('chart.other'), tone: 'mute' });
  const row = chips(named, 0, head + 9, W);
  items.push(...row.items);
  if (!corner) corner = { x: row.width + 16, h: 20 };
  head += row.height + 2;
 }
 if (data.y) items.push({ key: 'yt', type: 'label', layer: 'back', order: 0, props: { x: 0, y: head + 8 }, fixed: { lines: [truncate(data.y, W * 0.6, ...FONT.tick)], anchor: 'start', cls: 'dg-unit' } });
 const top = head + (data.y ? 18 : 0) + 12, plotH = Math.min(SCATTER.plot, W * 0.5);
 const left = Math.ceil(Math.max(...ay.ticks.map(t => widthOf(format(t), FONT.tick)))) + 10, plotW = W - left - 12;
 const px = v => left + (v - ax.lo) / (ax.hi - ax.lo) * plotW, py = v => top + plotH - (v - ay.lo) / (ay.hi - ay.lo) * plotH;
 for (const t of ay.ticks) {
  items.push({ key: `gy:${t}`, type: 'line', layer: 'back', order: 0, props: { x1: left, y1: py(t), x2: left + plotW, y2: py(t) }, fixed: { cls: t === ay.lo ? 'dg-grid is-zero' : 'dg-grid' } });
  items.push({ key: `ty:${t}`, type: 'label', layer: 'back', order: 0, props: { x: left - 8, y: py(t) }, fixed: { lines: [format(t)], anchor: 'end', cls: 'dg-tick' } });
 }
 const tickW = Math.max(...ax.ticks.map(t => widthOf(format(t), FONT.tick))), every = Math.max(1, Math.ceil((tickW + 14) / (plotW / Math.max(1, ax.ticks.length - 1))));
 ax.ticks.forEach((t, i) => {
  items.push({ key: `gx:${t}`, type: 'line', layer: 'back', order: 0, props: { x1: px(t), y1: top, x2: px(t), y2: top + plotH }, fixed: { cls: 'dg-grid is-faint' } });
  if (i % every === 0) items.push({ key: `tx:${t}`, type: 'label', layer: 'back', order: 0, props: { x: px(t), y: top + plotH + 9 }, fixed: { lines: [format(t)], baseline: 'below', cls: 'dg-tick' } });
 });
 if (data.x) items.push({ key: 'xt', type: 'label', layer: 'back', order: 0, props: { x: left + plotW, y: top + plotH + 34 }, fixed: { lines: [truncate(data.x, plotW, ...FONT.tick)], anchor: 'end', cls: 'dg-unit' } });
 if (data.trend && points.length > 2) {
  // The straight line the points lie closest to.
  const n = points.length, mx = points.reduce((s, p) => s + p.x, 0) / n, my = points.reduce((s, p) => s + p.y, 0) / n;
  const sxx = points.reduce((s, p) => s + (p.x - mx) ** 2, 0), slope = sxx ? points.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / sxx : 0;
  const yAt = v => clamp(my + slope * (v - mx), ay.lo, ay.hi);
  items.push({ key: 'trend', type: 'line', layer: 'edges', order: 0.6, props: { x1: px(ax.lo), y1: py(yAt(ax.lo)), x2: px(ax.hi), y2: py(yAt(ax.hi)) }, fixed: { cls: 'dg-goal', draw: true } });
 }
 const most = Math.max(...points.map(p => p.size || 0)), radius = p => most && p.size !== null ? 4 + 11 * Math.sqrt(p.size / most) : 4.5;
 // A name keeps clear of every point, by enough that it can't be taken for a neighbour's.
 const boxes = points.map(p => { const r = radius(p) + 5; return { x: px(p.x) - r, y: py(p.y) - r, w: r * 2, h: r * 2 }; });
 const hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, near = [];
 points.forEach((p, i) => {
  const x = px(p.x), y = py(p.y), r = radius(p), tw = widthOf(p.label, FONT.point), key = `sp:${i}`, order = 1 + i * 0.12;
  items.push({ key, type: 'dot', layer: 'nodes', order, props: { x, y, r }, fixed: { cls: p.size !== null ? 'dg-q-point is-bubble' : 'dg-q-point', tone: toneOf(p) } });
  // A name goes where it covers nothing: beside its point, over it or under it, moved in from the edge of the plot
  // when it would stick out. With no free place around its point it stays in the tip.
  const mid = clamp(x, left + tw / 2 + 2, left + plotW - tw / 2);
  const options = [[x + r + 6, y, 'start', x + r + 6], [mid, y - r - 9, 'middle', mid - tw / 2], [mid, y + r + 10, 'middle', mid - tw / 2], [x - r - 6, y, 'end', x - r - 6 - tw]];
  const pick = options.find(option => {
   const box = { x: option[3], y: option[1] - 8, w: tw, h: 16 };
   return box.x >= left && box.x + box.w <= left + plotW + 10 && box.y >= top - 6 && box.y + box.h <= top + plotH + 4 && !boxes.some((other, k) => k !== i && hit(box, other));
  });
  if (pick) {
   boxes.push({ x: pick[3], y: pick[1] - 8, w: tw, h: 16 });
   items.push({ key: `${key}:name`, type: 'label', order: order + 0.1, props: { x: pick[0], y: pick[1] }, fixed: { lines: [p.label], anchor: pick[2], cls: 'dg-q-name' } });
  }
  tips.set(key, { title: p.label, rows: [{ name: data.x || 'x', value: format(p.x) }, { name: data.y || 'y', value: format(p.y) }, ...(p.size !== null ? [{ name: I18n.t('files.size'), value: format(p.size) }] : [])], hot: pick ? [key, `${key}:name`] : [key] });
  near.push({ x, y, key });
 });
 return { kind: 'scatter', width: W, height: top + plotH + 26 + (data.x ? 18 : 0), items, tips, near, corner, flush: true };
}

// What a whole is made of, as areas: a portfolio, a budget, a disk. Mermaid's treemap: a name on a line, a value after
// a colon, parts indented under their group.
function parseTreemap(lines) {
 const data = { title: '', groups: [] };
 let base = null, group = null;
 for (const raw of lines.slice(1)) {
  const indent = indentOf(raw), line = bare(raw).replace(/:::[\w-]+\s*$/, '');
  let m;
  if (!line) continue;
  if (!data.groups.length && (m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  m = /^(?:"([^"]*)"|'([^']*)'|(.+?))\s*(?:[:|]\s*(.+))?$/.exec(line);
  const name = cleanLabel(m[1] ?? m[2] ?? m[3]), value = m[4] ? amount(m[4])?.value : null;
  base ??= indent;
  if (indent <= base) {
   group = { name, value: value > 0 ? value : 0, parts: [] };
   data.groups.push(group);
  } else if (group && value > 0) group.parts.push({ name, value });
 }
 for (const g of data.groups) if (g.parts.length) g.value = g.parts.reduce((sum, part) => sum + part.value, 0);
 data.groups = data.groups.filter(g => g.value > 0);
 return data.groups.length ? data : null;
}

// Tiles as near to squares as their areas allow: each strip is filled while it keeps the tiles from getting longer.
function squarify(entries, x, y, w, h) {
 const total = entries.reduce((sum, entry) => sum + entry.value, 0) || 1;
 let rest = [...entries].sort((a, b) => b.value - a.value).map(entry => ({ entry, area: entry.value / total * w * h }));
 while (rest.length) {
  const short = Math.max(1e-6, Math.min(w, h)), strip = [];
  let sum = 0, worst = Infinity;
  for (const item of rest) {
   const next = sum + item.area, big = Math.max(item.area, ...strip.map(s => s.area)), small = Math.min(item.area, ...strip.map(s => s.area));
   const ratio = Math.max(short * short * big / (next * next), next * next / (short * short * small));
   if (strip.length && ratio > worst) break;
   strip.push(item);
   sum = next;
   worst = ratio;
  }
  rest = rest.slice(strip.length);
  const thick = sum / short;
  let run = 0;
  for (const item of strip) {
   const length = item.area / thick;
   Object.assign(item.entry, w >= h ? { x, y: y + run, w: thick, h: length } : { x: x + run, y, w: length, h: thick });
   run += length;
  }
  if (w >= h) { x += thick; w -= thick; } else { y += thick; h -= thick; }
 }
}

function treemapScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 280, TREE.max), H = clamp(Math.round(W * 0.48), TREE.low, TREE.high), items = [], tips = new Map();
 const total = data.groups.reduce((sum, g) => sum + g.value, 0), share = value => `${format(Math.round(value / total * 1000) / 10)}%`;
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = CHART.head;
  corner = { x: title.width + 16, h: 28 };
 }
 const nested = data.groups.filter(g => g.parts.length);
 if (nested.length > 1) {
  const row = chips(data.groups.map((g, i) => ({ text: g.name, tone: slot(SERIES, i), mark: 'bar' })), 0, top + 9, W);
  items.push(...row.items);
  if (!corner) corner = { x: row.width + 16, h: 20 };
  top += row.height + 6;
 }
 squarify(data.groups, 0, top, W, H);
 data.groups.forEach((g, i) => {
  const tone = slot(ring(tones, data.groups.length), i), parts = g.parts.length ? g.parts : [{ name: g.name, value: g.value, own: true }];
  squarify(parts, g.x, g.y, g.w, g.h);
  [...parts].sort((a, b) => b.value - a.value).forEach((part, k) => {
   // Tiles are parted by two pixels of the surface, and a group is told by its colour alone: the size of a tile
   // is already its area.
   const key = `tm:${i}:${k}`, x = part.x + TREE.gap / 2, y = part.y + TREE.gap / 2, w = Math.max(1, part.w - TREE.gap), h = Math.max(1, part.h - TREE.gap);
   items.push({ key, type: 'rect', layer: 'nodes', order: 0.3 + i * 0.2 + k * 0.05, props: { x, y, w, h }, fixed: { cls: 'dg-tile', tone, rx: 3 } });
   const value = format(part.value), fits = text => widthOf(text, FONT.small) <= w - 14;
   if (h >= 22 && w >= 44) {
    const name = truncate(part.name, w - 14, ...FONT.small);
    items.push({ key: `${key}:name`, type: 'label', order: 0.5 + i * 0.2 + k * 0.05, props: { x: x + 7, y: y + 12 }, fixed: { lines: [name], anchor: 'start', cls: 'dg-tile-name' } });
    if (h >= 40 && fits(value)) items.push({ key: `${key}:value`, type: 'label', order: 0.55 + i * 0.2 + k * 0.05, props: { x: x + 7, y: y + 27 }, fixed: { lines: [value], anchor: 'start', cls: 'dg-tile-value' } });
   }
   const tip = { title: part.own ? part.name : `${g.name} › ${part.name}`, rows: [{ name: I18n.t('edit.value'), value }, { name: I18n.t('files.share'), value: share(part.value) }], hot: [key] };
   for (const id of [key, `${key}:name`, `${key}:value`]) tips.set(id, tip);
  });
 });
 return { kind: 'treemap', width: W, height: top + H, items, tips, corner, flush: true };
}

/* History of a repository: Mermaid's gitGraph, drawn as a log reads */

function parseGit(lines) {
 const commits = [], branches = new Map();
 let current = 'main';
 const branch = name => branches.get(name) || branches.set(name, { name, lane: branches.size, head: null, first: null }).get(name);
 const attrs = text => ({ id: /\bid:\s*"([^"]*)"/.exec(text)?.[1] ?? '', tag: /\btag:\s*"([^"]*)"/.exec(text)?.[1] ?? '', type: (/\btype:\s*(\w+)/.exec(text)?.[1] || 'NORMAL').toUpperCase() });
 const add = (b, parents, more) => {
  const commit = { n: commits.length, branch: b, parents: parents.filter(Boolean), ...more };
  commits.push(commit);
  b.head = commit;
  b.first ??= commit;
  return commit;
 };
 for (const raw of lines.slice(1)) {
  const line = raw.trim();
  let m;
  if ((m = /^commit\b(.*)$/i.exec(line))) { const b = branch(current); add(b, [b.head], attrs(m[1])); }
  else if ((m = /^branch\s+("[^"]+"|\S+)/i.exec(line))) { const from = branch(current), b = branch(unquote(m[1])); b.head ??= from.head; current = b.name; }
  else if ((m = /^(?:checkout|switch)\s+("[^"]+"|\S+)/i.exec(line))) current = branch(unquote(m[1])).name;
  else if ((m = /^merge\s+("[^"]+"|\S+)(.*)$/i.exec(line))) {
   const other = branches.get(unquote(m[1])), b = branch(current);
   if (other?.head) add(b, [b.head, other.head], { ...attrs(m[2]), merge: other.name });
  } else if ((m = /^cherry-pick\b(.*)$/i.exec(line))) { const b = branch(current), a = attrs(m[1]); add(b, [b.head], { ...a, id: '', pick: a.id }); }
 }
 return commits.length ? { commits, branches: [...branches.values()].filter(b => b.first) } : null;
}

function gitScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 300, GIT.max), items = [], tips = new Map(), lanes = new Map(data.branches.map((b, i) => [b, i]));
 const laneX = b => 7 + lanes.get(b) * GIT.lane, toneOf = b => slot(ring(tones, lanes.size), lanes.get(b));
 const textX = 7 + lanes.size * GIT.lane + 6, rowY = commit => commit.n * GIT.row + GIT.row / 2;
 data.commits.forEach((commit, i) => {
  const b = commit.branch, x = laneX(b), y = rowY(commit), tone = toneOf(b), key = `gc:${i}`, order = 0.3 + i * 0.3;
  commit.parents.forEach((parent, k) => {
   // The line of a branch runs straight down; a branch leaving or coming back takes a soft bend between two rows.
   const px = laneX(parent.branch), py = rowY(parent), own = parent.branch === b;
   const pts = own ? [px, py, px, py + (y - py) / 3, x, y - (y - py) / 3, x, y] : [px, py, px, py + GIT.row * 0.7, x, y - GIT.row * 0.7, x, y];
   items.push({ key: `${key}:p${k}`, type: 'edge', layer: 'edges', order: order - 0.15, props: { pts }, fixed: { style: 'solid', head: 'none', tone: own || k === 0 ? tone : toneOf(parent.branch), cls: 'dg-stroke dg-lane', draw: 300 } });
  });
  items.push({ key: `${key}:hit`, type: 'hit', layer: 'back', order, props: { x: -8, y: y - GIT.row / 2, w: W + 16, h: GIT.row }, fixed: {} });
  tips.set(`${key}:hit`, { silent: true });
  items.push({ key, type: 'dot', layer: 'nodes', order, props: { x, y, r: commit.type === 'HIGHLIGHT' ? 5.5 : 4.5 }, fixed: { cls: `dg-commit${commit.merge ? ' is-merge' : ''}`, tone } });
  // After the message come the name of a branch, where it starts, and the tag of a release.
  const pills = [];
  if (b.first === commit) pills.push({ text: b.name, cls: 'dg-tag is-branch', tone });
  if (commit.tag) pills.push({ text: commit.tag, cls: 'dg-tag' });
  const pillW = pills.reduce((sum, pill) => sum + widthOf(pill.text, FONT.value) + 14 + 6, 0);
  const text = commit.id || (commit.merge ? I18n.t('git.merge', { name: commit.merge }) : commit.pick ? I18n.t('git.pick', { name: commit.pick }) : '');
  const shown = truncate(text, Math.max(40, W - textX - pillW), ...FONT.row);
  if (shown) items.push({ key: `${key}:text`, type: 'label', order: order + 0.05, props: { x: textX, y }, fixed: { lines: [shown], anchor: 'start', cls: commit.id ? 'dg-row-name' : 'dg-row-name is-quiet' } });
  let tx = textX + (shown ? widthOf(shown, FONT.row) + 10 : 0);
  pills.forEach((pill, k) => {
   const w = widthOf(pill.text, FONT.value) + 14;
   items.push({ key: `${key}:pill${k}`, type: 'label', order: order + 0.1 + k * 0.05, props: { x: tx + w / 2, y }, fixed: { lines: [pill.text], pill: true, rx: 5, w, h: 18, cls: pill.cls, tone: pill.tone } });
   tx += w + 6;
  });
 });
 return { kind: 'git', width: W, height: data.commits.length * GIT.row, items, tips, flush: true };
}

/* Cells of an algorithm: an array, or a table of them, with pointers under the cells and stretches marked */

// A row is a caption, the values, the pointers as name: index, and the cells to mark as 2..4 or as 1, 3.
// The caption may be left out, and so may what follows the values.
function parseArray(lines) {
 const data = { title: '', rows: [] };
 const spans = text => splitList(text).every(part => /^\d+(?:\s*(?:\.\.+|-|–)\s*\d+)?$/.test(part));
 for (const raw of lines.slice(1)) {
  const line = bare(raw);
  let m;
  if (!line) continue;
  if (!line.includes('|') && (m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  const cells = cellsOf(line), at = cells.findIndex(cell => cell.includes(',') || /^\[.*\]$/.test(cell));
  if (at < 0 || at > 1) continue;
  const values = splitList(cells[at].replace(/^\[|\]$/g, '')).map(unquote), marks = new Map(), lit = new Set();
  // With the pointers left out, the cells to mark come right after the values.
  const [pointers, marked] = cells[at + 1] && !cells[at + 2] && spans(cells[at + 1]) ? ['', cells[at + 1]] : [cells[at + 1] || '', cells[at + 2] || ''];
  for (const part of splitList(pointers)) {
   const p = /^(.+?)\s*[:=]\s*(\d+)$/.exec(part);
   if (p) marks.set(+p[2], [...(marks.get(+p[2]) || []), unquote(p[1])]);
  }
  for (const part of splitList(marked)) {
   const span = /^(\d+)(?:\s*(?:\.\.+|-|–)\s*(\d+))?$/.exec(part);
   if (span) for (let i = +span[1]; i <= +(span[2] ?? span[1]) && i < values.length; i++) lit.add(i);
  }
  if (values.length) data.rows.push({ caption: at ? unquote(cells[0]) : '', values, marks, lit });
 }
 return data.rows.length ? data : null;
}

function arrayScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 280, CELLS.max), items = [], tips = new Map(), accent = tones[0];
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = CHART.head;
  corner = { x: title.width + 16, h: 28 };
 }
 const most = Math.max(...data.rows.map(row => row.values.length));
 const captionW = Math.min(W * 0.3, Math.max(0, ...data.rows.map(row => row.caption ? widthOf(row.caption, FONT.tick) : 0))), x0 = captionW ? captionW + 14 : 0;
 // Cells are as wide as the longest value asks, and narrower when that many would not fit, but never too narrow
 // for the value itself: a row too long for the column makes the drawing wider, and the view brings it to size.
 const longest = Math.max(...data.rows.flatMap(row => row.values.map(value => textWidth(value, ...FONT.cell, true))));
 const pitch = Math.max(Math.min(clamp(longest + 16, CELLS.min, CELLS.wide) + CELLS.gap, (W - x0 + CELLS.gap) / most), Math.min(longest, CELLS.wide - 16) + 8 + CELLS.gap), cw = pitch - CELLS.gap;
 const fit = value => {
  let text = value;
  while (text.length > 1 && textWidth(text === value ? text : `${text}…`, ...FONT.cell, true) > cw - 6) text = text.slice(0, -1);
  return text === value ? value : `${text}…`;
 };
 for (let i = 0; i < most; i++) items.push({ key: `ai:${i}`, type: 'label', layer: 'back', order: 0.1 + i * 0.02, props: { x: x0 + pitch * i + cw / 2, y: top + 7 }, fixed: { lines: [String(i)], cls: 'dg-tick' } });
 let y = top + 18;
 data.rows.forEach((row, r) => {
  const order = 0.3 + r * 0.4, cy = y + CELLS.height / 2;
  if (row.caption) items.push({ key: `ac:${r}`, type: 'label', order, props: { x: 0, y: cy }, fixed: { lines: [truncate(row.caption, captionW, ...FONT.tick)], anchor: 'start', cls: 'dg-tick' } });
  row.values.forEach((value, i) => {
   const x = x0 + pitch * i, key = `av:${r}:${i}`;
   items.push({ key, type: 'rect', layer: 'nodes', order: order + i * 0.03, props: { x, y, w: cw, h: CELLS.height }, fixed: { cls: row.lit.has(i) ? 'dg-acell is-lit' : 'dg-acell', tone: accent, rx: 5 } });
   items.push({ key: `${key}:t`, type: 'label', order: order + 0.05 + i * 0.03, props: { x: x + cw / 2, y: cy }, fixed: { lines: [fit(value)], cls: 'dg-acell-text' } });
   // A value cut short to fit its cell is told whole under the pointer.
   if (fit(value) !== value) tips.set(key, { title: value, rows: [] });
  });
  // A pointer is a short stroke under its cell and its name under the stroke.
  for (const [i, names] of row.marks) {
   if (i >= row.values.length) continue;
   const x = x0 + pitch * i + cw / 2;
   items.push({ key: `am:${r}:${i}`, type: 'line', layer: 'labels', order: order + 0.3, props: { x1: x, y1: y + CELLS.height + 3, x2: x, y2: y + CELLS.height + 9 }, fixed: { cls: 'dg-apoint', tone: accent, draw: true } });
   items.push({ key: `an:${r}:${i}`, type: 'label', order: order + 0.35, props: { x, y: y + CELLS.height + 17 }, fixed: { lines: [names.join(', ')], cls: 'dg-apoint-name' } });
  }
  y += CELLS.height + (row.marks.size ? 30 : 8);
 });
 return { kind: 'array', width: x0 + pitch * most - CELLS.gap, height: y - 8, items, tips, corner, flush: true };
}

/* A knockout: rounds side by side, each match feeding the next */

// A line at the left edge names a round; the matches of the round are indented under it, as Team 2 - 1 Team,
// or Team - Team while it is not played. A note in brackets after the score tells how a draw was settled.
function parseBracket(lines) {
 const data = { title: '', rounds: [] };
 let base = null;
 for (const raw of lines.slice(1)) {
  const indent = indentOf(raw), line = bare(raw);
  let m;
  if (!line) continue;
  if (!data.rounds.length && (m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  base ??= indent;
  if (indent <= base) { data.rounds.push({ name: cleanLabel(line.replace(/:$/, '')), matches: [] }); continue; }
  const round = data.rounds[data.rounds.length - 1];
  if ((m = /^(.+?)\s+(\d+)\s*[-:–—]\s*(\d+)\s+(.+?)(?:\s*\((.+)\))?$/.exec(line))) {
   // A draw is decided by what the note says, when it holds a score of its own: 4-3 on penalties.
   const extra = /(\d+)\s*[-:–]\s*(\d+)/.exec(m[5] || ''), a = +m[2], b = +m[3];
   round.matches.push({ a: cleanLabel(m[1]), b: cleanLabel(m[4]), sa: a, sb: b, note: cleanLabel(m[5] || ''), won: a !== b ? (a > b ? 0 : 1) : extra && +extra[1] !== +extra[2] ? (+extra[1] > +extra[2] ? 0 : 1) : -1 });
  } else if ((m = /^(.+?)\s+(?:vs\.?|v|—|–|-|:)\s+(.+)$/i.exec(line))) round.matches.push({ a: cleanLabel(m[1]), b: cleanLabel(m[2]), sa: null, sb: null, note: '', won: -1 });
  else round.matches.push({ a: cleanLabel(line), b: '', sa: null, sb: null, note: '', won: -1 });
 }
 data.rounds = data.rounds.filter(round => round.matches.length);
 return data.rounds.length ? data : null;
}

function bracketScene(data, tones, { width }) {
 if (!data) return null;
 const rounds = data.rounds, n = rounds.length, room = Math.max(280, width - PAD * 2), items = [], tips = new Map();
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, room - 80);
  items.push(title.item);
  top = CHART.head + 2;
  corner = { x: title.width + 16, h: 28 };
 }
 const nameW = Math.max(...rounds.flatMap(round => round.matches.flatMap(match => [widthOf(match.a, FONT.row), widthOf(match.b, FONT.row)])));
 const gap = clamp((room - BRACKET.max * n) / Math.max(1, n - 1), 22, 44), cardW = clamp(Math.min(nameW + 46, (room - gap * (n - 1)) / n), BRACKET.min, BRACKET.max);
 // A note under a match, how a draw was settled, needs a line of room between the plates.
 const noted = rounds.some(round => round.matches.some(match => match.note)), pitch = BRACKET.card + BRACKET.gap + (noted ? 10 : 0);
 // A match stands midway between the two that feed it; a round that is not half of the one before is stacked evenly
 // beside the middle of it.
 rounds.forEach((round, r) => {
  const prev = rounds[r - 1], count = round.matches.length;
  if (prev && prev.matches.length === count * 2) round.ys = round.matches.map((_, j) => (prev.ys[2 * j] + prev.ys[2 * j + 1]) / 2);
  else {
   const middle = prev ? (Math.min(...prev.ys) + Math.max(...prev.ys)) / 2 : (count - 1) * pitch / 2;
   round.ys = round.matches.map((_, j) => middle + (j - (count - 1) / 2) * pitch);
  }
 });
 const least = Math.min(...rounds.flatMap(round => round.ys)), head = 22;
 rounds.forEach((round, r) => {
  const x = r * (cardW + gap), order = 0.2 + r * 0.9, prev = rounds[r - 1];
  items.push({ key: `br:${r}`, type: 'label', layer: 'back', order, props: { x, y: top + 8 }, fixed: { lines: [caps(round.name, cardW)], anchor: 'start', cls: 'dg-eyebrow' } });
  round.matches.forEach((match, j) => {
   const y = top + head + round.ys[j] - least, key = `bm:${r}:${j}`, at = order + 0.1 + j * 0.08, mark = items.length;
   let cut = false;
   items.push({ key, type: 'wbox', layer: 'edges', order: at, props: { x, y, w: cardW, h: BRACKET.card }, fixed: { cls: 'dg-plate', rx: 8 } });
   items.push({ key: `${key}:rule`, type: 'line', layer: 'nodes', order: at + 0.02, props: { x1: x + 10, y1: y + BRACKET.card / 2, x2: x + cardW - 10, y2: y + BRACKET.card / 2 }, fixed: { cls: 'dg-grid' } });
   [[match.a, match.sa, 0], [match.b, match.sb, 1]].forEach(([name, score, side]) => {
    const cy = y + BRACKET.card / 4 + side * BRACKET.card / 2, out = match.won >= 0 && match.won !== side ? ' is-out' : '';
    const text = score === null ? '' : String(score), span = cardW - 20 - (text ? widthOf(text, FONT.amount) + 10 : 0), shown = truncate(name, span, ...FONT.row);
    cut ||= shown !== name;
    if (name) items.push({ key: `${key}:n${side}`, type: 'label', order: at + 0.04, props: { x: x + 10, y: cy }, fixed: { lines: [shown], anchor: 'start', cls: `dg-team${out}` } });
    if (text) items.push({ key: `${key}:s${side}`, type: 'label', order: at + 0.06, props: { x: x + cardW - 10, y: cy }, fixed: { lines: [text], anchor: 'end', cls: `dg-score${out}` } });
   });
   // A match answers the pointer as one thing, and names cut short to fit its plate are told whole.
   const tip = cut ? { title: [match.a, match.b].filter(Boolean).join(' – '), rows: [], hot: [key] } : { silent: true, hot: [key] };
   for (let k = mark; k < items.length; k++) tips.set(items[k].key, tip);
   if (match.note) items.push({ key: `${key}:note`, type: 'label', layer: 'back', order: at + 0.08, props: { x: x + cardW - 10, y: y + BRACKET.card + 11 }, fixed: { lines: [truncate(match.note, cardW - 20, ...FONT.tick)], anchor: 'end', cls: 'dg-tick' } });
   if (prev && prev.matches.length === round.matches.length * 2) {
    for (const k of [2 * j, 2 * j + 1]) {
     const sy = top + head + prev.ys[k] - least + BRACKET.card / 2, sx = x - gap, mx = x - gap / 2, ty = y + BRACKET.card / 2;
     items.push({ key: `${key}:in${k}`, type: 'edge', layer: 'back', order: at - 0.05, props: { pts: polyline([[sx, sy], [mx, sy], [mx, ty], [x, ty]]) }, fixed: { style: 'solid', head: 'none', cls: 'dg-tie', draw: 320 } });
    }
   }
  });
 });
 const most = Math.max(...rounds.flatMap(round => round.ys));
 return { kind: 'bracket', width: n * cardW + (n - 1) * gap, height: top + head + most - least + BRACKET.card + (noted ? 18 : 0), items, tips, corner };
}

/* Kinds made for one subject: food, papers, matches */

// Food: what a day or a dish gives. A row named for energy is the total, rows named for protein, fat and carbs are
// what it is made of, each with `of N` for the goal; any other row with calories is a meal or a dish, which may
// carry what it gives of the three after a bar: 18 / 12 / 58, or P 18 · F 12 · C 58.
const ENERGY = /^(?:калори|энерги|ккал|calor|energy|kcal)/iu;
const KCAL = /ккал|kcal|cal(?![\p{L}])/iu;
const MACROS = [
 ['protein', /^(?:белк|protein|prot(?![\p{L}])|б(?![\p{L}]))/iu, 4, 's1'],
 ['fat', /^(?:жир|fat|ж(?![\p{L}]))/iu, 9, 's2'],
 ['carbs', /^(?:углевод|carb|у(?![\p{L}]))/iu, 4, 's3'],
];
const GOAL = /^(?:of|out of|from|из|\/|goal|цель|норма)\s*:?\s*(.+)$/i;

function macroSplit(text) {
 const named = {};
 for (const m of text.matchAll(/(?:^|[\s·,;/(])([бжуpfc])[\p{L}.]*\s*:?\s*(\d+(?:[.,]\d+)?)/giu)) named[{ б: 'p', ж: 'f', у: 'c' }[m[1].toLowerCase()] || m[1].toLowerCase()] = number(m[2]);
 if ('p' in named && 'f' in named && 'c' in named) return [named.p, named.f, named.c];
 const plain = /^\s*(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)\s*(?:г|g)?\s*$/i.exec(text);
 return plain ? [number(plain[1]), number(plain[2]), number(plain[3])] : null;
}

function parseNutrition(lines) {
 const data = { title: '', energy: null, macros: [], extras: [], meals: [] };
 for (const raw of lines.slice(1)) {
  const line = bare(raw);
  let m;
  if (!line) continue;
  if (!line.includes('|') && (m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  const cells = line.includes('|') ? cellsOf(line) : rowCells(line), name = unquote(cells[0] || ''), value = amount(cells[1] || '');
  if (!name || !value) continue;
  const rest = cells.slice(2).filter(Boolean), goal = rest.map(cell => GOAL.exec(cell)).find(Boolean), aim = goal ? amount(goal[1])?.value ?? null : null;
  const macro = MACROS.find(([, test]) => test.test(name)), energy = KCAL.test(value.after);
  if (ENERGY.test(name)) data.energy = { value: value.value, goal: aim, unit: value.after || '' };
  else if (macro && !energy) data.macros.push({ key: macro[0], name, value: value.value, goal: aim, unit: value.after || '', per: macro[2], tone: macro[3] });
  else if (!energy && value.after) data.extras.push({ name, value: value.value, goal: aim, unit: value.after });
  else {
   const split = rest.map(macroSplit).find(Boolean) || null, head = /^([^:]{1,24}):\s+(.+)$/.exec(name);
   data.meals.push({ name: head ? head[1] : name, text: head ? head[2] : '', kcal: value.value, split, note: rest.filter(cell => !macroSplit(cell) && !GOAL.test(cell)).map(unquote).join(' · ') });
  }
 }
 const order = MACROS.map(([key]) => key);
 data.macros.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
 if (!data.energy) {
  const eaten = data.meals.length ? data.meals.reduce((sum, meal) => sum + meal.kcal, 0) : data.macros.reduce((sum, macro) => sum + macro.value * macro.per, 0);
  if (eaten > 0) data.energy = { value: eaten, goal: null, unit: '' };
 }
 return data.energy ? data : null;
}

function nutritionScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 300, FOOD.max), items = [], tips = new Map(), accent = tones[0];
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = CHART.head + 4;
  corner = { x: title.width + 16, h: 28 };
 }
 // The ring is the day's energy: how much of the goal is eaten and, when the three are known, what it is made of.
 const energy = data.energy, R = FOOD.ring, cx = R + FOOD.width / 2, cy = top + R + FOOD.width / 2, D = cx * 2;
 const filled = energy.goal ? clamp01(energy.value / energy.goal) : 1, burn = data.macros.reduce((sum, macro) => sum + macro.value * macro.per, 0);
 items.push({ key: 'nr:track', type: 'arc', order: 0.1, props: { start: 0, sweep: 100 }, fixed: { cx, cy, r: R, width: FOOD.width, tone: 'mute', gap: 0, cls: 'is-track' } });
 if (burn > 0 && data.macros.length > 1) {
  let start = 0;
  data.macros.forEach((macro, k) => {
   const sweep = macro.value * macro.per / burn * filled * 100;
   items.push({ key: `nr:${macro.key}`, type: 'arc', order: 0.3 + k * 0.25, props: { start, sweep }, fixed: { cx, cy, r: R, width: FOOD.width, tone: macro.tone, gap: sweep > 3 ? 0.9 : 0 } });
   start += sweep;
  });
 } else items.push({ key: 'nr:all', type: 'arc', order: 0.3, props: { start: 0, sweep: filled * 100 }, fixed: { cx, cy, r: R, width: FOOD.width, tone: accent, gap: 0 } });
 const unit = energy.unit || (/[а-яё]/i.test(data.title + data.macros.map(macro => macro.name).join('')) ? 'ккал' : 'kcal');
 items.push({ key: 'nr:value', type: 'label', order: 0.6, props: { x: cx, y: cy - 5 }, fixed: { lines: [format(Math.round(energy.value))], cls: 'dg-center-value', pop: true } });
 items.push({ key: 'nr:unit', type: 'label', order: 0.7, props: { x: cx, y: cy + 13 }, fixed: { lines: [unit], cls: 'dg-center-label' } });
 if (energy.goal) {
  const over = energy.value > energy.goal, text = `${format(Math.round(energy.value / energy.goal * 100))}% · ${format(energy.goal)}`;
  items.push({ key: 'nr:goal', type: 'label', order: 0.8, props: { x: cx, y: top + D + 12 }, fixed: { lines: [text], cls: over ? 'dg-metric-change is-bad' : 'dg-metric-note' } });
 }
 // Beside the ring, what the energy is made of: grams, a thin measure against the goal, and how far along it is.
 const rows = [...data.macros, ...data.extras], beside = W >= 430, x0 = beside ? D + 30 : 0, rowH = FOOD.row;
 const nameW = Math.max(0, ...rows.map(row => widthOf(row.name, FONT.legend))), amountOf = row => row.goal ? `${format(row.value)} / ${withUnit(row.goal, '', row.unit)}` : withUnit(row.value, '', row.unit);
 const amountW = Math.max(0, ...rows.map(row => widthOf(amountOf(row), FONT.amount))), tailOf = row => row.goal ? `${format(Math.round(row.value / row.goal * 100))}%` : burn > 0 && row.per ? `${format(Math.round(row.value * row.per / burn * 100))}%` : '';
 const tailW = Math.max(0, ...rows.map(row => widthOf(tailOf(row), FONT.value)));
 let y = beside ? top + Math.max(0, (D - rows.length * rowH) / 2) : top + D + (energy.goal ? 30 : 14);
 const barX = x0 + nameW + 14 + amountW + 14, barW = Math.max(40, W - barX - (tailW ? tailW + 12 : 0));
 rows.forEach((row, i) => {
  const cyRow = y + rowH / 2, order = 0.9 + i * 0.2, key = `nm:${i}`, part = row.goal ? row.value / row.goal : burn > 0 && row.per ? row.value * row.per / burn : 0;
  items.push({ key: `${key}:name`, type: 'label', order, props: { x: x0, y: cyRow }, fixed: { lines: [row.name], anchor: 'start', cls: 'dg-metric-name' } });
  items.push({ key: `${key}:amount`, type: 'label', order: order + 0.05, props: { x: x0 + nameW + 14 + amountW, y: cyRow }, fixed: { lines: [amountOf(row)], anchor: 'end', cls: 'dg-row-value' } });
  // A nutrient with nothing to measure it against is only named with its amount.
  if (row.goal || row.per) {
   items.push({ key: `${key}:track`, type: 'rect', layer: 'nodes', order: order + 0.1, props: { x: barX, y: cyRow - 2.5, w: barW, h: 5 }, fixed: { cls: 'dg-meter-track', tone: row.tone || 'mute', rx: 2.5 } });
   items.push({ key: `${key}:fill`, type: 'span', order: order + 0.15, props: { x: barX, y: cyRow, w: Math.max(3, barW * clamp01(part)), h: 5 }, fixed: { cls: 'dg-meter-fill', tone: row.tone || 'mute', rx: 2.5 } });
  }
  if (tailOf(row)) items.push({ key: `${key}:tail`, type: 'label', order: order + 0.2, props: { x: W, y: cyRow }, fixed: { lines: [tailOf(row)], anchor: 'end', cls: row.goal && row.value > row.goal * 1.05 ? 'dg-value is-over' : 'dg-value' } });
  y += rowH;
 });
 y = Math.max(y, top + D + (energy.goal ? 26 : 8));
 // Under them, the meals: what each was, its calories, what it gave of the three, and its part of the day.
 if (data.meals.length) {
  const whole = data.meals.reduce((sum, meal) => sum + meal.kcal, 0) || 1, splitW = data.meals.some(meal => meal.split) ? FOOD.split + 16 : 0;
  const kcalW = Math.max(...data.meals.map(meal => widthOf(format(meal.kcal), FONT.amount))), shareW = Math.max(...data.meals.map(meal => widthOf(`${format(Math.round(meal.kcal / whole * 100))}%`, FONT.tick))) + 12;
  const room = W - kcalW - shareW - splitW - 14;
  y += 10;
  items.push({ key: 'nl:rule', type: 'line', layer: 'back', order: 1.6, props: { x1: 0, y1: y, x2: W, y2: y }, fixed: { cls: 'dg-line', draw: true } });
  y += 8;
  data.meals.forEach((meal, i) => {
   const sub = [meal.text, meal.note].filter(Boolean).join(' · '), h = sub ? FOOD.meal + 16 : FOOD.meal, cyRow = y + (sub ? 13 : h / 2), order = 1.8 + i * 0.15, key = `nl:${i}`;
   items.push({ key, type: 'hit', layer: 'back', order, props: { x: -8, y, w: W + 16, h }, fixed: {} });
   tips.set(key, { silent: true });
   items.push({ key: `${key}:name`, type: 'label', order, props: { x: 0, y: cyRow }, fixed: { lines: [truncate(meal.name, room, ...FONT.row)], anchor: 'start', cls: 'dg-row-name' } });
   if (sub) items.push({ key: `${key}:sub`, type: 'label', order: order + 0.03, props: { x: 0, y: cyRow + 17 }, fixed: { lines: [truncate(sub, room, ...FONT.tick)], anchor: 'start', cls: 'dg-row-note' } });
   if (meal.split) {
    // What a meal gave of the three, as one thin bar parted in their colours.
    const sum = meal.split.reduce((s, grams, k) => s + grams * MACROS[k][2], 0) || 1;
    let sx = W - shareW - kcalW - 14 - FOOD.split;
    meal.split.forEach((grams, k) => {
     const w = Math.max(2, (FOOD.split - 4) * grams * MACROS[k][2] / sum);
     items.push({ key: `${key}:s${k}`, type: 'span', order: order + 0.06 + k * 0.02, props: { x: sx, y: cyRow, w, h: 5 }, fixed: { cls: 'dg-meter-fill', tone: MACROS[k][3], rx: 2 } });
     sx += w + 2;
    });
   }
   items.push({ key: `${key}:kcal`, type: 'label', order: order + 0.08, props: { x: W - shareW, y: cyRow }, fixed: { lines: [format(meal.kcal)], anchor: 'end', cls: 'dg-row-value' } });
   items.push({ key: `${key}:share`, type: 'label', order: order + 0.1, props: { x: W, y: cyRow }, fixed: { lines: [`${format(Math.round(meal.kcal / whole * 100))}%`], anchor: 'end', cls: 'dg-row-share' } });
   for (const part of [`${key}:name`, `${key}:sub`, `${key}:kcal`, `${key}:share`]) tips.set(part, { silent: true, hot: [key] });
   y += h;
  });
 }
 return { kind: 'nutrition', width: W, height: y + 2, items, tips, corner, flush: true };
}

// What a thing is, at a glance: a paper, a car, a product. A row is a name and what it is; `file` opens the list
// with the file itself, its pages and its size. good, bad or warn after a value puts a mark of that colour by it.
const MOOD = /^(good|bad|warn|ok|хорошо|плохо|внимание)$/i, MOODS = { good: 'good', ok: 'good', хорошо: 'good', bad: 'bad', плохо: 'bad', warn: 'warn', внимание: 'warn' };

function parseFacts(lines) {
 const data = { title: '', file: null, rows: [] };
 for (const raw of lines.slice(1)) {
  const line = bare(raw);
  let m;
  if (!line) continue;
  if (!line.includes('|') && (m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  if ((m = /^(?:file|файл|document|документ)(?:\s*:\s*|\s+)(?!\|)(.+)$/i.exec(line)) && !data.file) { const cells = cellsOf(m[1]); data.file = { name: unquote(cells[0]), meta: cells.slice(1).filter(Boolean).map(unquote).join(' · ') }; continue; }
  // Written with a colon, what stands after it is the value whole: its brackets are part of what it says.
  const colon = /^([^:|]{1,60}):\s+(.+)$/.exec(line), cells = line.includes('|') ? cellsOf(line) : colon ? [colon[1].trim(), colon[2].trim()] : [line];
  if (!cells[0] || !cells[1]) continue;
  const mood = cells.slice(2).find(cell => MOOD.test(cell));
  data.rows.push({ label: unquote(cells[0]), value: unquote(cells[1]), note: cells.slice(2).filter(cell => cell && !MOOD.test(cell)).map(unquote).join(' · '), mood: mood ? MOODS[mood.toLowerCase()] : '' });
 }
 return data.rows.length || data.file ? data : null;
}

function factsScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 280, FACTS.max), items = [];
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = CHART.head + 2;
  corner = { x: title.width + 16, h: 28 };
 }
 let y = top;
 if (data.file) {
  // The file itself heads the list: a sheet with a turned corner, its name, and what is known of it.
  const metaW = data.file.meta ? widthOf(data.file.meta, FONT.tick) + 12 : 0;
  items.push({ key: 'ff:icon', type: 'wglyph', order: 0.2, props: { x: 9, y: y + 13, s: 26 }, fixed: { icon: 'sheet', cls: 'is-sheet', tone: tones[0] } });
  items.push({ key: 'ff:name', type: 'label', order: 0.25, props: { x: 28, y: y + 13 }, fixed: { lines: [truncate(data.file.name, W - 28 - metaW, ...FONT.strong)], anchor: 'start', cls: 'dg-row-total' } });
  if (data.file.meta) items.push({ key: 'ff:meta', type: 'label', order: 0.3, props: { x: W, y: y + 13 }, fixed: { lines: [truncate(data.file.meta, W * 0.5, ...FONT.tick)], anchor: 'end', cls: 'dg-row-note' } });
  y += 30;
  if (data.rows.length) { items.push({ key: 'ff:rule', type: 'line', layer: 'back', order: 0.3, props: { x1: 0, y1: y, x2: W, y2: y }, fixed: { cls: 'dg-line', draw: true } }); y += 6; }
 }
 // Names stand in a column of small capitals; what each is fills the rest of the line and wraps where it must.
 const labelW = Math.min(W * 0.36, Math.max(60, ...data.rows.map(row => capsWidth(row.label.toUpperCase())))) + 20, valueW = W - labelW;
 data.rows.forEach((row, i) => {
  const order = 0.4 + i * 0.18, key = `fr:${i}`, dot = row.mood ? 14 : 0;
  const lines = wrap(row.value, valueW - dot, ...FONT.row).slice(0, 4), notes = row.note ? wrap(row.note, valueW, ...FONT.tick).slice(0, 2) : [];
  const h = Math.max(FACTS.row, 14 + lines.length * 18 + notes.length * 15);
  if (i) items.push({ key: `${key}:rule`, type: 'line', layer: 'back', order, props: { x1: 0, y1: y, x2: W, y2: y }, fixed: { cls: 'dg-grid' } });
  items.push({ key: `${key}:label`, type: 'label', layer: 'back', order, props: { x: 0, y: y + 14.5 }, fixed: { lines: [caps(row.label, labelW - 12)], anchor: 'start', cls: 'dg-eyebrow' } });
  if (row.mood) items.push({ key: `${key}:mood`, type: 'dot', order: order + 0.03, props: { x: labelW + 4, y: y + 14.5, r: 3.5 }, fixed: { cls: `dg-state is-${row.mood}` } });
  items.push({ key: `${key}:value`, type: 'label', order: order + 0.05, props: { x: labelW + dot, y: y + 7 }, fixed: { lines, anchor: 'start', baseline: 'below', lineHeight: 18, cls: 'dg-row-name' } });
  if (notes.length) items.push({ key: `${key}:note`, type: 'label', order: order + 0.08, props: { x: labelW, y: y + 7 + lines.length * 18 + 1 }, fixed: { lines: notes, anchor: 'start', baseline: 'below', lineHeight: 15, cls: 'dg-row-note' } });
  y += h;
 });
 return { kind: 'facts', width: W, height: y, items, corner, flush: true };
}

const STATE_WORD = { good: 'good', ok: 'good', yes: 'good', да: 'good', bad: 'bad', no: 'bad', нет: 'bad', warn: 'warn', warning: 'warn', unknown: 'ask', open: 'open' };

function parseChecklist(lines) {
 const data = { title: '', rows: [] };
 let base = null;
 for (const raw of lines.slice(1)) {
  const indent = indentOf(raw);
  // A number before the mark of a row, as in a numbered list, says nothing here and is dropped.
  let line = bare(raw).replace(new RegExp(String.fromCharCode(0xfe0f), 'g'), '').replace(/^\d{1,2}[.)]\s+(?=\[|[✓✔✅☑⚠❗✗✘✕❌⛔❓☐○])/u, ''), m;
  if (!line) continue;
  if (!data.rows.length && !line.includes('|') && (m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  base ??= indent;
  const last = data.rows[data.rows.length - 1];
  if (indent > base && last && !STATE.some(([, test]) => test.test(line))) { last.notes.push(cleanLabel(line)); continue; }
  // `[x]` lost its dash to the bullet reader when written as `- [x]`; `[-]` keeps its own.
  let state = STATE.find(([, test]) => test.test(line));
  if (state) line = line.replace(state[1], '');
  const cells = cellsOf(line), word = cells.length > 1 ? STATE_WORD[cells[cells.length - 1].toLowerCase()] : '';
  if (word) cells.pop();
  const text = cleanLabel(cells[0] || '');
  if (text) data.rows.push({ text, state: word || (state ? state[0] : 'open'), aside: cells.slice(1).filter(Boolean).map(cleanLabel).join(' · '), notes: [] });
 }
 return data.rows.length ? data : null;
}

function checklistScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 280, STEPS.max), items = [], R = CHECK.mark, textX = R * 2 + 12;
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = STEPS.head;
  corner = { x: title.width + 16, h: 28 };
 }
 // How many of each, told once over the list when it is long enough to want a count.
 const kinds = ['good', 'warn', 'bad', 'ask', 'open'].map(state => [state, data.rows.filter(row => row.state === state).length]).filter(([, n]) => n);
 if (data.rows.length >= 4 && kinds.length > 1) {
  let x = 0;
  kinds.forEach(([state, n], k) => {
   items.push({ key: `ck:tally:${state}`, type: 'dot', order: 0.1 + k * 0.05, props: { x: x + 4, y: top + 9, r: 3.5 }, fixed: { cls: `dg-state is-${state}` } });
   items.push({ key: `ck:count:${state}`, type: 'label', order: 0.12 + k * 0.05, props: { x: x + 13, y: top + 9 }, fixed: { lines: [String(n)], anchor: 'start', cls: 'dg-value' } });
   x += 13 + widthOf(String(n), FONT.value) + 16;
  });
  top += 26;
 }
 let y = top + 2;
 data.rows.forEach((row, i) => {
  const order = 0.3 + i * 0.3, key = `ck:${i}`, cy = y + R, icon = STATE.find(([state]) => state === row.state)[2];
  const aside = row.aside && widthOf(row.aside, FONT.tick) <= W * 0.4;
  const lines = wrap(row.text, W - textX - (aside ? widthOf(row.aside, FONT.tick) + 18 : 0), ...FONT.step);
  items.push({ key: `${key}:mark`, type: 'dot', layer: 'nodes', order, props: { x: R, y: cy, r: R }, fixed: { cls: `dg-check-mark is-${row.state}` } });
  if (icon) items.push({ key: `${key}:icon`, type: 'wglyph', order: order + 0.05, props: { x: R, y: cy, s: 14 }, fixed: { icon, cls: `dg-check-icon is-${row.state}` } });
  items.push({ key: `${key}:t`, type: 'label', order: order + 0.1, props: { x: textX, y: cy - 7 }, fixed: { lines, anchor: 'start', baseline: 'below', lineHeight: 18, cls: row.state === 'open' ? 'dg-step-text is-done' : 'dg-step-text' } });
  if (aside) items.push({ key: `${key}:aside`, type: 'label', order: order + 0.15, props: { x: W, y: cy }, fixed: { lines: [row.aside], anchor: 'end', cls: 'dg-step-meta' } });
  let ty = cy - 7 + lines.length * 18;
  const under = [...(row.aside && !aside ? [row.aside] : []), ...row.notes];
  under.forEach((note, j) => {
   const text = wrap(note, W - textX, ...FONT.note).slice(0, 3);
   items.push({ key: `${key}:o${j}`, type: 'label', order: order + 0.2 + j * 0.05, props: { x: textX, y: ty + 3 }, fixed: { lines: text, anchor: 'start', baseline: 'below', lineHeight: 16, cls: 'dg-step-note' } });
   ty += 3 + text.length * 16;
  });
  y = Math.max(ty, cy + R) + CHECK.gap;
 });
 return { kind: 'checklist', width: W, height: y - CHECK.gap, items, corner, flush: true };
}

// What became different: a name, what it was, an arrow, what it is now, then a note; good or bad says which way
// the change is welcome. Written without an arrow, the second and the third cell are the two values.
const ARROW_SPLIT = /\s*(?:-{1,2}>|=>|→|⟶|➜|➔)\s*/;

function parseChanges(lines) {
 const data = { title: '', rows: [] };
 for (const raw of lines.slice(1)) {
  const line = bare(raw);
  let m;
  if (!line) continue;
  if (!line.includes('|') && (m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  const cells = line.includes('|') ? cellsOf(line) : rowCells(line);
  if (!cells[0] || cells.length < 2) continue;
  let rest = cells.slice(1).filter(Boolean), was, now;
  const at = rest.findIndex(cell => ARROW_SPLIT.test(cell));
  if (at >= 0) { [was, now] = rest[at].split(ARROW_SPLIT).map(part => part.trim()); rest.splice(at, 1); }
  else if (rest.length >= 2) { [was, now] = rest; rest = rest.slice(2); }
  else continue;
  const mood = rest.find(cell => MOOD.test(cell));
  data.rows.push({ label: unquote(cells[0]), was: minus(unquote(was.replace(/^(?:было|was|from)\s+/i, ''))), now: minus(unquote(now.replace(/^(?:стало|now|to)\s+/i, ''))), note: rest.filter(cell => !MOOD.test(cell)).map(unquote).join(' · '), mood: mood ? MOODS[mood.toLowerCase()] : '' });
 }
 return data.rows.length ? data : null;
}

function changesScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 300, LEDGER.max), items = [], tips = new Map();
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = LEDGER.head;
  corner = { x: title.width + 16, h: 28 };
 }
 // How far the value moved, where both are numbers of one kind: a share of what it was, or the step itself from zero.
 const moved = row => {
  const a = amount(row.was), b = amount(row.now);
  if (!a || !b || a.before !== b.before || (a.after !== b.after && a.after && b.after) || a.value === b.value) return '';
  const step = b.value - a.value, sign = step > 0 ? '+' : '−';
  return a.value ? `${sign}${format(Math.round(Math.abs(step / a.value) * 1000) / 10)}%` : `${sign}${format(Math.abs(step))}`;
 };
 // A value said in many words has a line of its own under the name, was and now side by side there: the short
 // values of the other rows keep their narrow columns, and their names the room.
 const wordy = row => widthOf(row.was, FONT.amount) > W * 0.2 || widthOf(row.now, FONT.strong) > W * 0.26, brief = data.rows.filter(row => !wordy(row));
 const wasW = Math.max(0, ...brief.map(row => widthOf(row.was, FONT.amount))), nowW = Math.max(0, ...brief.map(row => widthOf(row.now, FONT.strong)));
 const moveW = Math.max(0, ...brief.map(row => widthOf(moved(row), FONT.change))), noteW = Math.min(W * 0.26, Math.max(0, ...data.rows.map(row => widthOf(row.note, FONT.tick))));
 const fixedW = wasW + 30 + nowW + (moveW ? moveW + 16 : 0) + (noteW ? noteW + 16 : 0), labelW = Math.min(Math.max(...data.rows.map(row => widthOf(row.label, FONT.row))), Math.max(90, W - fixedW - 16));
 const xWas = labelW + 16 + wasW, xNow = xWas + 30;
 const arrow = (key, order, from, to, cy) => items.push({ key: `${key}:to`, type: 'edge', order: order + 0.06, props: { pts: polyline([[from, cy], [to - ARROW.length, cy]]) }, fixed: { style: 'solid', head: 'arrow', cls: 'dg-turn', grow: true } });
 let y = top + 2;
 data.rows.forEach((row, i) => {
  const long = wordy(row), h = LEDGER.row + 4 + (long ? 20 : 0), cy = y + LEDGER.row / 2 + 2, order = 0.3 + i * 0.14, key = `ch:${i}`;
  const name = truncate(row.label, long ? W - (noteW ? noteW + 16 : 0) : labelW, ...FONT.row), note = row.note ? truncate(row.note, long ? noteW : Math.max(40, W - (xNow + nowW + (moveW ? moveW + 28 : 12))), ...FONT.tick) : '';
  // The line of a wordy row: what it was, cut to half the width if it must be, the arrow, what it is now.
  const was = long ? truncate(row.was, (W - 34) * 0.46, ...FONT.amount) : row.was, wasEnd = widthOf(was, FONT.amount), now = long ? truncate(row.now, W - wasEnd - 34, ...FONT.strong) : row.now;
  const tip = name !== row.label || was !== row.was || now !== row.now ? { title: row.label, rows: [{ name: '', value: `${row.was} → ${row.now}` }], hot: [key] } : { silent: true, hot: [key] };
  items.push({ key, type: 'hit', layer: 'back', order, props: { x: -8, y, w: W + 16, h }, fixed: {} });
  tips.set(key, tip);
  if (i) items.push({ key: `${key}:rule`, type: 'line', layer: 'back', order, props: { x1: 0, y1: y, x2: W, y2: y }, fixed: { cls: 'dg-grid' } });
  items.push({ key: `${key}:name`, type: 'label', order, props: { x: 0, y: cy }, fixed: { lines: [name], anchor: 'start', cls: 'dg-row-name' } });
  const at = long ? cy + 20 : cy, after = long ? wasEnd + 30 + widthOf(now, FONT.strong) : xNow + nowW;
  items.push({ key: `${key}:was`, type: 'label', order: order + 0.04, props: { x: long ? 0 : xWas, y: at }, fixed: { lines: [was], anchor: long ? 'start' : 'end', cls: 'dg-was' } });
  arrow(key, order, (long ? wasEnd : xWas) + 8, (long ? wasEnd + 30 : xNow) - 8, at);
  items.push({ key: `${key}:now`, type: 'label', order: order + 0.08, props: { x: long ? wasEnd + 30 : xNow, y: at }, fixed: { lines: [now], anchor: 'start', cls: 'dg-row-total' } });
  if (!long && moved(row)) items.push({ key: `${key}:move`, type: 'label', order: order + 0.1, props: { x: after + 16, y: at }, fixed: { lines: [moved(row)], anchor: 'start', cls: `dg-metric-change${row.mood ? ` is-${row.mood}` : ''}` } });
  else if (row.mood && after + 16 < W) items.push({ key: `${key}:mood`, type: 'dot', order: order + 0.1, props: { x: after + 12, y: at, r: 3.5 }, fixed: { cls: `dg-state is-${row.mood}` } });
  if (note) items.push({ key: `${key}:note`, type: 'label', order: order + 0.12, props: { x: W, y: cy }, fixed: { lines: [note], anchor: 'end', cls: 'dg-row-note' } });
  for (const part of [`${key}:name`, `${key}:was`, `${key}:now`, `${key}:move`, `${key}:note`]) tips.set(part, tip);
  y += h;
 });
 return { kind: 'changes', width: W, height: y, items, tips, corner, flush: true };
}

// How a paper is built: its parts in order, parts of parts indented under them. A row is the part, then after bars
// where it is (p. 4) and what it says.
const PAGE = /^(?:стр\.?|с\.|p\.?|pp\.?|pages?|страниц[аы]?|§|разд\.?|sec\.?)\s*[\d–—-]+/i, NUMBERED = /^((?:\d+\.)*\d+[.)]?|[IVXLC]+[.)]|[A-ZА-Я][.)])\s+/;

function parseOutline(lines) {
 const data = { title: '', rows: [] };
 let base = null;
 const depths = [];
 for (const raw of lines.slice(1)) {
  const indent = indentOf(raw), line = bare(raw);
  let m;
  if (!line) continue;
  if (!data.rows.length && !line.includes('|') && (m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  base ??= indent;
  while (depths.length && depths[depths.length - 1] >= indent) depths.pop();
  const depth = Math.min(3, depths.length);
  depths.push(indent);
  const cells = cellsOf(line), mark = NUMBERED.exec(cells[0]), text = cleanLabel(mark ? cells[0].slice(mark[0].length) : cells[0]);
  // A part numbered 2.1 lies one step in even when the model wrote it flush with the rest.
  const dots = mark ? (mark[1].match(/\d+/g) || []).length - 1 : 0;
  const rest = cells.slice(1).filter(Boolean), where = rest.find(cell => PAGE.test(cell)) || '';
  if (text) data.rows.push({ depth: Math.max(depth, Math.min(3, dots)), mark: mark ? mark[1] : '', text, where: unquote(where), note: rest.filter(cell => cell !== where).map(unquote).join(' · ') });
 }
 return data.rows.length ? data : null;
}

function outlineScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 280, STEPS.max), items = [];
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = STEPS.head;
  corner = { x: title.width + 16, h: 28 };
 }
 const markW = Math.max(0, ...data.rows.map(row => widthOf(row.mark, FONT.amount))), whereW = Math.max(0, ...data.rows.map(row => widthOf(row.where, FONT.tick)));
 let y = top + 2, opened = null, rail = null;
 data.rows.forEach((row, i) => {
  const order = 0.3 + i * 0.16, key = `ol:${i}`, x = row.depth * OUTLINE.indent, tx = x + (markW ? markW + 10 : 0), head = row.depth === 0;
  const room = W - tx - (whereW ? whereW + 16 : 0), lines = wrap(row.text, room, ...(head ? FONT.strong : FONT.row)).slice(0, 3), notes = row.note ? wrap(row.note, room, ...FONT.note).slice(0, 3) : [];
  // Each part at the left edge starts under a hairline; the parts under it hang on a rail that runs down from it.
  if (head && i) { items.push({ key: `${key}:rule`, type: 'line', layer: 'back', order, props: { x1: 0, y1: y + 2, x2: W, y2: y + 2 }, fixed: { cls: 'dg-grid' } }); y += 10; }
  if (row.mark) items.push({ key: `${key}:mark`, type: 'label', order, props: { x, y: y + 8.5 }, fixed: { lines: [row.mark], anchor: 'start', cls: head ? 'dg-outline-mark is-head' : 'dg-outline-mark' } });
  else if (!head) items.push({ key: `${key}:dot`, type: 'dot', order, props: { x: x - 8, y: y + 8.5, r: 1.75 }, fixed: { cls: 'dg-outline-dot' } });
  items.push({ key: `${key}:text`, type: 'label', order: order + 0.04, props: { x: tx, y: y + 1 }, fixed: { lines, anchor: 'start', baseline: 'below', lineHeight: 18, cls: head ? 'dg-row-total' : 'dg-row-name' } });
  if (row.where) items.push({ key: `${key}:where`, type: 'label', order: order + 0.08, props: { x: W, y: y + 8.5 }, fixed: { lines: [row.where], anchor: 'end', cls: 'dg-row-note' } });
  let ty = y + 1 + lines.length * 18;
  if (notes.length) { items.push({ key: `${key}:note`, type: 'label', order: order + 0.1, props: { x: tx, y: ty + 1 }, fixed: { lines: notes, anchor: 'start', baseline: 'below', lineHeight: 16, cls: 'dg-step-note' } }); ty += 1 + notes.length * 16; }
  // The parts of a part hang on one rail, which runs down beside them all.
  if (row.depth > 0 && opened !== null) {
   if (rail && rail.of === opened) rail.item.props.y2 = ty;
   else { rail = { of: opened, item: { key: `ol:${opened}:rail`, type: 'line', layer: 'back', order, props: { x1: OUTLINE.indent - 14, y1: y, x2: OUTLINE.indent - 14, y2: ty }, fixed: { cls: 'dg-rail' } } }; items.push(rail.item); }
  }
  if (head) opened = i;
  y = ty + OUTLINE.gap;
 });
 return { kind: 'outline', width: W, height: y - OUTLINE.gap + 2, items, corner, flush: true };
}

// Matches of a day: when, who against whom, what for. A row is the time, the two sides parted by a dash or by the
// score, then the tournament and a note; a star marks the match to watch. A line without bars names a day or a cup.
const SIDES = /^(.+?)\s+(?:(\d+)\s*[:–—-]\s*(\d+)|—|–|-|vs\.?|v|x|:)\s+(.+)$/i;

function parseMatches(lines) {
 const data = { title: '', rows: [] };
 for (const raw of lines.slice(1)) {
  const line = bare(raw);
  let m;
  if (!line) continue;
  if (!data.rows.length && !line.includes('|') && (m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  const STAR = /^(?:[*★⭐!]+|top|main|главный)$/iu, all = cellsOf(line.replace(/\s+[*★⭐]\s*$/u, ' | *'));
  const star = all.some(cell => STAR.test(cell)), cells = all.filter((cell, k) => !STAR.test(cell) && (cell || k === 0));
  const time = /^(?:\d{1,2}[:.]\d{2}|\d{1,2}\s?[ap]m|tbd|—|-)$/i.test(cells[0]) ? cells.shift() : '';
  const at = cells.findIndex(cell => SIDES.test(cell));
  if (at < 0) { if (cells.length === 1 && !time) data.rows.push({ head: cleanLabel(cells[0].replace(/:$/, '')) }); continue; }
  const sides = SIDES.exec(cells[at]), rest = cells.filter((_, k) => k !== at).map(cleanLabel).filter(Boolean);
  data.rows.push({ time: time.replace('.', ':'), home: cleanLabel(sides[1]), away: cleanLabel(sides[4]), score: sides[2] !== undefined ? [+sides[2], +sides[3]] : null, what: rest[0] || '', note: rest.slice(1).join(' · '), star });
 }
 return data.rows.some(row => !row.head) ? data : null;
}

function matchesScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 300, LEDGER.max), items = [], tips = new Map(), games = data.rows.filter(row => !row.head);
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = LEDGER.head;
  corner = { x: title.width + 16, h: 28 };
 }
 // The two sides face each other across a middle that holds the score, or a dash while the match is not played.
 const timeW = Math.max(0, ...games.map(row => widthOf(row.time, FONT.amount))), x0 = timeW ? timeW + 18 : games.some(row => row.star) ? 14 : 0;
 // The middle is as wide as the widest score: a basketball score takes more room than a football one.
 const whatW = Math.min(W * 0.3, Math.max(0, ...games.map(row => widthOf(row.what, FONT.tick)))), mid = Math.max(44, ...games.map(row => row.score ? widthOf(`${row.score[0]} : ${row.score[1]}`, FONT.amount) + 20 : 0));
 const sideW = Math.max(60, Math.min((W - x0 - mid - (whatW ? whatW + 18 : 0)) / 2, Math.max(...games.flatMap(row => [widthOf(row.home, FONT.strong), widthOf(row.away, FONT.strong)]))));
 const cx = x0 + sideW + mid / 2;
 let y = top + 2, seen = '';
 data.rows.forEach((row, i) => {
  const order = 0.3 + i * 0.14, key = `mt:${i}`;
  if (row.head) {
   items.push({ key, type: 'label', layer: 'back', order, props: { x: 0, y: y + 12 }, fixed: { lines: [caps(row.head, W)], anchor: 'start', cls: 'dg-eyebrow' } });
   y += 26;
   seen = '';
   return;
  }
  const h = row.note ? MATCH.noted : MATCH.row, cy = y + (row.note ? 14 : h / 2), won = row.score ? Math.sign(row.score[0] - row.score[1]) : 0;
  items.push({ key, type: 'hit', layer: 'back', order, props: { x: -8, y, w: W + 16, h }, fixed: {} });
  tips.set(key, { silent: true });
  // The hour is written once for the matches that share it.
  if (row.time && row.time !== seen) items.push({ key: `${key}:time`, type: 'label', order, props: { x: 0, y: cy }, fixed: { lines: [row.time], anchor: 'start', cls: 'dg-match-time' } });
  seen = row.time;
  if (row.star) items.push({ key: `${key}:star`, type: 'dot', order: order + 0.02, props: { x: x0 - 8, y: cy, r: 2.5 }, fixed: { cls: 'dg-point', tone: tones[0] } });
  const name = (text, lead) => truncate(text, sideW, ...(lead ? FONT.strong : FONT.row));
  items.push({ key: `${key}:home`, type: 'label', order: order + 0.04, props: { x: cx - mid / 2, y: cy }, fixed: { lines: [name(row.home, row.star || won > 0)], anchor: 'end', cls: `${row.star || won > 0 ? 'dg-row-total' : 'dg-row-name'}${won < 0 ? ' is-quiet' : ''}` } });
  items.push({ key: `${key}:mid`, type: 'label', order: order + 0.06, props: { x: cx, y: cy }, fixed: { lines: [row.score ? `${row.score[0]} : ${row.score[1]}` : '–'], cls: row.score ? 'dg-score' : 'dg-row-share' } });
  items.push({ key: `${key}:away`, type: 'label', order: order + 0.08, props: { x: cx + mid / 2, y: cy }, fixed: { lines: [name(row.away, row.star || won < 0)], anchor: 'start', cls: `${row.star || won < 0 ? 'dg-row-total' : 'dg-row-name'}${won > 0 ? ' is-quiet' : ''}` } });
  if (row.what) items.push({ key: `${key}:what`, type: 'label', order: order + 0.1, props: { x: W, y: cy }, fixed: { lines: [truncate(row.what, whatW || W * 0.3, ...FONT.tick)], anchor: 'end', cls: 'dg-row-note' } });
  if (row.note) items.push({ key: `${key}:note`, type: 'label', order: order + 0.12, props: { x: cx, y: cy + 16 }, fixed: { lines: [truncate(row.note, W - x0, ...FONT.tick)], cls: 'dg-row-note' } });
  for (const part of [`${key}:time`, `${key}:home`, `${key}:mid`, `${key}:away`, `${key}:what`, `${key}:note`]) tips.set(part, { silent: true, hot: [key] });
  y += h;
 });
 return { kind: 'matches', width: W, height: y, items, tips, corner, flush: true };
}

/* More kinds made for one subject: languages, cooking, devices, travel */

// The cells of a row of these kinds: parted by bars, or written as name: value, or as name — value.
function pairCells(line) {
 if (line.includes('|')) return cellsOf(line);
 if (/^[^:]{1,60}:\s+\S/.test(line)) return rowCells(line);
 const m = /^(.+?)\s+[—–-]\s+(.+)$/.exec(line);
 return m ? [m[1].trim(), m[2].trim()] : [line];
}

// Words to learn: the word, how it is said in brackets or between slashes, what it means, and after that an
// example. A line without bars names a group of words.
const SOUND = /^(?:\[[^\]]+\]|\/[^/]+\/)$/, SOUND_END = /^(.+?)\s*(\[[^\]]+\]|\/[^/\s][^/]*\/)$/;
const SPEECH = /^(?:n|v|adj|adv|prep|conj|pron|num|noun|verb|phr|idiom|сущ|гл|прил|нареч|предл|союз|мест|числ|част|фраза|m|f|nt|pl|м|ж|ср|мн)\.?$/iu;

function parseWords(lines) {
 const data = { title: '', rows: [] };
 for (const raw of lines.slice(1)) {
  const line = bare(raw);
  let m;
  if (!line) continue;
  if (!data.rows.length && !line.includes('|') && (m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  const cells = pairCells(line).filter(Boolean);
  if (cells.length < 2) { data.rows.push({ head: cleanLabel(line.replace(/:$/, '')) }); continue; }
  // How a word is said may stand in a cell of its own or right after the word.
  let word = cleanLabel(cells.shift()), sound = cells.find(cell => SOUND.test(cell)) || '';
  if (!sound && (m = SOUND_END.exec(word))) { word = m[1]; sound = m[2]; }
  const speech = cells.find(cell => SPEECH.test(cell)) || '', rest = cells.filter(cell => cell !== sound && cell !== speech).map(cleanLabel);
  if (word) data.rows.push({ word, sound, speech, meaning: rest[0] || '', example: rest.slice(1).join(' — ') });
 }
 return data.rows.some(row => !row.head) ? data : null;
}

function wordsScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 300, LEDGER.max), items = [], tips = new Map(), words = data.rows.filter(row => !row.head);
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = LEDGER.head;
  corner = { x: title.width + 16, h: 28 };
 }
 // The words stand in a column of their own, each with how it is said; what they mean starts on one line for all.
 const soundW = row => row.sound ? 8 + widthOf(row.sound, FONT.tick) : 0, speechW = Math.max(0, ...words.map(row => widthOf(row.speech, FONT.tick)));
 const col = Math.min(W * 0.46, Math.max(...words.map(row => widthOf(row.word, FONT.strong) + soundW(row)))) + 24, room = W - col - (speechW ? speechW + 14 : 0);
 let y = top + 2, first = true;
 data.rows.forEach((row, i) => {
  const order = 0.3 + i * 0.12, key = `wd:${i}`;
  if (row.head) {
   items.push({ key, type: 'label', layer: 'back', order, props: { x: 0, y: y + (first ? 9 : 19) }, fixed: { lines: [caps(row.head, W)], anchor: 'start', cls: 'dg-eyebrow' } });
   y += first ? 24 : 34;
   first = true;
   return;
  }
  const meaning = wrap(row.meaning, room, ...FONT.row).slice(0, 3), example = row.example ? wrap(row.example, room, ...FONT.note).slice(0, 3) : [];
  const h = Math.max(32, 14 + meaning.length * 17 + (example.length ? 2 + example.length * 16 : 0)), word = truncate(row.word, col - 24 - soundW(row), ...FONT.strong);
  if (!first) items.push({ key: `${key}:rule`, type: 'line', layer: 'back', order, props: { x1: 0, y1: y, x2: W, y2: y }, fixed: { cls: 'dg-grid' } });
  items.push({ key, type: 'hit', layer: 'back', order, props: { x: -8, y, w: W + 16, h }, fixed: {} });
  tips.set(key, { silent: true });
  items.push({ key: `${key}:word`, type: 'label', order, props: { x: 0, y: y + 15.5 }, fixed: { lines: [word], anchor: 'start', cls: 'dg-row-total' } });
  if (row.sound) items.push({ key: `${key}:sound`, type: 'label', order: order + 0.03, props: { x: widthOf(word, FONT.strong) + 8, y: y + 15.5 }, fixed: { lines: [row.sound], anchor: 'start', cls: 'dg-row-note' } });
  items.push({ key: `${key}:means`, type: 'label', order: order + 0.05, props: { x: col, y: y + 9.5 }, fixed: { lines: meaning, anchor: 'start', baseline: 'below', lineHeight: 17, cls: 'dg-row-name' } });
  if (example.length) items.push({ key: `${key}:say`, type: 'label', order: order + 0.08, props: { x: col, y: y + 11 + meaning.length * 17 }, fixed: { lines: example, anchor: 'start', baseline: 'below', lineHeight: 16, cls: 'dg-step-note' } });
  if (row.speech) items.push({ key: `${key}:kind`, type: 'label', order: order + 0.1, props: { x: W, y: y + 15.5 }, fixed: { lines: [row.speech], anchor: 'end', cls: 'dg-row-note' } });
  for (const part of [`${key}:word`, `${key}:sound`, `${key}:means`, `${key}:say`, `${key}:kind`]) tips.set(part, { silent: true, hot: [key] });
  y += h;
  first = false;
 });
 return { kind: 'words', width: W, height: y, items, tips, corner, flush: true };
}

// A sentence taken apart: its words in a row, under each what it means, and under that what it is. A line that
// opens with = gives the whole sentence in the reader's language. A word between stars is the one to look at.
function parseGloss(lines) {
 const data = { title: '', whole: '' }, tiers = [];
 for (const raw of lines.slice(1)) {
  const line = raw.trim();
  let m;
  if (!line) continue;
  if (!tiers.length && !line.includes('|') && (m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  if ((m = /^(?:=+|→|translation\s*:|перевод\s*:)\s*(.+)$/i.exec(line))) { data.whole = unquote(m[1]); continue; }
  // A line without bars is the sentence itself when it comes first, and its translation when it comes after.
  if (!line.includes('|') && tiers.length) { data.whole ||= unquote(line); continue; }
  tiers.push(line.includes('|') ? cellsOf(line) : line.split(/\s+/));
 }
 if (!tiers.length) return null;
 const count = Math.max(...tiers.map(tier => tier.length));
 data.cells = Array.from({ length: count }, (_, i) => {
  const word = tiers[0][i] || '', key = /^\*[^*]+\*$/.test(word);
  return { key, lines: tiers.map((tier, t) => cleanLabel(t ? tier[i] || '' : key ? word.slice(1, -1) : word)) };
 });
 return data;
}

function glossScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 300, LEDGER.max), items = [], depth = data.cells[0].lines.length;
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = LEDGER.head;
  corner = { x: title.width + 16, h: 28 };
 }
 // Each word is a small column: the word, a rule under it, then what it means and what it is. The columns run on
 // like the words of a line and turn to the next line where the room ends.
 const fonts = [FONT.period, FONT.row, FONT.tick], rowH = 26 + (depth > 1 ? 20 : 0) + Math.max(0, depth - 2) * 16;
 let x = 0, y = top + 4;
 data.cells.forEach((cell, i) => {
  const w = Math.min(W, Math.max(22, ...cell.lines.map((text, t) => widthOf(text, fonts[Math.min(t, 2)])))), order = 0.3 + i * 0.16, key = `gl:${i}`;
  if (x && x + w > W) { x = 0; y += rowH + 18; }
  items.push({ key: `${key}:word`, type: 'label', order, props: { x, y: y + 9 }, fixed: { lines: [truncate(cell.lines[0], W, ...FONT.period)], anchor: 'start', cls: 'dg-gloss-word' } });
  items.push({ key: `${key}:rule`, type: 'line', layer: 'back', order: order + 0.04, props: { x1: x, y1: y + 22, x2: x + w, y2: y + 22 }, fixed: { cls: cell.key ? 'dg-gloss-rule is-key' : 'dg-gloss-rule', tone: tones[0], draw: true } });
  cell.lines.slice(1).forEach((text, t) => {
   if (text) items.push({ key: `${key}:t${t}`, type: 'label', order: order + 0.08 + t * 0.04, props: { x, y: y + (t ? 36 + 18 + (t - 1) * 16 : 36) }, fixed: { lines: [truncate(text, W, ...fonts[Math.min(t + 1, 2)])], anchor: 'start', cls: t ? 'dg-row-note' : 'dg-gloss-means' } });
  });
  x += w + 18;
 });
 y += rowH;
 if (data.whole) {
  const lines = wrap(data.whole, W, ...FONT.note).slice(0, 4);
  items.push({ key: 'gl:whole', type: 'label', order: 0.4 + data.cells.length * 0.16, props: { x: 0, y: y + 12 }, fixed: { lines, anchor: 'start', baseline: 'below', lineHeight: 16, cls: 'dg-step-note' } });
  y += 12 + lines.length * 16;
 }
 return { kind: 'gloss', width: W, height: y, items, corner, flush: true };
}

// The forms of a word: who, or which case, in the first column, then the form and what it means. `cols` names
// several columns of forms. The part that changes is told from the part that stays: the stem is named by `stem`,
// or it is what the forms of a column share; a part between stars is taken as marked by hand.
function parseForms(lines) {
 const data = { title: '', cols: [], stem: '', rows: [] };
 for (const raw of lines.slice(1)) {
  const line = raw.trim().replace(/^[-•]\s+/, '');
  let m;
  if (!line) continue;
  if (!line.includes('|')) {
   if ((m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) data.title = unquote(m[1]);
   else if ((m = /^(?:cols|columns|series)(?:\s*:\s*|\s+)(.+)$/i.exec(line))) data.cols = splitList(m[1]).map(unquote);
   else if ((m = /^stem(?:\s*:\s*|\s+)(.+)$/i.exec(line))) data.stem = unquote(m[1]).replace(/[-·]$/, '');
   continue;
  }
  const cells = cellsOf(line);
  // A first row that names no one is the row of headings.
  if (!cells[0] && !data.cols.length && !data.rows.length) { data.cols = cells.slice(1).map(unquote); continue; }
  const count = Math.max(1, data.cols.length);
  data.rows.push({ label: cleanLabel(cells[0]), forms: cells.slice(1, 1 + count), note: cells.slice(1 + count).filter(Boolean).map(cleanLabel).join(' · ') });
 }
 return data.rows.length ? data : null;
}

// Where a form parts into what stays and what changes.
function endingsOf(forms, stem) {
 const marked = forms.map(form => /^(.*?)\*([^*]+)\*(.*)$/.exec(form.replace(/\*\*/g, '*')));
 // The spaces round a marked part are kept: they say where it stands among the words of the form.
 const words = forms.map(form => cleanLabel(form)), full = words.filter(Boolean), lower = stem.toLowerCase();
 // A form left unmarked among marked ones still parts after the stem, when one was named.
 if (marked.some(Boolean)) return forms.map((form, i) => {
  if (marked[i]) return { head: marked[i][1].replace(/\*/g, ''), end: marked[i][2], tail: marked[i][3].replace(/\*/g, '') };
  const at = stem && words[i].toLowerCase().startsWith(lower) ? stem.length : 0;
  return { head: at ? words[i].slice(0, at) : words[i], end: at ? words[i].slice(at) : '', tail: '' };
 });
 let shared = 0;
 // What all the forms open with is a stem when there are enough of them to tell, and it is more than a letter.
 if (!stem && full.length >= 3 && full.every(word => !/\s/.test(word))) {
  while (shared < full[0].length && full.every(word => word[shared] && word[shared].toLowerCase() === full[0][shared].toLowerCase())) shared++;
  if (shared < 2 || full.every(word => word.length === shared)) shared = 0;
 }
 return words.map(word => {
  const at = stem ? (word.toLowerCase().startsWith(lower) ? stem.length : 0) : shared;
  return { head: at ? word.slice(0, at) : word, end: at ? word.slice(at) : '', tail: '' };
 });
}

function formsScene(data, tones, { width }) {
 if (!data) return null;
 const items = [], tips = new Map(), count = Math.max(1, ...data.rows.map(row => row.forms.length));
 const columns = Array.from({ length: count }, (_, c) => endingsOf(data.rows.map(row => row.forms[c] || ''), data.stem));
 const formW = part => widthOf(part.head, FONT.step) + widthOf(part.end, FONT.period) + widthOf(part.tail, FONT.step);
 const labelW = Math.max(...data.rows.map(row => widthOf(row.label, FONT.legend))), colW = columns.map((col, c) => Math.max(data.cols[c] ? capsWidth(data.cols[c].toUpperCase()) : 0, ...col.map(formW)));
 const noteW = Math.max(0, ...data.rows.map(row => widthOf(row.note, FONT.tick))), need = labelW + 22 + colW.reduce((sum, w) => sum + w + 28, 0) + (noteW ? Math.min(noteW, 200) : 0);
 // A table of many columns may ask for more than the column of text: it takes what it needs, and is shown
 // smaller where even the whole width is not enough.
 const W = need > width ? Math.min(need, CHART.max) : clamp(width, 280, LEDGER.max);
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = LEDGER.head;
  corner = { x: title.width + 16, h: 28 };
 }
 const xs = [];
 colW.reduce((x, w, c) => { xs[c] = x; return x + w + 28; }, Math.min(labelW, W * 0.3) + 22);
 let y = top + 2;
 if (data.cols.some(Boolean)) {
  data.cols.slice(0, count).forEach((name, c) => { if (name) items.push({ key: `fm:col:${c}`, type: 'label', layer: 'back', order: 0.2, props: { x: xs[c], y: y + 9 }, fixed: { lines: [caps(name, colW[c] + 20)], anchor: 'start', cls: 'dg-eyebrow' } }); });
  y += 24;
 }
 data.rows.forEach((row, i) => {
  const cy = y + 15, order = 0.3 + i * 0.12, key = `fm:${i}`;
  if (i) items.push({ key: `${key}:rule`, type: 'line', layer: 'back', order, props: { x1: 0, y1: y, x2: W, y2: y }, fixed: { cls: 'dg-grid' } });
  items.push({ key, type: 'hit', layer: 'back', order, props: { x: -8, y, w: W + 16, h: 30 }, fixed: {} });
  tips.set(key, { silent: true });
  items.push({ key: `${key}:who`, type: 'label', order, props: { x: 0, y: cy }, fixed: { lines: [truncate(row.label, Math.min(labelW, W * 0.3), ...FONT.legend)], anchor: 'start', cls: 'dg-metric-name' } });
  columns.forEach((col, c) => {
   // A space at the end of a part is measured but not drawn: the next part starts past it.
   const part = col[i], headW = widthOf(part.head, FONT.step), endW = widthOf(part.end, FONT.period), lead = widthOf(part.tail, FONT.step) - widthOf(part.tail.trimStart(), FONT.step);
   if (part.head.trim()) items.push({ key: `${key}:h${c}`, type: 'label', order: order + 0.04, props: { x: xs[c], y: cy }, fixed: { lines: [part.head.trimEnd()], anchor: 'start', cls: 'dg-form' } });
   if (part.end) {
    // What changes is set strong and underlined in the colour of the drawing.
    items.push({ key: `${key}:e${c}`, type: 'label', order: order + 0.06, props: { x: xs[c] + headW, y: cy }, fixed: { lines: [part.end], anchor: 'start', cls: 'dg-form-end' } });
    items.push({ key: `${key}:u${c}`, type: 'line', layer: 'back', order: order + 0.08, props: { x1: xs[c] + headW, y1: cy + 10, x2: xs[c] + headW + endW, y2: cy + 10 }, fixed: { cls: 'dg-form-rule', tone: tones[0], draw: true } });
   }
   if (part.tail.trim()) items.push({ key: `${key}:t${c}`, type: 'label', order: order + 0.07, props: { x: xs[c] + headW + endW + lead, y: cy }, fixed: { lines: [part.tail.trim()], anchor: 'start', cls: 'dg-form' } });
   for (const piece of [`${key}:h${c}`, `${key}:e${c}`, `${key}:t${c}`]) tips.set(piece, { silent: true, hot: [key] });
  });
  const free = W - (xs[count - 1] + colW[count - 1] + 20);
  if (row.note && free > 40) items.push({ key: `${key}:note`, type: 'label', order: order + 0.1, props: { x: W, y: cy }, fixed: { lines: [truncate(row.note, free, ...FONT.tick)], anchor: 'end', cls: 'dg-row-note' } });
  tips.set(`${key}:who`, { silent: true, hot: [key] });
  tips.set(`${key}:note`, { silent: true, hot: [key] });
  y += 30;
 });
 return { kind: 'forms', width: W, height: y, items, tips, corner, flush: true };
}

// A dish to cook. `about` says how long it takes, how many it feeds and the like. Under a line that names what
// goes in stand the things with their amounts; under a line that names the steps, what to do, with the time a
// step takes and, after an exclamation mark, what to mind. Without the two lines a row is told by what follows
// its name: an amount makes it a thing that goes in, a time or nothing makes it a thing to do.
const GOES_IN = /^(?:ингредиент|продукт|состав|понадобит|что нужно|нужно|ingredients?|you(?:'ll| will)? need|shopping|for the)/iu;
const TO_DO = /^(?:шаги|шаг|приготовлен|как готовить|способ|порядок|готовим|steps?|method|directions|instructions|preparation|how to)/iu;
// How long: 9 min, 1 ч 20 мин, 0:45. A teaspoon, ч. л., is not an hour.
const TAKES = /\d\s*(?:мин(?:ут[аыу]?)?|час(?:а|ов)?|ч(?!\.?\s*л)|сек(?:унд[аыу]?)?|min(?:ute)?s?|hours?|hrs?|h|sec(?:ond)?s?|s)(?![\p{L}])|\d+:\d{2}/iu;

function parseRecipe(lines) {
 const data = { title: '', about: [], parts: [], steps: [], partsName: '', stepsName: '' }, rows = lines.slice(1);
 let into = '', base = null, nested = false, last = null, set = 0;
 for (let i = 0; i < rows.length; i++) {
  const raw = rows[i], indent = indentOf(raw), line = bare(raw);
  let m;
  if (!line) continue;
  if (!line.includes('|') && (m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  if ((m = /^(?:about|meta|info)(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.about.push(...cellsOf(m[1]).filter(Boolean).map(cleanLabel)); continue; }
  base ??= indent;
  // A line at the left edge that names what follows opens a part of the recipe: what goes in, or what to do. It
  // is known by its word, or, in another language, by the rows set in under it.
  const plain = !line.includes('|') && indent <= base && line.length <= 40 && !/\d/.test(line) && !/^!/.test(line);
  const named = plain && (GOES_IN.test(line) || TO_DO.test(line)), opens = plain && i + 1 < rows.length && indentOf(rows[i + 1]) > indent && (nested || !last);
  if (named || opens) {
   into = GOES_IN.test(line) ? 'parts' : TO_DO.test(line) ? 'steps' : data.parts.length || into === 'parts' ? 'steps' : 'parts';
   data[`${into}Name`] = cleanLabel(line.replace(/:$/, ''));
   last = null;
   continue;
  }
  // A line set in under a row is a remark on it; one that opens with ! is what to mind at that step.
  const warn = /^!+\s*/.exec(line);
  if (last && (warn || indent > set)) {
   const text = cleanLabel(warn ? line.slice(warn[0].length) : line);
   if (warn && last.step) last.warn = text;
   else last.note = last.note ? `${last.note} · ${text}` : text;
   continue;
  }
  const numbered = /^\d{1,2}[.)]\s+/.test(line), cells = pairCells(line.replace(/^\d{1,2}[.)]\s+/, '')).filter(Boolean);
  if (!cells.length) continue;
  const kind = into || (numbered || cells.length === 1 || TAKES.test(cells[1]) || !amount(cells[1]) ? 'steps' : 'parts');
  if (kind === 'parts') last = { name: cleanLabel(cells[0]), amount: cleanLabel(cells[1] || ''), note: cells.slice(2).map(cleanLabel).join(' · ') };
  else {
   const mind = cells.find(cell => /^!/.test(cell)), rest = cells.slice(1).filter(cell => cell !== mind).map(cleanLabel), time = rest.find(cell => TAKES.test(cell)) || '';
   last = { step: true, text: cleanLabel(cells[0]), time, note: rest.filter(cell => cell !== time).join(' · '), warn: mind ? cleanLabel(mind.replace(/^!+\s*/, '')) : '' };
  }
  data[kind].push(last);
  set = indent;
  nested ||= indent > base;
 }
 return data.parts.length || data.steps.length ? data : null;
}

function recipeScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 300, LEDGER.max), items = [], tips = new Map();
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = LEDGER.head;
  corner = { x: title.width + 16, h: 28 };
 }
 // What the dish asks for, at a glance: one quiet line, its parts set apart by dots.
 if (data.about.length) {
  let x = 0;
  data.about.forEach((text, k) => {
   const w = widthOf(text, FONT.amount);
   if (x + w > W) return;
   if (k) items.push({ key: `rc:dot:${k}`, type: 'dot', order: 0.2, props: { x: x - 9, y: top + 9, r: 1.5 }, fixed: { cls: 'dg-outline-dot' } });
   items.push({ key: `rc:about:${k}`, type: 'label', order: 0.2 + k * 0.05, props: { x, y: top + 9 }, fixed: { lines: [text], anchor: 'start', cls: 'dg-row-value' } });
   x += w + 18;
  });
  top += 28;
 }
 const amountW = Math.max(0, ...data.parts.map(part => widthOf(part.amount, FONT.amount))), nameW = Math.max(0, ...data.parts.map(part => widthOf(part.name, FONT.row)));
 // What goes in stands in a column on the left and what to do beside it; in a narrow place one goes under the other.
 const beside = data.parts.length && data.steps.length && W >= 520, leftW = beside ? clamp(nameW + amountW + 36, 180, W * 0.42) : W, x1 = beside ? leftW + 36 : 0, rightW = W - x1;
 const column = (name, x, y) => {
  if (!name) return y;
  items.push({ key: `rc:head:${x}:${Math.round(y)}`, type: 'label', layer: 'back', order: 0.25, props: { x, y: y + 9 }, fixed: { lines: [caps(name, W - x)], anchor: 'start', cls: 'dg-eyebrow' } });
  return y + 26;
 };
 let ya = column(data.partsName, 0, top + 2);
 data.parts.forEach((part, i) => {
  const key = `rc:p${i}`, order = 0.3 + i * 0.1, h = part.note ? 40 : 26, cy = ya + 13, name = truncate(part.name, leftW - amountW - 20, ...FONT.row), from = widthOf(name, FONT.row) + 8, to = leftW - widthOf(part.amount, FONT.amount) - 8;
  items.push({ key, type: 'hit', layer: 'back', order, props: { x: -8, y: ya, w: leftW + 16, h }, fixed: {} });
  tips.set(key, { silent: true });
  items.push({ key: `${key}:name`, type: 'label', order, props: { x: 0, y: cy }, fixed: { lines: [name], anchor: 'start', cls: 'dg-row-name' } });
  // A row of dots leads the eye from the name to its amount, as on a menu.
  if (part.amount && to - from > 12) items.push({ key: `${key}:lead`, type: 'line', layer: 'back', order: order + 0.03, props: { x1: from, y1: cy + 4, x2: to, y2: cy + 4 }, fixed: { cls: 'dg-leader' } });
  if (part.amount) items.push({ key: `${key}:amount`, type: 'label', order: order + 0.05, props: { x: leftW, y: cy }, fixed: { lines: [part.amount], anchor: 'end', cls: 'dg-row-value' } });
  if (part.note) items.push({ key: `${key}:note`, type: 'label', order: order + 0.07, props: { x: 0, y: cy + 16 }, fixed: { lines: [truncate(part.note, leftW, ...FONT.tick)], anchor: 'start', cls: 'dg-row-note' } });
  for (const piece of [`${key}:name`, `${key}:amount`, `${key}:note`]) tips.set(piece, { silent: true, hot: [key] });
  ya += h;
 });
 let yb = column(data.stepsName, x1, beside ? top + 2 : ya + (data.parts.length && data.steps.length ? 18 : 0));
 const R = 9, textX = x1 + R * 2 + 12;
 data.steps.forEach((step, i) => {
  const key = `rc:s${i}`, order = 0.4 + i * 0.3, cy = yb + R, timeW = step.time ? widthOf(step.time, FONT.tick) + 16 : 0;
  const lines = wrap(step.text, W - textX - timeW, ...FONT.step);
  items.push({ key: `${key}:mark`, type: 'dot', layer: 'nodes', order, props: { x: x1 + R, y: cy, r: R }, fixed: { cls: 'dg-step-mark', tone: tones[0] } });
  items.push({ key: `${key}:n`, type: 'label', order: order + 0.05, props: { x: x1 + R, y: cy }, fixed: { lines: [String(i + 1)], cls: 'dg-step-n' } });
  items.push({ key: `${key}:t`, type: 'label', order: order + 0.1, props: { x: textX, y: cy - 7 }, fixed: { lines, anchor: 'start', baseline: 'below', lineHeight: 18, cls: 'dg-step-text' } });
  if (step.time) items.push({ key: `${key}:time`, type: 'label', order: order + 0.15, props: { x: W, y: cy }, fixed: { lines: [step.time], anchor: 'end', cls: 'dg-step-meta' } });
  let ty = cy - 7 + lines.length * 18;
  if (step.note) {
   const text = wrap(step.note, W - textX, ...FONT.note).slice(0, 3);
   items.push({ key: `${key}:note`, type: 'label', order: order + 0.2, props: { x: textX, y: ty + 3 }, fixed: { lines: text, anchor: 'start', baseline: 'below', lineHeight: 16, cls: 'dg-step-note' } });
   ty += 3 + text.length * 16;
  }
  if (step.warn) {
   const text = wrap(step.warn, W - textX - 20, ...FONT.note).slice(0, 3);
   items.push({ key: `${key}:wi`, type: 'wglyph', order: order + 0.22, props: { x: textX + 7, y: ty + 12, s: 15 }, fixed: { icon: 'warn', cls: 'is-warn' } });
   items.push({ key: `${key}:warn`, type: 'label', order: order + 0.24, props: { x: textX + 20, y: ty + 4 }, fixed: { lines: text, anchor: 'start', baseline: 'below', lineHeight: 16, cls: 'dg-step-warn' } });
   ty += 4 + text.length * 16;
  }
  const bottom = Math.max(ty, cy + R);
  if (i < data.steps.length - 1) items.push({ key: `${key}:rail`, type: 'line', layer: 'back', order: order + 0.2, props: { x1: x1 + R, y1: cy + R + 4, x2: x1 + R, y2: bottom + STEPS.gap - 4 }, fixed: { cls: 'dg-rail', draw: true } });
  yb = bottom + STEPS.gap;
 });
 if (data.steps.length) yb -= STEPS.gap;
 const bottom = beside ? Math.max(ya, yb) : data.steps.length ? yb : ya;
 if (beside) items.push({ key: 'rc:part', type: 'line', layer: 'back', order: 0.25, props: { x1: leftW + 18, y1: top + 4, x2: leftW + 18, y2: bottom }, fixed: { cls: 'dg-grid', draw: true } });
 return { kind: 'recipe', width: W, height: bottom + 2, items, tips, corner, flush: true };
}

// What a thing is put together from: a computer, a kit, an estimate. A row is what the part is for, the part
// itself, then what to know of it and what it costs; `total` adds the costs up. good, warn or bad after a part
// says whether it fits. A line without bars names a group of parts.
const MONEY = /^(?:[₽$€£¥₴₸]|руб|р\.|usd|eur|rub|uah|kzt|pln|тг|грн|zł|сом|сум)/iu;

function parseParts(lines) {
 const data = { title: '', total: null, rows: [] };
 for (const raw of lines.slice(1)) {
  const line = bare(raw);
  let m;
  if (!line) continue;
  if (!line.includes('|')) {
   if ((m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
   if ((m = TOTAL_WORD.exec(line))) { const rest = line.slice(m[0].length).replace(/^[:\s]+/, ''); data.total = !rest || amount(rest) ? sumName(m[1], lines) : unquote(rest); continue; }
   // A line with nothing after its name names a group; one written as slot: part is a row like the rest.
   if (!/^[^:]{1,40}:\s+\S/.test(line)) { data.rows.push({ head: cleanLabel(line.replace(/:$/, '')) }); continue; }
  }
  const cells = pairCells(line);
  if (sumRow(unquote(cells[0]), NaN, 0)) { data.total = unquote(cells[0]).replace(/[:.\s]+$/, ''); continue; }
  const mood = cells.slice(2).find(cell => MOOD.test(cell)), rest = cells.slice(2).filter(cell => cell && cell !== mood);
  data.rows.push({ slot: cleanLabel(cells[0]), name: cleanLabel(cells[1] || ''), rest, cost: null, mood: mood ? MOODS[mood.toLowerCase()] : '' });
 }
 const parts = data.rows.filter(row => !row.head);
 if (!parts.length) return null;
 // The cost of a part is its last number counted in money. Where a sum is asked for and nothing is counted in
 // money, it is the last number with a unit: the weights of a kit, the watts of a build.
 const pick = money => {
  for (const row of parts) {
   for (let k = row.rest.length - 1; k >= 0 && !row.cost; k--) {
    const a = amount(row.rest[k]);
    if (a && !/\d/.test(a.after) && (money ? MONEY.test(a.before) || MONEY.test(a.after) : a.before || a.after)) { row.cost = { ...a, text: cleanLabel(row.rest[k]) }; row.rest.splice(k, 1); }
   }
  }
 };
 pick(true);
 if (data.total !== null && !parts.some(row => row.cost)) pick(false);
 for (const row of parts) row.note = row.rest.map(cleanLabel).join(' · ');
 return data;
}

function partsScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 300, LEDGER.max), items = [], tips = new Map(), parts = data.rows.filter(row => !row.head), priced = parts.filter(row => row.cost);
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = LEDGER.head;
  corner = { x: title.width + 16, h: 28 };
 }
 const first = priced[0]?.cost, same = key => first && priced.every(row => row.cost[key] === first[key]) ? first[key] : '';
 const sum = priced.reduce((s, row) => s + row.cost.value, 0), most = Math.max(1e-9, ...priced.map(row => row.cost.value)), said = value => withUnit(value, same('before'), same('after'));
 const costOf = row => row.cost ? (same('before') || same('after') ? said(row.cost.value) : row.cost.text) : '';
 const slotW = Math.min(W * 0.24, Math.max(...parts.map(row => capsWidth(row.slot.toUpperCase())))) + 18, costW = Math.max(0, ...parts.map(row => widthOf(costOf(row), FONT.amount)), data.total !== null && priced.length ? widthOf(said(sum), FONT.strong) : 0);
 // A thin bar beside each cost shows how much of the largest it is, where there is room for one.
 const meter = priced.length > 1 && W >= 460 ? 56 : 0, room = W - slotW - (costW ? costW + 16 : 0) - (meter ? meter + 14 : 0);
 let y = top + 2, opened = true;
 data.rows.forEach((row, i) => {
  const order = 0.3 + i * 0.12, key = `pt:${i}`;
  if (row.head) {
   // The parts are named in small capitals already, so a group of them is named in plain strong letters.
   items.push({ key, type: 'label', layer: 'back', order, props: { x: 0, y: y + (opened ? 10 : 22) }, fixed: { lines: [truncate(row.head, W, ...FONT.strong)], anchor: 'start', cls: 'dg-row-total' } });
   y += opened ? 26 : 38;
   opened = true;
   return;
  }
  const dot = row.mood ? 13 : 0, notes = row.note ? wrap(row.note, room, ...FONT.tick).slice(0, 2) : [], h = 32 + notes.length * 14, cy = y + 16;
  if (!opened) items.push({ key: `${key}:rule`, type: 'line', layer: 'back', order, props: { x1: 0, y1: y, x2: W, y2: y }, fixed: { cls: 'dg-grid' } });
  items.push({ key, type: 'hit', layer: 'back', order, props: { x: -8, y, w: W + 16, h }, fixed: {} });
  tips.set(key, { silent: true });
  items.push({ key: `${key}:slot`, type: 'label', layer: 'back', order, props: { x: 0, y: cy }, fixed: { lines: [caps(row.slot, slotW - 12)], anchor: 'start', cls: 'dg-eyebrow' } });
  if (row.mood) items.push({ key: `${key}:mood`, type: 'dot', order: order + 0.03, props: { x: slotW + 4, y: cy, r: 3.5 }, fixed: { cls: `dg-state is-${row.mood}` } });
  items.push({ key: `${key}:name`, type: 'label', order: order + 0.04, props: { x: slotW + dot, y: cy }, fixed: { lines: [truncate(row.name, room - dot, ...FONT.strong)], anchor: 'start', cls: 'dg-row-total' } });
  if (notes.length) items.push({ key: `${key}:note`, type: 'label', order: order + 0.06, props: { x: slotW, y: cy + 10 }, fixed: { lines: notes, anchor: 'start', baseline: 'below', lineHeight: 14, cls: 'dg-row-note' } });
  if (row.cost) {
   if (meter) {
    const mx = W - costW - 14 - meter;
    items.push({ key: `${key}:track`, type: 'rect', layer: 'nodes', order: order + 0.08, props: { x: mx, y: cy - 2, w: meter, h: 4 }, fixed: { cls: 'dg-meter-track', tone: tones[0], rx: 2 } });
    items.push({ key: `${key}:fill`, type: 'span', order: order + 0.1, props: { x: mx, y: cy, w: Math.max(3, meter * clamp01(row.cost.value / most)), h: 4 }, fixed: { cls: 'dg-meter-fill', tone: tones[0], rx: 2 } });
   }
   items.push({ key: `${key}:cost`, type: 'label', order: order + 0.12, props: { x: W, y: cy }, fixed: { lines: [costOf(row)], anchor: 'end', cls: 'dg-row-value' } });
  }
  for (const part of [`${key}:slot`, `${key}:name`, `${key}:note`, `${key}:cost`]) tips.set(part, { silent: true, hot: [key] });
  y += h;
  opened = false;
 });
 if (data.total !== null && priced.length) {
  const order = 0.4 + data.rows.length * 0.12;
  items.push({ key: 'pt:sum:rule', type: 'line', layer: 'back', order, props: { x1: 0, y1: y + 6, x2: W, y2: y + 6 }, fixed: { cls: 'dg-line', draw: true } });
  items.push({ key: 'pt:sum:name', type: 'label', order: order + 0.1, props: { x: 0, y: y + 23 }, fixed: { lines: [truncate(data.total, W * 0.6, ...FONT.strong)], anchor: 'start', cls: 'dg-row-total' } });
  items.push({ key: 'pt:sum:value', type: 'label', order: order + 0.2, props: { x: W, y: y + 23 }, fixed: { lines: [said(sum)], anchor: 'end', cls: 'dg-row-total' } });
  y += 36;
 }
 return { kind: 'parts', width: W, height: y, items, tips, corner, flush: true };
}

// Where a setting lives and how to set it: the way to it through the menus, parted by >, then on, off or the
// value to choose, then a note. A line without bars and without a way names a group of settings.
const CRUMB = /\s*(?:>|›|→|➜)\s*|\s+»\s+/, SET_ON = /^(?:on|вкл\.?|включ[а-яё]*|enabled?|yes|да|true|✓|✔|✅)$/iu, SET_OFF = /^(?:off|выкл\.?|выключ[а-яё]*|отключ[а-яё]*|disabled?|no|нет|false|✗|✘|❌)$/iu;

function parseSettings(lines) {
 const data = { title: '', rows: [] };
 for (const raw of lines.slice(1)) {
  const line = bare(raw);
  let m;
  if (!line) continue;
  if (!line.includes('|')) {
   if (!data.rows.length && (m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
   if (!CRUMB.test(line)) { data.rows.push({ head: cleanLabel(line.replace(/:$/, '')) }); continue; }
  }
  const cells = cellsOf(line), path = cells[0].split(CRUMB).map(cleanLabel).filter(Boolean), value = cleanLabel(cells[1] || '');
  if (!path.length) continue;
  data.rows.push({ name: path[path.length - 1], path: path.slice(0, -1), state: SET_ON.test(value) ? 'on' : SET_OFF.test(value) ? 'off' : '', value, note: cells.slice(2).filter(Boolean).map(cleanLabel).join(' · ') });
 }
 return data.rows.some(row => !row.head) ? data : null;
}

function settingsScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 300, LEDGER.max), items = [], tips = new Map();
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = LEDGER.head;
  corner = { x: title.width + 16, h: 28 };
 }
 let y = top + 2, opened = true;
 data.rows.forEach((row, i) => {
  const order = 0.3 + i * 0.14, key = `sg:${i}`;
  if (row.head) {
   items.push({ key, type: 'label', layer: 'back', order, props: { x: 0, y: y + (opened ? 9 : 19) }, fixed: { lines: [caps(row.head, W)], anchor: 'start', cls: 'dg-eyebrow' } });
   y += opened ? 24 : 34;
   opened = true;
   return;
  }
  // The name of the setting, and under it the way to it; at the right, the switch as it should stand or the value.
  const value = row.state ? '' : truncate(row.value, W * 0.4, ...FONT.amount), ctrlW = row.state ? 30 : value ? widthOf(value, FONT.amount) + 18 : 0, room = W - ctrlW - (ctrlW ? 16 : 0);
  const trail = row.path.join(' › '), notes = row.note ? wrap(row.note, room, ...FONT.note).slice(0, 2) : [];
  const h = 30 + (trail ? 15 : 0) + (notes.length ? 2 + notes.length * 16 : 0) + (trail || notes.length ? 5 : 0), cy = y + 15;
  if (!opened) items.push({ key: `${key}:rule`, type: 'line', layer: 'back', order, props: { x1: 0, y1: y, x2: W, y2: y }, fixed: { cls: 'dg-grid' } });
  items.push({ key, type: 'hit', layer: 'back', order, props: { x: -8, y, w: W + 16, h }, fixed: {} });
  tips.set(key, { silent: true });
  items.push({ key: `${key}:name`, type: 'label', order, props: { x: 0, y: cy }, fixed: { lines: [truncate(row.name, room, ...FONT.strong)], anchor: 'start', cls: 'dg-row-total' } });
  if (trail) items.push({ key: `${key}:way`, type: 'label', order: order + 0.04, props: { x: 0, y: cy + 16 }, fixed: { lines: [truncate(trail, room, ...FONT.tick)], anchor: 'start', cls: 'dg-row-note' } });
  if (notes.length) items.push({ key: `${key}:note`, type: 'label', order: order + 0.06, props: { x: 0, y: cy + (trail ? 26 : 11) }, fixed: { lines: notes, anchor: 'start', baseline: 'below', lineHeight: 16, cls: 'dg-step-note' } });
  if (row.state) {
   const on = row.state === 'on';
   items.push({ key: `${key}:track`, type: 'rect', layer: 'nodes', order: order + 0.08, props: { x: W - 30, y: cy - 9, w: 30, h: 18 }, fixed: { cls: on ? 'dg-toggle is-on' : 'dg-toggle', tone: tones[0], rx: 9 } });
   items.push({ key: `${key}:knob`, type: 'dot', order: order + 0.1, props: { x: on ? W - 9 : W - 21, y: cy, r: 6 }, fixed: { cls: on ? 'dg-toggle-knob is-on' : 'dg-toggle-knob' } });
  } else if (value) items.push({ key: `${key}:value`, type: 'label', order: order + 0.08, props: { x: W - ctrlW / 2, y: cy }, fixed: { lines: [value], pill: true, w: ctrlW, h: 22, rx: 7, cls: 'dg-set-value', pop: true } });
  for (const part of [`${key}:name`, `${key}:way`, `${key}:note`, `${key}:value`]) tips.set(part, { silent: true, hot: [key] });
  y += h;
  opened = false;
 });
 return { kind: 'settings', width: W, height: y, items, tips, corner, flush: true };
}

// A journey: the places in order, each with when or how long, and what is there; a line set in under a place
// tells the way on to the next: by what, how long, how far. A line that opens with the word day names a day.
const WAY_ON = /^(?:↓|->|→|=>|~>|\.\.\.|…)\s*/, DAY_NAME = /^(?:день|day|jour|tag|d[ií]a|giorno)\s*\d+/iu;

function parseRoute(lines) {
 const data = { title: '', rows: [] };
 let base = null, set = 0;
 for (const raw of lines.slice(1)) {
  const indent = indentOf(raw), line = bare(raw);
  let m;
  if (!line) continue;
  if (!data.rows.length && !line.includes('|') && (m = /^title(?:\s*:\s*|\s+)(.+)$/i.exec(line))) { data.title = unquote(m[1]); continue; }
  base ??= indent;
  const last = data.rows[data.rows.length - 1];
  if (!line.includes('|') && DAY_NAME.test(line)) { data.rows.push({ head: cleanLabel(line.replace(/:$/, '')) }); continue; }
  if (last && !last.head && (indent > set || WAY_ON.test(line))) {
   const text = cellsOf(line.replace(WAY_ON, '')).filter(Boolean).map(cleanLabel).join(' · ');
   last.leg = last.leg ? `${last.leg} · ${text}` : text;
   continue;
  }
  const cells = pairCells(line);
  // Written with the hour first, the way a timetable is, a row still gives its place first.
  if (cells.length > 1 && /^(?:\d{1,2}[:.]\d{2}(?:\s*[–—-]\s*\d{1,2}[:.]\d{2})?|\d{1,2}\s?[ap]m)$/i.test(cells[0])) cells.splice(0, 2, cells[1], cells[0]);
  set = indent;
  data.rows.push({ place: cleanLabel(cells[0]), when: cleanLabel(cells[1] || ''), note: cells.slice(2).filter(Boolean).map(cleanLabel).join(' · '), leg: '' });
 }
 return data.rows.some(row => !row.head) ? data : null;
}

function routeScene(data, tones, { width }) {
 if (!data) return null;
 const W = clamp(width, 300, STEPS.max), items = [], tips = new Map(), stops = data.rows.filter(row => !row.head), textX = 26;
 let top = 0, corner = null;
 if (data.title) {
  const title = titleOf(data.title, W - 80);
  items.push(title.item);
  top = STEPS.head;
  corner = { x: title.width + 16, h: 28 };
 }
 const whenW = Math.max(0, ...stops.map(row => widthOf(row.when, FONT.amount)));
 let y = top + 4, k = 0, from = null;
 data.rows.forEach((row, i) => {
  const order = 0.3 + i * 0.3, key = `rt:${i}`;
  if (row.head) {
   items.push({ key, type: 'label', layer: 'back', order, props: { x: textX, y: y + (i ? 12 : 8) }, fixed: { lines: [caps(row.head, W - textX)], anchor: 'start', cls: 'dg-eyebrow' } });
   y += i ? 30 : 24;
   return;
  }
  const end = k === 0 || k === stops.length - 1, cy = y + 9, r = end ? 5 : 4;
  const notes = row.note ? wrap(row.note, W - textX, ...FONT.note).slice(0, 3) : [];
  // The line of the way runs from stop to stop; where it starts and where it ends are rings.
  if (from !== null) items.push({ key: `${key}:rail`, type: 'line', layer: 'back', order: order - 0.1, props: { x1: 7, y1: from, x2: 7, y2: cy - r - 3 }, fixed: { cls: 'dg-route-rail', tone: tones[0], draw: true } });
  items.push({ key: `${key}:stop`, type: 'dot', layer: 'nodes', order, props: { x: 7, y: cy, r }, fixed: { cls: end ? 'dg-route-stop is-end' : 'dg-route-stop', tone: tones[0] } });
  items.push({ key: `${key}:place`, type: 'label', order: order + 0.05, props: { x: textX, y: cy }, fixed: { lines: [truncate(row.place, W - textX - (whenW ? whenW + 16 : 0), ...FONT.strong)], anchor: 'start', cls: 'dg-row-total' } });
  if (row.when) items.push({ key: `${key}:when`, type: 'label', order: order + 0.08, props: { x: W, y: cy }, fixed: { lines: [row.when], anchor: 'end', cls: 'dg-match-time' } });
  let ty = cy + 10;
  if (notes.length) { items.push({ key: `${key}:note`, type: 'label', order: order + 0.1, props: { x: textX, y: ty + 2 }, fixed: { lines: notes, anchor: 'start', baseline: 'below', lineHeight: 16, cls: 'dg-step-note' } }); ty += 2 + notes.length * 16; }
  from = cy + r + 3;
  if (row.leg && k < stops.length - 1) {
   items.push({ key: `${key}:leg`, type: 'label', layer: 'back', order: order + 0.15, props: { x: textX, y: ty + 16 }, fixed: { lines: [truncate(row.leg, W - textX, ...FONT.small)], anchor: 'start', cls: 'dg-route-leg' } });
   ty += 26;
  }
  y = ty + 14;
  k++;
 });
 return { kind: 'route', width: W, height: y - 14, items, tips, corner, flush: true };
}

// The kinds that keep a title as a line of their own.
const TITLED = /^(pie|xychart|candlestick|candles|ohlc|timeline|gantt|quadrantChart|radar|journey|kanban|sankey|treemap|metrics|bars|ledger|ranges?|plan|board|steps|waterfall|funnel|heatmap|calendar|scatter|array|cells|bracket|nutrition|food|meals?|facts|passport|checklist|checks|changes|diff|outline|contents|matches|fixtures|words|vocab|vocabulary|glossary|gloss|interlinear|forms|conjugation|declension|paradigm|recipe|cooking|parts|build|components|bom|settings|setup|toggles|route|itinerary|trip)/i;
// The block between two lines of --- that Mermaid lets a diagram open with: its title and its settings.
const FRONT = /^\s*---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

// The lines of a diagram without what is not drawn: remarks, settings and that opening block. The title the block
// holds is kept: as a title line where the kind has one, beside the lines for a scheme, which draws it over itself.

D.addKind(/^metrics\b/i, (lines, tones, options) => metricsScene(parseMetrics(lines), tones, options), 'column');
D.addKind(/^ranges?\b/i, (lines, tones, options) => rangesScene(parseRanges(lines), tones, options), 'column');
D.addKind(/^(plan|board|kanban)\b/i, (lines, tones, options) => boardScene(parseBoard(lines), tones, options));
D.addKind(/^steps\b/i, (lines, tones, options) => stepsScene(parseSteps(lines), tones, options), 'column');
D.addKind(/^journey\b/i, (lines, tones, options) => boardScene(parseJourney(lines), tones, options));
D.addKind(/^waterfall\b/i, (lines, tones, options) => waterfallScene(parseWaterfall(lines), tones, options), 'column');
D.addKind(/^funnel\b/i, (lines, tones, options) => funnelScene(parseFunnel(lines), tones, options), 'column');
D.addKind(/^sankey(-beta)?\b/i, (lines, tones, options) => sankeyScene(parseSankey(lines), tones, options), 'column');
D.addKind(/^(heatmap|calendar)\b/i, (lines, tones, options) => heatScene(parseHeat(lines), tones, options), 'column');
D.addKind(/^scatter\b/i, (lines, tones, options) => scatterScene(parseScatter(lines), tones, options), 'column');
D.addKind(/^treemap(-beta)?\b/i, (lines, tones, options) => treemapScene(parseTreemap(lines), tones, options), 'column');
D.addKind(/^gitGraph\b/i, (lines, tones, options) => gitScene(parseGit(lines), tones, options), 'column');
D.addKind(/^(array|cells)\b/i, (lines, tones, options) => arrayScene(parseArray(lines), tones, options), 'column');
D.addKind(/^bracket\b/i, (lines, tones, options) => bracketScene(parseBracket(lines), tones, options));
D.addKind(/^(nutrition|food|meals?)\b/i, (lines, tones, options) => nutritionScene(parseNutrition(lines), tones, options), 'column');
D.addKind(/^(facts|passport)\b/i, (lines, tones, options) => factsScene(parseFacts(lines), tones, options), 'column');
D.addKind(/^(checklist|checks)\b/i, (lines, tones, options) => checklistScene(parseChecklist(lines), tones, options), 'column');
D.addKind(/^(changes|diff)\b/i, (lines, tones, options) => changesScene(parseChanges(lines), tones, options), 'column');
D.addKind(/^(outline|contents)\b/i, (lines, tones, options) => outlineScene(parseOutline(lines), tones, options), 'column');
D.addKind(/^(matches|fixtures)\b/i, (lines, tones, options) => matchesScene(parseMatches(lines), tones, options), 'column');
D.addKind(/^(words|vocab|vocabulary|glossary)\b/i, (lines, tones, options) => wordsScene(parseWords(lines), tones, options), 'column');
D.addKind(/^(gloss|interlinear)\b/i, (lines, tones, options) => glossScene(parseGloss(lines), tones, options), 'column');
D.addKind(/^(forms|conjugation|declension|paradigm)\b/i, (lines, tones, options) => formsScene(parseForms(lines), tones, options), 'column');
D.addKind(/^(recipe|cooking)\b/i, (lines, tones, options) => recipeScene(parseRecipe(lines), tones, options), 'column');
D.addKind(/^(parts|build|components|bom)\b/i, (lines, tones, options) => partsScene(parseParts(lines), tones, options), 'column');
D.addKind(/^(settings|setup|toggles)\b/i, (lines, tones, options) => settingsScene(parseSettings(lines), tones, options), 'column');
D.addKind(/^(route|itinerary|trip)\b/i, (lines, tones, options) => routeScene(parseRoute(lines), tones, options), 'column');
})();

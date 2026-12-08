(() => {
'use strict';
const D = window.Diagram;
if (!D?.kit) return;
const { DAY, FV, PAD, clamp, cleanLabel, f, format, indentOf, splitList, textWidth, truncate, unquote, wrap } = D.kit;

/* Files: what a folder holds, shown the way a file manager would */

// A handful of entries become tiles with big icons, a longer list becomes rows, and nested entries become a tree.
// Above them a bar shows what takes the space, each kind of file in the color of its icons.
const FV_KINDS = [
 ['image', ['image'], 'mint'], ['video', ['video'], 'purple'], ['audio', ['audio'], 'pink'], ['archive', ['archive'], 'brown'],
 ['app', ['binary'], 'steel'], ['doc', ['pdf', 'text', 'book', 'sheet', 'slides'], 'blue'], ['code', ['code', 'braces', 'terminal'], 'indigo'], ['font', ['font'], 'gray'],
];
const FV_FOLDER = 'gray';
const FV_UNITS = { b: 1, byte: 1, bytes: 1, k: 1e3, kb: 1e3, kib: 1024, m: 1e6, mb: 1e6, mib: 1048576, g: 1e9, gb: 1e9, gib: 1073741824, t: 1e12, tb: 1e12, tib: 1099511627776, 'б': 1, 'байт': 1, 'кб': 1e3, 'мб': 1e6, 'гб': 1e9, 'тб': 1e12 };
const FV_SIZE = /^(\d{1,3}(?:[ \u00a0,']\d{3})+|\d+(?:[.,]\d+)?)\s*([a-zа-яё]{0,5})\.?$/i;
const FV_COUNT = /^(\d[\d \u00a0,]*)\s*(files?|items?|folders?|entries|objects?|файл\S*|элемент\S*|объект\S*|папк\S*|елемент\S*|об['’]єкт\S*|тек[аи]\S*)$/i;

function fvSize(text) {
 const m = FV_SIZE.exec(text.trim()), unit = (m?.[2] || 'b').toLowerCase();
 if (!m || !(unit in FV_UNITS)) return null;
 const digits = /^\d{1,3}([ \u00a0,']\d{3})+$/.test(m[1]) ? m[1].replace(/[ \u00a0,']/g, '') : m[1].replace(',', '.');
 const value = parseFloat(digits);
 return Number.isFinite(value) ? value * FV_UNITS[unit] : null;
}

// Dates as a listing writes them: 2026-09-27 14:05, 27.09.2026 14:05, 9/27/2026 2:05 PM, or words a date parser knows.
function fvDate(text) {
 const s = text.trim();
 let m, y, mo, d, h, mi;
 if ((m = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?:[ T,]+(\d{1,2}):(\d{2}))?/.exec(s))) [, y, mo, d, h, mi] = m;
 else if ((m = /^(\d{1,2})\.(\d{1,2})\.(\d{2,4})(?:[ ,]+(\d{1,2}):(\d{2}))?/.exec(s))) [, d, mo, y, h, mi] = m;
 else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:[ ,]+(\d{1,2}):(\d{2})(?::\d{2})?\s*([ap]\.?m\.?)?)?/i.exec(s))) {
  [, mo, d, y, h, mi] = m;
  if (h !== undefined && m[6]) h = +h % 12 + (/p/i.test(m[6]) ? 12 : 0);
 } else if (/\p{L}/u.test(s) && /\d/.test(s) && Number.isFinite(Date.parse(s))) return { t: Date.parse(s), timed: /\d:\d\d/.test(s) };
 else return null;
 if (+mo < 1 || +mo > 12 || +d < 1 || +d > 31) return null;
 const date = new Date(+y < 100 ? 2000 + +y : +y, mo - 1, +d, +(h || 0), +(mi || 0));
 return { t: date.getTime(), timed: h !== undefined };
}

// Today and yesterday say so, with the time; other days are a short date, with the year once it isn't this one.
function fvWhen({ t, timed }) {
 const date = new Date(t), now = new Date(), midnight = value => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
 const ago = Math.round((midnight(now) - midnight(date)) / DAY);
 if (ago === 0 || ago === 1) {
  const word = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(-ago, 'day');
  const day = word.charAt(0).toUpperCase() + word.slice(1);
  return timed ? `${day}, ${new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' }).format(date)}` : day;
 }
 return new Intl.DateTimeFormat(undefined, date.getFullYear() === now.getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

// One entry: the name first (a folder ends with / or \), then in any order its size, a count of what it holds,
// the date it changed and any note, separated by |, by · or by tabs.
function fvEntry(line) {
 const parts = line.split(/\s*\|\s*|\s+·\s+|\t+/).map(part => part.trim()).filter(Boolean);
 const raw = cleanLabel(parts.shift() || ''), folder = /[\\/]$/.test(raw);
 const entry = { name: raw.replace(/[\\/]+$/, '') || raw, folder, size: null, count: null, when: null, note: '', children: [] };
 const field = text => {
  const count = FV_COUNT.exec(text);
  if (count) { entry.count = parseInt(count[1].replace(/\D/g, ''), 10); return true; }
  const when = !entry.when && fvDate(text);
  if (when) { entry.when = when; return true; }
  const size = entry.size === null ? fvSize(text) : null;
  if (size !== null) { entry.size = size; return true; }
  return false;
 };
 for (const part of parts) {
  if (field(part)) continue;
  const pieces = part.split(/\s*,\s*/);
  if (pieces.length > 1 && pieces.every(piece => FV_COUNT.test(piece) || fvSize(piece) !== null)) pieces.forEach(field);
  else entry.note = entry.note ? `${entry.note} · ${part}` : part;
 }
 return entry;
}

// Lines under the header: title, path, view (grid, list or tree), more (how many were left out), and the entries,
// nested by indentation under their folders.
function parseFiles(lines) {
 const page = { title: '', path: '', view: '', more: 0, entries: [] }, open = [];
 for (const raw of lines.slice(1)) {
  const indent = raw.length - raw.trimStart().length, line = raw.trim().replace(/^[-*•]\s+/, '');
  const directive = !/[|·\t]/.test(line) && /^(title|path|view|more)(?:\s*:\s*|\s+)(.+)$/i.exec(line);
  if (directive) {
   const key = directive[1].toLowerCase(), value = cleanLabel(directive[2]);
   if (key === 'more') page.more = parseInt(value.replace(/\D/g, ''), 10) || 0;
   else page[key] = key === 'view' ? value.toLowerCase() : value;
   continue;
  }
  const entry = fvEntry(line);
  if (!entry.name) continue;
  while (open.length && open[open.length - 1].indent >= indent) open.pop();
  const parent = open[open.length - 1]?.entry;
  if (parent) { parent.folder = true; parent.children.push(entry); } else page.entries.push(entry);
  open.push({ indent, entry });
 }
 return page.entries.length || page.title || page.path ? page : null;
}

const fvTotal = entry => entry.size ?? (entry.children.length ? entry.children.reduce((sum, child) => sum + (fvTotal(child) || 0), 0) || null : null);

function fvFlatten(entries, depth = 0, out = []) {
 for (const entry of entries) {
  out.push({ entry, depth });
  fvFlatten(entry.children, depth + 1, out);
 }
 return out;
}

function fvKind(entry) {
 if (entry.folder) return 'folder';
 const glyph = FileKinds.describe(entry.name).glyph;
 return FV_KINDS.find(([, glyphs]) => glyphs.includes(glyph))?.[0] || 'other';
}

const fvTone = kind => FileKinds.tones[kind === 'folder' ? FV_FOLDER : FV_KINDS.find(([key]) => key === kind)?.[2] || 'gray'];

// How much an entry is (a folder tells what it holds, a file its size) and when it changed.
function fvMeta(entry) {
 const size = entry.size !== null ? FileKinds.formatSize(Math.round(entry.size)) : '';
 const count = entry.count !== null ? I18n.t(entry.count === 1 ? 'files.item' : 'files.items', { n: format(entry.count) }) : '';
 return { amount: entry.folder ? count || size : size, when: entry.when ? fvWhen(entry.when) : '' };
}

const fvFits = (text, max, size, weight) => textWidth(text, size, weight) <= max;

// The end of a text that fits after an ellipsis, like the tail of a long path.
function fvTail(text, max, size, weight) {
 if (fvFits(text, max, size, weight)) return text;
 let from = 0;
 while (from < text.length - 1 && !fvFits(`…${text.slice(from)}`, max, size, weight)) from++;
 return `…${text.slice(from)}`;
}

// A file name on one line keeps its extension: the middle gives way first.
function fvShort(text, max, size, weight) {
 if (fvFits(text, max, size, weight)) return text;
 const dot = text.lastIndexOf('.'), tail = text.slice(dot > 0 && text.length - dot <= 8 ? Math.max(0, dot - 3) : Math.max(0, text.length - 5));
 let head = text.length - tail.length;
 while (head > 1 && !fvFits(`${text.slice(0, head).trimEnd()}…${tail}`, max, size, weight)) head--;
 return `${text.slice(0, head).trimEnd()}…${tail}`;
}

// A file name on two lines: it breaks at a space or after . _ - where it can, and a name too long for both
// keeps its end on the second line, where the extension is.
function fvLines(text, max, size, weight) {
 if (fvFits(text, max, size, weight)) return [text];
 let cut = text.length;
 while (cut > 1 && !fvFits(text.slice(0, cut).trimEnd(), max, size, weight)) cut--;
 const soft = Math.max(text.lastIndexOf(' ', cut), ...['.', '_', '-'].map(c => text.lastIndexOf(c, cut - 1) + 1));
 if (soft > cut * 0.3) cut = soft;
 const rest = text.slice(cut).trimStart();
 return [text.slice(0, cut).trimEnd(), fvTail(rest, max, size, weight)];
}

// A list that names its folder by a whole path can be opened by its rows: each entry's place is that path and the
// names of the folders above it. A path that starts nowhere (`src/app`) opens nothing.
const FV_WHOLE = /^(?:[a-z]:[\\/]|\\\\|\/)/i;
function fvPlaces(page, rows) {
 const places = new Map(), base = page.path.trim();
 if (!FV_WHOLE.test(base) || !window.openghost?.openPath) return places;
 const sep = base.includes('\\') ? '\\' : '/', root = base.length > 1 ? base.replace(/[\\/]+$/, '') : '', trail = [];
 // Which of them are folders: the menu of a row says what it opens.
 places.folders = new Set(['fv:head']);
 places.set('fv:head', base);
 rows.forEach(({ entry, depth }, i) => {
  trail.length = depth;
  trail.push(entry.name);
  places.set(`fv:row:${i}:${entry.name}`, [root, ...trail].join(sep));
  if (entry.folder) places.folders.add(`fv:row:${i}:${entry.name}`);
 });
 return places;
}

function filesScene(page, tones, { width }) {
 if (!page) return null;
 // The card fills the column like a code block: the scene keeps the usual margin, the card reaches into it.
 const W = clamp(width - PAD * 2, 280, FV.max), left = -PAD + FV.pad, right = W + PAD - FV.pad, items = [], tips = new Map();
 const flat = fvFlatten(page.entries), shown = flat.slice(0, FV.cap), hidden = flat.length - shown.length + page.more;
 const tree = page.view === 'tree' || (page.view !== 'list' && flat.some(row => row.depth));
 const places = fvPlaces(page, shown);
 const files = flat.filter(row => !row.entry.folder).length, folders = flat.length - files;
 const total = page.entries.reduce((sum, entry) => sum + (fvTotal(entry) || 0), 0);

 // One line on top: the folder, its name and where it is, and on the right what it holds.
 const title = page.title || page.path.split(/[\\/]/).filter(Boolean).pop() || I18n.t('files.title');
 const counts = [
  files ? I18n.t(files === 1 ? 'files.file' : 'files.files', { n: format(files) }) : '',
  folders ? I18n.t(folders === 1 ? 'files.folder' : 'files.folders', { n: format(folders) }) : '',
 ].filter(Boolean).join(' · ');
 const size = total ? FileKinds.formatSize(Math.round(total)) : '';
 const sumW = (size ? textWidth(size, 12.5, 650) + (counts ? 16 : 0) : 0) + (counts ? textWidth(counts, 12.5, 500) : 0);
 const nameRoom = right - left - 28 - (sumW ? sumW + 20 : 0), name = truncate(title, Math.max(60, nameRoom * 0.6), 14, 650);
 const pathRoom = nameRoom - textWidth(name, 14, 650) - 10;
 items.push({
  key: 'fv:head', type: 'fhead', order: 0, props: { x: 0, y: 0 },
  fixed: { name, path: page.path && pathRoom > 60 ? fvTail(page.path, pathRoom, 12, 500) : '', size, counts, left, right, nameW: textWidth(name, 14, 650), opens: places.has('fv:head') },
 });
 let y = FV.head;

 // What takes the space: a thin line of the kinds inside, in the colors of their icons, parting the head from the list.
 const kinds = new Map();
 for (const { entry, depth } of flat) {
  const bytes = entry.folder ? (depth === 0 && !entry.children.length ? entry.size : null) : entry.size;
  if (bytes) kinds.set(fvKind(entry), (kinds.get(fvKind(entry)) || 0) + bytes);
 }
 const sized = [...kinds.values()].reduce((sum, bytes) => sum + bytes, 0), list = [...kinds].sort((a, b) => b[1] - a[1]);
 if (sized > 0 && flat.filter(row => row.entry.size).length >= 2) {
  const room = right - left - 2 * (list.length - 1), widths = list.map(([, bytes]) => Math.max(3, bytes / sized * room));
  const fit = room / widths.reduce((sum, w) => sum + w, 0);
  let x = left;
  list.forEach(([kind, bytes], i) => {
   const key = `fv:seg:${kind}`, w = widths[i] * fit;
   items.push({ key, type: 'fseg', order: 0.3 + i * 0.08, props: { x, w }, fixed: { y, h: FV.meter, tone: fvTone(kind) } });
   tips.set(key, { title: I18n.t(`files.kind.${kind}`), rows: [{ name: I18n.t('files.size'), value: FileKinds.formatSize(Math.round(bytes)) }, { name: I18n.t('files.share'), value: `${format(Math.round(bytes / sized * 1000) / 10)}%` }] });
   x += w + 2;
  });
 } else items.push({ key: 'fv:rule', type: 'line', order: 0.3, props: { x1: left, y1: y + FV.meter / 2, x2: right, y2: y + FV.meter / 2 }, fixed: { cls: 'dg-fv-rule' } });
 y += FV.meter + 6;

 // The entries: name, then the date and the size in columns on the right; a tree steps folders in.
 const metas = shown.map(({ entry }) => fvMeta(entry));
 const sizeW = Math.max(0, ...metas.map(meta => meta.amount ? textWidth(meta.amount, 12.5, 550) : 0));
 const dateW = tree ? 0 : Math.max(0, ...metas.map(meta => meta.when ? textWidth(meta.when, 12, 500) : 0));
 const sizeX = right, dateX = right - (sizeW ? sizeW + 22 : 0);
 shown.forEach(({ entry, depth }, i) => {
  const key = `fv:row:${i}:${entry.name}`, indent = tree ? depth * FV.indent : 0, x = left + indent + 26;
  const end = (dateW ? dateX - dateW : sizeW ? sizeX - sizeW : right) - 18;
  const label = fvShort(entry.name, Math.max(40, end - x), 13.5, 500);
  const note = entry.note && textWidth(label, 13.5, 500) + 24 < end - x ? fvShort(entry.note, end - x - textWidth(label, 13.5, 500) - 12, 12, 500) : '';
  items.push({
   key, type: 'frow', order: 0.6 + i * 0.1, props: { x: 0, y: y + i * FV.row },
   fixed: {
    name: entry.name, folder: entry.folder, label, note, labelW: textWidth(label, 13.5, 500), iconX: left + indent, textX: x,
    amount: metas[i].amount, when: dateW ? metas[i].when : '', sizeX, dateX, h: FV.row, plateX: -PAD + 6, plateW: W + PAD * 2 - 12,
    rule: i < shown.length - 1 || hidden > 0 ? x : 0, right, opens: places.has(key),
   },
  });
  // The row already says what a tip would, so it only lights up.
  tips.set(key, { silent: true });
 });
 // In a tree a quiet line runs down from each open folder along what it holds.
 if (tree) {
  shown.forEach(({ entry, depth }, i) => {
   let end = i;
   while (end + 1 < shown.length && shown[end + 1].depth > depth) end++;
   if (end === i) return;
   const x = left + depth * FV.indent + 8;
   items.push({ key: `fv:guide:${i}:${entry.name}`, type: 'line', order: 0.8 + i * 0.1, props: { x1: x, y1: y + i * FV.row + FV.row - 7, x2: x, y2: y + end * FV.row + FV.row / 2 }, fixed: { cls: 'dg-fv-guide', draw: true } });
  });
 }
 y += shown.length * FV.row;
 if (hidden > 0) {
  items.push({ key: 'fv:more', type: 'label', order: 0.6 + shown.length * 0.1, props: { x: left + 26, y: y + FV.row / 2 }, fixed: { lines: [I18n.t('files.more', { n: format(hidden) })], cls: 'dg-fv-more', anchor: 'start' } });
  y += FV.row;
 }
 y += 6;
 // The card goes under everything and grows with the list as the reply comes in.
 items.push({ key: 'fv:card', type: 'fcard', order: 0, props: { x: -PAD, y: -6, w: W + PAD * 2, h: y + 6 }, fixed: {} });
 return { kind: 'files', width: W, height: y, items, tips, places };
}


D.addKind(/^(files|folder)\b/i, (lines, tones, options) => filesScene(parseFiles(lines), tones, options), 'plain');
})();

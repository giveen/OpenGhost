(() => {
'use strict';
const D = window.Diagram;
if (!D?.kit) return;
const { DAY, RADAR, SHAPES, WF_LISTS, WF_TYPES, bare, clamp01, clean, closing, number, numeric, parseCandles, parseDate, parseFlow, parseGantt, parseMindmap, parsePie, parseQuadrant, parseRadar, parseSequence, parseState, parseTimeline, parseWireframe, parseXY, splitList } = D.kit;

const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function renameNode(source, id, label, dialect) {
 const safe = /[[\]{}()<>|"#;:&]/.test(label) ? `"${label.replace(/"/g, '#quot;')}"` : label;
 const name = escapeRegExp(id);
 if (dialect === 'state') {
  const line = new RegExp(`^([ \\t]*)${name}[ \\t]*:.*$`, 'mu');
  if (line.test(source)) return source.replace(line, `$1${id} : ${label}`);
  return `${source.replace(/\s*$/, '')}\n    ${id} : ${label}`;
 }
 const defined = new RegExp(`(^|[^\\p{L}\\p{N}_])${name}(\\(\\(\\(|\\(\\(|\\(\\[|\\[\\[|\\[\\(|\\[\\/|\\[\\\\|\\{\\{|\\[|\\(|\\{|>)`, 'u');
 const m = defined.exec(source);
 if (m) {
  const open = m[2], at = m.index + m[1].length + id.length + open.length;
  const shape = SHAPES.find(entry => entry[0] === open);
  const [end] = closing(source, at, open, shape[1]);
  if (end >= 0) return source.slice(0, at) + safe + source.slice(end);
 }
 const bare = new RegExp(`(^|[^\\p{L}\\p{N}_])(${name})(?![\\p{L}\\p{N}_])`, 'mu');
 const lines = source.split('\n');
 for (let i = 1; i < lines.length; i++) {
  if (bare.test(lines[i])) { lines[i] = lines[i].replace(bare, `$1$2[${safe}]`); return lines.join('\n'); }
 }
 return source;
}

/* Visual editing: each kind reads its source into fields and tables and writes them back */

const quote = text => `"${String(text ?? '').replace(/"/g, "'").replace(/\n/g, ' ')}"`;
const joinLines = parts => parts.filter(part => typeof part === 'string' && part).join('\n');
const field = (key, label, value, kind = 'text', options = null) => ({ key, label, value: value ?? '', kind, options });
const valueOf = (model, key) => model.fields.find(entry => entry.key === key)?.value ?? '';
const words = text => String(text ?? '').replace(/\n/g, ' ').trim();
const isoDay = t => new Date(t).toISOString().slice(0, 10);
const freshId = (rows, prefix) => { let k = rows.length + 1; const taken = new Set(rows.map(row => row.meta.id)); while (taken.has(`${prefix}${k}`)) k++; return `${prefix}${k}`; };
const seriesCol = name => ({ kind: 'number', head: true, name });
const pointCol = name => ({ kind: 'number', head: true, name, narrow: true });
const nextLabel = names => { const last = String(names[names.length - 1] ?? '').trim(), n = Number(last); return last && Number.isInteger(n) ? String(n + 1) : ''; };
const SHAPE_WRAP = { rect: ['[', ']'], round: ['(', ')'], stadium: ['([', '])'], subroutine: ['[[', ']]'], cylinder: ['[(', ')]'], circle: ['((', '))'], diamond: ['{', '}'], hexagon: ['{{', '}}'], lean: ['[/', '/]'], flag: ['>', ']'] };
const ARROW_TOKENS = { solid: ['---', '-->'], dotted: ['-.-', '-.->'], thick: ['===', '==>'] };
const GANTT_STATUS = ['', 'active', 'done', 'crit', 'milestone'];
const DIRECTIONS = () => [['TD', I18n.t('edit.down')], ['LR', I18n.t('edit.right')]];

const EDITORS = {
 chart: {
  read(source) {
   const d = parseXY(clean(source));
   if (!d) return null;
   return {
    fields: [field('title', 'edit.title', d.title), field('x', 'edit.xaxis', d.xTitle), field('y', 'edit.yaxis', d.yTitle)],
    tables: [{
     title: 'edit.data', lock: 2, add: 'edit.addSeries', addCol: 'edit.addPoint',
     cols: [
      { kind: 'text', label: 'edit.series', placeholder: I18n.t('edit.series') },
      { kind: 'select', label: 'edit.kind', options: [['line', I18n.t('edit.line')], ['area', I18n.t('edit.area')], ['bar', I18n.t('edit.bar')]] },
      ...d.labels.map(pointCol),
     ],
     rows: d.series.map(s => ({ cells: [s.name, s.type, ...d.labels.map((_, i) => s.values[i] ?? '')] })),
     blank: t => ({ cells: ['', t.rows[t.rows.length - 1]?.cells[1] || 'line', ...t.cols.slice(2).map(() => '')] }),
     blankCol: t => pointCol(nextLabel(t.cols.slice(2).map(col => col.name))),
    }],
    range: [d.min, d.max],
    // What the table has no place for is kept as it was written.
    stacked: d.stacked, horizontal: d.horizontal, log: d.log, goals: d.goals, zones: d.zones, marks: d.marks,
   };
  },
  write(m) {
   const t = m.tables[0], labels = t.cols.slice(2).map(col => col.name), [lo, hi] = m.range;
   const values = t.rows.map(row => row.cells.slice(2).map(numeric));
   const keep = lo !== null && hi !== null && values.flat().every(v => v >= lo && v <= hi);
   const x = valueOf(m, 'x'), y = valueOf(m, 'y'), named = label => label ? ` ${quote(label)}` : '';
   return joinLines([
    `xychart-beta${m.stacked ? ' stacked' : ''}${m.horizontal ? ' horizontal' : ''}${m.log ? ' log' : ''}`,
    valueOf(m, 'title') && `    title ${quote(valueOf(m, 'title'))}`,
    `    x-axis ${x ? `${quote(x)} ` : ''}[${labels.map(quote).join(', ')}]`,
    (y || keep) && `    y-axis${y ? ` ${quote(y)}` : ''}${keep ? ` ${lo} --> ${hi}` : ''}`,
    ...t.rows.map((row, k) => `    ${['bar', 'area'].includes(row.cells[1]) ? row.cells[1] : 'line'}${words(row.cells[0]) ? ` ${quote(row.cells[0])}` : ''} [${values[k].join(', ')}]`),
    ...m.goals.map(goal => `    goal${named(goal.label)} ${goal.value}`),
    ...m.zones.map(zone => `    ${zone.along ? 'x-zone' : 'zone'}${named(zone.label)} ${zone.a} --> ${zone.b}`),
    ...m.marks.map(mark => `    mark${named(mark.label)} ${mark.at}`),
   ]);
  },
 },
 pie: {
  read(source) {
   const d = parsePie(clean(source));
   if (!d) return null;
   return {
    fields: [field('title', 'edit.title', d.title)],
    tables: [{
     title: 'edit.slices', add: 'edit.addSlice',
     cols: [{ kind: 'text', label: 'edit.label' }, { kind: 'number', label: 'edit.value' }],
     rows: d.items.map(item => ({ cells: [item.label, item.value] })),
     blank: () => ({ cells: ['', ''] }),
    }],
    showData: d.showData,
   };
  },
  write(m) {
   return joinLines([
    `pie${m.showData ? ' showData' : ''}`,
    valueOf(m, 'title') && `    title ${words(valueOf(m, 'title'))}`,
    ...m.tables[0].rows.filter(row => numeric(row.cells[1]) > 0).map(row => `    ${quote(row.cells[0] || '–')} : ${numeric(row.cells[1])}`),
   ]);
  },
 },
 candles: {
  read(source) {
   const d = parseCandles(clean(source));
   if (!d) return null;
   return {
    fields: [field('title', 'edit.title', d.title), field('ma', 'edit.ma', d.ma.join(', '))],
    tables: [{
     title: 'edit.candles', add: 'edit.addCandle',
     cols: ['edit.date', 'chart.open', 'chart.high', 'chart.low', 'chart.close', 'chart.volume'].map((label, i) => ({ kind: i ? 'number' : 'text', label })),
     rows: d.rows.map(r => ({ cells: [r.label, r.o, r.h, r.l, r.c, r.v || ''] })),
     blank: t => { const c = t.rows[t.rows.length - 1]?.cells[4] ?? ''; return { cells: ['', c, c, c, c, ''] }; },
    }],
   };
  },
  write(m) {
   const ma = String(valueOf(m, 'ma')).split(/[\s,;]+/).map(Number).filter(n => n > 1);
   return joinLines([
    'candlestick',
    valueOf(m, 'title') && `    title ${words(valueOf(m, 'title'))}`,
    ma.length > 0 && `    ma ${ma.join(', ')}`,
    ...m.tables[0].rows.map(row => `    ${words(row.cells[0]).replace(/[,;|]/g, ' ') || '–'}, ${[1, 2, 3, 4].map(k => numeric(row.cells[k])).join(', ')}${String(row.cells[5] ?? '').trim() ? `, ${numeric(row.cells[5])}` : ''}`),
   ]);
  },
 },
 radar: {
  read(source) {
   const d = parseRadar(clean(source));
   if (!d) return null;
   return {
    fields: [field('title', 'edit.title', d.title), field('max', 'edit.max', d.max ?? '', 'number')],
    tables: [{
     title: 'edit.criteria', lock: 1, min: 3, add: 'edit.addCriterion', addCol: 'edit.addOption',
     cols: [{ kind: 'text', label: 'edit.criterion' }, ...d.curves.map(c => seriesCol(c.label))],
     rows: d.axes.map((axis, i) => ({ cells: [axis.label, ...d.curves.map(c => c.data[i])] })),
     blank: t => ({ cells: ['', ...t.cols.slice(1).map(() => '')] }),
     blankCol: t => seriesCol(`${I18n.t('edit.option')} ${t.cols.length}`),
    }],
    min: d.min, circle: d.circle, levels: d.levels,
   };
  },
  write(m) {
   const t = m.tables[0], max = String(valueOf(m, 'max')).trim();
   return joinLines([
    'radar-beta',
    valueOf(m, 'title') && `    title ${quote(valueOf(m, 'title'))}`,
    `    axis ${t.rows.map((row, i) => `a${i}[${quote(row.cells[0] || '–')}]`).join(', ')}`,
    ...t.cols.slice(1).map((col, k) => `    curve c${k}[${quote(col.name || '–')}]{${t.rows.map(row => numeric(row.cells[k + 1])).join(', ')}}`),
    max && `    max ${numeric(max)}`,
    m.min !== null && `    min ${m.min}`,
    m.circle && '    graticule circle',
    m.levels !== RADAR.levels && `    ticks ${m.levels}`,
   ]);
  },
 },
 quadrant: {
  read(source) {
   const d = parseQuadrant(clean(source));
   if (!d) return null;
   return {
    fields: [
     field('title', 'edit.title', d.title), field('x0', 'edit.xLow', d.x[0]), field('x1', 'edit.xHigh', d.x[1]), field('y0', 'edit.yLow', d.y[0]), field('y1', 'edit.yHigh', d.y[1]),
     ...[2, 1, 3, 4].map(q => field(`q${q}`, `edit.q${q}`, d.q[q - 1])),
    ],
    tables: [{
     title: 'edit.points', min: 0, add: 'edit.addPoint',
     cols: [{ kind: 'text', label: 'edit.label' }, { kind: 'number', label: 'edit.px' }, { kind: 'number', label: 'edit.py' }],
     rows: d.points.map(p => ({ cells: [p.label, +p.x.toFixed(3), +p.y.toFixed(3)] })),
     blank: () => ({ cells: ['', 0.5, 0.5] }),
    }],
   };
  },
  write(m) {
   const g = key => words(valueOf(m, key)), axis = (a, b) => `${a || '–'}${b ? ` --> ${b}` : ''}`;
   return joinLines([
    'quadrantChart',
    g('title') && `    title ${g('title')}`,
    (g('x0') || g('x1')) && `    x-axis ${axis(g('x0'), g('x1'))}`,
    (g('y0') || g('y1')) && `    y-axis ${axis(g('y0'), g('y1'))}`,
    ...[1, 2, 3, 4].map(q => g(`q${q}`) && `    quadrant-${q} ${g(`q${q}`)}`),
    ...m.tables[0].rows.map(row => `    ${words(row.cells[0]).replace(/:/g, ' ') || '–'}: [${clamp01(numeric(row.cells[1]))}, ${clamp01(numeric(row.cells[2]))}]`),
   ]);
  },
 },
 gantt: {
  read(source) {
   const d = parseGantt(clean(source));
   if (!d) return null;
   const options = GANTT_STATUS.map(value => [value, I18n.t(`status.${value || 'none'}`)]);
   return {
    fields: [field('title', 'edit.title', d.title)],
    tables: [{
     title: 'edit.tasks', add: 'edit.addTask', focus: 1,
     cols: [{ kind: 'text', label: 'edit.section' }, { kind: 'text', label: 'edit.task', wide: true }, { kind: 'text', label: 'edit.start' }, { kind: 'number', label: 'edit.days' }, { kind: 'select', label: 'edit.status', options }],
     rows: d.tasks.map(t => ({ cells: [t.section, t.name, isoDay(t.start), +((t.end - t.start) / DAY).toFixed(2), t.tags.includes('milestone') ? 'milestone' : t.tags[0] || ''] })),
     blank: t => {
      const last = t.rows[t.rows.length - 1]?.cells, start = last ? (parseDate(last[2]) ?? Date.now()) + numeric(last[3]) * DAY : Date.now();
      return { cells: [last?.[0] || '', '', isoDay(start), 5, ''] };
     },
    }],
    noToday: d.noToday,
   };
  },
  write(m) {
   const out = ['gantt'];
   if (valueOf(m, 'title')) out.push(`    title ${words(valueOf(m, 'title'))}`);
   out.push('    dateFormat YYYY-MM-DD');
   if (m.noToday) out.push('    todayMarker off');
   let section = null;
   for (const row of m.tables[0].rows) {
    const name = words(row.cells[1]).replace(/:/g, ' ') || '–', status = row.cells[4];
    if (words(row.cells[0]) !== section && (words(row.cells[0]) || section)) { section = words(row.cells[0]); out.push(`    section ${section || '–'}`); }
    out.push(`    ${name} :${status ? `${status}, ` : ''}${words(row.cells[2])}, ${status === 'milestone' ? 0 : Math.max(0.1, numeric(row.cells[3]) || 1)}d`);
   }
   return out.join('\n');
  },
 },
 timeline: {
  read(source) {
   const d = parseTimeline(clean(source));
   if (!d) return null;
   return {
    fields: [field('title', 'edit.title', d.title)],
    tables: [{
     title: 'edit.events', add: 'edit.addEvent', focus: 1,
     cols: [{ kind: 'text', label: 'edit.section' }, { kind: 'text', label: 'edit.when' }, { kind: 'text', label: 'edit.what', wide: true }],
     rows: d.periods.map(p => ({ cells: [p.section, p.label, p.events.join('; ')] })),
     blank: t => ({ cells: [t.rows[t.rows.length - 1]?.cells[0] || '', '', ''] }),
    }],
   };
  },
  write(m) {
   const out = ['timeline'];
   if (valueOf(m, 'title')) out.push(`    title ${words(valueOf(m, 'title'))}`);
   let section = '';
   for (const row of m.tables[0].rows) {
    if (words(row.cells[0]) && words(row.cells[0]) !== section) { section = words(row.cells[0]); out.push(`    section ${section}`); }
    const events = String(row.cells[2] ?? '').split(';').map(e => words(e).replace(/:\s/g, ' - ')).filter(Boolean);
    out.push(`    ${words(row.cells[1]).replace(/:\s/g, ' ') || '–'}${events.map(e => ` : ${e}`).join('')}`);
   }
   return out.join('\n');
  },
 },
 flow: {
  read(source) {
   const g = parseFlow(clean(source));
   if (!g) return null;
   const groups = g.groups, grouped = groups.length > 0;
   const cols = [{ kind: 'text', label: 'edit.text', wide: true }];
   if (grouped) cols.push({ kind: 'select', label: 'edit.group', width: '34%', options: [['', I18n.t('edit.noGroup')], ...groups.map(x => [x.id, x.title || x.id])] });
   return {
    fields: [field('dir', 'edit.direction', g.dir === 'LR' || g.dir === 'RL' ? 'LR' : 'TD', 'select', DIRECTIONS())],
    groups,
    tables: [
     {
      key: 'nodes', title: 'edit.blocks', add: 'edit.addBlock', cols,
      rows: g.nodes.map(n => ({ cells: [n.label.trim() ? n.text ?? n.label : '', ...(grouped ? [n.group || ''] : [])], meta: { id: n.id, shape: n.shape } })),
      blank: t => ({ cells: ['', ...(grouped ? [t.rows[t.rows.length - 1]?.cells[1] || ''] : [])], meta: { id: freshId(t.rows, 'n'), shape: 'rect' } }),
     },
     {
      key: 'links', title: 'edit.links', min: 0, add: 'edit.addLink',
      cols: [{ kind: 'node', label: 'edit.from', width: '38%' }, { kind: 'node', label: 'edit.to', width: '38%' }, { kind: 'text', label: 'edit.caption', width: '24%' }],
      rows: g.edges.map(e => ({ cells: [e.from, e.to, e.label], meta: { style: e.style, head: e.head, both: e.both } })),
      blank: (t, m) => { const ids = m.tables[0].rows.map(row => row.meta.id); return { cells: [ids[ids.length - 2] ?? ids[0], ids[ids.length - 1] ?? ids[0], ''], meta: { style: 'solid', head: 'arrow' } }; },
     },
    ],
   };
  },
  write(m) {
   const [nodes, links] = m.tables, groups = m.groups || [], ids = new Set([...nodes.rows.map(row => row.meta.id), ...groups.map(g => g.id)]);
   const label = text => `"${String(text || ' ').replace(/"/g, '#quot;').replace(/\n/g, '<br/>')}"`;
   const arrow = meta => {
    if (meta.style === 'hidden') return '~~~';
    if (meta.head === 'circle') return '--o';
    if (meta.head === 'cross') return '--x';
    const token = (ARROW_TOKENS[meta.style] || ARROW_TOKENS.solid)[meta.head === 'none' ? 0 : 1];
    return meta.both && meta.head === 'arrow' ? `<${token}` : token;
   };
   const known = new Set(groups.map(g => g.id)), home = row => groups.length && known.has(row.cells[1]) ? row.cells[1] : '';
   const define = (row, pad) => { const [open, close] = SHAPE_WRAP[row.meta.shape] || SHAPE_WRAP.rect; return `${pad}${row.meta.id}${open}${label(row.cells[0])}${close}`; };
   const body = (parent, pad) => [
    ...nodes.rows.filter(row => home(row) === parent).map(row => define(row, pad)),
    ...groups.filter(g => (known.has(g.parent) ? g.parent : '') === parent).flatMap(g => [
     `${pad}subgraph ${g.id.startsWith('__g') ? label(g.title) : `${g.id}[${label(g.title)}]`}`,
     g.dir && `${pad}    direction ${g.dir}`,
     ...body(g.id, `${pad}    `),
     `${pad}end`,
    ]),
   ];
   return joinLines([
    `flowchart ${valueOf(m, 'dir')}`,
    ...body('', '    '),
    ...links.rows.filter(row => ids.has(row.cells[0]) && ids.has(row.cells[1])).map(row => {
     const text = words(row.cells[2]).replace(/\|/g, '/');
     return `    ${row.cells[0]} ${arrow(row.meta || {})}${text ? `|${text}|` : ''} ${row.cells[1]}`;
    }),
   ]);
  },
 },
 state: {
  read(source) {
   const g = parseState(clean(source));
   // States held inside others have no place in the table: such a diagram is edited as code.
   if (!g || g.groups.length) return null;
   const id = node => node === '__start' || node === '__end' ? '[*]' : node;
   return {
    fields: [field('dir', 'edit.direction', g.dir === 'LR' ? 'LR' : 'TD', 'select', DIRECTIONS())],
    tables: [
     {
      key: 'nodes', title: 'edit.states', add: 'edit.addState',
      cols: [{ kind: 'text', label: 'edit.text', wide: true }],
      rows: g.nodes.filter(n => !n.id.startsWith('__')).map(n => ({ cells: [n.label], meta: { id: n.id } })),
      blank: t => ({ cells: [''], meta: { id: freshId(t.rows, 's') } }),
     },
     {
      key: 'links', title: 'edit.links', min: 0, add: 'edit.addLink',
      cols: [{ kind: 'node', pseudo: 'start', label: 'edit.from', width: '38%' }, { kind: 'node', pseudo: 'end', label: 'edit.to', width: '38%' }, { kind: 'text', label: 'edit.caption', width: '24%' }],
      rows: g.edges.map(e => ({ cells: [id(e.from), id(e.to), e.label] })),
      blank: (t, m) => { const ids = m.tables[0].rows.map(row => row.meta.id); return { cells: [ids[ids.length - 1] ?? '[*]', '[*]', ''] }; },
     },
    ],
   };
  },
  write(m) {
   const [nodes, links] = m.tables, ids = new Set(['[*]', ...nodes.rows.map(row => row.meta.id)]);
   return joinLines([
    'stateDiagram-v2',
    valueOf(m, 'dir') === 'LR' && '    direction LR',
    ...nodes.rows.map(row => `    ${row.meta.id} : ${words(row.cells[0]) || row.meta.id}`),
    ...links.rows.filter(row => ids.has(row.cells[0]) && ids.has(row.cells[1])).map(row => `    ${row.cells[0]} --> ${row.cells[1]}${words(row.cells[2]) ? ` : ${words(row.cells[2])}` : ''}`),
   ]);
  },
 },
 sequence: {
  read(source) {
   const d = parseSequence(clean(source));
   if (!d || d.events.some(e => e.type !== 'message')) return null;
   return {
    fields: [field('title', 'edit.title', d.title), field('auto', 'edit.numbers', d.numbered, 'check')],
    tables: [
     {
      key: 'nodes', title: 'edit.people', add: 'edit.addPerson',
      cols: [{ kind: 'text', label: 'edit.label', wide: true }],
      rows: d.actors.map(a => ({ cells: [a.label], meta: { id: a.id } })),
      blank: t => ({ cells: [''], meta: { id: freshId(t.rows, 'p') } }),
     },
     {
      key: 'links', title: 'edit.messages', min: 0, add: 'edit.addMessage',
      cols: [{ kind: 'node', label: 'edit.from' }, { kind: 'node', label: 'edit.to' }, { kind: 'text', label: 'edit.text', wide: true }, { kind: 'check', label: 'edit.reply' }],
      rows: d.events.map(e => ({ cells: [e.from.id, e.to.id, e.text, e.dashed], meta: { head: e.head } })),
      blank: (t, m) => { const ids = m.tables[0].rows.map(row => row.meta.id); return { cells: [ids[0], ids[1] ?? ids[0], '', false], meta: { head: '>>' } }; },
     },
    ],
   };
  },
  write(m) {
   const [people, messages] = m.tables, ids = new Set(people.rows.map(row => row.meta.id));
   return joinLines([
    'sequenceDiagram',
    valueOf(m, 'title') && `    title ${words(valueOf(m, 'title'))}`,
    valueOf(m, 'auto') && '    autonumber',
    ...people.rows.map(row => `    participant ${row.meta.id} as ${words(row.cells[0]) || row.meta.id}`),
    ...messages.rows.filter(row => ids.has(row.cells[0]) && ids.has(row.cells[1])).map(row => `    ${row.cells[0]}${row.cells[3] ? '--' : '-'}${row.meta?.head || '>>'}${row.cells[1]}: ${words(row.cells[2])}`),
   ]);
  },
 },
 mindmap: {
  read(source) {
   const root = parseMindmap(clean(source));
   if (!root) return null;
   const out = [];
   const walk = (node, depth) => { out.push(`${'  '.repeat(depth)}${words(node.label)}`); node.children.forEach(child => walk(child, depth + 1)); };
   walk(root, 0);
   return { fields: [], tables: [], outline: out.join('\n') };
  },
  write(m) {
   const rows = m.outline.split('\n').filter(line => line.trim());
   if (!rows.length) return 'mindmap\n  root((–))';
   const depth = line => line.match(/^\s*/)[0].replace(/\t/g, '  ').length;
   const base = depth(rows[0]);
   let k = 0;
   return ['mindmap', ...rows.map((line, i) => {
    const text = line.trim();
    if (!i) return `  root((${text.replace(/[()]/g, ' ').trim() || '–'}))`;
    const body = /[()[\]{}]/.test(text) ? `n${++k}["${text.replace(/"/g, "'")}"]` : text;
    return `${' '.repeat(4 + Math.max(0, depth(line) - base))}${body}`;
   })].join('\n');
  },
 },
 wireframe: {
  read(source) {
   const page = parseWireframe(clean(source));
   if (!page) return null;
   const itemText = item => (item.desc ? `${item.title}: ${item.desc}` : item.title).replace(/;/g, ',');
   return {
    fields: [
     field('title', 'edit.page', page.title),
     field('device', 'edit.device', page.mobile ? 'mobile' : 'desktop', 'select', [['desktop', I18n.t('edit.desktop')], ['mobile', I18n.t('edit.mobile')]]),
    ],
    tables: [{
     title: 'edit.sections', add: 'edit.addSection', focus: 1,
     cols: [
      { kind: 'select', label: 'edit.sectionKind', width: '15%', options: WF_TYPES.map(type => [type, I18n.t(`wf.${type}`)]) },
      { kind: 'text', label: 'edit.heading', width: '22%' },
      { kind: 'text', label: 'edit.subtitle', width: '20%' },
      { kind: 'text', label: 'edit.items', width: '25%' },
      { kind: 'text', label: 'edit.buttons', width: '12%' },
      { kind: 'check', label: 'edit.picture', width: '6%' },
     ],
     rows: page.sections.map(s => ({
      cells: [s.type, s.heading, s.text.join(' '), s.items.map(itemText).join('; '), s.buttons.map(b => b.replace(/,/g, ' ')).join(', '), !!s.media],
      meta: { media: s.media, badge: s.badge },
     })),
     blank: () => ({ cells: ['features', '', '', '', '', false], meta: {} }),
    }],
   };
  },
  write(m) {
   const flat = text => words(text).replace(/\s+\|\s+/g, ' / ');
   const keyword = /^([a-z][a-z0-9-]*)(\s|$)/;
   const out = [`wireframe${valueOf(m, 'device') === 'mobile' ? ' mobile' : ''}`];
   if (flat(valueOf(m, 'title'))) out.push(`    title ${flat(valueOf(m, 'title'))}`);
   for (const row of m.tables[0].rows) {
    const [type, heading, sub, list, labels, picture] = row.cells, meta = row.meta || {};
    out.push(`    ${WF_TYPES.includes(type) ? type : 'section'}${flat(heading) ? ` ${flat(heading)}` : ''}`);
    if (meta.badge) out.push(`        badge ${flat(meta.badge)}`);
    if (flat(sub)) out.push(`        text ${flat(sub)}`);
    for (const item of String(list ?? '').split(';').map(flat).filter(Boolean)) {
     const guarded = keyword.test(item) || (WF_LISTS.has(type) && item.includes(',') && !/:\s/.test(item));
     out.push(`        ${guarded ? 'item ' : ''}${item}`);
    }
    for (const label of splitList(String(labels ?? '')).map(flat).filter(Boolean)) out.push(`        button ${label}`);
    if (picture) out.push(`        ${meta.media || 'image'}`);
   }
   return out.join('\n');
  },
 },
};

function outlineKey(event, area) {
 const { value, selectionStart: start, selectionEnd: end } = area;
 const from = value.lastIndexOf('\n', start - 1) + 1;
 if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.isComposing) {
  event.preventDefault();
  area.setRangeText(`\n${value.slice(from, start).match(/^\s*/)[0]}`, start, end, 'end');
  area.dispatchEvent(new Event('input'));
  return;
 }
 if (event.key !== 'Tab') return;
 event.preventDefault();
 const stop = value.indexOf('\n', end), to = stop < 0 ? value.length : stop;
 const lines = value.slice(from, to).split('\n');
 const next = lines.map(line => event.shiftKey ? line.replace(/^ {1,2}/, '') : `  ${line}`);
 area.setRangeText(next.join('\n'), from, to, start === end ? 'preserve' : 'select');
 if (start === end) {
  const caret = Math.max(from, start + next[0].length - lines[0].length);
  area.setSelectionRange(caret, caret);
 }
 area.dispatchEvent(new Event('input'));
}

function editorFor(result) {
 if (!result) return null;
 if (result.kind === 'flow') return EDITORS[result.dialect] || null;
 return EDITORS[result.kind] || null;
}
/* View: one live diagram inside a message */


D.renameNode = renameNode;
D.editorFor = editorFor;
D.edit.editorFor = editorFor;
D.edit.outlineKey = outlineKey;
})();

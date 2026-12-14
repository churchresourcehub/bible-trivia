(() => {
'use strict';
const D = window.BT_DATA || { questions: [], groups: [], words: [], sequences: [] };
const B = window.BT_BOOKS;
const SEC = B.sections;
const M = document.getElementById('main');
const TABS_EL = document.getElementById('tabs');

/* ---------- helpers ---------- */
function h(tag, attrs, ...kids) {
  const e = document.createElementNS(/^(svg|path|circle|text|g)$/.test(tag) ? 'http://www.w3.org/2000/svg' : 'http://www.w3.org/1999/xhtml', tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.setAttribute('class', v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) {
    if (kid == null || kid === false) continue;
    e.append(kid.nodeType ? kid : document.createTextNode(kid));
  }
  return e;
}
const shuffle = (a, r = Math.random) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const rand = (a) => a[Math.floor(Math.random() * a.length)];
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const pct = (c, n) => (n ? Math.round((100 * c) / n) : 0);
const pad = (n) => String(n).padStart(2, '0');
const dateKey = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const dayNum = (d = new Date()) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5);
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hash(s) { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return x >>> 0; }

/* ---------- state ---------- */
const KEY = 'berean-v1';
const LEVELS = [
  { name: 'Open table', d: [1, 2], hint: 'The well-known stories. Good for sharing with anyone.' },
  { name: 'Reader', d: [2, 3], hint: 'What a steady Bible reader knows, with some reach.' },
  { name: 'Pastor', d: [2, 3, 4], hint: 'No giveaways. Seminary-level recall and the details behind it.' },
  { name: 'Scholar', d: [3, 4], hint: 'Only the hard half: minor figures, exact numbers, which chapter.' },
];
const blank = () => ({ v: 1, level: 2, recall: false, xp: 0, n: 0, c: 0, streak: 0, lastDay: null, q: {}, days: {}, best: {}, daily: {}, flags: {} });
let S = blank();
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* fresh start */ }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* storage unavailable */ } };

/* ---------- question pool ---------- */
const bookIdx = {};
B.books.forEach((b, i) => (bookIdx[b.name] = i));
function numD(n) {
  const s = new Set(); const span = Math.max(3, Math.round(n * 0.25)); let guard = 0;
  while (s.size < 3 && guard++ < 300) { const v = n + Math.floor(Math.random() * (2 * span + 1)) - span; if (v >= 1 && v !== n) s.add(v); }
  return [...s].map(String);
}
function canonQs() {
  const out = []; const bs = B.books;
  const big = new Set(['Genesis', 'Psalms', 'Isaiah', 'Matthew', 'John', 'Acts', 'Revelation']);
  bs.forEach((b, i) => {
    const near = (skip) => { const p = []; for (let j = Math.max(0, i - 5); j <= Math.min(65, i + 5); j++) if (!skip.includes(j)) p.push(bs[j].name); return shuffle(p).slice(0, 3); };
    const diff = b.sec === 0 || b.sec === 5 ? 1 : b.sec === 4 || b.sec === 7 ? 3 : 2;
    const base = { ref: 'Canon order', book: b.name, cat: 'structure', gen: 1 };
    if (i < 65) out.push({ ...base, id: 'bk-next-' + i, q: `Which book comes immediately after ${b.name}?`, a: bs[i + 1].name, d: near([i, i + 1]), diff });
    if (i > 0) out.push({ ...base, id: 'bk-prev-' + i, q: `Which book comes immediately before ${b.name}?`, a: bs[i - 1].name, d: near([i, i - 1]), diff });
    out.push({ ...base, id: 'bk-ch-' + i, q: `How many chapters does ${b.name} have?`, a: String(b.ch), d: numD(b.ch), ref: b.name, diff: big.has(b.name) ? 3 : 4 });
  });
  return out;
}
const ALL = D.questions.concat(canonQs()).filter((q) => q.book in bookIdx);
const byId = {};
ALL.forEach((q) => { q.sec = B.books[bookIdx[q.book]].sec; byId[q.id] = q; });
const elig = (q) => LEVELS[S.level].d.includes(q.diff);

function pick(n, f = {}) {
  const c = ALL.filter((q) =>
    (!f.books || (f.books.has(q.book) && !(f.books.size === 1 && q.a === q.book))) && (!f.secs || f.secs.has(q.sec)) &&
    (f.diffs ? f.diffs.includes(q.diff) : elig(q)) && !(f.exclude && f.exclude.has(q.id)) && !(f.noGen && q.gen));
  const w = c.map((q) => { const r = S.q[q.id]; let x = !r ? 3 : r.l ? 1 / (r.box || 1) : 4; if (q.gen) x *= 0.3; return x; });
  const out = [];
  let total = w.reduce((a, b) => a + b, 0);
  while (out.length < n && total > 1e-9) {
    let roll = Math.random() * total, i = 0;
    while (i < w.length - 1 && (roll -= w[i]) > 0) i++;
    if (w[i] <= 0) { i = w.findIndex((x) => x > 0); if (i < 0) break; }
    out.push(c[i]); total -= w[i]; w[i] = 0;
  }
  return out;
}

const GAPS = [0, 1, 3, 7, 16, 35, 90];
function record(q, correct) {
  const r = S.q[q.id] || (S.q[q.id] = { s: 0, c: 0, box: 0 });
  const first = r.s === 0;
  r.s++; r.l = correct ? 1 : 0;
  if (correct) { r.c++; r.box = first ? 3 : Math.min(6, (r.box || 0) + 1); S.c++; S.xp += 5 * q.diff; } else r.box = 1;
  r.due = dayNum() + GAPS[r.box];
  S.n++;
  const t = dateKey();
  if (S.lastDay !== t) {
    const y = new Date(); y.setDate(y.getDate() - 1);
    S.streak = S.lastDay === dateKey(y) ? S.streak + 1 : 1;
    S.lastDay = t;
  }
  S.days[t] = (S.days[t] || 0) + 1;
  save();
}
const dueList = () => { const t = dayNum(); return Object.keys(S.q).filter((id) => byId[id] && S.q[id].box >= 1 && S.q[id].due <= t); };

/* ---------- navigation ---------- */
let navTok = 0, keyFn = null, timers = [];
const setKeys = (fn) => (keyFn = fn);
const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
  if (keyFn && keyFn(e) !== false) e.preventDefault();
});
const add = (...k) => M.append(...k.flat(Infinity).filter((x) => x != null && x !== false));
const TABS = { home: 'Play', road: 'The Road', review: 'Review', progress: 'Progress' };
const VIEWS = {};
function go(name, arg) {
  navTok++; setKeys(null); timers.forEach(clearTimeout); timers = [];
  document.body.classList.toggle('playing', !(name in TABS));
  TABS_EL.replaceChildren(...Object.keys(TABS).map((k) => {
    const due = k === 'review' ? dueList().length : 0;
    return h('button', { class: k === name ? 'on' : '', onclick: () => go(k) }, TABS[k], due ? h('span', { class: 'badge' }, due > 99 ? '99+' : due) : null);
  }));
  M.replaceChildren();
  VIEWS[name](arg);
  window.scrollTo(0, 0);
}
function stage(title, onClose) {
  const status = h('div', { class: 'status' });
  const host = h('div');
  host.replaceChildren = (...k) => Element.prototype.replaceChildren.apply(host, k.flat(Infinity).filter((x) => x != null && x !== false));
  const prog = h('div', { class: 'prog', style: 'display:none' }, h('i'));
  M.replaceChildren(h('div', { class: 'top' }, h('button', { class: 'x', 'aria-label': 'Close', onclick: () => (onClose ? onClose() : go('home')) }, '✕'), h('h2', {}, title), status), prog, host);
  return { host, status, setProg(f) { prog.style.display = ''; prog.firstChild.style.width = Math.round(f * 100) + '%'; } };
}
function summary(host, o) {
  setKeys(null);
  host.replaceChildren(h('div', { class: 'card sum' },
    h('h2', {}, o.title), h('div', { class: 'big' }, o.big),
    (o.lines || []).map((l) => h('p', {}, l)),
    o.marks ? h('div', { class: 'marks' }, o.marks.map((m) => h('i', { class: m == null ? 'na' : m ? 'ok' : '' }))) : null,
    h('div', { class: 'row' }, o.actions.map(([label, fn], i) => h('button', { class: 'btn' + (i === 0 ? ' primary' : ''), onclick: fn }, label)))));
}
function best(key, val, lower) {
  const old = S.best[key];
  const isNew = old == null || (lower ? val < old : val > old);
  if (isNew) { S.best[key] = val; save(); }
  return isNew && old != null;
}
const bump = (key) => { S.best[key] = (S.best[key] || 0) + 1; save(); };
const chip = (sec) => h('span', { class: 'chip', style: '--c:' + SEC[sec].color }, SEC[sec].name);

/* ---------- the question card ---------- */
function askQ(host, q, o = {}) {
  return new Promise((resolve) => {
    const recall = S.recall && !o.forceMC;
    const tok = navTok;
    let done = false, tId = null;
    const fb = h('div', { class: 'fb' });
    const flag = () => h('button', { class: 'link', onclick: (e) => { if (S.flags[q.id]) delete S.flags[q.id]; else S.flags[q.id] = 1; save(); e.target.textContent = S.flags[q.id] ? 'Flagged for review' : 'Flag this question'; } }, S.flags[q.id] ? 'Flagged for review' : 'Flag this question');
    const detail = () => [h('div', { class: 'ref' }, q.ref), q.note ? h('p', { class: 'note' }, q.note) : null].filter(Boolean);
    const end = (correct, timeout) => { if (!o.noRecord) record(q, correct); return { correct, timeout: !!timeout }; };
    let body, bar = null;

    if (recall) {
      const show = () => {
        if (done) return; done = true; clearTimeout(tId);
        const grade = (ok) => { setKeys(null); resolve(end(ok)); };
        body.replaceWith(h('div', {}, h('div', { class: 'bigans' }, q.a), detail(),
          h('div', { class: 'grade' },
            h('button', { class: 'btn yes', onclick: () => grade(true) }, 'Had it'),
            h('button', { class: 'btn nope', onclick: () => grade(false) }, 'Missed it')),
          h('div', { class: 'fbrow' }, flag(), h('span', { class: 'hint' }, 'Keys: 1 had it, 2 missed'))));
        setKeys((e) => { if (e.key === '1' || e.key === 'y' || e.key === 'Enter') grade(true); else if (e.key === '2' || e.key === 'n') grade(false); else return false; });
      };
      body = h('button', { class: 'reveal', onclick: show }, 'Say it to yourself, then show the answer');
      setKeys((e) => { if (e.key === ' ' || e.key === 'Enter') show(); else return false; });
      if (o.timer) tId = later(() => { if (tok === navTok) show(); }, o.timer * 1000);
    } else {
      const opts = shuffle([q.a, ...shuffle(q.d).slice(0, (o.choices || 4) - 1)]);
      const btns = opts.map((t, i) => h('button', { class: 'opt', onclick: () => choose(i) }, h('kbd', {}, i + 1), h('span', {}, t)));
      const choose = (i, timeout) => {
        if (done) return; done = true; clearTimeout(tId);
        if (bar) bar.firstChild.style.transitionDuration = '0s';
        const correct = i != null && opts[i] === q.a;
        btns.forEach((b, j) => { b.disabled = true; if (opts[j] === q.a) b.classList.add('right'); else if (j === i) b.classList.add('wrong'); else b.classList.add('dim'); });
        const res = end(correct, timeout);
        const next = () => { setKeys(null); resolve(res); };
        fb.append(h('div', { class: 'verdict ' + (correct ? 'ok' : 'no') }, correct ? 'Correct' : timeout ? 'Out of time' : 'Not quite'), ...detail(),
          h('div', { class: 'fbrow' }, flag(), h('button', { class: 'btn primary', onclick: next }, o.nextLabel || 'Continue')));
        setKeys((e) => { if (e.key === 'Enter' || e.key === ' ') next(); else return false; });
      };
      body = h('div', { class: 'opts' }, btns);
      setKeys((e) => { const i = +e.key - 1; if (i >= 0 && i < btns.length) choose(i); else return false; });
      if (o.timer) {
        bar = h('div', { class: 'tbar' }, h('i'));
        bar.firstChild.style.transitionDuration = o.timer + 's';
        later(() => (bar.firstChild.style.width = '0%'), 40);
        tId = later(() => { if (tok === navTok) choose(null, true); }, o.timer * 1000);
      }
    }
    host.replaceChildren(h('div', { class: 'qcard' },
      h('div', { class: 'qmeta' }, chip(q.sec), h('span', { class: 'pips', title: 'Difficulty ' + q.diff + ' of 4' }, [1, 2, 3, 4].map((i) => h('i', { class: i <= q.diff ? 'on' : '' }))), o.tag ? h('span', { class: 'tag' }, o.tag) : null),
      bar, h('h2', { class: 'qtext' }, q.q), body, fb));
  });
}

/* ---------- home ---------- */
const MODES = [
  ['free', 'Free play', 'Endless mixed questions. Pick the sections, stop when you like.', 5],
  ['board', 'The Board', 'Five columns, rising stakes, a hidden double and a final wager.', 1],
  ['gauntlet', 'Gauntlet', 'Twelve questions on a clock, each harder. One miss ends the run.', 7],
  ['circuit', 'Circuit', 'Spin through the eight sections of the canon and earn each seal.', 3],
  ['fourfold', 'Fourfold', 'Sixteen names, four hidden groups. Four mistakes allowed.', 6],
  ['namesake', 'Namesake', 'Work out the person, place or thing from letters and clues.', 2],
  ['inorder', 'In Order', 'Put events, people and books back in sequence.', 4],
];
VIEWS.home = () => {
  const t = dateKey(); const d = S.daily[t];
  const seg = (items, cur, set) => h('div', { class: 'seg' }, items.map((label, i) => h('button', { class: i === cur ? 'on' : '', onclick: () => { set(i); save(); go('home'); } }, label)));
  add(
    h('div', { class: 'brand' }, h('h1', {}, 'Berean'),
      h('div', { class: 'tally' }, h('b', {}, S.streak && (S.lastDay === t || dayNum() - 1 === dayNum(new Date(S.lastDay + 'T12:00'))) ? S.streak : 0), ' day streak', h('br'), h('b', {}, S.days[t] || 0), ' answered today')),
    h('p', { class: 'sub' }, 'They examined the scriptures every day. Play as long as you like.'),
    h('div', { class: 'card daily' },
      h('div', {}, h('h2', {}, 'Daily Seven'), h('p', {}, d ? `Today: ${d.r.filter(Boolean).length} of 7. A new set tomorrow.` : 'Seven questions, easier to harder. The same set all day.')),
      h('button', { class: 'btn primary', onclick: () => go('daily') }, d ? 'View' : 'Play')),
    h('div', { style: 'margin-top:16px' },
      h('div', { class: 'setline' }, h('label', {}, 'Difficulty'), seg(LEVELS.map((l) => l.name), S.level, (i) => (S.level = i))),
      h('div', { class: 'setline' }, h('label', {}, 'Answers'), seg(['Choices', 'From memory'], S.recall ? 1 : 0, (i) => (S.recall = !!i))),
      h('p', { class: 'hint' }, LEVELS[S.level].hint + (S.recall ? ' From memory: no options shown; you recall the answer, reveal it, and mark yourself.' : ''))),
    h('h3', { class: 'sect' }, 'Games'),
    h('div', { class: 'modes' }, MODES.map(([id, name, desc, sec]) => h('button', { class: 'mode', style: '--c:' + SEC[sec].color, onclick: () => go(id) }, h('b', {}, name), h('span', {}, desc), modeNote(id) ? h('em', {}, modeNote(id)) : null))),
    h('p', { class: 'hint', style: 'margin-top:22px' }, `${D.questions.length} written questions across all 66 books, plus canon-order drills, ${D.groups.length} group sets, ${D.words.length} words and ${D.sequences.length} sequences.`));
};
function modeNote(id) {
  const b = S.best;
  if (id === 'board' && b.board != null) return 'Best ' + b.board;
  if (id === 'gauntlet' && b.gauntlet != null) return 'Best run ' + b.gauntlet + ' of 12';
  if (id === 'circuit' && b.circuit != null) return 'Fewest turns ' + b.circuit;
  if (id === 'fourfold' && b.ffPlayed) return `Solved ${b.ffWon || 0} of ${b.ffPlayed}`;
  if (id === 'namesake' && b.nsPlayed) return `Solved ${b.nsWon || 0} of ${b.nsPlayed}`;
  if (id === 'inorder' && b.ioPlayed) return `Perfect ${b.ioWon || 0} of ${b.ioPlayed}`;
  return '';
}

/* ---------- free play ---------- */
VIEWS.free = (f) => {
  if (f) return runFree(f);
  const on = new Set(SEC.map((_, i) => i));
  const st = stage('Free play');
  const draw = () => st.host.replaceChildren(h('div', { class: 'card' },
    h('p', { style: 'margin:0' }, 'Which parts of the canon?'),
    h('div', { class: 'chips' }, SEC.map((s, i) => h('button', { class: on.has(i) ? 'on' : '', style: '--c:' + s.color, onclick: () => { on.has(i) ? on.delete(i) : on.add(i); draw(); } }, s.name))),
    h('div', { class: 'row' },
      h('button', { class: 'btn primary', disabled: !on.size, onclick: () => runFree({ secs: new Set(on), title: on.size === 8 ? 'Free play' : on.size === 1 ? SEC[[...on][0]].name : 'Free play' }) }, 'Start'),
      h('button', { class: 'btn', onclick: () => { on.size === 8 ? on.clear() : SEC.forEach((_, i) => on.add(i)); draw(); } }, on.size === 8 ? 'Clear all' : 'Select all'))));
  draw();
};
async function runFree(f) {
  let n = 0, c = 0, run = 0, top = 0;
  const seen = new Set();
  const finish = () => (n ? summary(st.host, { title: f.title || 'Free play', big: `${c} / ${n}`, lines: [`${pct(c, n)}% correct. Longest run ${top}.`], actions: [['Keep going', () => runFree(f)], ['Home', () => go(f.back || 'home')]] }) : go(f.back || 'home'));
  const st = stage(f.title || 'Free play', finish);
  const tok = ++navTok;
  for (;;) {
    let [q] = pick(1, { ...f, exclude: seen });
    if (!q) { seen.clear(); [q] = pick(1, f); }
    if (!q) [q] = pick(1, { ...f, diffs: [1, 2, 3, 4] });
    if (!q) { st.host.replaceChildren(h('p', {}, 'No questions here yet.')); return; }
    seen.add(q.id);
    st.status.replaceChildren(h('b', {}, c), ' of ' + n, run > 1 ? ` · run ${run}` : '');
    const r = await askQ(st.host, q);
    if (tok !== navTok) return;
    n++; if (r.correct) { c++; run++; top = Math.max(top, run); } else run = 0;
  }
}

/* ---------- fixed-length rounds (road lessons, review, daily) ---------- */
async function runSet(title, qs, o = {}) {
  const st = stage(title, () => go(o.back || 'home'));
  const tok = ++navTok;
  const marks = [];
  for (let i = 0; i < qs.length; i++) {
    st.setProg(i / qs.length);
    st.status.textContent = `${i + 1} of ${qs.length}`;
    const r = await askQ(st.host, qs[i], { nextLabel: i === qs.length - 1 ? 'Finish' : 'Continue', noRecord: o.noRecord });
    if (tok !== navTok) return;
    marks.push(r.correct);
  }
  st.setProg(1); st.status.textContent = '';
  const c = marks.filter(Boolean).length;
  const extra = o.done ? o.done(marks, c) : {};
  summary(st.host, { title, big: `${c} / ${qs.length}`, marks, lines: extra.lines || [], actions: extra.actions || [['Home', () => go('home')]] });
}

/* ---------- the road ---------- */
const unitQs = (u) => ALL.filter((q) => !q.gen && u.books.includes(q.book));
const mastery = (qs) => qs.filter((q) => S.q[q.id] && S.q[q.id].l).length;
function ring(f, color) {
  const r = 18, c = 2 * Math.PI * r;
  return h('svg', { class: 'ring', viewBox: '0 0 44 44' },
    h('circle', { cx: 22, cy: 22, r, fill: 'none', stroke: 'var(--soft)', 'stroke-width': 5 }),
    h('circle', { cx: 22, cy: 22, r, fill: 'none', stroke: color, 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-dasharray': `${c * f} ${c}`, transform: 'rotate(-90 22 22)' }),
    h('text', { x: 22, y: 26, 'text-anchor': 'middle' }, Math.round(f * 100)));
}
VIEWS.road = () => {
  add(h('div', { class: 'brand' }, h('h1', {}, 'The Road')), h('p', { class: 'sub' }, 'Genesis to Revelation, a stop at a time. Every stop is open; the ring shows how much of it you currently hold.'));
  let last = -1;
  B.units.forEach((u, i) => {
    if (u.sec !== last) { last = u.sec; add(h('div', { class: 'sechead' }, chip(u.sec))); }
    const qs = unitQs(u); const m = mastery(qs);
    const seen = qs.filter((q) => S.q[q.id]).length;
    add(h('button', { class: 'unit', onclick: () => go('lesson', i) }, ring(qs.length ? m / qs.length : 0, SEC[u.sec].color),
      h('div', {}, h('b', {}, u.name), h('span', {}, qs.length ? `${m} of ${qs.length} held · ${qs.length - seen} not yet seen` : 'No questions yet'))));
  });
};
VIEWS.lesson = (i) => {
  const u = B.units[i]; const f = { books: new Set(u.books), noGen: true };
  let qs = pick(8, f);
  if (qs.length < 8) qs = qs.concat(pick(8 - qs.length, { ...f, diffs: [1, 2, 3, 4], exclude: new Set(qs.map((q) => q.id)) }));
  if (!qs.length) return go('road');
  qs.sort((a, b) => a.diff - b.diff);
  runSet(u.name, qs, { back: 'road', done: () => { const all = unitQs(u); return { lines: [`You now hold ${mastery(all)} of ${all.length} in ${u.name}.`], actions: [['Another eight', () => go('lesson', i)], i < B.units.length - 1 ? ['Next stop', () => go('lesson', i + 1)] : null, ['The Road', () => go('road')]].filter(Boolean) }; } });
};

/* ---------- review (spaced repetition) ---------- */
VIEWS.review = () => {
  const due = dueList();
  const missed = due.filter((id) => !S.q[id].l).length;
  const startDue = () => { const ids = shuffle(dueList()).sort((a, b) => S.q[a].box - S.q[b].box).slice(0, 10); runSet('Review', ids.map((id) => byId[id]), { back: 'review', done: () => ({ lines: [`${dueList().length} still due.`], actions: [dueList().length ? ['Next ten', startDue] : null, ['Done', () => go('review')]].filter(Boolean) }) }); };
  const weak = Object.keys(S.q).filter((id) => byId[id] && S.q[id].box <= 2);
  add(h('div', { class: 'brand' }, h('h1', {}, 'Review')),
    h('p', { class: 'sub' }, 'Anything you miss comes back the next day, then at widening gaps (3, 7, 16, 35, 90 days) as you keep getting it right. Things you knew first time return after a week.'),
    h('div', { class: 'card' },
      h('div', { class: 'stats4', style: 'grid-template-columns:repeat(3,1fr);margin-bottom:14px' },
        h('div', { class: 'stat' }, h('b', {}, due.length), h('span', {}, 'Due now')),
        h('div', { class: 'stat' }, h('b', {}, missed), h('span', {}, 'Of them missed')),
        h('div', { class: 'stat' }, h('b', {}, Object.keys(S.q).length), h('span', {}, 'In rotation'))),
      h('div', { class: 'row' },
        h('button', { class: 'btn primary', disabled: !due.length, onclick: startDue }, due.length ? 'Review ' + Math.min(10, due.length) : 'Nothing due'),
        h('button', { class: 'btn', disabled: !weak.length, onclick: () => runSet('Shaky ones', shuffle(weak).slice(0, 10).map((id) => byId[id]), { back: 'review', done: () => ({ actions: [['Done', () => go('review')]] }) }) }, 'Drill the shaky ones early')),
      !Object.keys(S.q).length ? h('p', { class: 'hint', style: 'margin-top:12px' }, 'Play anything and the questions you answer will start showing up here.') : null));
};

/* ---------- daily seven ---------- */
VIEWS.daily = () => {
  const t = dateKey();
  const plan = [[1, 1, 2, 2, 2, 2, 2], [2, 2, 2, 3, 3, 3, 3], [2, 2, 3, 3, 3, 4, 4], [3, 3, 3, 3, 4, 4, 4]][S.level];
  const r = rng(hash(t + ':' + S.level));
  const pool = D.questions.slice().sort((a, b) => (a.id < b.id ? -1 : 1));
  const qs = []; const usedSec = new Set();
  for (const d of plan) {
    let c = pool.filter((q) => q.diff === d && !qs.includes(q) && !usedSec.has(q.sec));
    if (!c.length) c = pool.filter((q) => q.diff === d && !qs.includes(q));
    if (!c.length) c = pool.filter((q) => !qs.includes(q));
    if (!c.length) break;
    const q = c[Math.floor(r() * c.length)];
    qs.push(q); usedSec.add(q.sec); if (usedSec.size === 8) usedSec.clear();
  }
  const share = (marks) => `Berean Daily Seven ${t}\n${LEVELS[S.level].name}: ${marks.filter(Boolean).length}/7\n${marks.map((m) => (m ? '\u{1F7E9}' : '\u{1F7E5}')).join('')}`;
  const copy = (marks, btn) => navigator.clipboard && navigator.clipboard.writeText(share(marks)).then(() => (btn.textContent = 'Copied'));
  const actions = (marks) => [['Home', () => go('home')], ['Copy result', (e) => copy(marks, e.target)], ['Free play', () => go('free')]];
  const d = S.daily[t];
  if (d) {
    const st = stage('Daily Seven');
    return summary(st.host, { title: 'Today’s seven', big: `${d.r.filter(Boolean).length} / 7`, marks: d.r, lines: ['A new set arrives tomorrow. Everything else is unlimited.'], actions: actions(d.r) });
  }
  if (qs.length < 7) { stage('Daily Seven').host.append(h('p', {}, 'Not enough questions loaded.')); return; }
  runSet('Daily Seven', qs, { done: (marks) => { S.daily[t] = { r: marks.map((m) => (m ? 1 : 0)), l: S.level }; save(); return { lines: ['A new set arrives tomorrow.'], actions: actions(marks) }; } });
};

/* ---------- the board ---------- */
function wagerUI(host, o) {
  return new Promise((resolve) => {
    const out = h('div', { class: 'big' }, o.def);
    const inp = h('input', { type: 'range', min: o.min, max: o.max, step: 50, value: o.def, oninput: () => (out.textContent = inp.value) });
    host.replaceChildren(h('div', { class: 'card wager' }, h('h2', {}, o.title), h('p', { class: 'hint' }, o.text), out, inp,
      h('div', { class: 'row', style: 'justify-content:center' }, h('button', { class: 'btn primary', onclick: () => resolve(+inp.value) }, 'Lock it in'))));
  });
}
VIEWS.board = async () => {
  const st = stage('The Board');
  const tok = ++navTok;
  const rowD = [[1, 1, 2, 2, 2], [2, 2, 2, 3, 3], [2, 2, 3, 3, 4], [3, 3, 3, 4, 4]][S.level];
  const secs = shuffle(SEC.map((_, i) => i)).slice(0, 5);
  const used = new Set();
  const cells = secs.map((sec) => rowD.map((d, r) => {
    const f = { secs: new Set([sec]), exclude: used, noGen: true };
    const q = pick(1, { ...f, diffs: [d] })[0] || pick(1, f)[0] || pick(1, { ...f, diffs: [1, 2, 3, 4] })[0];
    if (q) used.add(q.id);
    return { q, val: (r + 1) * 100, state: q ? 0 : 3 };
  }));
  const live = cells.flat().filter((c) => c.q);
  if (!live.length) { st.host.append(h('p', {}, 'Not enough questions loaded.')); return; }
  rand(live).dbl = true;
  let score = 0;
  const showScore = () => st.status.replaceChildren('Score ', h('b', {}, score));
  const draw = () => {
    showScore();
    st.host.replaceChildren(h('div', { class: 'board' },
      secs.map((s) => h('div', { class: 'col', style: '--c:' + SEC[s].color }, SEC[s].name)),
      rowD.map((_, r) => secs.map((_, c) => { const cell = cells[c][r]; return h('button', { class: 'cell' + (cell.state === 1 ? ' won' : cell.state === 2 ? ' lost' : ''), disabled: cell.state !== 0, onclick: () => play(cell), 'aria-label': `${SEC[secs[c]].name} for ${cell.val}` }, cell.val); }))),
      h('p', { class: 'hint', style: 'text-align:center;margin-top:12px' }, 'A right answer adds the value, a wrong one takes it away. One square hides a double.'));
  };
  const play = async (cell) => {
    let val = cell.val, tag = String(val);
    if (cell.dbl) {
      val = await wagerUI(st.host, { title: 'Double', text: `${SEC[cell.q.sec].name}. Name your stake.`, min: 50, max: Math.max(score, 500), def: Math.min(Math.max(score, 500), cell.val * 2) });
      if (tok !== navTok) return;
      tag = 'Double: ' + val;
    }
    const r = await askQ(st.host, cell.q, { tag });
    if (tok !== navTok) return;
    score += r.correct ? val : -val; cell.state = r.correct ? 1 : 2;
    if (cells.flat().some((c) => c.state === 0)) return draw();
    showScore();
    const fq = pick(1, { exclude: used, noGen: true, diffs: [Math.max(...LEVELS[S.level].d)] })[0] || pick(1, { exclude: used })[0];
    let stake = 0;
    if (fq && score > 0) {
      stake = await wagerUI(st.host, { title: 'Final question', text: `${SEC[fq.sec].name}. You have ${score}. Stake any of it.`, min: 0, max: score, def: Math.floor(score / 100) * 50 });
      if (tok !== navTok) return;
      const fr = await askQ(st.host, fq, { tag: 'Final: ' + stake, nextLabel: 'Finish' });
      if (tok !== navTok) return;
      score += fr.correct ? stake : -stake;
    }
    showScore();
    const rec = best('board', score);
    const right = cells.flat().filter((c) => c.state === 1).length;
    summary(st.host, { title: 'The Board', big: score, lines: [`${right} of ${live.length} squares.`, rec ? 'A new best.' : `Best ${S.best.board}.`], actions: [['New board', () => go('board')], ['Home', () => go('home')]] });
  };
  draw();
};

/* ---------- gauntlet ---------- */
VIEWS.gauntlet = async () => {
  const st = stage('Gauntlet');
  const tok = ++navTok;
  const ds = LEVELS[S.level].d; const N = 12; const used = new Set();
  let reached = 0;
  for (let i = 0; i < N; i++) {
    const d = ds[Math.floor((i * ds.length) / N)];
    const q = pick(1, { diffs: [d], exclude: used, noGen: true })[0] || pick(1, { exclude: used })[0];
    if (!q) break;
    used.add(q.id);
    st.setProg(i / N); st.status.textContent = `${i + 1} of ${N}`;
    const r = await askQ(st.host, q, { forceMC: true, choices: 3, timer: 12, nextLabel: i === N - 1 ? 'Finish' : 'Next' });
    if (tok !== navTok) return;
    if (!r.correct) break;
    reached = i + 1;
  }
  st.setProg(reached / N); st.status.textContent = '';
  const rec = best('gauntlet', reached);
  summary(st.host, { title: reached === N ? 'A clean run' : 'Run over', big: `${reached} / ${N}`, lines: [reached === N ? 'All twelve.' : `Out on question ${reached + 1}.`, rec ? 'A new best.' : `Best run ${S.best.gauntlet}.`], actions: [['Run it again', () => go('gauntlet')], ['Home', () => go('home')]] });
};

/* ---------- circuit ---------- */
VIEWS.circuit = () => {
  const st = stage('Circuit');
  const tok = ++navTok;
  const prog = SEC.map(() => 0);
  let turns = 0, spins = 0, busy = false;
  const used = new Set();
  const pt = (deg, r) => { const a = (deg * Math.PI) / 180; return [100 + r * Math.sin(a), 100 - r * Math.cos(a)]; };
  const wheel = h('svg', { viewBox: '0 0 200 200' }, SEC.map((s, i) => {
    const [x1, y1] = pt(i * 45, 96), [x2, y2] = pt(i * 45 + 45, 96), [tx, ty] = pt(i * 45 + 22.5, 62);
    return h('g', {}, h('path', { d: `M100 100L${x1} ${y1}A96 96 0 0 1 ${x2} ${y2}Z`, fill: s.color, stroke: 'var(--bg)', 'stroke-width': 2 }),
      h('text', { x: tx, y: ty, fill: '#fff', 'font-size': 9.5, 'font-weight': 700, 'font-family': 'sans-serif', 'text-anchor': 'middle', 'dominant-baseline': 'middle', transform: `rotate(${i * 45 + 22.5} ${tx} ${ty})` }, s.short));
  }), h('circle', { cx: 100, cy: 100, r: 14, fill: 'var(--bg)' }));
  const seals = h('div', { class: 'seals' });
  const msg = h('div', { class: 'msg' });
  const spinBtn = h('button', { class: 'btn primary', onclick: () => spin() }, 'Spin');
  const table = h('div', {}, h('div', { class: 'wheelwrap' }, h('div', { class: 'pin' }), wheel), msg, h('div', { class: 'row', style: 'justify-content:center' }, spinBtn));
  const qhost = h('div');
  st.host.append(seals, table, qhost);
  const drawSeals = (pickable) => {
    seals.replaceChildren(...SEC.map((s, i) => h('button', { class: 'seal' + (prog[i] === 2 ? ' full' : prog[i] === 1 ? ' half' : '') + (pickable && prog[i] < 2 ? ' pick' : ''), style: '--c:' + s.color, disabled: !(pickable && prog[i] < 2), onclick: () => ask(i) }, s.short)));
    st.status.replaceChildren('Turn ', h('b', {}, turns + 1), ` · ${prog.filter((p) => p === 2).length} of 8`);
  };
  const ask = async (sec) => {
    drawSeals(false);
    const f = { secs: new Set([sec]), exclude: used };
    const q = pick(1, f)[0] || pick(1, { secs: f.secs })[0] || pick(1, { secs: f.secs, diffs: [1, 2, 3, 4] })[0];
    if (!q) { prog[sec] = 2; busy = false; return drawSeals(false); }
    used.add(q.id);
    table.style.display = 'none';
    const r = await askQ(qhost, q, { tag: prog[sec] ? 'For the seal' : 'First of two' });
    if (tok !== navTok) return;
    turns++; if (r.correct) prog[sec]++;
    qhost.replaceChildren(); table.style.display = '';
    busy = false; spinBtn.disabled = false;
    if (prog.every((p) => p === 2)) {
      const rec = best('circuit', turns, true);
      return summary(st.host, { title: 'All eight seals', big: turns + ' turns', lines: ['Sixteen is a perfect circuit.', rec ? 'A new best.' : `Fewest so far ${S.best.circuit}.`], actions: [['Go round again', () => go('circuit')], ['Home', () => go('home')]] });
    }
    msg.textContent = r.correct ? (prog[sec] === 2 ? SEC[sec].name + ' sealed.' : 'Halfway on ' + SEC[sec].name + '.') : 'No progress. Spin again.';
    drawSeals(false);
  };
  const spin = () => {
    if (busy) return; busy = true; spinBtn.disabled = true; msg.textContent = '';
    const i = Math.floor(Math.random() * 8);
    spins++;
    wheel.style.transform = `rotate(${spins * 1080 - (i * 45 + 22.5)}deg)`;
    later(() => {
      if (tok !== navTok) return;
      if (prog[i] === 2) { msg.textContent = SEC[i].name + ' is already sealed. Choose any open section above.'; drawSeals(true); } else ask(i);
    }, matchMedia('(prefers-reduced-motion:reduce)').matches ? 300 : 1900);
  };
  setKeys((e) => { if ((e.key === ' ' || e.key === 'Enter') && !busy) spin(); else return false; });
  drawSeals(false);
  msg.textContent = 'Two right answers in a section earn its seal.';
  // After each question the question card owns the keys; hand them back to the wheel when it is done.
  new MutationObserver(() => { if (!qhost.firstChild && tok === navTok) setKeys((e) => { if ((e.key === ' ' || e.key === 'Enter') && !busy) spin(); else return false; }); }).observe(qhost, { childList: true });
};

/* ---------- fourfold ---------- */
function makeGroups() {
  const ds = LEVELS[S.level].d;
  let pool = D.groups.filter((g) => ds.includes(g.diff));
  if (pool.length < 12) pool = D.groups;
  for (let t = 0; t < 400; t++) {
    const gs = shuffle(pool).slice(0, 4);
    if (gs.length < 4) return null;
    const sets = gs.map((g) => new Set(g.items.map(norm)));
    let ok = true;
    for (let i = 0; i < 4 && ok; i++) for (let j = i + 1; j < 4 && ok; j++) for (const x of sets[i]) for (const y of sets[j]) if (x === y || x.startsWith(y + ' ') || y.startsWith(x + ' ')) ok = false;
    if (ok) return gs.map((g, i) => ({ title: g.title, items: shuffle(g.items).slice(0, 4), color: SEC[[5, 3, 1, 6][i]].color }));
  }
  return null;
}
VIEWS.fourfold = () => {
  const st = stage('Fourfold');
  const gs = makeGroups();
  if (!gs) { st.host.append(h('p', {}, 'No group sets loaded.')); return; }
  let tiles = shuffle(gs.flatMap((g, gi) => g.items.map((t) => ({ t, gi }))));
  const sel = new Set(); const solved = []; let lives = 4, over = false, note = 'Find four groups of four.';
  const tried = new Set();
  const draw = (shake) => {
    st.status.replaceChildren('Mistakes left', h('span', { class: 'lives' }, [0, 1, 2, 3].map((i) => h('i', { class: i < lives ? '' : 'gone' }))));
    st.host.replaceChildren(
      solved.map((gi) => h('div', { class: 'solved', style: '--c:' + gs[gi].color }, h('b', {}, gs[gi].title), h('span', {}, gs[gi].items.join(', ')))),
      h('div', { class: 'grid4' }, tiles.map((x) => h('button', { class: 'tile' + (sel.has(x) ? ' sel' : '') + (shake && sel.has(x) ? ' shake' : ''), onclick: () => { if (over) return; if (sel.has(x)) sel.delete(x); else if (sel.size < 4) sel.add(x); note = ''; draw(); } }, x.t))),
      h('div', { class: 'msg' }, note),
      over ? h('div', { class: 'row', style: 'justify-content:center' }, h('button', { class: 'btn primary', onclick: () => go('fourfold') }, 'New puzzle'), h('button', { class: 'btn', onclick: () => go('home') }, 'Home'))
        : h('div', { class: 'row', style: 'justify-content:center' },
          h('button', { class: 'btn', onclick: () => { tiles = shuffle(tiles); draw(); } }, 'Shuffle'),
          h('button', { class: 'btn', disabled: !sel.size, onclick: () => { sel.clear(); draw(); } }, 'Clear'),
          h('button', { class: 'btn primary', disabled: sel.size !== 4, onclick: submit }, 'Submit')));
  };
  const finish = (won) => { over = true; bump('ffPlayed'); if (won) { bump('ffWon'); S.xp += 40; save(); } };
  const submit = () => {
    const picks = [...sel]; const counts = [0, 0, 0, 0];
    picks.forEach((x) => counts[x.gi]++);
    const key = picks.map((x) => x.t).sort().join('|');
    const gi = counts.indexOf(4);
    if (gi >= 0) {
      solved.push(gi); tiles = tiles.filter((x) => x.gi !== gi); sel.clear();
      note = tiles.length ? 'Yes.' : `Solved with ${4 - lives} mistake${lives === 3 ? '' : 's'}.`;
      if (!tiles.length) finish(true);
      return draw();
    }
    if (tried.has(key)) { note = 'Already tried that set.'; return draw(true); }
    tried.add(key); lives--;
    note = Math.max(...counts) === 3 ? 'One away.' : 'Not a group.';
    if (!lives) { [0, 1, 2, 3].forEach((g) => { if (!solved.includes(g)) solved.push(g); }); tiles = []; sel.clear(); note = 'Out of mistakes. Here is how they sort.'; finish(false); return draw(); }
    draw(true);
  };
  draw();
};

/* ---------- namesake ---------- */
VIEWS.namesake = () => {
  const st = stage('Namesake');
  if (!D.words.length) { st.host.append(h('p', {}, 'No words loaded.')); return; }
  const seenW = (S.best.nsSeen = S.best.nsSeen || []);
  let pool = D.words.filter((w) => !seenW.includes(w.w));
  if (!pool.length) { seenW.length = 0; pool = D.words; }
  const W = rand(pool); const word = W.w; const L = word.length; const MAX = 6;
  const guesses = []; let cur = '', over = false, won = false, note = '';
  const score = (g) => {
    const res = Array(L).fill('b'); const left = {};
    for (let i = 0; i < L; i++) if (g[i] === word[i]) res[i] = 'g'; else left[word[i]] = (left[word[i]] || 0) + 1;
    for (let i = 0; i < L; i++) if (res[i] !== 'g' && left[g[i]]) { res[i] = 'y'; left[g[i]]--; }
    return res;
  };
  const keyState = () => { const k = {}; guesses.forEach((g) => score(g).forEach((r, i) => { const c = g[i]; if (r === 'g' || (r === 'y' && k[c] !== 'g') || (r === 'b' && !k[c])) k[c] = r; })); return k; };
  const press = (k) => {
    if (over) return;
    if (k === 'ENTER') {
      if (cur.length !== L) { note = `${L} letters.`; return draw(); }
      guesses.push(cur); note = '';
      if (cur === word) { over = won = true; } else if (guesses.length === MAX) over = true;
      cur = '';
      if (over) { seenW.push(word); bump('nsPlayed'); if (won) { bump('nsWon'); S.xp += 10 * (MAX + 1 - guesses.length); } save(); }
    } else if (k === 'DEL') cur = cur.slice(0, -1);
    else if (cur.length < L) cur += k;
    draw();
  };
  const draw = () => {
    const ks = keyState();
    const open = (i) => over || i === 0 || guesses.length >= i * 2;
    st.status.textContent = `${L} letters · ${guesses.length} of ${MAX}`;
    st.host.replaceChildren(
      h('ul', { class: 'clues' }, W.clues.map((c, i) => h('li', { class: open(i) ? '' : 'lock' }, open(i) ? c : `Another clue after guess ${i * 2}`))),
      h('div', { class: 'wrows' }, Array.from({ length: MAX }, (_, r) => {
        const g = guesses[r]; const res = g ? score(g) : null; const text = g || (r === guesses.length && !over ? cur : '');
        return h('div', { class: 'wrow' }, Array.from({ length: L }, (_, i) => h('i', { class: res ? res[i] : text[i] ? 'cur' : '' }, text[i] || '')));
      })),
      h('div', { class: 'msg' }, over ? (won ? `Yes: ${word}.` : `It was ${word}.`) + (W.ref ? ' ' + W.ref : '') : note),
      over ? h('div', { class: 'row', style: 'justify-content:center' }, h('button', { class: 'btn primary', onclick: () => go('namesake') }, 'Next word'), h('button', { class: 'btn', onclick: () => go('home') }, 'Home'))
        : h('div', { class: 'kb' }, ['QWERTYUIOP', 'ASDFGHJKL', '>ZXCVBNM<'].map((row) => h('div', {}, [...row].map((c) => c === '>' ? h('button', { class: 'wide', onclick: () => press('ENTER') }, 'ENTER') : c === '<' ? h('button', { class: 'wide', onclick: () => press('DEL') }, 'DEL') : h('button', { class: ks[c] || '', onclick: () => press(c) }, c))))));
  };
  setKeys((e) => {
    if (over) { if (e.key === 'Enter') go('namesake'); else return false; return; }
    if (e.key === 'Enter') press('ENTER'); else if (e.key === 'Backspace') press('DEL'); else if (/^[a-zA-Z]$/.test(e.key)) press(e.key.toUpperCase()); else return false;
  });
  draw();
};

/* ---------- in order ---------- */
VIEWS.inorder = () => {
  const st = stage('In Order');
  const ds = LEVELS[S.level].d;
  let pool = D.sequences.filter((s) => ds.includes(s.diff));
  if (pool.length < 6) pool = D.sequences;
  let seq;
  if (!pool.length || Math.random() < 0.2) {
    const sec = rand([1, 3, 4, 6, 7]);
    seq = { title: 'Canon order: ' + SEC[sec].name, prompt: 'As they stand in the Bible', items: B.books.filter((b) => b.sec === sec).map((b) => b.name), ref: '' };
  } else seq = rand(pool);
  const k = Math.min(6, seq.items.length);
  const sol = shuffle(seq.items.map((_, i) => i)).slice(0, k).sort((a, b) => a - b).map((i) => seq.items[i]);
  let bank = shuffle(sol);
  for (let t = 0; t < 5 && bank.every((x, i) => x === sol[i]); t++) bank = shuffle(sol);
  const placed = []; let checked = false;
  const draw = () => {
    const right = checked ? placed.filter((x, i) => x === sol[i]).length : 0;
    st.status.textContent = checked ? `${right} of ${k} in place` : '';
    st.host.replaceChildren(
      h('div', { class: 'card' }, h('h2', { style: 'font-size:21px' }, seq.title), h('p', { class: 'hint' }, seq.prompt + '. Tap them in order; tap a placed one to take it back.')),
      h('div', { class: 'olist' }, Array.from({ length: k }, (_, i) => placed[i]
        ? h('button', { class: 'oitem' + (checked ? (placed[i] === sol[i] ? ' right' : ' wrong') : ''), disabled: checked, onclick: () => { placed.splice(i, 1); draw(); } }, h('span', { class: 'n' }, i + 1), placed[i])
        : h('div', { class: 'oitem slot' }, h('span', { class: 'n' }, i + 1), i === placed.length ? 'Next' : ''))),
      checked ? null : h('div', { class: 'pool' }, bank.filter((x) => !placed.includes(x)).map((x) => h('button', { onclick: () => { placed.push(x); draw(); } }, x))),
      checked && right < k ? h('div', { class: 'card', style: 'margin-bottom:12px' }, h('b', {}, 'Correct order'), h('div', { style: 'margin-top:6px' }, sol.map((x, i) => h('div', {}, `${i + 1}. ${x}`))), seq.ref ? h('div', { class: 'ref' }, seq.ref) : null) : null,
      checked && right === k ? h('div', { class: 'msg' }, 'All in place.' + (seq.ref ? ' ' + seq.ref : '')) : null,
      h('div', { class: 'row', style: 'justify-content:center' }, checked
        ? [h('button', { class: 'btn primary', onclick: () => go('inorder') }, 'Next'), h('button', { class: 'btn', onclick: () => go('home') }, 'Home')]
        : h('button', { class: 'btn primary', disabled: placed.length !== k, onclick: () => { checked = true; bump('ioPlayed'); if (placed.every((x, i) => x === sol[i])) { bump('ioWon'); S.xp += 20; save(); } draw(); } }, 'Check')));
  };
  setKeys((e) => { if (e.key === 'Enter' && checked) go('inorder'); else return false; });
  draw();
};

/* ---------- progress ---------- */
VIEWS.progress = () => {
  const secStat = SEC.map(() => ({ s: 0, c: 0, seen: 0, total: 0 }));
  const bookStat = {};
  B.books.forEach((b) => (bookStat[b.name] = { held: 0, total: 0, s: 0, c: 0 }));
  for (const q of ALL) {
    const r = S.q[q.id]; const ss = secStat[q.sec]; const bs = bookStat[q.book];
    if (!q.gen) { ss.total++; bs.total++; }
    if (r) { ss.s += r.s; ss.c += r.c; bs.s += r.s; bs.c += r.c; if (!q.gen) { ss.seen++; if (r.l) bs.held++; } }
  }
  const weakest = B.books.filter((b) => bookStat[b.name].s >= 5).sort((a, b) => bookStat[a.name].c / bookStat[a.name].s - bookStat[b.name].c / bookStat[b.name].s).slice(0, 5);
  const flags = Object.keys(S.flags).filter((id) => byId[id]);
  const b = S.best;
  const io = h('textarea', { placeholder: 'Paste a backup here, then press Restore', spellcheck: 'false' });
  add(
    h('div', { class: 'brand' }, h('h1', {}, 'Progress')),
    h('div', { class: 'stats4', style: 'margin-top:12px' },
      h('div', { class: 'stat' }, h('b', {}, S.n), h('span', {}, 'Answered')),
      h('div', { class: 'stat' }, h('b', {}, pct(S.c, S.n) + '%'), h('span', {}, 'Correct')),
      h('div', { class: 'stat' }, h('b', {}, Object.keys(S.days).length), h('span', {}, 'Days played')),
      h('div', { class: 'stat' }, h('b', {}, S.xp), h('span', {}, 'Points'))),
    h('h3', { class: 'sect' }, 'By section'),
    h('div', { class: 'card' }, SEC.map((s, i) => { const x = secStat[i]; return h('div', { class: 'bar', style: '--c:' + s.color }, h('span', {}, s.name), h('div', { class: 'track' }, h('i', { style: `width:${pct(x.c, x.s)}%` })), h('span', { class: 'v' }, x.s ? `${pct(x.c, x.s)}% · ${x.seen}/${x.total}` : `0/${x.total} seen`)); }),
      h('p', { class: 'hint' }, 'Bar: share answered correctly. Right: how many of the section’s questions you have met.')),
    weakest.length ? [h('h3', { class: 'sect' }, 'Weakest books so far'), h('div', { class: 'card row' }, weakest.map((bk) => h('button', { class: 'btn small', onclick: () => go('free', { books: new Set([bk.name]), title: bk.name, back: 'progress' }) }, `${bk.name} ${pct(bookStat[bk.name].c, bookStat[bk.name].s)}%`)))] : null,
    h('h3', { class: 'sect' }, 'Every book (tap one to drill it)'),
    h('div', { class: 'bookgrid' }, B.books.map((bk) => { const x = bookStat[bk.name]; return h('button', { class: 'bk', style: `--c:${SEC[bk.sec].color};--w:${pct(x.held, x.total)}%`, onclick: () => go('free', { books: new Set([bk.name]), title: bk.name, back: 'progress' }) }, bk.name, h('small', {}, `${x.held}/${x.total}`)); })),
    h('h3', { class: 'sect' }, 'Records'),
    h('div', { class: 'card' }, [['The Board, best score', b.board], ['Gauntlet, best run', b.gauntlet != null ? b.gauntlet + ' of 12' : null], ['Circuit, fewest turns', b.circuit], ['Fourfold solved', b.ffPlayed ? `${b.ffWon || 0} of ${b.ffPlayed}` : null], ['Namesake solved', b.nsPlayed ? `${b.nsWon || 0} of ${b.nsPlayed}` : null], ['In Order perfect', b.ioPlayed ? `${b.ioWon || 0} of ${b.ioPlayed}` : null], ['Daily Sevens played', Object.keys(S.daily).length || null]]
      .map(([k, v]) => h('div', { class: 'bar', style: 'grid-template-columns:1fr auto' }, h('span', {}, k), h('b', {}, v == null ? '–' : v)))),
    h('h3', { class: 'sect' }, `Flagged questions (${flags.length})`),
    h('div', { class: 'card' }, flags.length ? [flags.map((id) => h('div', { class: 'flag' }, h('b', {}, id + ': '), byId[id].q, ' ', h('i', {}, byId[id].a), ` (${byId[id].ref})`)),
      h('div', { class: 'row', style: 'margin-top:12px' }, h('button', { class: 'btn small', onclick: (e) => navigator.clipboard.writeText(flags.map((id) => `${id}\t${byId[id].q}\t${byId[id].a}\t${byId[id].ref}`).join('\n')).then(() => (e.target.textContent = 'Copied')) }, 'Copy list'), h('button', { class: 'btn small', onclick: () => { S.flags = {}; save(); go('progress'); } }, 'Clear flags'))]
      : h('p', { class: 'hint', style: 'margin:0' }, 'If an answer looks wrong or a question is poorly put, flag it from the question card and it will be listed here to fix.')),
    h('h3', { class: 'sect' }, 'Backup'),
    h('div', { class: 'card' }, h('p', { class: 'hint', style: 'margin:0 0 10px' }, 'Progress lives in this browser only. Copy a backup to move it to another device.'), io,
      h('div', { class: 'row', style: 'margin-top:10px' },
        h('button', { class: 'btn small', onclick: () => { io.value = JSON.stringify(S); io.select(); navigator.clipboard && navigator.clipboard.writeText(io.value); } }, 'Copy backup'),
        h('button', { class: 'btn small', onclick: () => { try { const x = JSON.parse(io.value); if (!x || typeof x.q !== 'object') throw 0; S = Object.assign(blank(), x); save(); go('progress'); } catch (e) { io.value = ''; io.placeholder = 'That did not look like a backup.'; } } }, 'Restore'),
        h('button', { class: 'btn small', onclick: (e) => { if (e.target.dataset.sure) { S = blank(); save(); go('progress'); } else { e.target.dataset.sure = 1; e.target.textContent = 'Press again to erase everything'; } } }, 'Reset progress'))));
};

go('home');
})();

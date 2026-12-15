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
  { name: 'Beginner', d: [1, 2], hint: 'The stories everyone has heard. Good for sharing with anyone.' },
  { name: 'Easy', d: [2, 3], hint: 'What a regular churchgoer and Bible reader knows.' },
  { name: 'Medium', d: [3, 4], hint: 'A steady reader’s knowledge, with some reach.' },
  { name: 'Hard', d: [4, 5], hint: 'No giveaways. Seminary-level recall and the details behind it.' },
  { name: 'Expert', d: [5], hint: 'Only the hardest: minor figures, exact numbers, which chapter.' },
];
const blank = () => ({ v: 1, level: 2, recall: false, xp: 0, n: 0, c: 0, streak: 0, lastDay: null, q: {}, days: {}, best: {}, daily: {}, flags: {} });
let S = blank();
try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* fresh start */ }
if (!LEVELS[S.level]) S.level = 2;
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
    const diff = b.sec === 0 || b.sec === 5 ? 2 : b.sec === 4 || b.sec === 7 ? 4 : 3;
    const base = { ref: 'Canon order', book: b.name, cat: 'structure', gen: 1 };
    if (i < 65) out.push({ ...base, id: 'bk-next-' + i, q: `Which book comes immediately after ${b.name}?`, a: bs[i + 1].name, d: near([i, i + 1]), diff });
    if (i > 0) out.push({ ...base, id: 'bk-prev-' + i, q: `Which book comes immediately before ${b.name}?`, a: bs[i - 1].name, d: near([i, i - 1]), diff });
    out.push({ ...base, id: 'bk-ch-' + i, q: `How many chapters does ${b.name} have?`, a: String(b.ch), d: numD(b.ch), ref: b.name, cv: 1, diff: big.has(b.name) ? 4 : 5 });
  });
  return out;
}
const ALL = D.questions.concat(canonQs()).filter((q) => q.book in bookIdx);
const byId = {};
ALL.forEach((q) => { q.sec = B.books[bookIdx[q.book]].sec; byId[q.id] = q; });
// Chapter-and-verse questions never appear at the Beginner or Easy settings.
const cvOff = (q) => q.cv && S.level < 2;
const elig = (q) => LEVELS[S.level].d.includes(q.diff);

function pick(n, f = {}) {
  const c = ALL.filter((q) =>
    (!f.books || (f.books.has(q.book) && !(f.books.size === 1 && q.a === q.book))) && (!f.secs || f.secs.has(q.sec)) &&
    (f.diffs ? f.diffs.includes(q.diff) : elig(q)) && !cvOff(q) && !(f.exclude && f.exclude.has(q.id)) && !(f.noGen && q.gen));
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
const dueList = () => { const t = dayNum(); return Object.keys(S.q).filter((id) => byId[id] && !cvOff(byId[id]) && S.q[id].box >= 1 && S.q[id].due <= t); };

/* ---------- navigation ---------- */
let navTok = 0, keyFn = null, timers = [], xp0 = 0;
const setKeys = (fn) => (keyFn = fn);
const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
  if (keyFn && keyFn(e) !== false) e.preventDefault();
});
const add = (...k) => M.append(...k.flat(Infinity).filter((x) => x != null && x !== false));

const sq = (xs, size, rx) => xs.flatMap((y) => xs.map((x) => `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="${rx}"/>`)).join('');
const ICON = {
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  road: '<path fill-rule="evenodd" d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/>',
  review: '<path d="M12 5V2l5 4-5 4V7a5 5 0 0 0-4.6 7l-1.8.9A7 7 0 0 1 12 5zm0 14v3l-5-4 5-4v3a5 5 0 0 0 4.6-7l1.8-.9A7 7 0 0 1 12 19z"/>',
  progress: '<path d="M4 20V11h4v9zm6 0V4h4v16zm6 0v-6h4v6z"/>',
  flame: '<path d="M12 2c1 3.5 5 5.5 5 10.5a5 5 0 0 1-10 0c0-1.8.7-3.2 1.7-4.3.3 1.500 1.200 2.300 2.100 2.300C10.500 8 10.500 5 12 2z"/>'.replace(/(\.\d)00/g, '$1'),
  star: '<path d="M12 2l3 6.3 6.9.9-5 4.8 1.3 6.8-6.2-3.3-6.2 3.3 1.3-6.8-5-4.8 6.9-.9z"/>',
  gear: '<rect x="3" y="6" width="18" height="2.400" rx="1.200"/><rect x="3" y="11" width="18" height="2.400" rx="1.200"/><rect x="3" y="16" width="18" height="2.400" rx="1.200"/><circle cx="15.500" cy="7.200" r="3"/><circle cx="8.500" cy="12.200" r="3"/><circle cx="16.500" cy="17.200" r="3"/>'.replace(/(\.\d)00/g, '$1'),
  inf: '<path d="M7 8a4 4 0 1 0 0 8c2.500 0 3.500-2 5-4s2.500-4 5-4a4 4 0 1 1 0 8c-2.500 0-3.500-2-5-4S9.500 8 7 8z" fill="none" stroke="currentColor" stroke-width="2.800"/>'.replace(/(\.\d)00/g, '$1'),
  board: sq([3, 10, 17], 5, 1.2),
  bolt: '<path d="M13 2L4 14h6l-1 8 9-12h-6z"/>',
  wheel: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.600"/><path d="M12 3v18M3 12h18M5.600 5.600l12.800 12.800M18.400 5.600L5.600 18.400" stroke="currentColor" stroke-width="1.800"/><circle cx="12" cy="12" r="2.500"/>'.replace(/(\.\d)00/g, '$1'),
  four: sq([3, 13], 8, 2),
  letters: '<rect x="2" y="5" width="9" height="14" rx="2"/><rect x="13" y="5" width="9" height="14" rx="2" opacity=".55"/>',
  order: '<rect x="4" y="4" width="8" height="4" rx="1.500"/><rect x="4" y="10" width="12" height="4" rx="1.500"/><rect x="4" y="16" width="16" height="4" rx="1.500"/>'.replace(/(\.\d)00/g, '$1'),
  sun: '<circle cx="12" cy="12" r="5"/><path d="M12 1.500v3M12 19.500v3M1.500 12h3M19.500 12h3M4.600 4.600l2.100 2.100M17.300 17.300l2.100 2.100M19.400 4.600l-2.100 2.100M6.700 17.300l-2.100 2.100" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/>'.replace(/(\.\d)00/g, '$1'),
  flag: '<path d="M5 3v18h2v-7h11l-2.500-4L18 6H7V3z"/>'.replace(/(\.\d)00/g, '$1'),
  crown: '<path d="M3 8l4.500 4L12 5l4.500 7L21 8l-2 11H5z"/>'.replace(/(\.\d)00/g, '$1'),
  check: '<path d="M5 12.500l4.500 4.500L19 7.500" fill="none" stroke="currentColor" stroke-width="3.400" stroke-linecap="round" stroke-linejoin="round"/>'.replace(/(\.\d)00/g, '$1'),
  cross: '<path d="M6.500 6.500l11 11M17.500 6.500l-11 11" fill="none" stroke="currentColor" stroke-width="3.400" stroke-linecap="round"/>'.replace(/(\.\d)00/g, '$1'),
};
function icon(name, size = 24) {
  const s = h('svg', { viewBox: '0 0 24 24', width: size, height: size, fill: 'currentColor', 'aria-hidden': 'true' });
  s.innerHTML = ICON[name];
  return s;
}
// The lamp: "Your word is a lamp to my feet."
// The lamp mascot. It gains something at every rank: 0 Seeker (plain), 1 Hearer (bow tie), 2 Reader (glasses),
// 3 Student (cap), 4 Disciple (cross), 5 Scribe (quill), 6 Teacher (mortarboard), 7 Elder (beard),
// 8 Sage (sparkles), 9 Apostle (halo). The flame grows a little each time.
const WEAR = [[], ['bow'], ['glasses'], ['cap', 'glasses'], ['cross'], ['quill', 'glasses', 'cross'], ['board', 'glasses', 'bow'], ['staff', 'beard'], ['staff', 'beard', 'glasses', 'stars'], ['halo', 'staff', 'beard', 'cross', 'stars']];
const star = (x, y, r, d) => `<path class="tw" style="animation-delay:${d}s;transform-origin:${x}px ${y}px" d="M${x} ${y - r}l${r * 0.3} ${r * 0.7} ${r * 0.7} ${r * 0.3}-${r * 0.7} ${r * 0.3}-${r * 0.3} ${r * 0.7}-${r * 0.3}-${r * 0.7}-${r * 0.7}-${r * 0.3} ${r * 0.7}-${r * 0.3}z" fill="#ffe27a"/>`;
const PART = {
  halo: '<circle cx="60" cy="31" r="27" fill="#ffe27a" opacity=".22"/><circle class="tw" style="transform-origin:60px 31px" cx="60" cy="31" r="27" fill="none" stroke="#ffd84a" stroke-width="3.5"/>',
  staff: '<path d="M7 117V50q0-11 9-11t9 9" fill="none" stroke="#9a6a3a" stroke-width="5" stroke-linecap="round"/>',
  quill: '<path d="M99 74q16-28 9-54-17 15-13 52z" fill="#fff" stroke="#c3cede" stroke-width="1.5" stroke-linejoin="round"/><path d="M99 76l8-52" stroke="#c3cede" stroke-width="1.5" stroke-linecap="round"/>',
  cap: '<path d="M37 70q0-17 23-17t23 17z" fill="#2f80ff"/><rect x="34" y="66" width="52" height="8" rx="4" fill="#1c5fd0"/>',
  board: '<path d="M43 63v9q17 7 34 0v-9z" fill="#2b3d5c"/><path d="M27 60l33-10 33 10-33 10z" fill="#1b2a41"/><path d="M91 61v12" stroke="#ffc21a" stroke-width="2.5" stroke-linecap="round"/><circle cx="91" cy="75" r="3.5" fill="#ffc21a"/>',
  beard: '<path d="M39 93q1 23 21 23t21-23q-5 5-10 3-5 5-11 2-6 3-11-2-5 2-10-3z" fill="#fff"/>',
  cross: '<path d="M41 98q19 15 38 0" fill="none" stroke="#7a4a1e" stroke-width="2" stroke-linecap="round"/><path d="M60 104v10M56 107.500h8" stroke="#7a4a1e" stroke-width="3" stroke-linecap="round"/>'.replace(/(\.\d)00/g, '$1'),
  bow: '<path d="M60 106l-12-7v14zM60 106l12-7v14z" fill="#f2545b"/><circle cx="60" cy="106" r="3.500" fill="#c2303a"/>'.replace(/(\.\d)00/g, '$1'),
  glasses: '<g fill="rgba(255,255,255,.18)" stroke="#1b2a41" stroke-width="2.500"><circle cx="45" cy="83" r="11.500"/><circle cx="75" cy="83" r="11.500"/></g><path d="M56.500 82h7" stroke="#1b2a41" stroke-width="2.500"/>'.replace(/(\.\d)00/g, '$1'),
  stars: star(20, 28, 7, 0) + star(101, 22, 5.5, 0.5) + star(108, 52, 4.5, 1),
};
function mascot(mood, size = 96, rk) {
  if (rk == null) rk = Math.min(RANKS.length - 1, Math.floor((rank().l - 1) / 2));
  const w = WEAR[rk] || [];
  const has = (k) => (w.includes(k) ? PART[k] : '');
  const s = h('svg', { class: 'mascot', viewBox: '0 0 120 120', width: size, height: size, 'aria-hidden': 'true' });
  const ey = mood === 'sad' ? 85 : 83;
  const mouth = mood === 'sad' ? 'M52 97q8-6 16 0' : mood === 'happy' ? 'M50 91q10 11 20 0z' : 'M52 92q8 6 16 0';
  const k = (0.62 + rk * 0.03).toFixed(2);
  s.innerHTML =
    has('halo') + has('staff') + has('quill') +
    `<g transform="translate(60 58) scale(${k}) translate(-60 -52)"><g class="flk">` +
    '<path d="M60 4c9 13 17 19 17 31a17 17 0 0 1-34 0c0-12 8-18 17-31z" fill="#ff9d2e"/>' +
    '<path d="M60 22c4 6 8 9 8 15a8 8 0 0 1-16 0c0-6 4-9 8-15z" fill="#fff1b0"/></g></g>' +
    '<path d="M42 110h36q6 0 6 5t-6 5H42q-6 0-6-5t6-5z" fill="#d9901a"/>' +
    '<path d="M60 56c23 0 36 13 36 31s-14 29-36 29-36-11-36-29 13-31 36-31z" fill="#ffcb52"/>' +
    '<path d="M27 96c5 13 17 20 33 20s28-7 33-20c-8 9-19 13-33 13s-25-4-33-13z" fill="#f2ae33"/>' +
    '<ellipse cx="60" cy="60" rx="15" ry="4.5" fill="#d9901a"/>' +
    '<ellipse cx="38" cy="74" rx="4" ry="8" transform="rotate(28 38 74)" fill="#fff" opacity=".4"/>' +
    '<g transform="translate(0 -11)">' + has('cap') + has('board') + '</g>' + has('beard') +
    '<circle cx="34" cy="93" r="5" fill="#ff7a59" opacity=".5"/><circle cx="86" cy="93" r="5" fill="#ff7a59" opacity=".5"/>' +
    `<g class="eyes" style="transform-origin:60px ${ey}px"><circle cx="45" cy="${ey}" r="8.500" fill="#fff"/><circle cx="75" cy="${ey}" r="8.500" fill="#fff"/>`.replace(/(\.\d)00/g, '$1') +
    `<circle cx="46" cy="${ey + 0.5}" r="4.600" fill="#1b2a41"/><circle cx="76" cy="${ey + 0.5}" r="4.600" fill="#1b2a41"/>`.replace(/(\.\d)00/g, '$1') +
    `<circle cx="47.800" cy="${ey - 1.5}" r="1.700" fill="#fff"/><circle cx="77.800" cy="${ey - 1.5}" r="1.700" fill="#fff"/></g>`.replace(/(\.\d)00/g, '$1') +
    `<path d="${mouth}" fill="${mood === 'happy' ? '#7a2e00' : 'none'}" stroke="#7a2e00" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>` +
    has('glasses') + has('cross') + has('bow') + has('stars');
  return s;
}

/* sound, haptics, celebration */
let actx = null;
function tone(freqs, dur = 0.11, type = 'sine') {
  if (S.sound === false) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    const t0 = actx.currentTime;
    freqs.forEach((f, i) => {
      const o = actx.createOscillator(), g = actx.createGain(), t = t0 + i * dur;
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.13, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 1.5);
      o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + dur * 1.6);
    });
  } catch (e) { /* no audio */ }
}
const sfx = { ok: () => tone([660, 990]), no: () => tone([233, 175], 0.15, 'triangle'), win: () => tone([523, 659, 784, 1047], 0.1), tap: () => tone([520], 0.04) };
const buzz = (ok) => { try { if (navigator.vibrate) navigator.vibrate(ok ? 12 : [25, 40, 25]); } catch (e) { /* unsupported */ } };
function confetti() {
  if (matchMedia('(prefers-reduced-motion:reduce)').matches) return;
  const colors = SEC.map((s) => s.color).concat('#ffc21a');
  const c = h('div', { class: 'confetti' }, Array.from({ length: 44 }, () => h('i', { style: `left:${Math.random() * 100}%;background:${rand(colors)};--dx:${Math.round(Math.random() * 160 - 80)}px;--rot:${Math.round(Math.random() * 900 - 450)}deg;animation-duration:${(1.4 + Math.random() * 1.4).toFixed(2)}s;animation-delay:${(Math.random() * 0.35).toFixed(2)}s` })));
  document.body.append(c);
  setTimeout(() => c.remove(), 3400);
}

const TABS = { home: ['Play', 'home'], road: ['Road', 'road'], review: ['Review', 'review'], progress: ['Progress', 'progress'] };
const VIEWS = {};
const streakNow = () => (S.streak && (S.lastDay === dateKey() || dayNum() - 1 === dayNum(new Date(S.lastDay + 'T12:00'))) ? S.streak : 0);
function hud() {
  const st = streakNow();
  return h('div', { class: 'hud' },
    h('div', { class: 'pill flame' + (st ? '' : ' off'), title: 'Day streak' }, icon('flame', 22), st),
    h('div', { class: 'pill xp', title: 'Points' }, icon('star', 22), S.xp),
    h('div', { class: 'sp' }, 'Canon'),
    h('button', { class: 'gear', 'aria-label': 'Settings', onclick: openSettings }, icon('gear', 22)));
}
let curView = 'home';
function go(name, arg) {
  navTok++; setKeys(null); timers.forEach(clearTimeout); timers = [];
  const tab = name in TABS;
  if (tab) curView = name;
  document.body.classList.toggle('playing', !tab);
  TABS_EL.replaceChildren(...Object.keys(TABS).map((k) => {
    const due = k === 'review' ? dueList().length : 0;
    return h('button', { class: k === name ? 'on' : '', onclick: () => go(k) }, icon(TABS[k][1], 26), TABS[k][0], due ? h('span', { class: 'badge' }, due > 99 ? '99+' : due) : null);
  }));
  M.replaceChildren();
  if (tab) M.append(hud());
  VIEWS[name](arg);
  window.scrollTo(0, 0);
}
function openSettings(first) {
  first = first === true;
  const close = () => { S.setup = true; save(); scrim.remove(); go(curView); };
  const draw = () => panel.replaceChildren(
    first ? h('div', { class: 'welcome' }, mascot('happy', 84), h('div', {}, h('h2', {}, 'Welcome to Canon'), h('p', {}, 'Two quick choices before you play. You can change them any time from the button at the top right.'))) : h('h2', {}, 'Settings'),
    h('h3', {}, 'Difficulty'),
    LEVELS.map((l, i) => h('button', { class: 'choice' + (S.level === i ? ' on' : ''), onclick: () => { S.level = i; save(); draw(); } }, h('span', { class: 'dot' }), h('div', {}, h('b', {}, l.name), h('span', {}, l.hint)))),
    h('h3', {}, 'Answering questions'),
    h('div', {},
      h('button', { class: 'choice' + (S.recall ? '' : ' on'), onclick: () => { S.recall = false; save(); draw(); } }, h('span', { class: 'dot' }), h('div', {}, h('b', {}, 'Multiple Choice'), h('span', {}, 'Pick from four'))),
      h('button', { class: 'choice' + (S.recall ? ' on' : ''), onclick: () => { S.recall = true; save(); draw(); } }, h('span', { class: 'dot' }), h('div', {}, h('b', {}, 'Fill in the Blank'), h('span', {}, 'Type the answer')))),
    h('h3', {}, 'Sound'),
    h('div', { class: 'two' },
      h('button', { class: 'choice' + (S.sound === false ? '' : ' on'), onclick: () => { S.sound = true; save(); draw(); sfx.ok(); } }, h('span', { class: 'dot' }), h('div', {}, h('b', {}, 'On'))),
      h('button', { class: 'choice' + (S.sound === false ? ' on' : ''), onclick: () => { S.sound = false; save(); draw(); } }, h('span', { class: 'dot' }), h('div', {}, h('b', {}, 'Off')))),
    h('button', { class: 'btn primary', onclick: close }, first ? 'Start playing' : 'Done'));
  const panel = h('div', { class: 'panel', onclick: (e) => e.stopPropagation() });
  panel.replaceChildren = (...k) => Element.prototype.replaceChildren.apply(panel, k.flat(Infinity));
  const scrim = h('div', { class: 'scrim', onclick: () => { if (!first) close(); } }, panel);
  draw();
  document.body.append(scrim);
}
function stage(title, onClose) {
  xp0 = S.xp;
  const status = h('div', { class: 'status' });
  const host = h('div');
  host.replaceChildren = (...k) => Element.prototype.replaceChildren.apply(host, k.flat(Infinity).filter((x) => x != null && x !== false));
  const prog = h('div', { class: 'prog', style: 'display:none' }, h('i', { style: 'width:0%' }));
  M.replaceChildren(h('div', { class: 'top' }, h('button', { class: 'x', 'aria-label': 'Close', onclick: () => (onClose ? onClose() : go('home')) }, '✕'), h('h2', {}, title), status), prog, host);
  return { host, status, setProg(f) { prog.style.display = ''; prog.firstChild.style.width = Math.max(4, Math.round(f * 100)) + '%'; } };
}
function summary(host, o) {
  setKeys(null);
  const m = /^(\d+) \/ (\d+)$/.exec(String(o.big));
  const good = o.good != null ? !!o.good : m ? +m[1] / +m[2] >= 0.7 : true;
  const gained = S.xp - xp0;
  if (good) { sfx.win(); confetti(); }
  host.replaceChildren(h('div', { class: 'sum' }, mascot(good ? 'happy' : 'sad', 120),
    h('h2', {}, o.title), h('div', { class: 'big' }, o.big),
    gained > 0 ? h('div', { class: 'xpchip' }, icon('star', 18), `+${gained} points`) : null,
    o.marks ? h('div', { class: 'marks' }, o.marks.map((x) => h('i', { class: x == null ? 'na' : x ? 'ok' : '' }))) : null,
    (o.lines || []).map((l) => h('p', {}, l)),
    h('div', { class: 'sumbtns' }, o.actions.map(([label, fn], i) => h('button', { class: 'btn' + (i === 0 ? ' primary' : ''), onclick: fn }, label)))));
}
function best(key, val, lower) {
  const old = S.best[key];
  const isNew = old == null || (lower ? val < old : val > old);
  if (isNew) { S.best[key] = val; save(); }
  return isNew && old != null;
}
const bump = (key) => { S.best[key] = (S.best[key] || 0) + 1; save(); };
const chip = (sec) => h('span', { class: 'chip', style: '--c:' + SEC[sec].color }, SEC[sec].name);

/* ---------- checking a typed answer ---------- */
const NUMW = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12 };
const STOP = new Set(['the', 'a', 'an', 'of', 'and', 'to', 'in', 'on', 'at', 'his', 'her', 'their', 'chapter', 'verse', 'psalm', 'day', 'years', 'year', 'days', 'times', 'men', 'people', 'called', 'son', 'daughter', 'king']);
function tokens(s) {
  const raw = String(s).toLowerCase().replace(/(\d),(\d)/g, '$1$2').replace(/(\d)(st|nd|rd|th)\b/g, '$1').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  const out = [];
  for (const w of raw) {
    const last = out[out.length - 1];
    if (w in NUMW) {
      const v = NUMW[w];
      if (typeof last === 'number' && last >= 20 && last % 10 === 0 && v < 10 && last < 100) out[out.length - 1] = last + v;
      else if (typeof last === 'number' && last >= 100 && v < 100) out[out.length - 1] = last + v;
      else out.push(v);
    } else if (w === 'hundred' || w === 'thousand') {
      const mul = w === 'hundred' ? 100 : 1000;
      if (typeof last === 'number') out[out.length - 1] = last * mul; else out.push(mul);
    } else if (/^\d+$/.test(w)) out.push(+w);
    else if (!STOP.has(w)) out.push(w);
  }
  return out;
}
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 3) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i), pp = prev;
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], pp[j - 2] + 1); }
    pp = prev; prev = cur;
  }
  return prev[b.length];
}
const close = (a, b) => (typeof a === 'number' || typeof b === 'number' ? a === b : a === b || (Math.min(a.length, b.length) >= 4 && lev(a, b) <= (Math.max(a.length, b.length) >= 10 ? 2 : 1)));
function matches(input, answer) {
  const u = tokens(input), a = tokens(answer);
  if (!u.length || !a.length) return false;
  const nums = a.filter((x) => typeof x === 'number');
  if (nums.length) { const un = u.filter((x) => typeof x === 'number'); if (un.length !== nums.length || !nums.every((n, i) => n === un[i])) return false; if (a.length === nums.length) return true; }
  const js = (t) => t.join('');
  if (close(js(u.map(String)), js(a.map(String)))) return true;
  if (!u.every((x) => a.some((y) => close(x, y)))) return false;
  const hit = a.filter((y) => u.some((x) => close(x, y))).length;
  return hit * 2 >= a.length;
}

/* ---------- the question card ---------- */
const slotBags = {};
function dealSlot(n) {
  let bag = slotBags[n];
  if (!bag || !bag.length) {
    bag = slotBags[n] = shuffle(Array.from({ length: n * 2 }, (_, i) => i % n));
    // Never let a new bag begin with the slot the last one ended on.
    if (bag.length > 1 && bag[bag.length - 1] === slotBags['last' + n]) bag.reverse();
  }
  const slot = bag.pop();
  slotBags['last' + n] = slot;
  return slot;
}
function askQ(host, q, o = {}) {
  return new Promise((resolve) => {
    const typed = S.recall && !o.forceMC;
    const tok = navTok;
    let done = false, tId = null, bar = null, clk = null, body;
    const t0 = performance.now();
    const secsLeft = () => Math.max(0, Math.min(o.timer, Math.ceil(o.timer - (performance.now() - t0) / 1000)));
    const flagBtn = () => h('button', { class: 'flagbtn' + (S.flags[q.id] ? ' on' : ''), 'aria-label': 'Flag this question', title: 'Flag this question', onclick: (e) => { if (S.flags[q.id]) delete S.flags[q.id]; else S.flags[q.id] = 1; save(); e.currentTarget.classList.toggle('on', !!S.flags[q.id]); } }, icon('flag', 20));
    const wrap = h('div', { class: 'qwrap' });
    const sheet = (correct, title, showAns, buttons) => {
      wrap.classList.add('answered');
      wrap.append(h('div', { class: 'sheet ' + (correct ? 'ok' : 'no') }, h('div', { class: 'sheetin' },
        h('div', { class: 'sheethead' }, h('span', { class: 'mark' }, icon(correct ? 'check' : 'cross', 22)), h('b', {}, title), flagBtn()),
        showAns ? h('div', { class: 'sans' }, q.a) : null, h('div', { class: 'sref' }, q.ref), q.note ? h('p', { class: 'snote' }, q.note) : null,
        h('div', { class: 'sbtns' }, buttons))));
    };
    const cheer = () => rand(['Correct!', 'Yes!', 'That’s it!', 'Well remembered!', 'Right!']);
    const settle = (correct, timeout) => { setKeys(null); if (!o.noRecord) record(q, correct); resolve({ correct, timeout: !!timeout }); };
    const react = (correct) => { (correct ? sfx.ok : sfx.no)(); buzz(correct); };
    const nextLabel = o.nextLabel || 'Continue';

    if (typed) {
      const input = h('input', { class: 'fill', type: 'text', placeholder: 'Type your answer', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', 'aria-label': 'Your answer' });
      const check = (skip) => {
        if (done) return; done = true; clearTimeout(tId);
        const val = input.value.trim();
        const correct = !skip && matches(val, q.a);
        input.disabled = true; input.blur(); input.classList.add(correct ? 'right' : 'wrong');
        body.querySelectorAll('button').forEach((b) => (b.disabled = true));
        react(correct);
        sheet(correct, correct ? cheer() : val && !skip ? 'Not quite' : 'Here it is', true, [
          !correct && val && !skip ? h('button', { class: 'btn', onclick: () => settle(true) }, 'I was right') : null,
          h('button', { class: 'btn ' + (correct ? 'good' : 'bad'), onclick: () => settle(correct) }, nextLabel)]);
        setKeys((e) => { if (e.key === 'Enter' || e.key === ' ') settle(correct); else return false; });
      };
      body = h('form', { class: 'fillform', onsubmit: (e) => { e.preventDefault(); if (input.value.trim()) check(false); } }, input,
        h('div', { class: 'sbtns' }, h('button', { class: 'btn', type: 'button', onclick: () => check(true) }, 'Don’t know'), h('button', { class: 'btn primary', type: 'submit' }, 'Check')));
      later(() => { if (tok === navTok && !done) input.focus({ preventScroll: true }); }, 60);
      if (o.timer) tId = later(() => { if (tok === navTok) check(true); }, o.timer * 1000);
    } else {
      // The right answer's slot is dealt from a shuffled bag of positions, so every slot comes up equally
      // often and the answer cannot sit in the same place for a long run.
      const opts = shuffle(q.d).slice(0, (o.choices || 4) - 1);
      opts.splice(dealSlot(opts.length + 1), 0, q.a);
      const btns = opts.map((t, i) => h('button', { class: 'opt', onclick: () => choose(i) }, h('kbd', {}, i + 1), h('span', {}, t)));
      const choose = (i, timeout) => {
        if (done) return; done = true; clearTimeout(tId);
        if (bar) { bar.firstChild.style.transitionDuration = '0s'; bar.firstChild.style.width = getComputedStyle(bar.firstChild).width; }
        const correct = i != null && opts[i] === q.a;
        const pts = o.clock && correct ? (o.base || 100) * (1 + secsLeft()) : 0;
        if (clk) clk.textContent = timeout ? 0 : secsLeft();
        btns.forEach((b, j) => { b.disabled = true; if (opts[j] === q.a) b.classList.add('right'); else if (j === i) b.classList.add('wrong'); else b.classList.add('dim'); });
        react(correct);
        if (!o.noRecord) record(q, correct);
        const res = { correct, timeout: !!timeout, pts };
        if (o.onAnswer) o.onAnswer(res);
        const next = () => { setKeys(null); resolve(res); };
        sheet(correct, correct ? (o.clock ? `+${pts.toLocaleString()} points` : cheer()) : timeout ? 'Out of time' : 'Not quite', !correct, h('button', { class: 'btn ' + (correct ? 'good' : 'bad'), onclick: next }, nextLabel));
        setKeys((e) => { if (e.key === 'Enter' || e.key === ' ') next(); else return false; });
      };
      body = h('div', { class: 'opts' }, btns);
      setKeys((e) => { const i = +e.key - 1; if (i >= 0 && i < btns.length) choose(i); else return false; });
      if (o.timer) {
        bar = h('div', { class: 'tbar' }, h('i'));
        bar.firstChild.style.transitionDuration = o.timer + 's';
        later(() => (bar.firstChild.style.width = '0%'), 40);
        tId = later(() => { if (tok === navTok) choose(null, true); }, o.timer * 1000);
        if (o.clock) {
          clk = h('b', { class: 'clk' }, o.timer);
          const tick = () => { if (done || tok !== navTok) return; clk.textContent = secsLeft(); later(tick, 100); };
          later(tick, 100);
        }
      }
    }
    wrap.append(h('div', { class: 'qcard' },
      h('div', { class: 'qmeta' }, chip(q.sec), h('span', { class: 'pips', title: 'Difficulty ' + q.diff + ' of 5' }, [1, 2, 3, 4, 5].map((i) => h('i', { class: i <= q.diff ? 'on' : '' }))), o.tag ? h('span', { class: 'tag' }, o.tag) : null),
      clk ? h('div', { class: 'clkrow' }, bar, clk) : bar, h('h2', { class: 'qtext' }, q.q), body));
    host.replaceChildren(wrap);
  });
}

/* ---------- home ---------- */
const MODES = [
  ['free', 'Free play', 'Endless mix', 'inf', 5],
  ['board', 'The Board', 'Stakes and wagers', 'board', 1],
  ['gauntlet', 'Gauntlet', 'One miss and out', 'bolt', 0],
  ['circuit', 'Circuit', 'Spin the canon', 'wheel', 3],
  ['fourfold', 'Fourfold', 'Unlimited puzzles', 'four', 6],
  ['namesake', 'Namesake', 'Unlimited words', 'letters', 7],
  ['inorder', 'In Order', 'Sort the sequence', 'order', 4],
  ['review', 'Review', 'Misses come back', 'review', 2],
];
const RANKS = ['Seeker', 'Hearer', 'Reader', 'Student', 'Disciple', 'Scribe', 'Teacher', 'Elder', 'Sage', 'Apostle'];
function rank() {
  const l = Math.floor(Math.sqrt(S.xp / 60)) + 1;
  const a = 60 * (l - 1) ** 2, b = 60 * l * l;
  return { l, title: RANKS[Math.min(RANKS.length - 1, Math.floor((l - 1) / 2))], f: (S.xp - a) / (b - a), left: b - S.xp };
}
const GOAL = 20;
// A new rank every two levels; level l starts at 60 * (l - 1) squared points.
const rankAt = (i) => 60 * (2 * i) ** 2;
VIEWS.ranks = () => {
  const st = stage('Ranks', () => go(curView));
  const lv = rank(); const cur = Math.min(RANKS.length - 1, Math.floor((lv.l - 1) / 2));
  const next = cur < RANKS.length - 1 ? rankAt(cur + 1) : null;
  st.host.replaceChildren(
    h('div', { class: 'card rankhead' }, mascot('happy', 96),
      h('div', {}, h('div', { class: 'lvl' }, 'Level ' + lv.l), h('h2', {}, RANKS[cur]),
        h('p', {}, next ? `${(next - S.xp).toLocaleString()} points to ${RANKS[cur + 1]}, at level ${2 * cur + 3}` : 'The highest rank. Levels keep counting.'))),
    h('p', { class: 'hint', style: 'text-align:center;margin:12px 0 0' }, 'Your lamp picks up something new at every rank, and its flame grows.'),
    h('div', { class: 'ranks' }, RANKS.map((name, i) => {
      const from = rankAt(i); const to = i < RANKS.length - 1 ? rankAt(i + 1) : null;
      const f = i < cur ? 1 : i > cur ? 0 : to ? (S.xp - from) / (to - from) : 1;
      return h('div', { class: 'rk' + (i < cur ? ' done' : i === cur ? ' cur' : '') },
        h('span', { class: 'rm' + (i > cur ? ' ahead' : '') }, mascot(i <= cur ? 'happy' : 'idle', 52, i)),
        h('div', {}, h('b', {}, name), h('small', {}, `Levels ${2 * i + 1}${to ? ' and ' + (2 * i + 2) : ' and up'} · from ${from.toLocaleString()} points`),
          i === cur && to ? h('div', { class: 'meter gold' }, h('i', { style: `width:${Math.max(3, f * 100)}%` })) : null),
        i === cur ? h('span', { class: 'here' }, 'YOU') : i > cur ? h('span', { class: 'need' }, (from - S.xp).toLocaleString() + ' to go') : null);
    })),
    h('p', { class: 'hint', style: 'text-align:center;margin-top:14px' }, 'A right answer earns 5 points for a beginner question, 10 for easy, 15 for medium, 20 for hard and 25 for expert. Games add bonuses.'));
};
VIEWS.home = () => {
  const t = dateKey(); const d = S.daily[t]; const lv = rank(); const n = S.days[t] || 0;
  const tri = triDay(t); const ff = tri.ff; const ns = tri.ns;
  const run = S.dailyRun && S.dailyRun.t === t && S.dailyRun.at > 0;
  let nextU = B.units.findIndex((u) => { const qs = unitQs(u); return qs.length && mastery(qs) / qs.length < 0.8; });
  if (nextU < 0) nextU = 0;
  const three = [
    ['daily', undefined, 'Daily Seven', 'sun', 'seven', !!d, d ? (d.p ? sum(d.p).toLocaleString() + ' pts' : d.r.filter(Boolean).length + ' of 7') : run ? 'Resume' : 'Play'],
    ['fourfold', 'daily', 'Fourfold', 'four', 'four', !!(ff && ff.over), ff && ff.over ? ptsFour(ff).toLocaleString() + ' pts' : ff ? 'Resume' : 'Play'],
    ['namesake', 'daily', 'Namesake', 'letters', 'name', !!(ns && ns.over), ns && ns.over ? ptsName(ns).toLocaleString() + ' pts' : ns ? 'Resume' : 'Play'],
  ];
  const doneN = three.filter((x) => x[5]).length; const office = officeTotal(t);
  add(
    h('div', { class: 'trihead' }, h('h3', {}, 'The Daily Office'), h('span', {}, doneN === 3 ? 'All three done today' : `${dayLabel()} · ${doneN} of 3 done`)),
    h('div', { class: 'tri' }, three.map(([view, arg, name, ic, cls, done, label]) => h('button', { class: 'tcard ' + cls + (done ? ' done' : ''), onclick: () => go(view, arg) },
      done ? h('span', { class: 'tick' }, icon('check', 16)) : null, h('span', { class: 'ti' }, icon(ic, 30)), h('b', {}, name), h('span', { class: 'tgo' }, label)))),
    h('div', { class: 'office' }, h('div', {}, h('small', {}, doneN === 3 ? 'Today’s score' : doneN ? `Today’s score so far` : 'Today’s score'), h('b', {}, office.total.toLocaleString())),
      doneN ? h('button', { class: 'btn', onclick: (e) => sendShare(shareAll(), e.currentTarget) }, 'Share') : h('span', {}, 'The same three for everyone, once a day. Best possible: 23,040.')),
    h('button', { class: 'hero', 'aria-label': 'See all ranks', onclick: () => go('ranks') }, mascot(n >= GOAL ? 'happy' : 'idle', 96),
      h('div', { class: 'herotext' }, h('div', { class: 'lvl' }, 'Level ' + lv.l), h('h1', {}, lv.title),
        h('div', { class: 'meter' }, h('i', { style: `width:${Math.max(3, lv.f * 100)}%` })), h('small', {}, `${lv.left} points to level ${lv.l + 1} · see all ranks`))),
    h('div', { class: 'goal' }, h('b', {}, n >= GOAL ? 'Daily goal met' : 'Daily goal'), h('div', { class: 'meter gold' }, h('i', { style: `width:${Math.min(100, (n / GOAL) * 100)}%` })), h('span', {}, `${n}/${GOAL}`)),
    h('h3', { class: 'sect' }, 'Additional Games'),
    h('button', { class: 'banner road', onclick: () => go('lesson', nextU) }, h('span', { class: 'bi' }, icon('road', 30)),
      h('div', {}, h('b', {}, 'The Road'), h('span', {}, 'Next stop: ' + B.units[nextU].name)), h('span', { class: 'go' }, 'GO')),
    h('div', { class: 'modes' }, MODES.map(([id, name, desc, ic, sec]) => h('button', { class: 'mode', style: '--c:' + SEC[sec].color, onclick: () => go(id) }, h('span', { class: 'mi' }, icon(ic, 30)), h('b', {}, name), h('em', {}, modeNote(id) || desc)))),
    h('button', { class: 'setpill', onclick: openSettings }, icon('gear', 18), `${LEVELS[S.level].name} · ${S.recall ? 'Fill in the Blank' : 'Multiple Choice'}`),
    h('p', { class: 'foot' }, `${D.questions.length} questions · ${D.groups.length} group sets · ${D.words.length} words · ${D.sequences.length} sequences`));
};
function modeNote(id) {
  const b = S.best;
  if (id === 'board' && b.board != null) return 'Best ' + b.board;
  if (id === 'gauntlet' && b.gauntlet != null) return 'Best run ' + b.gauntlet + ' of 12';
  if (id === 'circuit' && b.circuit != null) return 'Fewest turns ' + b.circuit;
  if (id === 'fourfold' && b.ffPlayed) return `Solved ${b.ffWon || 0} of ${b.ffPlayed}`;
  if (id === 'namesake' && b.nsPlayed) return `Solved ${b.nsWon || 0} of ${b.nsPlayed}`;
  if (id === 'inorder' && b.ioPlayed) return `Perfect ${b.ioWon || 0} of ${b.ioPlayed}`;
  if (id === 'review') { const n = dueList().length; if (n) return n + ' due now'; }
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
    if (!q) [q] = pick(1, { ...f, diffs: [1, 2, 3, 4, 5] });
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
function ring(f) {
  const r = 46, c = 2 * Math.PI * r;
  return h('svg', { class: 'ring', viewBox: '0 0 100 100' },
    h('circle', { cx: 50, cy: 50, r, fill: 'none', stroke: 'var(--soft)', 'stroke-width': 7 }),
    f > 0 ? h('circle', { cx: 50, cy: 50, r, fill: 'none', stroke: 'var(--gold)', 'stroke-width': 7, 'stroke-linecap': 'round', 'stroke-dasharray': `${c * f} ${c}`, transform: 'rotate(-90 50 50)' }) : null);
}
VIEWS.road = () => {
  const stats = B.units.map((u) => { const qs = unitQs(u); const m = mastery(qs); return { m, n: qs.length, f: qs.length ? m / qs.length : 0 }; });
  let cur = stats.findIndex((s) => s.n && s.f < 0.8);
  if (cur < 0) cur = 0;
  const map = h('div', { class: 'map' });
  let last = -1;
  B.units.forEach((u, i) => {
    const s = stats[i]; const color = SEC[u.sec].color;
    if (u.sec !== last) {
      last = u.sec;
      const inSec = B.units.map((x, j) => (x.sec === u.sec ? stats[j] : null)).filter(Boolean);
      map.append(h('div', { class: 'mapsec', style: '--c:' + color }, SEC[u.sec].name, h('small', {}, `${inSec.reduce((a, x) => a + x.m, 0)} of ${inSec.reduce((a, x) => a + x.n, 0)} held`)));
    }
    const done = s.f >= 0.8;
    map.append(h('div', { class: 'stop', style: `--c:${color};--x:${Math.round(Math.sin(i * 1.05) * 72)}px` },
      i === cur ? h('div', { class: 'bubble' }, s.m ? 'KEEP GOING' : 'START') : null,
      h('button', { class: 'node' + (done ? ' done' : '') + (i === cur ? ' cur' : ''), 'aria-label': u.name, onclick: () => go('lesson', i) }, ring(s.f), done ? icon('crown', 32) : s.m ? Math.round(s.f * 100) + '%' : icon('star', 30)),
      h('b', {}, u.name), h('small', {}, `${s.m} of ${s.n}`)));
  });
  add(h('div', { class: 'brand' }, h('h1', {}, 'The Road')), h('p', { class: 'sub' }, 'Genesis to Revelation. Every stop is open; the ring fills as you hold more of it.'), map);
  later(() => { const el = map.querySelector('.cur'); if (el && cur > 1) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, 120);
};
VIEWS.lesson = (i) => {
  const u = B.units[i]; const f = { books: new Set(u.books), noGen: true };
  let qs = pick(8, f);
  if (qs.length < 8) qs = qs.concat(pick(8 - qs.length, { ...f, diffs: [1, 2, 3, 4, 5], exclude: new Set(qs.map((q) => q.id)) }));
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

/* ---------- the daily three: shared helpers ---------- */
const triDay = (t) => { S.tri = S.tri || {}; return (S.tri[t] = S.tri[t] || {}); };
const dayLabel = () => new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const sum = (a) => (a || []).reduce((x, y) => x + y, 0);
const SQ = { ok: '\u{1F7E9}', no: '\u{1F7E5}', y: '\u{1F7E8}', b: '⬛', g4: ['\u{1F7E6}', '\u{1F7E9}', '\u{1F7E8}', '\u{1F7EA}'] };
// Fourfold starts at 4,000 and loses 1,000 for each wrong guess. Namesake pays 4,000 for the word in one or two
// guesses, then 3,000, 2,000, 1,000 and 500. An unsolved puzzle scores nothing.
const NS_PTS = [4000, 4000, 3000, 2000, 1000, 500];
const ptsFour = (f) => (f && f.won ? 1000 * f.lives : 0);
const ptsName = (n) => (n && n.won ? NS_PTS[n.g.length - 1] || 0 : 0);
const ptsSeven = (d) => (d && d.p ? sum(d.p) : 0);
const pts = (n) => n.toLocaleString() + ' points';
function officeTotal(t = dateKey()) {
  const tri = triDay(t); const d = S.daily[t];
  const done = [!!d, !!(tri.ff && tri.ff.over), !!(tri.ns && tri.ns.over)];
  return { done, n: done.filter(Boolean).length, total: ptsSeven(d) + (done[1] ? ptsFour(tri.ff) : 0) + (done[2] ? ptsName(tri.ns) : 0) };
}
const shareSeven = (d) => `Canon Daily Seven · ${dayLabel()}\n${d.p ? sum(d.p).toLocaleString() + ' points · ' : ''}${d.r.filter(Boolean).length}/7\n${d.r.map((m) => (m ? SQ.ok : SQ.no)).join('')}`;
const shareFour = (f) => `Canon Fourfold · ${dayLabel()}\n${pts(ptsFour(f))} · ${f.won ? (f.lives === 4 ? 'Solved, no mistakes' : `Solved, ${4 - f.lives} mistake${f.lives === 3 ? '' : 's'}`) : 'Not solved'}\n${f.rows.map((r) => r.map((g) => SQ.g4[g]).join('')).join('\n')}`;
const shareName = (n) => `Canon Namesake · ${dayLabel()}\n${pts(ptsName(n))} · ${n.won ? n.g.length : 'X'}/6\n${n.g.map((g) => nsScore(g, dailyWord().w).map((c) => (c === 'g' ? SQ.ok : c === 'y' ? SQ.y : SQ.b)).join('')).join('\n')}`;
function shareAll() {
  const t = dateKey(); const tri = triDay(t); const out = [];
  if (S.daily[t]) out.push(shareSeven(S.daily[t]));
  if (tri.ff && tri.ff.over) out.push(shareFour(tri.ff));
  if (tri.ns && tri.ns.over) out.push(shareName(tri.ns));
  const o = officeTotal(t);
  if (o.n > 1) out.unshift(`Canon Daily Office · ${dayLabel()}\n${pts(o.total)}${o.n < 3 ? ` (${o.n} of 3 played)` : ''}`);
  return out.join('\n\n');
}
function sendShare(text, btn) {
  const copied = () => { const old = btn.textContent; btn.textContent = 'Copied'; later(() => (btn.textContent = old), 1600); };
  if (navigator.share && matchMedia('(pointer:coarse)').matches) navigator.share({ text }).catch(() => {});
  else if (navigator.clipboard) navigator.clipboard.writeText(text).then(copied, () => {});
}

/* ---------- daily seven ---------- */
const DAILY_SECS = 15;
// A harder question is worth more: its weight is paid for the right answer and again for each second left.
const DAILY_W = { 1: 100, 2: 120, 3: 150, 4: 200, 5: 200 };
const DAILY_NAME = { 1: 'Beginner', 2: 'Easy', 3: 'Medium', 4: 'Hard', 5: 'Expert' };
// To wipe a day's Daily Seven for everyone and deal a fresh seven, add that date here with a number (raise the
// number to reset the same day again). Results saved under an older number are thrown away on the next open.
const DAILY_RESET = { '2026-12-14': 2 };
const dailyVer = (t) => DAILY_RESET[t] || 0;
(() => {
  const t = dateKey(); const v = dailyVer(t); let changed = false;
  if (S.daily[t] && (S.daily[t].v || 0) !== v) { delete S.daily[t]; changed = true; }
  if (S.dailyRun && S.dailyRun.t === t && (S.dailyRun.v || 0) !== v) { delete S.dailyRun; changed = true; }
  if (changed) save();
})();
function dailyQs(t) {
  // The same seven for everyone, whatever their settings: two beginner, two easy, two medium, one hard
  // (question levels 1, 2, 3 and 4 of 5; no expert question).
  const plan = [1, 1, 2, 2, 3, 3, 4];
  const r = rng(hash('daily:' + t + (dailyVer(t) ? ':' + dailyVer(t) : '')));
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
  return qs;
}
VIEWS.daily = () => {
  const t = dateKey();
  const qs = dailyQs(t);
  const st = stage('Daily Seven');
  const result = (d) => {
    const c = d.r.filter(Boolean).length;
    summary(st.host, { title: 'Today’s seven', big: d.p ? sum(d.p).toLocaleString() : `${c} / 7`, good: c >= 5, marks: d.r,
      lines: [d.p ? `${c} of 7 right. ${d.p.map((x) => x.toLocaleString()).join(' · ')}` : null, 'A new seven arrives tomorrow, the same for everyone.'].filter(Boolean),
      actions: [['Share score', (e) => sendShare(shareSeven(d), e.currentTarget)], ['Home', () => go('home')]] });
  };
  if (S.daily[t]) return result(S.daily[t]);
  if (qs.length < 7) { st.host.append(h('p', {}, 'Not enough questions loaded.')); return; }
  let run = S.dailyRun && S.dailyRun.t === t ? S.dailyRun : null;
  const finish = () => { S.daily[t] = { r: run.r, p: run.p, l: S.level, v: dailyVer(t) }; delete S.dailyRun; save(); st.setProg(1); st.status.textContent = ''; result(S.daily[t]); };
  const play = async () => {
    const tok = ++navTok;
    if (!run) run = S.dailyRun = { t, r: [], p: [], at: 0, v: dailyVer(t) };
    // A question that was on screen when the player left counts as a miss.
    while (run.r.length < run.at) { run.r.push(0); run.p.push(0); }
    for (let i = run.r.length; i < 7; i++) {
      run.at = i + 1; save();
      st.setProg(i / 7);
      const tally = () => st.status.replaceChildren(h('b', {}, sum(run.p).toLocaleString()), ' pts');
      tally();
      await askQ(st.host, qs[i], { forceMC: true, timer: DAILY_SECS, clock: true, base: DAILY_W[qs[i].diff], tag: `${DAILY_NAME[qs[i].diff]} · ${DAILY_W[qs[i].diff]}`, nextLabel: i === 6 ? 'Finish' : 'Continue',
        onAnswer: (r) => { run.r.push(r.correct ? 1 : 0); run.p.push(r.pts); save(); tally(); } });
      if (tok !== navTok) return;
    }
    finish();
  };
  const resumed = run && run.at > 0;
  st.host.replaceChildren(h('div', { class: 'sum intro' }, mascot('happy', 110),
    h('h2', {}, resumed ? 'Pick up where you left off' : 'Seven questions, on the clock'),
    h('p', {}, `Each one counts down from ${DAILY_SECS}. A right answer earns the question’s value, and the same again for every second still on the clock.`),
    h('p', {}, 'Two beginner questions worth 100 each, two easy at 120, two medium at 150 and one hard at 200.'),
    h('p', {}, 'Everyone gets the same seven today, always multiple choice. Leaving a question counts as a miss.'),
    resumed ? h('p', {}, `${Math.min(run.at, 7)} of 7 done · ${sum(run.p).toLocaleString()} points so far`) : null,
    h('div', { class: 'sumbtns' }, h('button', { class: 'btn primary', onclick: play }, resumed ? (run.at >= 7 ? 'See result' : 'Resume') : 'Start'), h('button', { class: 'btn', onclick: () => go('home') }, 'Not now'))));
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
  const rowD = [[1, 1, 1, 2, 2], [2, 2, 2, 3, 3], [3, 3, 3, 4, 4], [4, 4, 4, 5, 5], [5, 5, 5, 5, 5]][S.level];
  const secs = shuffle(SEC.map((_, i) => i)).slice(0, 5);
  const used = new Set();
  const cells = secs.map((sec) => rowD.map((d, r) => {
    const f = { secs: new Set([sec]), exclude: used, noGen: true };
    const q = pick(1, { ...f, diffs: [d] })[0] || pick(1, f)[0] || pick(1, { ...f, diffs: [1, 2, 3, 4, 5] })[0];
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
  const spinBtn = h('button', { class: 'btn primary spin', onclick: () => spin() }, 'Spin');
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
    const q = pick(1, f)[0] || pick(1, { secs: f.secs })[0] || pick(1, { secs: f.secs, diffs: [1, 2, 3, 4, 5] })[0];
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
function makeGroups(r) {
  // With a seeded generator (the daily puzzle) the draw ignores the player's settings so everyone gets the same one.
  const sh = (a) => shuffle(a, r || Math.random);
  const ds = LEVELS[S.level].d;
  let pool = r ? D.groups.filter((g) => g.diff <= 4).sort((a, b) => (a.id < b.id ? -1 : 1)) : D.groups.filter((g) => ds.includes(g.diff));
  if (pool.length < 12) pool = D.groups;
  for (let t = 0; t < 400; t++) {
    const gs = sh(pool).slice(0, 4);
    if (gs.length < 4) return null;
    const sets = gs.map((g) => new Set(g.items.map(norm)));
    let ok = true;
    for (let i = 0; i < 4 && ok; i++) for (let j = i + 1; j < 4 && ok; j++) for (const x of sets[i]) for (const y of sets[j]) if (x === y || x.startsWith(y + ' ') || y.startsWith(x + ' ')) ok = false;
    if (ok) return gs.map((g, i) => ({ title: g.title, items: sh(g.items).slice(0, 4), color: SEC[[5, 3, 1, 6][i]].color }));
  }
  return null;
}
VIEWS.fourfold = (mode) => {
  const daily = mode === 'daily';
  const st = stage(daily ? 'Daily Fourfold' : 'Fourfold');
  const r = daily ? rng(hash('fourfold:' + dateKey())) : null;
  const gs = makeGroups(r);
  if (!gs) { st.host.append(h('p', {}, 'No group sets loaded.')); return; }
  const day = daily ? triDay(dateKey()) : null;
  // The daily puzzle keeps its state, so leaving and coming back changes nothing.
  const F = (day && day.ff) || { rows: [], solved: [], lives: 4, tried: [], over: false, won: false };
  let tiles = shuffle(gs.flatMap((g, gi) => g.items.map((t) => ({ t, gi }))), r || Math.random).filter((x) => !F.solved.includes(x.gi));
  const sel = new Set(); let note = F.over ? (F.won ? `Solved for ${pts(ptsFour(F))}. A new one arrives tomorrow.` : 'Here is how they sort. A new one arrives tomorrow.') : daily ? 'Today’s puzzle, the same for everyone.' : 'Find four groups of four.';
  const keep = () => { if (day) { day.ff = F; save(); } };
  const draw = (shake) => {
    st.status.replaceChildren(h('b', {}, (F.over ? ptsFour(F) : 1000 * F.lives).toLocaleString()), ' pts ', h('span', { class: 'lives' }, [0, 1, 2, 3].map((i) => h('i', { class: i < F.lives ? '' : 'gone' }))));
    st.host.replaceChildren(
      F.solved.map((gi) => h('div', { class: 'solved', style: '--c:' + gs[gi].color }, h('b', {}, gs[gi].title), h('span', {}, gs[gi].items.join(', ')))),
      h('div', { class: 'grid4' }, tiles.map((x) => h('button', { class: 'tile' + (sel.has(x) ? ' sel' : '') + (shake && sel.has(x) ? ' shake' : ''), onclick: () => { if (F.over) return; if (sel.has(x)) sel.delete(x); else if (sel.size < 4) sel.add(x); note = ''; draw(); } }, x.t))),
      h('div', { class: 'msg' }, note),
      F.over ? h('div', { class: 'row', style: 'justify-content:center' },
        daily ? h('button', { class: 'btn primary', onclick: (e) => sendShare(shareFour(F), e.currentTarget) }, 'Share result') : null,
        h('button', { class: 'btn' + (daily ? '' : ' primary'), onclick: () => go('fourfold') }, daily ? 'Play more' : 'New puzzle'), h('button', { class: 'btn', onclick: () => go('home') }, 'Home'))
        : h('div', { class: 'row', style: 'justify-content:center' },
          h('button', { class: 'btn', onclick: () => { tiles = shuffle(tiles); draw(); } }, 'Shuffle'),
          h('button', { class: 'btn', disabled: !sel.size, onclick: () => { sel.clear(); draw(); } }, 'Clear'),
          h('button', { class: 'btn primary', disabled: sel.size !== 4, onclick: submit }, 'Submit')));
    fit();
  };
  // Each tile starts at the large size and steps down only as far as its own words need to fit.
  const fit = () => st.host.querySelectorAll('.tile').forEach((el) => {
    let fs = 19;
    el.style.fontSize = fs + 'px';
    while (fs > 11 && (el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight)) { fs -= 0.5; el.style.fontSize = fs + 'px'; }
    if (el.scrollWidth > el.clientWidth) el.style.overflowWrap = 'anywhere';
  });
  const finish = (won) => { F.over = true; F.won = won; bump('ffPlayed'); if (won) { bump('ffWon'); S.xp += 40; save(); sfx.win(); confetti(); } };
  const submit = () => {
    const picks = [...sel]; const counts = [0, 0, 0, 0];
    picks.forEach((x) => counts[x.gi]++);
    const key = picks.map((x) => x.t).sort().join('|');
    const gi = counts.indexOf(4);
    if (gi < 0 && F.tried.includes(key)) { note = 'Already tried that set.'; return draw(true); }
    F.rows.push(picks.map((x) => x.gi));
    if (gi >= 0) {
      F.solved.push(gi); tiles = tiles.filter((x) => x.gi !== gi); sel.clear();
      if (!tiles.length) finish(true);
      note = tiles.length ? 'Yes.' : `Solved with ${4 - F.lives} mistake${F.lives === 3 ? '' : 's'}: ${pts(ptsFour(F))}.`;
      keep(); return draw();
    }
    F.tried.push(key); F.lives--;
    note = Math.max(...counts) === 3 ? 'One away.' : 'Not a group.';
    if (!F.lives) { [0, 1, 2, 3].forEach((g) => { if (!F.solved.includes(g)) F.solved.push(g); }); tiles = []; sel.clear(); note = 'Out of mistakes. Here is how they sort.'; finish(false); keep(); return draw(); }
    keep(); draw(true);
  };
  draw();
};

/* ---------- namesake ---------- */
function nsScore(g, word) {
  const L = word.length; const res = Array(L).fill('b'); const left = {};
  for (let i = 0; i < L; i++) if (g[i] === word[i]) res[i] = 'g'; else left[word[i]] = (left[word[i]] || 0) + 1;
  for (let i = 0; i < L; i++) if (res[i] !== 'g' && left[g[i]]) { res[i] = 'y'; left[g[i]]--; }
  return res;
}
// One word a day, the same for everyone; every word is used once before any comes round again.
function dailyWord() {
  const ws = D.words.slice().sort((a, b) => (a.w < b.w ? -1 : 1));
  const n = dayNum();
  return shuffle(ws, rng(hash('namesake:' + Math.floor(n / ws.length))))[n % ws.length];
}
VIEWS.namesake = (mode) => {
  const daily = mode === 'daily';
  const st = stage(daily ? 'Daily Namesake' : 'Namesake');
  if (!D.words.length) { st.host.append(h('p', {}, 'No words loaded.')); return; }
  const seenW = (S.best.nsSeen = S.best.nsSeen || []);
  let pool = D.words.filter((w) => !seenW.includes(w.w));
  if (!pool.length) { seenW.length = 0; pool = D.words; }
  const W = daily ? dailyWord() : rand(pool); const word = W.w; const L = word.length; const MAX = 6;
  const day = daily ? triDay(dateKey()) : null;
  const N = (day && day.ns) || { g: [], over: false, won: false };
  const guesses = N.g; let cur = '', note = '';
  const score = (g) => nsScore(g, word);
  const keyState = () => { const k = {}; guesses.forEach((g) => score(g).forEach((r, i) => { const c = g[i]; if (r === 'g' || (r === 'y' && k[c] !== 'g') || (r === 'b' && !k[c])) k[c] = r; })); return k; };
  const press = (k) => {
    if (N.over) return;
    if (k === 'ENTER') {
      if (cur.length !== L) { note = `${L} letters.`; return draw(); }
      guesses.push(cur); note = '';
      if (cur === word) { N.over = N.won = true; } else if (guesses.length === MAX) N.over = true;
      cur = '';
      if (N.over) { if (!seenW.includes(word)) seenW.push(word); bump('nsPlayed'); if (N.won) { bump('nsWon'); S.xp += 10 * (MAX + 1 - guesses.length); sfx.win(); confetti(); } }
      if (day) day.ns = N;
      save();
    } else if (k === 'DEL') cur = cur.slice(0, -1);
    else if (cur.length < L) cur += k;
    draw();
  };
  const draw = () => {
    const ks = keyState();
    const open = (i) => N.over || i === 0 || guesses.length >= i * 2;
    st.status.textContent = N.over ? pts(ptsName(N)) : `Guess ${guesses.length + 1} of ${MAX} · worth ${NS_PTS[guesses.length].toLocaleString()}`;
    st.host.replaceChildren(
      h('ul', { class: 'clues' }, W.clues.map((c, i) => h('li', { class: open(i) ? '' : 'lock' }, open(i) ? c : `Another clue after guess ${i * 2}`))),
      h('div', { class: 'wrows', style: '--n:' + L }, Array.from({ length: MAX }, (_, r) => {
        const g = guesses[r]; const res = g ? score(g) : null; const text = g || (r === guesses.length && !N.over ? cur : '');
        return h('div', { class: 'wrow' }, Array.from({ length: L }, (_, i) => h('i', { class: res ? res[i] : text[i] ? 'cur' : '' }, text[i] || '')));
      })),
      h('div', { class: 'msg' }, N.over ? (N.won ? `Yes: ${word}, for ${pts(ptsName(N))}.` : `It was ${word}.`) + (W.ref ? ' ' + W.ref : '') + (daily ? ' A new word arrives tomorrow.' : '') : note || (daily && !guesses.length ? 'Today’s word, the same for everyone.' : '')),
      N.over ? h('div', { class: 'row', style: 'justify-content:center' },
        daily ? h('button', { class: 'btn primary', onclick: (e) => sendShare(shareName(N), e.currentTarget) }, 'Share result') : null,
        h('button', { class: 'btn' + (daily ? '' : ' primary'), onclick: () => go('namesake') }, daily ? 'Play more' : 'Next word'), h('button', { class: 'btn', onclick: () => go('home') }, 'Home'))
        : h('div', { class: 'kb' }, ['QWERTYUIOP', 'ASDFGHJKL', '>ZXCVBNM<'].map((row) => h('div', {}, [...row].map((c) => c === '>' ? h('button', { class: 'wide', onclick: () => press('ENTER') }, 'ENTER') : c === '<' ? h('button', { class: 'wide', onclick: () => press('DEL') }, 'DEL') : h('button', { class: ks[c] || '', onclick: () => press(c) }, c))))));
  };
  setKeys((e) => {
    if (N.over) { if (e.key === 'Enter' && !daily) go('namesake'); else return false; return; }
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
    h('button', { class: 'setpill', style: 'margin:10px 0 0', onclick: () => go('ranks') }, icon('crown', 18), `Level ${rank().l} · ${rank().title} · see all ranks`),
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
if (!S.setup) { if (S.n > 0) { S.setup = true; save(); } else openSettings(true); }
if ('serviceWorker' in navigator && !/^(localhost|127\.)/.test(location.hostname)) navigator.serviceWorker.register('sw.js').catch(() => {});
})();

import { T, load, save } from './common.js';
import { startSource, labelOf, platformOf } from './sources.js';
import { startViewers } from './viewers.js';
import { judge, plainText } from './filter.js';

const win = T.window.getCurrentWindow();
const list = document.getElementById('list');
const http = (url, body = null) => T.core.invoke('http', { url, body });
let s = load();
let stops = [];
let quietUntil = 0; // no alerts for the backlog a source sends right after connecting
let each = {}; // url → { kind, msg }
let counts = {}; // url → viewers
let status = { kind: 'idle', msg: 'ยังไม่ได้เชื่อมต่อ', each };

function apply(n) {
  s = n;
  const css = document.documentElement.style;
  const vars = {
    '--fs': s.fontSize + 'px', '--ns': s.nameSize + 'px', '--r': s.radius + 'px', '--gap': s.spacing + 'px',
    '--av': s.avatarSize + 'px', '--bg': `rgba(10,10,18,${s.bgOpacity / 100})`, '--msg': `rgba(18,18,28,${s.msgOpacity / 100})`,
    '--name': s.nameColor, '--text': s.textColor, '--accent': s.accent, '--font': s.font,
  };
  for (const k in vars) css.setProperty(k, vars[k]);
  const b = document.body.classList;
  b.forEach((c) => c.startsWith('anim-') && b.remove(c));
  b.add('anim-' + s.anim);
  b.toggle('no-av', !s.avatars);
  b.toggle('no-header', !s.showHeader);
  b.toggle('no-plat', !s.showPlatform);
  b.toggle('locked', s.locked);
  win.setIgnoreCursorEvents(s.locked); // click-through when locked
  win.setContentProtected(s.hideFromCapture);
  trim();
}

const RANK = { error: 0, idle: 0, retry: 1, connecting: 2, live: 3 };
function publish() {
  const vals = Object.values(each);
  let kind = 'idle', msg = 'ยังไม่ได้เชื่อมต่อ';
  if (vals.length === 1) ({ kind, msg } = vals[0]);
  else if (vals.length) {
    kind = vals.reduce((a, v) => (RANK[v.kind] > RANK[a] ? v.kind : a), 'error');
    const live = vals.filter((v) => v.kind === 'live').length;
    msg = `เชื่อมต่อ ${live}/${vals.length} ช่อง`;
  }
  status = { kind, msg, each };
  document.getElementById('dot').className = 'dot ' + kind;
  document.getElementById('status').textContent = msg;
  T.event.emit('status', status);
}

function trim() {
  while (list.children.length > s.maxMsgs) list.firstElementChild.remove();
  document.body.classList.toggle('no-msgs', !list.children.length);
}

const el = (tag, cls, text) => Object.assign(document.createElement(tag), cls && { className: cls }, text != null && { textContent: text });
const img = (src, cls, alt = '') => Object.assign(new Image(), { src, className: cls, alt, referrerPolicy: 'no-referrer', draggable: false });
const hue = (str) => [...str].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

let ac;
function chime(kind) {
  ac ??= new AudioContext();
  const t0 = ac.currentTime, vol = (s.soundVol / 100) * 0.35;
  (kind === 'member' ? [659, 988] : [784, 1047, 1319]).forEach((f, i) => {
    const o = ac.createOscillator(), g = ac.createGain(), t = t0 + i * 0.12;
    o.type = 'sine';
    o.frequency.value = f;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    o.connect(g).connect(ac.destination);
    o.start(t);
    o.stop(t + 0.75);
  });
}

function speak(m) {
  const paid = m.type === 'paid' || m.type === 'sticker';
  if (s.tts === 'off' || (s.tts === 'paid' && !paid && m.type !== 'member')) return;
  if (!paid && speechSynthesis.pending) return; // busy chat: skip instead of falling minutes behind
  const text = plainText(m).slice(0, 200).trim();
  const name = m.author.replace(/^@/, '');
  const say = paid ? `${name} ส่ง ${m.amount} ${text}` : s.ttsName ? `${name} บอกว่า ${text}` : text;
  if (!say.trim()) return;
  const u = new SpeechSynthesisUtterance(say);
  const voices = speechSynthesis.getVoices();
  u.voice = voices.find((v) => v.name === s.ttsVoice) || voices.find((v) => v.lang.startsWith('th')) || null;
  u.lang = u.voice?.lang || 'th-TH';
  u.rate = s.ttsRate;
  u.volume = s.soundVol / 100;
  speechSynthesis.speak(u);
}

function notify(m) {
  if (Date.now() < quietUntil) return;
  if (s.sound && (m.type === 'paid' || m.type === 'sticker' || m.type === 'member')) chime(m.type);
  speak(m);
}

function add(m) {
  const verdict = judge(m, s);
  if (verdict === 'hide') return;
  const row = el('div', 'msg ' + m.type + (verdict === 'highlight' ? ' hl' : ''));
  row.dataset.id = m.id;
  if (m.color) row.style.setProperty('--hl', m.color);
  if (m.avatar) row.append(img(m.avatar, 'av'));
  else {
    // platforms without avatars (Twitch) get a coloured initial
    const a = el('div', 'av letter', Array.from(m.author.replace(/^@/, ''))[0]?.toUpperCase() || '?');
    a.style.background = `hsl(${hue(m.author)} 55% 45%)`;
    row.append(a);
  }
  const body = el('div', 'body');
  if (m.amount) body.append(el('span', 'amount', m.amount));
  if (m.platform) body.append(el('i', 'plat ' + m.platform));
  if (typeof m.badges.member === 'string' && m.badges.member) body.append(img(m.badges.member, 'mbadge'));
  if (m.badges.mod) body.append(el('span', 'tag', 'MOD'));
  const role = m.badges.owner ? ' owner' : m.badges.mod ? ' mod' : m.badges.member ? ' member' : '';
  body.append(el('span', 'name' + role, m.author));
  const text = el('span', 'text');
  for (const r of m.runs) text.append(r.img ? img(r.img, 'emoji', r.alt) : r.t); // text nodes only — no HTML injection
  if (m.sticker) text.append(img(m.sticker, 'sticker'));
  body.append(text);
  row.append(body);
  list.append(row);
  trim();
  notify(m);
  if (s.fadeSec > 0) setTimeout(() => { row.classList.add('out'); setTimeout(() => { row.remove(); trim(); }, 400); }, s.fadeSec * 1000);
}

// speed: fast = show at once, balanced = half the poll gap, smooth = spread over the whole gap; delaySec adds a fixed lag
const SPREAD = { fast: 0, balanced: 0.5, smooth: 1 };
function enqueue(items, spread) {
  const gap = (spread * (SPREAD[s.speed] ?? 0.5)) / items.length;
  const base = s.delaySec * 1000;
  items.forEach((m, i) => setTimeout(() => {
    if (m.remove) list.querySelector(`[data-id="${CSS.escape(m.remove)}"]`)?.remove();
    else add(m);
  }, base + i * gap));
}

function showViewers() {
  const sum = {};
  for (const url in counts) sum[platformOf(url)] = (sum[platformOf(url)] || 0) + counts[url];
  document.getElementById('viewers').replaceChildren(...Object.entries(sum).filter(([, n]) => n > 0).map(([p, n]) => {
    const chip = el('span');
    chip.append(el('i', 'plat ' + p), n.toLocaleString('en-US'));
    chip.ariaLabel = `${p} คนดู ${n} คน`;
    return chip;
  }));
}

function connect(urls) {
  for (const stop of stops) stop();
  stops = [];
  each = {};
  counts = {};
  showViewers();
  list.replaceChildren();
  trim();
  quietUntil = Date.now() + 5000;
  for (const url of urls) {
    each[url] = { kind: 'connecting', msg: 'กำลังเชื่อมต่อ...', label: labelOf(url) };
    const onStatus = (kind, msg) => { if (each[url]) { each[url] = { ...each[url], kind, msg }; publish(); } };
    stops.push(startSource(url, http, enqueue, onStatus, () => ({ fast: s.speed === 'fast' })));
    stops.push(startViewers(url, http, (n) => { counts[url] = n; showViewers(); }));
  }
  publish();
}

const DEMO = [
  { author: 'สมชาย ใจดี', platform: 'youtube', runs: [{ t: 'สวัสดีครับ ไลฟ์วันนี้สนุกมาก 🔥' }] },
  { author: 'Mod_Nok', platform: 'twitch', badges: { mod: true }, runs: [{ t: 'ขอให้ทุกคนแชทสุภาพนะคร้าบ' }] },
  { author: 'น้องเมย์', platform: 'youtube', type: 'paid', amount: '฿100.00', color: '#ffca28', runs: [{ t: 'เป็นกำลังใจให้ค่ะ 💖' }] },
  { author: 'GamerX', platform: 'twitch', badges: { member: true }, runs: [{ t: 'gg ez 555' }] },
  { author: 'Streamer', platform: 'youtube', badges: { owner: true }, runs: [{ t: 'ขอบคุณทุกคนที่มาดูนะ!' }] },
  { author: 'ผู้ชมใหม่', platform: 'youtube', type: 'member', runs: [{ t: 'ยินดีต้อนรับสมาชิกใหม่!' }] },
];
function demo() {
  enqueue(DEMO.map((d, i) => ({ type: 'text', badges: {}, id: 'demo' + Date.now() + i, ...d })), 3000);
}

const { listen } = T.event;
listen('settings', (e) => apply(e.payload));
listen('connect', (e) => connect(e.payload));
listen('test', demo);
listen('test-alert', () => {
  speechSynthesis.cancel();
  quietUntil = 0;
  add({ id: 'alert' + Date.now(), type: 'paid', platform: 'youtube', author: 'น้องเมย์', amount: '฿100.00', color: '#ffca28', badges: {}, runs: [{ t: 'ทดสอบเสียงแจ้งเตือนค่ะ' }] });
});
listen('center', () => win.setPosition(new T.dpi.LogicalPosition(20, 80)));
listen('status-request', () => T.event.emit('status', status));
listen('toggle-lock', () => save({ ...s, locked: !s.locked }));

document.getElementById('grip').addEventListener('mousedown', (e) => { e.preventDefault(); win.startResizeDragging('SouthEast'); });

apply(s);
publish();
if (s.sources.length) connect(s.sources);

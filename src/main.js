import { T, DEFAULTS, load, save } from './common.js';
import { platformOf, labelOf } from './sources.js';

const $ = (id) => document.getElementById(id);
const $$ = (sel) => document.querySelectorAll(sel);
const { emit, listen } = T.event;
const win = T.window.getCurrentWindow();
let s = load();
let each = {}; // url → { kind, msg } from the overlay

function showRange(i) {
  i.style.setProperty('--p', ((i.value - i.min) / (i.max - i.min)) * 100 + '%');
  i.nextElementSibling.value = i.value == 0 && i.dataset.zero ? i.dataset.zero : i.value + (i.dataset.u || '');
}

function render() {
  for (const i of $$('input[data-k]')) {
    const v = s[i.dataset.k];
    if (i.type === 'checkbox') i.checked = v;
    else i.value = v;
    if (i.type === 'range') showRange(i);
    if (i.type === 'color') i.nextElementSibling.style.setProperty('--c', v);
  }
  for (const g of $$('.chips[data-k]')) for (const b of g.children) b.classList.toggle('on', b.dataset.v === s[g.dataset.k]);
  renderSources();
  $('lock').classList.toggle('on', s.locked);
  $('lockTitle').textContent = s.locked ? 'ล็อกอยู่' : 'ล็อก';
  $('lockSub').textContent = s.locked ? 'กดเพื่อปลดล็อก' : 'คลิกทะลุได้';
  const p = $('preview').style;
  const vars = {
    '--fs': s.fontSize + 'px', '--ns': s.nameSize + 'px', '--r': s.radius + 'px', '--gap': s.spacing + 'px', '--av': s.avatarSize + 'px',
    '--pbg': `linear-gradient(rgba(10,10,18,${s.bgOpacity / 100}), rgba(10,10,18,${s.bgOpacity / 100}))`,
    '--msg': `rgba(18,18,28,${s.msgOpacity / 100})`, '--name': s.nameColor, '--text': s.textColor, '--font': s.font,
  };
  for (const k in vars) p.setProperty(k, vars[k]);
  $('preview').classList.toggle('no-av', !s.avatars);
  win.setContentProtected(s.hideFromCapture);
}

for (const i of $$('input[data-k]')) {
  i.addEventListener('input', () => {
    s[i.dataset.k] = i.type === 'checkbox' ? i.checked : i.type === 'range' ? +i.value : i.value;
    render();
    save(s);
  });
}
for (const g of $$('.chips[data-k]')) {
  g.addEventListener('click', (e) => {
    const v = e.target.closest('button')?.dataset.v;
    if (v != null) { s[g.dataset.k] = v; render(); save(s); }
  });
}
for (const b of $$('.tabs button')) b.onclick = () => (document.body.dataset.tab = b.dataset.tab);

const PF = {
  youtube: 'M9 7.5v9l7.5-4.5z',
  twitch: 'M5 3h15v9l-4 4h-4l-3 3v-3H5zM11 7v4M15 7v4',
};
const NAME = { youtube: 'YouTube', twitch: 'Twitch' };
const STATE = { live: 'เชื่อมต่อแล้ว', connecting: 'กำลังเชื่อมต่อ...', retry: 'กำลังเชื่อมต่อใหม่...', error: 'ผิดพลาด' };

function renderSources() {
  const box = $('sources');
  box.replaceChildren(...s.sources.map((url) => {
    const pf = platformOf(url) || 'youtube';
    const st = each[url] || { kind: 'idle', msg: 'รอเชื่อมต่อ' };
    const row = document.createElement('div');
    row.className = 'src';
    row.innerHTML = `<div class="pf ${pf}"><svg viewBox="0 0 24 24"><path d="${PF[pf]}" ${pf === 'twitch' ? 'stroke="#9146ff" stroke-width="2"' : ''}/></svg></div>
      <div class="meta"><b></b><small><span class="dot ${st.kind}"></span><span></span></small></div>
      <button class="rm" title="ลบช่องนี้"><svg><use href="#i-x" /></svg></button>`;
    row.querySelector('b').textContent = `${NAME[pf]} · ${labelOf(url)}`;
    row.querySelector('small span:last-child').textContent = st.kind === 'error' || st.kind === 'retry' ? st.msg : STATE[st.kind] || st.msg;
    row.title = url;
    row.querySelector('.rm').onclick = () => { s.sources = s.sources.filter((u) => u !== url); save(s); emit('connect', s.sources); };
    return row;
  }));
}

$('connect').onclick = () => {
  const url = $('url').value.trim();
  if (!url) return;
  if (!platformOf(url)) {
    $('url').animate([{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 250, iterations: 2 });
    return;
  }
  if (!s.sources.includes(url)) s.sources = [...s.sources, url];
  $('url').value = '';
  save(s);
  emit('connect', s.sources);
};
$('url').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('connect').click(); }); // never return false here: it cancels every keystroke
$('disconnect').onclick = () => emit('connect', s.sources);
$('test').onclick = () => emit('test');
$('toggle').onclick = () => T.core.invoke('toggle_overlay');
$('lock').onclick = () => { s.locked = !s.locked; save(s); };
$('center').onclick = () => emit('center');
$('reset').onclick = () => { s = { ...DEFAULTS, sources: s.sources }; save(s); };
$('wmin').onclick = () => win.minimize();
$('wclose').onclick = () => win.close();

listen('settings', (e) => { s = e.payload; render(); });
listen('status', ({ payload: { kind, msg, each: e } }) => {
  each = e || {};
  renderSources();
  $('dot').className = 'dot ' + kind;
  $('status').textContent = msg;
  $('pill').title = msg;
});

render();
if (!s.sources.length) $('url').focus();
emit('status-request');

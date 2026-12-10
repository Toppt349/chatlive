// Twitch chat via anonymous IRC-over-WebSocket (read-only, no login).
const EMOTE = (id) => `https://static-cdn.jtvnw.net/emoticons/v2/${id}/default/dark/2.0`;
const unescape = (v) => v.replace(/\\s/g, ' ').replace(/\\:/g, ';').replace(/\\\\/g, '\\');

export function channelFrom(input) {
  input = input.trim();
  const m = input.match(/twitch\.tv\/(?:popout\/)?([A-Za-z0-9_]{2,25})/i);
  return (m ? m[1] : /^[A-Za-z0-9_]{2,25}$/.test(input) ? input : '').toLowerCase() || null;
}

// "@k=v;k2=v2 :prefix CMD #chan :text" → { tags, cmd, text }
export function parseLine(line) {
  let rest = line, tags = {};
  if (rest[0] === '@') {
    const sp = rest.indexOf(' ');
    for (const kv of rest.slice(1, sp).split(';')) {
      const i = kv.indexOf('=');
      tags[kv.slice(0, i)] = unescape(kv.slice(i + 1));
    }
    rest = rest.slice(sp + 1);
  }
  if (rest[0] === ':') rest = rest.slice(rest.indexOf(' ') + 1);
  const ti = rest.indexOf(' :');
  const head = ti < 0 ? rest : rest.slice(0, ti);
  return { tags, cmd: head.split(' ')[0], text: ti < 0 ? '' : rest.slice(ti + 2) };
}

// emotes tag "25:0-4,6-10/1902:12-16" uses code-point indices
export function runs(text, emotes) {
  const cps = Array.from(text);
  const spans = [];
  for (const part of (emotes || '').split('/').filter(Boolean)) {
    const [id, ranges] = part.split(':');
    for (const r of ranges.split(',')) {
      const [a, b] = r.split('-').map(Number);
      spans.push({ a, b, id });
    }
  }
  spans.sort((x, y) => x.a - y.a);
  const out = [];
  let pos = 0;
  for (const { a, b, id } of spans) {
    if (a > pos) out.push({ t: cps.slice(pos, a).join('') });
    out.push({ img: EMOTE(id), alt: cps.slice(a, b + 1).join('') });
    pos = b + 1;
  }
  if (pos < cps.length) out.push({ t: cps.slice(pos).join('') });
  return out;
}

export function toItem({ tags, cmd, text }) {
  if (cmd === 'CLEARMSG') return { remove: tags['target-msg-id'] };
  if (cmd !== 'PRIVMSG' && cmd !== 'USERNOTICE') return null;
  const b = tags.badges || '';
  const badges = {};
  if (/broadcaster\//.test(b)) badges.owner = true;
  if (/moderator\//.test(b)) badges.mod = true;
  if (/(subscriber|founder)\//.test(b)) badges.member = true;
  const member = cmd === 'USERNOTICE';
  if (member && !text && !tags['system-msg']) return null;
  return {
    id: tags.id,
    platform: 'twitch',
    type: tags.bits ? 'paid' : member ? 'member' : 'text',
    author: tags['display-name'] || tags.login || '',
    badges,
    runs: member && !text ? [{ t: tags['system-msg'] }] : runs(text, tags.emotes),
    amount: tags.bits ? `${tags.bits} bits` : '',
    color: tags.bits ? '#9146ff' : null,
  };
}

// same contract as yt.startChat: returns stop()
export function startTwitch(input, onItems, onStatus) {
  const chan = channelFrom(input);
  let stopped = false, ws = null, retry = 0, watchdog;
  if (!chan) { onStatus('error', 'ลิงก์ Twitch ไม่ถูกต้อง'); return () => {}; }
  const open = () => {
    onStatus(retry ? 'retry' : 'connecting', 'กำลังเชื่อมต่อ...');
    ws = new WebSocket('wss://irc-ws.chat.twitch.tv:443');
    ws.onopen = () => {
      ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
      ws.send('PASS SCHMOOPIIE');
      ws.send('NICK justinfan' + Math.floor(10000 + Math.random() * 80000));
      ws.send('JOIN #' + chan);
    };
    // Twitch pings about every 5 min; silence for longer means the connection is dead
    const alive = (sock) => { clearTimeout(watchdog); watchdog = setTimeout(() => sock.close(), 360000); };
    alive(ws);
    ws.onmessage = (e) => {
      alive(ws);
      const items = [];
      for (const line of e.data.split('\r\n')) {
        if (!line) continue;
        if (line.startsWith('PING')) { ws.send('PONG :tmi.twitch.tv'); continue; }
        const p = parseLine(line);
        if (p.cmd === 'ROOMSTATE') { retry = 0; onStatus('live', 'เชื่อมต่อแล้ว'); }
        const it = toItem(p);
        if (it) items.push(it);
      }
      if (items.length && !stopped) onItems(items, 0);
    };
    ws.onclose = () => {
      if (stopped) return;
      retry++;
      onStatus('retry', 'กำลังเชื่อมต่อใหม่...');
      setTimeout(() => !stopped && open(), Math.min(2000 * retry, 15000));
    };
  };
  open();
  return () => { stopped = true; clearTimeout(watchdog); ws?.close(); };
}

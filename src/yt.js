// YouTube live chat reader (no API key). `http(url, body?)` returns response text.
const BASE = 'https://www.youtube.com/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fix = (u) => (u && u.startsWith('//') ? 'https:' + u : u);
const txt = (r) => (r ? r.simpleText ?? (r.runs || []).map((x) => x.text ?? x.emoji?.emojiId ?? '').join('') : '');
const color = (c) => (c == null ? null : '#' + (c & 0xffffff).toString(16).padStart(6, '0'));
const fatal = (msg) => Object.assign(new Error(msg), { fatal: true });

export function videoId(input) {
  input = input.trim();
  if (/^[\w-]{11}$/.test(input)) return input;
  return input.match(/(?:[?&]v=|youtu\.be\/|\/live\/|\/shorts\/|\/embed\/)([\w-]{11})/)?.[1] || null;
}

export async function resolveId(input, http) {
  const id = videoId(input);
  if (id) return id;
  const path = input.trim().split(/youtube\.com\//)[1];
  if (!path) throw Object.assign(fatal('ลิงก์ไม่ถูกต้อง'), { badLink: true });
  // channel links like youtube.com/@name/live → find the live video id
  const html = await http(BASE + path);
  const m = html.match(/<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/);
  if (!m) throw fatal('ช่องนี้ไม่ได้ไลฟ์อยู่');
  return m[1];
}

function runs(msg) {
  return (msg?.runs || []).map((r) =>
    r.emoji
      ? r.emoji.isCustomEmoji
        ? { img: fix(r.emoji.image.thumbnails.at(-1).url), alt: r.emoji.shortcuts?.[0] || '' }
        : { t: r.emoji.emojiId }
      : { t: r.text }
  );
}

const KINDS = {
  liveChatTextMessageRenderer: 'text',
  liveChatPaidMessageRenderer: 'paid',
  liveChatMembershipItemRenderer: 'member',
  liveChatPaidStickerRenderer: 'sticker',
};

export function parseAction(a) {
  if (a.removeChatItemAction) return { remove: a.removeChatItemAction.targetItemId };
  const item = a.addChatItemAction?.item;
  if (!item) return null;
  const [kind, r] = Object.entries(item)[0];
  const type = KINDS[kind];
  if (!type) return null;
  const badges = {};
  for (const b of r.authorBadges || []) {
    const x = b.liveChatAuthorBadgeRenderer;
    const ic = x.icon?.iconType;
    if (ic === 'OWNER') badges.owner = true;
    else if (ic === 'MODERATOR') badges.mod = true;
    else if (ic === 'VERIFIED') badges.verified = true;
    else if (x.customThumbnail) badges.member = fix(x.customThumbnail.thumbnails.at(-1).url);
  }
  return {
    id: r.id,
    platform: 'youtube',
    type,
    author: txt(r.authorName),
    avatar: fix(r.authorPhoto?.thumbnails?.at(-1)?.url),
    badges,
    runs: runs(r.message || r.headerSubtext),
    amount: txt(r.purchaseAmountText),
    color: color(r.bodyBackgroundColor ?? r.backgroundColor),
    sticker: fix(r.sticker?.thumbnails?.at(-1)?.url),
  };
}

export function initialData(html) {
  const m = html.match(/(?:window\["ytInitialData"\]|var ytInitialData)\s*=\s*(\{.+?\});\s*<\/script>/s);
  return m ? JSON.parse(m[1]) : null;
}

// Returns a stop() function. onItems(items, spreadMs), onStatus(kind, message)
// opts() is read every poll so speed changes apply live; fast → poll up to 2x/s
export function startChat(input, http, onItems, onStatus, opts = () => ({})) {
  let stopped = false;
  const seen = new Set(); // outlives reconnects so old messages are not shown twice

  async function session() {
    const id = await resolveId(input, http);
    const html = await http(`${BASE}live_chat?is_popout=1&v=${id}`);
    const key = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/)?.[1];
    const ver = html.match(/"INNERTUBE_CONTEXT_CLIENT_VERSION":"([^"]+)"/)?.[1] || '2.20250101.00.00';
    const lcr = initialData(html)?.contents?.liveChatRenderer;
    if (!key || !lcr) throw fatal('ไลฟ์ยังไม่เริ่มหรือจบแล้ว');
    // prefer "Live chat" (all messages) over "Top chat"
    let cont =
      lcr.header?.liveChatHeaderRenderer?.viewSelector?.sortFilterSubMenuRenderer?.subMenuItems?.at(-1)
        ?.continuation?.reloadContinuationData?.continuation ||
      Object.values(lcr.continuations[0])[0].continuation;
    let errors = 0, live = false;
    while (!stopped) {
      let wait;
      try {
        const body = JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: ver } }, continuation: cont });
        const res = JSON.parse(await http(`${BASE}youtubei/v1/live_chat/get_live_chat?key=${key}&prettyPrint=false`, body));
        if (stopped) return;
        const lc = res.continuationContents?.liveChatContinuation;
        const cd = lc?.continuations?.[0] && Object.values(lc.continuations[0])[0];
        if (!cd?.continuation) throw fatal('ไลฟ์จบแล้ว');
        cont = cd.continuation;
        const fast = opts().fast;
        wait = Math.min(Math.max(cd.timeoutMs || 1500, fast ? 500 : 1000), fast ? 1000 : 3000);
        const items = (lc.actions || [])
          .map(parseAction)
          .filter((x) => x && (x.remove || (!seen.has(x.id) && seen.add(x.id))));
        if (seen.size > 5000) seen.clear();
        if (items.length) onItems(items, wait);
        if (!live || errors) onStatus('live', 'เชื่อมต่อแล้ว');
        live = true;
        errors = 0;
      } catch (e) {
        if (e.fatal || ++errors > 5) throw e; // the continuation token may have expired: start over
        wait = Math.min(2000 * errors, 15000);
        if (!stopped) onStatus('retry', `กำลังเชื่อมต่อใหม่... (${e.message || e})`);
      }
      await sleep(wait);
    }
  }

  (async () => {
    onStatus('connecting', 'กำลังเชื่อมต่อ...');
    while (!stopped) {
      try {
        await session();
      } catch (e) {
        if (stopped) return;
        if (e.badLink) return onStatus('error', e.message);
        onStatus('retry', e.fatal ? `รอไลฟ์ (${e.message})` : `กำลังเชื่อมต่อใหม่... (${e.message || e})`);
        await sleep(30000);
      }
    }
  })();
  return () => (stopped = true);
}

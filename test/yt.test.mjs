// node test/yt.test.mjs [live-url]   — unit asserts + optional live check
import assert from 'node:assert';
import { videoId, parseAction, startChat } from '../src/yt.js';

assert.equal(videoId('https://www.youtube.com/watch?v=jfKfPfyJRdk&t=1'), 'jfKfPfyJRdk');
assert.equal(videoId('https://youtu.be/jfKfPfyJRdk'), 'jfKfPfyJRdk');
assert.equal(videoId('https://www.youtube.com/live/jfKfPfyJRdk?si=x'), 'jfKfPfyJRdk');
assert.equal(videoId('https://studio.youtube.com/live_chat?is_popout=1&v=jfKfPfyJRdk'), 'jfKfPfyJRdk');
assert.equal(videoId('jfKfPfyJRdk'), 'jfKfPfyJRdk');
assert.equal(videoId('https://www.youtube.com/@LofiGirl/live'), null);

const m = parseAction({
  addChatItemAction: { item: { liveChatPaidMessageRenderer: {
    id: 'a1', authorName: { simpleText: 'สมชาย' },
    authorPhoto: { thumbnails: [{ url: '//yt3/x.jpg' }] },
    message: { runs: [{ text: 'สวัสดี ' }, { emoji: { emojiId: '😀', isCustomEmoji: false } },
      { emoji: { isCustomEmoji: true, shortcuts: [':yt:'], image: { thumbnails: [{ url: 'https://e/1.png' }] } } }] },
    purchaseAmountText: { simpleText: '฿100.00' }, bodyBackgroundColor: 4294953512,
    authorBadges: [{ liveChatAuthorBadgeRenderer: { icon: { iconType: 'MODERATOR' } } }],
  } } },
});
assert.deepEqual(m.runs, [{ t: 'สวัสดี ' }, { t: '😀' }, { img: 'https://e/1.png', alt: ':yt:' }]);
assert.equal(m.type, 'paid'); assert.equal(m.amount, '฿100.00'); assert.equal(m.color, '#ffca28');
assert.equal(m.avatar, 'https://yt3/x.jpg'); assert.ok(m.badges.mod);
assert.deepEqual(parseAction({ removeChatItemAction: { targetItemId: 'z' } }), { remove: 'z' });

// a channel that is offline, then live, then drops: waits, connects, never repeats a message
{
  const realTimeout = globalThis.setTimeout;
  globalThis.setTimeout = (f) => realTimeout(f, 0);
  const page = '<link rel="canonical" href="https://www.youtube.com/watch?v=jfKfPfyJRdk">';
  const chat = `"INNERTUBE_API_KEY":"k" var ytInitialData = ${JSON.stringify({ contents: { liveChatRenderer: { continuations: [{ x: { continuation: 'c' } }] } } })};</script>`;
  const poll = JSON.stringify({ continuationContents: { liveChatContinuation: { continuations: [{ x: { continuation: 'c' } }],
    actions: [{ addChatItemAction: { item: { liveChatTextMessageRenderer: { id: 'm1', authorName: { simpleText: 'a' } } } } }] } } });
  const script = ['<html>offline</html>', page, chat, poll, '{}', page, chat, poll];
  const items = [], states = [];
  await new Promise((done) => {
    const stop = startChat('https://www.youtube.com/@x/live', async () => script.shift() ?? (stop(), done(), '{}'),
      (x) => items.push(...x), (k) => states.push(k));
  });
  assert.deepEqual(states, ['connecting', 'retry', 'live', 'retry', 'live']);
  assert.equal(items.length, 1);
  await new Promise((done) => startChat('youtube nonsense', async () => '', () => {}, (k) => k === 'error' && done()));
  globalThis.setTimeout = realTimeout;
}
console.log('unit ok');

const url = process.argv[2];
if (url) {
  const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
  const http = (u, body) => fetch(u, { method: body ? 'POST' : 'GET', body, headers: { 'user-agent': UA, 'content-type': 'application/json' } })
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error('HTTP ' + r.status))));
  let n = 0;
  const stop = startChat(url, http, (items) => {
    for (const i of items) if (!i.remove) console.log(`[${i.type}] ${i.author}: ${i.runs.map((r) => r.t ?? r.alt).join('')}`);
    n += items.length;
  }, (k, msg) => console.log('status:', k, msg));
  setTimeout(() => { stop(); console.log('received', n); process.exit(n ? 0 : 1); }, 15000);
}

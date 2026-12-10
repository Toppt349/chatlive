// node test/viewers.test.mjs [live-url ...]  — unit asserts + optional live check
import assert from 'node:assert';
import { youtubeCount, twitchCount, startViewers } from '../src/viewers.js';

const yt = (r) => ({ actions: [{ other: {} }, { updateViewershipAction: { viewCount: { videoViewCountRenderer: r } } }] });
assert.equal(youtubeCount(yt({ isLive: true, originalViewCount: '5268' })), 5268);
assert.equal(youtubeCount(yt({ originalViewCount: '1845482447' })), 0, 'total views of an ended stream are not viewers');
assert.equal(youtubeCount({}), 0);
assert.equal(twitchCount({ data: { user: { stream: { viewersCount: 21654 } } } }), 21654);
assert.equal(twitchCount({ data: { user: { stream: null } } }), 0, 'offline');
assert.equal(twitchCount({ data: { user: null } }), 0, 'no such channel');
console.log('viewers ok');

const http = (u, body) => fetch(u, { method: body ? 'POST' : 'GET', body, headers: { 'user-agent': 'Mozilla/5.0 Chrome/140.0 Safari/537.36', 'content-type': 'application/json' } }).then((r) => r.text());
for (const url of process.argv.slice(2)) startViewers(url, http, (n) => console.log(url, n));
if (process.argv[2]) setTimeout(() => process.exit(0), 10000);

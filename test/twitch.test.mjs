// node test/twitch.test.mjs [channel]  — unit asserts + optional live check
import assert from 'node:assert';
import { channelFrom, parseLine, toItem, runs, startTwitch } from '../src/twitch.js';
import { platformOf } from '../src/sources.js';

assert.equal(channelFrom('https://www.twitch.tv/Shroud'), 'shroud');
assert.equal(channelFrom('https://www.twitch.tv/popout/xqc/chat?popout='), 'xqc');
assert.equal(channelFrom('kaicenat'), 'kaicenat');
assert.equal(platformOf('https://twitch.tv/x'), 'twitch');
assert.equal(platformOf('https://youtu.be/jfKfPfyJRdk'), 'youtube');
assert.equal(platformOf('https://kick.com/x'), null);

const line = '@badges=moderator/1,subscriber/12;color=#FF0000;display-name=Foo\\sBar;emotes=25:6-10;id=abc;bits=100 :foo!foo@foo.tmi.twitch.tv PRIVMSG #chan :hello Kappa 😀 hi';
const p = parseLine(line);
assert.equal(p.cmd, 'PRIVMSG'); assert.equal(p.tags['display-name'], 'Foo Bar');
const it = toItem(p);
assert.equal(it.type, 'paid'); assert.equal(it.amount, '100 bits'); assert.ok(it.badges.mod && it.badges.member);
assert.deepEqual(it.runs, [{ t: 'hello ' }, { img: 'https://static-cdn.jtvnw.net/emoticons/v2/25/default/dark/2.0', alt: 'Kappa' }, { t: ' 😀 hi' }]);
// code-point indices: emoji before the emote must not shift it
assert.deepEqual(runs('😀 Kappa', '25:2-6')[1].alt, 'Kappa');
assert.deepEqual(toItem(parseLine('@target-msg-id=zz :tmi.twitch.tv CLEARMSG #c :x')), { remove: 'zz' });
console.log('unit ok');

const chan = process.argv[2];
if (chan) {
  let n = 0;
  const stop = startTwitch(chan, (items) => { for (const i of items) if (!i.remove && n++ < 5) console.log(`[${i.type}] ${i.author}: ${i.runs.map((r) => r.t ?? r.alt).join('')}`); }, (k, m) => console.log('status:', k, m));
  setTimeout(() => { stop(); console.log('received', n); process.exit(n ? 0 : 1); }, 12000);
}

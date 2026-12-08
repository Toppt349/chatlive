// node test/filter.test.mjs
import assert from 'node:assert';
import { judge } from '../src/filter.js';

const msg = (t, extra = {}) => ({ author: '@Somchai', type: 'text', runs: [{ t }], ...extra });
const S = { hideCommands: true, blockWords: 'spam, @BadGuy', highlightWords: 'top, สวัสดี', onlyPaid: false };

assert.equal(judge(msg('!followage'), S), 'hide');
assert.equal(judge(msg('  !sr song'), S), 'hide');
assert.equal(judge(msg('!thanks', { type: 'paid' }), S), null, 'paid messages are never hidden as commands');
assert.equal(judge(msg('buy SPAM now'), S), 'hide');
assert.equal(judge(msg('hi', { author: 'badguy' }), S), 'hide', 'block by author, with or without @');
assert.equal(judge(msg('สวัสดีครับ'), S), 'highlight');
assert.equal(judge(msg('Hey TOP!'), S), 'highlight');
assert.equal(judge(msg('normal'), S), null);
assert.equal(judge(msg('!x'), { ...S, hideCommands: false }), null);
assert.equal(judge(msg('hi'), { ...S, onlyPaid: true }), 'hide');
assert.equal(judge(msg('hi', { type: 'member' }), { ...S, onlyPaid: true }), null);
assert.equal(judge(msg('x'), { blockWords: ' , ,' }), null, 'empty entries block nothing');
console.log('filter ok');

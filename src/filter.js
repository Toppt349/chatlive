// Chat filtering: returns 'hide', 'highlight' or null for a message.
const words = (str) => (str || '').split(',').map((w) => w.trim().toLowerCase()).filter(Boolean);
export const plainText = (m) => m.runs.map((r) => r.t ?? '').join('');

export function judge(m, s) {
  const text = plainText(m).toLowerCase();
  const author = m.author.toLowerCase();
  const paid = m.type === 'paid' || m.type === 'sticker';
  if (s.hideCommands && !paid && text.trimStart().startsWith('!')) return 'hide';
  if (words(s.blockWords).some((w) => text.includes(w) || author.replace(/^@/, '') === w.replace(/^@/, ''))) return 'hide';
  if (s.onlyPaid && !paid && m.type !== 'member') return 'hide';
  if (words(s.highlightWords).some((w) => text.includes(w))) return 'highlight';
  return null;
}

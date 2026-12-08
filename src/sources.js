import { startChat } from './yt.js';
import { startTwitch, channelFrom } from './twitch.js';

export function platformOf(url) {
  if (/twitch\.tv/i.test(url)) return 'twitch';
  if (/youtu\.?be/i.test(url) || /^[\w-]{11}$/.test(url.trim())) return 'youtube';
  return null;
}

export function labelOf(url) {
  const p = platformOf(url);
  if (p === 'twitch') return channelFrom(url);
  return url.match(/@[\w.-]+/)?.[0] || url.match(/(?:v=|youtu\.be\/|\/live\/)([\w-]{11})/)?.[1] || url;
}

// opts.fast → poll YouTube as often as it allows
export function startSource(url, http, onItems, onStatus, opts) {
  const p = platformOf(url);
  if (p === 'twitch') return startTwitch(url, onItems, onStatus);
  if (p === 'youtube') return startChat(url, http, onItems, onStatus, opts);
  onStatus('error', 'ยังไม่รองรับลิงก์นี้');
  return () => {};
}

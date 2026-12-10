// Live viewer counts (no login).
import { resolveId } from './yt.js';
import { channelFrom } from './twitch.js';
import { platformOf } from './sources.js';

// isLive matters: for an ended stream YouTube puts total views in the same field
export function youtubeCount(res) {
  const v = res.actions?.find((a) => a.updateViewershipAction)?.updateViewershipAction.viewCount.videoViewCountRenderer;
  return v?.isLive ? Number(v.originalViewCount) || 0 : 0;
}

export const twitchCount = (res) => res.data?.user?.stream?.viewersCount ?? 0; // stream is null when offline

async function twitchViewers(url) {
  const r = await fetch('https://gql.twitch.tv/gql', {
    method: 'POST',
    headers: { 'Client-ID': 'kimne78kx3ncx6brgo4mv6wki5h1ko' }, // Twitch's own public web client id
    body: JSON.stringify({ query: 'query($l:String!){user(login:$l){stream{viewersCount}}}', variables: { l: channelFrom(url) } }),
  });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return twitchCount(await r.json());
}

// Calls onCount(number) every 30 s until stop() is called.
export function startViewers(url, http, onCount) {
  let stopped = false, id = null;
  const youtube = async () => {
    id ??= await resolveId(url, http);
    const body = JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: '2.20250101.00.00' } }, videoId: id });
    const n = youtubeCount(JSON.parse(await http('https://www.youtube.com/youtubei/v1/updated_metadata?prettyPrint=false', body)));
    if (!n) id = null; // a channel link may point at a new stream next time
    return n;
  };
  (async () => {
    while (!stopped) {
      try {
        const n = await (platformOf(url) === 'twitch' ? twitchViewers(url) : youtube());
        if (!stopped) onCount(n);
      } catch (e) {
        if (e.fatal && !stopped) onCount(0); // not live; on a network error keep the last count
      }
      await new Promise((r) => setTimeout(r, 30000));
    }
  })();
  return () => (stopped = true);
}

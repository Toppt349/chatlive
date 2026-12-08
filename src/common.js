export const T = window.__TAURI__;

export const DEFAULTS = {
  sources: [],
  speed: 'balanced',
  delaySec: 0,
  showPlatform: true,
  hideCommands: false,
  blockWords: '',
  highlightWords: '',
  onlyPaid: false,
  sound: true,
  soundVol: 60,
  tts: 'off',
  ttsName: true,
  ttsRate: 1,
  ttsVoice: '',
  fontSize: 15,
  nameSize: 13,
  bgOpacity: 30,
  msgOpacity: 55,
  radius: 14,
  spacing: 6,
  avatarSize: 28,
  avatars: true,
  showHeader: true,
  anim: 'slide',
  maxMsgs: 60,
  fadeSec: 0,
  nameColor: '#7dd3fc',
  textColor: '#ffffff',
  accent: '#ff4d6d',
  font: '"Segoe UI", "Leelawadee UI", Tahoma, sans-serif',
  locked: false,
  hideFromCapture: true,
};

export function load() {
  let s;
  try {
    s = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('chatlive') || '{}') };
  } catch {
    s = { ...DEFAULTS };
  }
  // older versions stored a single link in `url`
  if (s.url) s.sources = [...new Set([...s.sources, s.url])];
  delete s.url;
  return s;
}

// localStorage is shared by both windows; the event pushes the change live.
export function save(s) {
  localStorage.setItem('chatlive', JSON.stringify(s));
  return T.event.emit('settings', s);
}

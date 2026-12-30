// Talks to the Android side when there is one, and falls back to the browser for testing.
const N = window.KerbNative;
export const info = () => (N ? JSON.parse(N.info()) : { version: '0.0.0', repo: '' });
export const open = (url) => (N ? N.open(url) : window.open(url, '_blank', 'noopener'));
// Dark icons go over pale backgrounds.
export const bars = (topDarkIcons, bottomDarkIcons) => N && N.bars(topDarkIcons, bottomDarkIcons);

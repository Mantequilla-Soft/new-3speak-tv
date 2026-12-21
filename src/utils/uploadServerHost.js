// The upload server an upload went to, for the small line under its progress
// bar (components/UploadServerNote): the host name and nothing else, e.g.
// "embed2.3speak.tv". Never a path, query string or login: upload URLs can carry
// a token, and a screenshot of the bar must not.
//
// Takes a full URL ("https://embed2.3speak.tv/uploads?token=..."), a base
// ("https://embed2.3speak.tv/"), a bare host ("embed2.3speak.tv/uploads") or a
// same-origin path ("/image-api", the dev proxy: the page's own host). Anything
// else gives '' so the line stays hidden.
export function uploadServerHost(url) {
  if (typeof url !== 'string') return '';
  const s = url.trim();
  if (!s) return '';
  try {
    if (s.startsWith('/') && !s.startsWith('//')) {
      return typeof window !== 'undefined' && window.location ? window.location.host : '';
    }
    const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(s) ? s : `https://${s.replace(/^\/\//, '')}`;
    const u = new URL(withScheme);
    if (!/^(https?|wss?):$/.test(u.protocol)) return '';
    return u.host;
  } catch {
    return '';
  }
}

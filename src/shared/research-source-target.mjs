const text = (value) => typeof value === 'string' ? value.trim() : '';

export function safeUrl(v) {
  try { const u = new URL(text(v)); if (!['https:', 'http:'].includes(u.protocol) || u.username || u.password || u.port || [...u.searchParams.keys()].some((key) => /^(token|access_token|api_key|apikey|signature|password)$/i.test(key))) return ''; for (const key of [...u.searchParams.keys()]) if (/^utm_|^(fbclid|gclid|trk)$/i.test(key)) u.searchParams.delete(key); u.hash = ''; return u.href; } catch { return ''; }
}

export function normalizeSourceTarget(value, platform) {
  let target = value.trim();
  if (/^https?:/i.test(target)) {
    const safe = safeUrl(target); if (!safe) throw new Error('Use public platform URLs without credentials or ports.');
    const u = new URL(safe); const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (platform === 'linkedin') {
      if (host !== 'linkedin.com' || !/^\/(in|company)\/[^/]+\/?$/.test(u.pathname)) throw new Error('Use LinkedIn profile or company URLs.');
      return `https://www.linkedin.com${u.pathname.replace(/\/$/, '')}`;
    }
    if (platform === 'reddit' && (host === 'reddit.com' || host === 'old.reddit.com') && /^\/r\/[^/]+\/?$/.test(u.pathname)) target = u.pathname.replace(/^\/r\//, '').replace(/\/$/, '');
    else if (platform === 'x' && ['x.com', 'twitter.com'].includes(host) && /^\/[^/]+\/?$/.test(u.pathname)) target = u.pathname.replace(/^\//, '').replace(/\/$/, '');
    else throw new Error('Use the selected platform’s account or community URLs.');
  }
  if (platform === 'linkedin') throw new Error('LinkedIn targets must be full profile or company URLs.');
  target = target.replace(platform === 'reddit' ? /^\/?r\//i : /^@/, '').replace(/\/$/, '').toLowerCase();
  if (!(platform === 'reddit' ? /^[a-z0-9_]{2,21}$/ : /^[a-z0-9_]{1,15}$/).test(target)) throw new Error('Enter a valid subreddit or account handle.');
  return target;
}

export const PILOT_ACCOUNT = 'https://www.linkedin.com/company/semrush';
const TRACKING_PARAM = /^(utm_.*|trk|trackingId|li_fat_id|refId|fbclid|gclid)$/i;
export function publicationLink(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 2048) return null;
  let url;
  try { url = new URL(value.trim()); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !url.hostname.includes('.') || url.port || [...url.searchParams.keys()].some(key => /^(token|access_token|api_key|apikey|signature|password)$/i.test(key))) return null;
  const host = url.hostname.replace(/^www\./, '');
  const linkedin = host === 'linkedin.com' || host === 'm.linkedin.com';
  const linkedinId = linkedin && /(?:urn:li:(?:activity|share|ugcPost):|activity-|ugcPost-)(\d+)(?:\b|_)/i.exec(url.pathname)?.[1];
  const platform = linkedin ? 'linkedin' : ['x.com', 'twitter.com', 'mobile.twitter.com'].includes(host) ? 'x' : host === 'reddit.com' || host === 'old.reddit.com' || host === 'redd.it' ? 'reddit' : 'web';
  const xId = platform === 'x' && /\/status\/(\d+)(?:\/|$)/.exec(url.pathname)?.[1];
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) if (TRACKING_PARAM.test(key)) url.searchParams.delete(key);
  url.searchParams.sort();
  url.pathname = url.pathname.replace(/\/+$/, '') || '/';
  return {
    url: url.href, platform, providerId: linkedinId || xId || '',
    key: linkedinId ? 'linkedin:' + linkedinId : xId ? 'x:' + xId : url.href.replace(/^https?:\/\/(www\.)?/, ''),
  };
}

// Publication dates use the same UTC calendar as the Share of Conversation coverage and series.
export function publicationReportingDay(value) {
  if (!value) return '';
  const instant = new Date(value);
  return Number.isFinite(instant.getTime()) ? instant.toISOString().slice(0, 10) : '';
}

export function officialAccountUrl(value, platform) {
  if (typeof value !== 'string') return '';
  let url;
  try { url = new URL(value.trim()); } catch { return ''; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const path = url.pathname.toLowerCase().replace(/\/$/, '');
  if (platform === 'linkedin' && host === 'linkedin.com' && /^\/(?:company|in)\/[a-z0-9][a-z0-9-]{0,99}$/.test(path)) return 'https://www.linkedin.com' + path;
  if (platform === 'x' && ['x.com', 'twitter.com'].includes(host) && /^\/[a-z0-9_]{1,15}$/.test(path)
    && !/^\/(?:home|explore|notifications|messages|search|settings|compose|i|intent)$/.test(path)) return 'https://x.com' + path;
  return '';
}

export function officialAccountFor(account, platform, profiles = []) {
  const key = publicationAccountKey(account, platform);
  return profiles.find(url => publicationAccountKey(url, platform) === key) || '';
}

export function publicationAccountKey(value, platform) {
  const account = String(value || '').trim().replace(/^@/, '').toLowerCase();
  return platform === 'linkedin' && /^(?:semrush(?: on linkedin)?|https:\/\/(?:www\.)?linkedin\.com\/company\/semrush\/?)$/.test(account)
    ? 'semrush' : officialAccountUrl(account, platform) || account;
}

export function isSemrushLinkedInPost({ platform, providerId, account, distribution }) {
  return platform === 'linkedin' && /^\d{15,22}$/.test(providerId) && distribution === 'organic'
    && publicationAccountKey(account, platform) === 'semrush';
}

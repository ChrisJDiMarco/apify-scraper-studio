// Canonical names connect community reporting to known Google incidents. Keep this shared with the Inbox.
const INCIDENT_ID = /^[a-zA-Z0-9]{20,40}$/;
const MONTHS = 'january|february|march|april|may|june|july|august|september|october|november|december';
const GOOGLE_UPDATE = new RegExp(`\\b(${MONTHS})\\s+(20[0-9]{2})\\s+(?:(link)\\s+)?(spam|core)\\s+update\\b`, 'i');
const TWO_DAYS = 48 * 60 * 60 * 1000;

export function officialIncidentUrl(id) {
  return typeof id === 'string' && INCIDENT_ID.test(id) ? `https://status.search.google.com/incidents/${id}` : '';
}

export function googleUpdateKey(value) {
  return (GOOGLE_UPDATE.exec(String(value || ''))?.slice(1).filter(Boolean) || []).join('-').toLowerCase();
}

function headlineKey(value = '') {
  return String(value || '').toLowerCase().replace(/^breaking\s*[:!–—-]?\s*/, '').replace(/[^\p{Letter}\p{Number}]+/gu, ' ').trim();
}

export function sameBreakingStory(first, second) {
  if (first.key && first.key === second.key) return true;
  const sameHeadline = headlineKey(first.headline) && headlineKey(first.headline) === headlineKey(second.headline);
  const earlier = Date.parse(first.eventAt || first.detectedAt);
  const later = Date.parse(second.eventAt || second.detectedAt);
  return Boolean(sameHeadline && Math.abs(later - earlier) <= TWO_DAYS);
}

export function matchingOfficialUpdate(news, updates = []) {
  const timestamp = Date.parse(news.eventAt || news.detectedAt);
  const key = googleUpdateKey(news.headline);
  const sourceLinks = (news.sources || []).map((source) => source?.url);
  const headline = headlineKey(news.headline);
  const saysComplete = /\b(?:complet\w*|finish\w*)\b/.test(headline);
  const saysStarted = /\b(?:launch\w*|rolls out|started|releas\w*)\b/.test(headline);
  // Consequences, rumors, reversals and other developments can be distinct stories.
  const onlyAnnouncement = !/\b(?:impact|volatility|changed rankings|traffic loss|ranking drops?|rumou?rs?|revers(?:ed|al)|rollback|expand(?:s|ed)|extension)\b/.test(headline)
    && /\b(?:preannounc\w*|announc\w*|launch\w*|roll\w* out|rollout|start\w*|releas\w*|complet\w*|finish\w*)\b/.test(headline);
  return (Array.isArray(updates) ? updates : []).find((update) => {
    if (news.officialUpdateId === update.id) return true;
    if (!key || key !== update.issueKey || !onlyAnnouncement) return false;
    if ((saysComplete && update.phase !== 'complete') || (saysStarted && update.phase === 'announced')) return false;
    const close = [update.eventAt, update.updatedAt].some((at) => Math.abs(timestamp - Date.parse(at)) <= TWO_DAYS);
    return close || sourceLinks.includes(officialIncidentUrl(update.id));
  }) || null;
}

// A yearless reference is only unambiguous close to the named month.
export function mentionsGoogleUpdate(post, title) {
  const key = googleUpdateKey(title);
  if (!key) return false;
  const [month, year, ...kind] = key.split('-');
  const body = headlineKey([post.title, post.text].filter(Boolean).join(' '));
  const date = new Date(post.publishedAt);
  const offset = (date.getUTCFullYear() - Number(year)) * 12 + date.getUTCMonth() - MONTHS.split('|').indexOf(month);
  const yearPattern = Math.abs(offset) <= 1 ? '(?: ' + year + ')?' : ' ' + year;
  const type = kind[0] === 'core' ? '(?:broad )?core' : kind.join(' ');
  return new RegExp('\\b(?:' + month + '|' + month.slice(0, 3) + ')' + yearPattern + ' ' + type + ' update\\b').test(body);
}

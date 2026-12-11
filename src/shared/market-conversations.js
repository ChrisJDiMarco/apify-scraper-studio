const DAY = 86400000;
const CONVERSATION_WINDOW = 3 * DAY;
const normalize = (value) => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function freshConversations(posts, now, brands = []) {
  const seen = new Set();
  const brandNames = new Set(brands.map(normalize).filter(Boolean));
  return posts.flatMap(post => {
    const at = Date.parse(post.publishedAt);
    if (!['post', 'tweet', 'submission'].includes(post.type || 'post') || !Number.isFinite(at) || now - at >= CONVERSATION_WINDOW || at > now) return [];
    if (post.isRepost || [post.authorName, post.author].some(author => brandNames.has(normalize(author))) || /^\s*(?:RT @|repost:)/i.test(post.text || '')) return [];
    const text = String(post.text || post.title || '').trim().replace(/\s+/g, ' ').slice(0, 300);
    if (!text) return [];
    let url;
    try { url = new URL(post.url); } catch { return []; }
    if (url.protocol !== 'https:' || url.username || url.password || post.urlBasis === 'parent-post') return [];
    const host = url.hostname.replace(/^www\./, '');
    const path = url.pathname.replace(/\/$/, '');
    let identity;
    if (post.platform === 'linkedin' && host === 'linkedin.com' && /^\/(?:posts\/[^/]+|feed\/update\/urn:li:(?:activity|ugcPost|share):\d+)$/.test(path)) {
      identity = path.match(/(?:activity|ugcPost|share)[-:](\d+)/)?.[1] || path;
    } else if (post.platform === 'x' && ['x.com', 'twitter.com'].includes(host)) {
      identity = path.match(/^\/(?:[\w]+|i\/web)\/status\/(\d+)$/)?.[1];
    } else if (post.platform === 'reddit' && ['reddit.com', 'old.reddit.com'].includes(host)) {
      identity = path.match(/^\/r\/[^/]+\/comments\/([\da-z]+)(?:\/[^/]+)?$/i)?.[1];
    }
    if (!identity) return [];
    const key = `${post.platform}:${identity}`;
    if (seen.has(key)) return [];
    seen.add(key); url.search = ''; url.hash = '';
    const comments = Number.isFinite(post.metrics?.comments) && post.metrics.comments >= 0 ? Math.floor(post.metrics.comments) : null;
    return [{ key, url: url.href, platform: post.platform, by: String(post.authorName || post.author || '').slice(0, 100),
      at: new Date(at).toISOString(), expiresAt: new Date(at + CONVERSATION_WINDOW).toISOString(), text, comments,
      ...(post.platform === 'reddit' ? { community: `r/${path.split('/')[2]}` } : {}) }];
  }).sort((a, b) => compareConversations(a, b, now));
}

// Freshness determines the day bucket. Discussion signals break ties within a day.
function compareConversations(a, b, now) {
  const ageInDays = post => Math.floor((now - Date.parse(post.at)) / DAY);
  return ageInDays(a) - ageInDays(b) || Math.min(20, b.comments || 0) - Math.min(20, a.comments || 0) ||
    b.at.localeCompare(a.at) || a.key.localeCompare(b.key);
}

module.exports = { freshConversations, compareConversations, CONVERSATION_WINDOW };

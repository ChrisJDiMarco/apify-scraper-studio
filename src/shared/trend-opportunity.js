const DAY = 86400000;
const CONVERSATION_WINDOW = 3 * DAY;
const VERSION = 1;
const normalize = (value) => String(value || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function topicFor(theme, topics) {
  const name = ' ' + normalize(theme.name) + ' ';
  const tags = (theme.matchingKeywords || []).map(normalize);
  return [...topics].filter(({ term }) => {
    const match = normalize(term);
    return match && (tags.includes(match) || name.includes(' ' + match + ' '));
  }).sort((a, b) => normalize(b.term).length - normalize(a.term).length || a.term.localeCompare(b.term))[0];
}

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
      at: new Date(at).toISOString(), expiresAt: new Date(at + CONVERSATION_WINDOW).toISOString(), text, comments }];
  }).sort((a, b) => compareConversations(a, b, now));
}

// Freshness determines the day bucket. Discussion signals break ties within a day.
function compareConversations(a, b, now) {
  const ageInDays = post => Math.floor((now - Date.parse(post.at)) / DAY);
  return ageInDays(a) - ageInDays(b) || Math.min(20, b.comments || 0) - Math.min(20, a.comments || 0) ||
    b.at.localeCompare(a.at) || a.key.localeCompare(b.key);
}

function trendOpportunity({ theme, report, posts = [], now, program }) {
  const topic = topicFor(theme, report?.topics || []);
  const index = topic ? report.topics.indexOf(topic) : -1;
  const counts = report?.topicBrandCounts?.[index] || [];
  const mentionTotal = counts.reduce((n, value) => n + value, 0);
  const own = counts[0] || 0;
  const previous = report?.comparison?.topicCounts?.[index];
  const incomplete = report?.coverage?.failed || report?.coverage?.partial ||
    report?.coverage?.expected?.some(source => !report.coverage.platforms?.includes(source));
  const fullComparison = Number.isFinite(previous) && report.comparison?.coverage === 'verified' && !incomplete;
  const brand = report?.settings?.brands?.[0] || program?.shareOfVoice?.brands?.[0];
  const action = freshConversations(posts, now, [brand?.name, ...(brand?.aliases || []), program?.brand?.name])[0];
  if (!topic || topic.posts < 10 || mentionTotal < 10 || !fullComparison || (report.settings?.brands?.length || 0) < 2) return {
    score: null, reason: !topic ? 'Link this trend to a tracked topic.' : 'More comparable Share of Conversation data is needed.',
    ...(action ? { action } : {}), version: VERSION,
  };
  const growth = (topic.posts - previous) / Math.max(10, previous);
  const demand = Math.min(25, 11 * Math.log10(topic.posts)) + Math.max(0, Math.min(10, growth * 15));
  const headroom = 30 * (1 - own / mentionTotal);
  const relevance = normalize(program?.goal || program?.name).includes(normalize(topic.term)) ? 20 : 16;
  const score = Math.round(demand + headroom + relevance + (action?.platform === 'linkedin' ? 15 : action ? 12 : 0));
  const event = Date.parse(theme.breakingNews?.eventAt || theme.breakingNews?.detectedAt);
  const urgent = Boolean(theme.breakingNews?.evidenceIds?.length > 1 && event <= now && now - event <= 48 * 3600000);
  return { score, version: VERSION, urgent, topic: topic.term, sampledPosts: topic.posts, previousPosts: previous, own, mentions: mentionTotal,
    start: report.start, end: report.end, reason: `${own} of ${mentionTotal} tracked mentions for “${topic.term}” were yours.`, ...(action ? { action } : {}) };
}

module.exports = { trendOpportunity, topicFor, freshConversations, compareConversations, CONVERSATION_WINDOW };

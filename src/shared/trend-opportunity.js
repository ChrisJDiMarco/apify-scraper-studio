const DAY = 86400000;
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

function conversationFor(posts, now, brand) {
  const seen = new Set();
  const brandName = normalize(brand);
  return posts.flatMap((post) => {
    const at = Date.parse(post.publishedAt);
    if (post.type && post.type !== 'post' || !Number.isFinite(at) || now - at > 7 * DAY || at > now) return [];
    if (brandName && normalize(post.authorName || post.author) === brandName || /^\s*(?:RT @|repost:)/i.test(post.text || '')) return [];
    let url;
    try { url = new URL(post.url); } catch { return []; }
    if (url.protocol !== 'https:' || url.username || url.password || post.urlBasis === 'parent-post') return [];
    const host = url.hostname.replace(/^www\./, '');
    const valid = post.platform === 'linkedin' && host === 'linkedin.com' && /^\/(posts\/[^/]+|feed\/update\/urn:li:)/.test(url.pathname)
      || post.platform === 'x' && ['x.com', 'twitter.com'].includes(host) && /\/status\/\d+/.test(url.pathname)
      || post.platform === 'reddit' && ['reddit.com', 'old.reddit.com'].includes(host) && /\/r\/[^/]+\/comments\//.test(url.pathname);
    const key = host + url.pathname;
    if (!valid || seen.has(key)) return [];
    seen.add(key); url.search = ''; url.hash = '';
    return [{ url: url.href, platform: post.platform, by: String(post.authorName || post.author || '').slice(0, 100), at: post.publishedAt, text: String(post.text || '').slice(0, 220), weight: Math.min(20, post.metrics?.comments || 0) + (7 - (now - at) / DAY) }];
  }).sort((a, b) => b.weight - a.weight || a.url.localeCompare(b.url))[0];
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
  const action = conversationFor(posts, now, report?.settings?.brands?.[0]?.name);
  if (!topic || topic.posts < 10 || mentionTotal < 10 || !fullComparison || (report.settings?.brands?.length || 0) < 2) return {
    score: null, reason: !topic ? 'Link this trend to a tracked topic.' : 'More comparable Share of Voice data is needed.',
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

module.exports = { trendOpportunity, topicFor };

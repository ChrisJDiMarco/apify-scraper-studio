const { PLATFORMS, normalizeTarget } = require('../shared/research-program');
const { createHash } = require('node:crypto');

const metrics = ['likes', 'upvotes', 'comments', 'shares', 'views'];

function profileTarget(row, url) {
  try {
    if (row.platform === 'x' && ['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'].includes(url.hostname)) {
      const profile = /^\/([a-z0-9_]{1,15})\/status\/\d+/i.exec(url.pathname)?.[1];
      if (profile && profile.toLowerCase() === row.author?.replace(/^@/, '').toLowerCase()) return normalizeTarget(profile, 'x', 'Profile');
    }
    if (row.platform === 'linkedin' && row.authorProfileUrl) {
      const profile = URL.parse(row.authorProfileUrl);
      if (profile?.protocol === 'https:' && ['www.linkedin.com', 'linkedin.com'].includes(profile.hostname)
        && !profile.username && !profile.password && /^\/(?:in|company)\/[a-zA-Z0-9_%.-]+\/?$/.test(profile.pathname)) {
        return normalizeTarget(profile.href, 'linkedin', 'Profile');
      }
    }
  } catch { return ''; }
  return '';
}

function summarizeInfluencers(evidenceBatches, { since = '', until = '' } = {}) {
  const candidates = new Map();
  for (const evidence of evidenceBatches) {
    for (const row of evidence) {
      if (!PLATFORMS.includes(row?.platform) || row.type === 'reaction') continue;
      const author = typeof row.author === 'string' ? row.author.trim().replace(/^@/, '').slice(0, 160) : '';
      const name = typeof row.authorName === 'string' ? row.authorName.trim().slice(0, 160) : '';
      const url = typeof row.url === 'string' ? URL.parse(row.url) : null;
      if (!author || !url || url.protocol !== 'https:' || url.username || url.password) continue;
      const type = row.type || 'post';
      const isReply = type === 'comment' || type === 'reply';
      const canonicalUrl = new URL(url);
      canonicalUrl.search = '';
      canonicalUrl.hash = '';
      if (row.platform === 'x' && ['twitter.com', 'www.twitter.com', 'www.x.com'].includes(canonicalUrl.hostname)) canonicalUrl.hostname = 'x.com';
      const identity = createHash('sha256').update(String(isReply ? row.externalId || `${canonicalUrl.href}:${row.text}` : canonicalUrl.href)).digest('hex');
      const publishedAt = Number.isFinite(Date.parse(row.publishedAt)) ? new Date(row.publishedAt).toISOString() : '';
      if (since && publishedAt && (publishedAt < since || (until && publishedAt > until))) continue;
      const target = profileTarget(row, url);
      const handle = (row.platform === 'linkedin' && Boolean(name)) || /^[\w-]+$/.test(author);
      const key = `${row.platform}:${target ? target.toLowerCase() : handle ? author.toLowerCase() : identity}`;
      let candidate = candidates.get(key);
      if (!candidate) {
        candidate = {
          key, author, name: name || author, platform: row.platform, target, seen: new Set(), days: new Set(), firstSeenAt: publishedAt, lastSeenAt: publishedAt,
          example: { url: url.href, text: String(row.text || '').trim().slice(0, 200),
            metrics: Object.fromEntries(metrics.filter((metric) => Number.isFinite(row.metrics?.[metric])).map((metric) => [metric, row.metrics[metric]])) },
        };
        candidates.set(key, candidate);
      }
      const item = `${type}:${identity}`;
      if (candidate.seen.has(item)) continue;
      candidate.seen.add(item);
      if (publishedAt && !isReply && !row.isRepost && !['repost', 'share'].includes(type) && !/^\s*(?:RT @|repost:)/i.test(row.text || '')) candidate.days.add(publishedAt.slice(0, 10));
      if (publishedAt && (!candidate.firstSeenAt || publishedAt < candidate.firstSeenAt)) candidate.firstSeenAt = publishedAt;
      if (publishedAt > candidate.lastSeenAt) candidate.lastSeenAt = publishedAt;
    }
  }
  const rows = Array.from(candidates.values(), ({ seen, days, ...candidate }) => ({ ...candidate, evidenceCount: seen.size, originalDays: days.size, qualified: days.size >= 2 }));
  if (since) rows.sort((a, b) => Number(b.qualified) - Number(a.qualified) || b.originalDays - a.originalDays || b.evidenceCount - a.evidenceCount || a.name.localeCompare(b.name));
  else rows.sort((a, b) => b.evidenceCount - a.evidenceCount || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
  return { candidates: rows.slice(0, 20), total: rows.length };
}

module.exports = { summarizeInfluencers };

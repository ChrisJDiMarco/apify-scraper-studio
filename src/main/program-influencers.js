const { PLATFORMS } = require('../shared/research-program');
const { createHash } = require('node:crypto');

const metrics = ['likes', 'upvotes', 'comments', 'shares', 'views'];

function summarizeInfluencers(evidenceBatches) {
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
      const handle = (row.platform === 'linkedin' && Boolean(name)) || /^[\w-]+$/.test(author);
      const key = `${row.platform}:${handle ? author.toLowerCase() : identity}`;
      let candidate = candidates.get(key);
      if (!candidate) {
        candidate = {
          key, author, name: name || author, platform: row.platform, seen: new Set(),
          example: { url: url.href, text: String(row.text || '').trim().slice(0, 200),
            metrics: Object.fromEntries(metrics.filter((metric) => Number.isFinite(row.metrics?.[metric])).map((metric) => [metric, row.metrics[metric]])) },
        };
        candidates.set(key, candidate);
      }
      candidate.seen.add(`${type}:${identity}`);
    }
  }
  const rows = Array.from(candidates.values(), ({ seen, ...candidate }) => ({ ...candidate, evidenceCount: seen.size }));
  rows.sort((a, b) => b.evidenceCount - a.evidenceCount || a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
  return { candidates: rows.slice(0, 20), total: rows.length };
}

module.exports = { summarizeInfluencers };

'use strict';

const DAY = 86400000;
const WEEK = 7 * DAY;
const LOOKBACK = 30 * DAY;
const WATCH = [
  { id: 'search', label: 'Search and digital marketing', terms: /\b(?:SEO|SEM|search marketing|search engine|content marketing|search visibility)\b/i,
    site: 'webmasters', domain: 'webmasters.stackexchange.com', query: 'search', leads: [['linkedin', 'Practitioner and agency commentary'], ['reddit', 'Unfiltered workflow questions'], ['x', 'Announcements and rapid reactions'], ['youtube', 'Creator walkthroughs and audience questions'], ['bluesky', 'Practitioner and publisher conversations']] },
  { id: 'software', label: 'Software and developer tools', terms: /\b(?:software|developer|SaaS|DevOps|programming|cybersecurity)\b/i,
    site: 'stackoverflow', domain: 'stackoverflow.com', query: 'api', leads: [['reddit', 'Hands-on questions and recurring problems'], ['linkedin', 'Technical buyers and team leads'], ['hackernews', 'Launch and practitioner discussion'], ['stackexchange', 'Questions from implementers'], ['youtube', 'Tutorials and implementation questions']] },
  { id: 'commerce', label: 'Commerce and consumer brands', terms: /\b(?:retail|commerce|ecommerce|fashion|beauty|consumer brand|shop)\b/i,
    site: 'webmasters', domain: 'webmasters.stackexchange.com', query: 'shop', leads: [['reddit', 'Product comparisons and purchase questions'], ['instagram', 'Creator and product discovery'], ['tiktok', 'Consumer discovery and product reactions'], ['youtube', 'Reviews and comparisons']] },
  { id: 'finance', label: 'Finance and investing', terms: /\b(?:finance|financial|investing|banking|insurance|fintech)\b/i,
    site: 'money', domain: 'money.stackexchange.com', query: 'investing', leads: [['reddit', 'Questions and peer discussion'], ['linkedin', 'Professional and institutional buyers'], ['youtube', 'Explainers and customer questions'], ['stackexchange', 'Questions about specific decisions']] },
  { id: 'wellness', label: 'Fitness and wellness', terms: /\b(?:fitness|wellness|gym|workout|training|sport)\b/i,
    site: 'fitness', domain: 'fitness.stackexchange.com', query: 'training', leads: [['reddit', 'Routines and product questions'], ['youtube', 'Training instruction and comments'], ['instagram', 'Creator and community discovery'], ['tiktok', 'Short-form routines and reactions']] },
  { id: 'food', label: 'Food and hospitality', terms: /\b(?:food|restaurant|cooking|hospitality|recipe|grocery|beverage)\b/i,
    site: 'cooking', domain: 'cooking.stackexchange.com', query: 'recipe', leads: [['reddit', 'Firsthand recommendations and questions'], ['youtube', 'Tutorials and recipe feedback'], ['instagram', 'Food discovery and creator content'], ['tiktok', 'Recipe discovery and consumer reactions']] },
  { id: 'travel', label: 'Travel and tourism', terms: /\b(?:travel|tourism|vacation|flight|airline|hotel)\b/i,
    site: 'travel', domain: 'travel.stackexchange.com', query: 'travel', leads: [['reddit', 'Itineraries and firsthand experience'], ['youtube', 'Destination research and reviews'], ['instagram', 'Destination discovery'], ['stackexchange', 'Practical questions from travelers']] },
  { id: 'home', label: 'Home improvement', terms: /\b(?:home improvement|construction|DIY|renovation|contractor)\b/i,
    site: 'diy', domain: 'diy.stackexchange.com', query: 'install', leads: [['reddit', 'Project discussion and tool comparisons'], ['youtube', 'Job walkthroughs and product reviews'], ['stackexchange', 'Detailed repair and installation questions']] },
  { id: 'education', label: 'Education and research', terms: /\b(?:education|academic|higher education|university|teaching|edtech)\b/i,
    site: 'academia', domain: 'academia.stackexchange.com', query: 'research', leads: [['linkedin', 'Institutional buyers and professional training'], ['reddit', 'Student and practitioner questions'], ['youtube', 'Instruction and audience questions'], ['bluesky', 'Researcher conversations']] },
];
const COLLECTION = new Set(['x', 'linkedin', 'reddit']);
const text = (value, max = 140) => String(value || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().slice(0, max);

function evidenceLink(value, domain) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && url.hostname === domain && !url.username && !url.password) return url.origin + url.pathname;
  } catch (_) { /* ignore invalid evidence */ }
  return '';
}

async function fetchJson(url, fetchImpl) {
  const response = await fetchImpl(url, { redirect: 'error', signal: AbortSignal.timeout(7000), headers: { accept: 'application/json' } });
  if (!response.ok || !response.body) { await response.body?.cancel(); throw new Error('Source unavailable.'); }
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(Buffer.concat(chunks).toString('utf8'));
      bytes += value.byteLength;
      if (bytes > 256 * 1024) throw new Error('Source response is too large.');
      chunks.push(value);
    }
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}

const sourceKey = (segment, platform) => `${segment}:${platform}`;

function probes(now) {
  const since = Math.floor((now - LOOKBACK) / 1000);
  return [...WATCH.map(segment => ({
    key: sourceKey(segment.id, 'stackexchange'), platform: 'stackexchange', segment: segment.id,
    url: 'https://api.stackexchange.com/2.3/search?' + new URLSearchParams({ site: segment.site, intitle: segment.query, fromdate: since, sort: 'creation', pagesize: 15 }),
    rows: json => {
      if (!Array.isArray(json.items)) throw new Error('Stack Exchange search is unavailable.');
      return json.items.map(item => ({ url: evidenceLink(item.link, segment.domain), title: item.title, at: Number(item.creation_date) * 1000 }));
    },
  })), {
    key: 'software:hackernews', platform: 'hackernews', segment: 'software',
    url: 'https://hn.algolia.com/api/v1/search_by_date?' + new URLSearchParams({ query: 'developer tools', tags: 'story', numericFilters: 'created_at_i>' + since, hitsPerPage: 15 }),
    rows: json => {
      if (!Array.isArray(json.hits)) throw new Error('Hacker News search is unavailable.');
      return json.hits.filter(item => /^\d+$/.test(item.objectID)).map(item => ({ url: `https://news.ycombinator.com/item?id=${item.objectID}`, title: item.title, at: Number(item.created_at_i) * 1000 }));
    },
  }, ...[['search', 'search engine optimization'], ['education', 'higher education']].map(([segment, query]) => ({
    key: sourceKey(segment, 'bluesky'), segment, platform: 'bluesky',
    url: 'https://public.api.bsky.app/xrpc/app.bsky.feed.searchPosts?' + new URLSearchParams({ q: query, sort: 'latest', since: new Date(since * 1000).toISOString(), limit: 15 }),
    rows: json => {
      if (!Array.isArray(json.posts)) throw new Error('Bluesky search is unavailable.');
      return json.posts.flatMap(post => {
        const author = post.author?.did;
        const match = typeof post.uri === 'string' && post.uri.match(/^at:\/\/([^/]+)\/app\.bsky\.feed\.post\/([\w-]+)$/);
        if (!match || match[1] !== author || !/^did:[\w:.%-]+$/.test(author)) return [];
        return [{ url: `https://bsky.app/profile/${author}/post/${match[2]}`, title: post.record?.text, at: Date.parse(post.record?.createdAt) }];
      });
    },
  }))];
}

function createAudiencePlatformIndex({ load, save, clock = Date.now, fetchImpl = globalThis.fetch }) {
  let checkpoint;
  let active = null;
  function read() {
    if (!checkpoint) checkpoint = load() || { rows: {}, nextAt: 0 };
    return checkpoint;
  }
  async function refresh() {
    const now = clock(); const old = read();
    if (active || old.nextAt > now) return active;
    active = (async () => {
      const next = { rows: { ...old.rows }, nextAt: now + WEEK };
      for (const probe of probes(now)) {
        try {
          const sampled = probe.rows(await fetchJson(probe.url, fetchImpl)).filter(row => row.url && row.at >= now - LOOKBACK && row.at <= now);
          const unique = [...new Map(sampled.map(row => [row.url, row])).values()];
          next.rows[probe.key] = { segment: probe.segment, platform: probe.platform, checkedAt: new Date(now).toISOString(),
            count: unique.length, examples: unique.filter(row => text(row.title)).slice(0, 2).map(row => ({ title: text(row.title), url: row.url, at: new Date(row.at).toISOString() })) };
        } catch (_) { next.nextAt = now + DAY; }
      }
      save(next); checkpoint = next;
    })().finally(() => { active = null; });
    return active;
  }
  function recommendations({ vertical = '', focus = '', audience = '' } = {}, observed = []) {
    const now = clock();
    const segment = WATCH.find(item => item.terms.test(vertical)) || WATCH.find(item => item.terms.test(`${focus} ${audience}`));
    const local = new Map(observed.map(row => [row.platform, row]));
    const live = Object.values(read().rows).filter(row => row.segment === segment?.id && row.count > 0 && now - Date.parse(row.checkedAt) < 2 * WEEK);
    const distinct = new Map((segment?.leads || []).map(([platform, reason]) => [platform, { platform, reason }]));
    for (const row of [...live, ...observed]) if (!distinct.has(row.platform)) distinct.set(row.platform, { platform: row.platform, reason: 'Recent activity in the available sample' });
    return {
      audience: segment?.label || text(vertical) || 'Your audience',
      rows: [...distinct.values()].map(row => ({
        ...row, available: COLLECTION.has(row.platform),
        publicSample: live.find(source => source.platform === row.platform) || null,
        programSample: local.get(row.platform) || null,
      })).sort((a, b) => Number(Boolean(b.programSample || b.publicSample)) - Number(Boolean(a.programSample || a.publicSample))),
    };
  }
  return { refresh, recommendations };
}

module.exports = { createAudiencePlatformIndex };

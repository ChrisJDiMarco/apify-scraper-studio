const { safeSourceUrl } = require('./findings-chat');

const MATCH_LIMIT = 12;
const SOURCE_ROW_LIMIT = 100000;
const STOP_WORDS = new Set(['and', 'for', 'from', 'the', 'this', 'was', 'with']);
const string = (value) => typeof value === 'string' ? value.trim() : '';
const words = (value) => string(value).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];

function storyUrl(value) {
  const safe = safeSourceUrl(value);
  if (!safe) return '';
  const url = new URL(safe);
  const host = url.hostname.toLowerCase().replace(/^(www|old|mobile)\./, '');
  const segments = url.pathname.split('/').filter(Boolean);
  if (['twitter.com', 'x.com'].includes(host) && segments.includes('status')) {
    const id = segments[segments.indexOf('status') + 1];
    if (/^\d+$/.test(id || '')) return 'x:' + id;
  }
  if (host === 'reddit.com' && segments.includes('comments')) {
    const position = segments.indexOf('comments');
    const id = segments[position + 1];
    const comment = segments[position + 3];
    if (id) return 'reddit:' + id.toLowerCase() + (comment ? ':' + comment.toLowerCase() : '');
  }
  if (host === 'redd.it' && segments.length === 1) return 'reddit:' + segments[0].toLowerCase();
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) if (/^utm_/i.test(key) || key === 'trk') url.searchParams.delete(key);
  url.searchParams.sort();
  return url.href.replace(/\/$/, '');
}

function sourceOfStoryUrl(value) {
  const safe = safeSourceUrl(value);
  if (!safe) return null;
  const url = new URL(safe);
  const host = url.hostname.toLowerCase().replace(/^(www|old|mobile)\./, '');
  const parts = url.pathname.toLowerCase().split('/').filter(Boolean);
  if (host === 'reddit.com' && parts[0] === 'r' && parts[1]) return { platform: 'reddit', target: parts[1] };
  if (['twitter.com', 'x.com'].includes(host) && parts[1] === 'status' && parts[0] !== 'i') return { platform: 'x', target: parts[0] };
  return null;
}

function sourceRow(row) {
  const raw = row.raw || {};
  const title = string(row.title || raw.title || raw['Post Title']);
  const body = string(row.text || raw.post_text || raw.fullText || raw.content || raw.body);
  const text = title && !body.startsWith(title) ? [title, body].filter(Boolean).join(' — ') : body || title;
  return {
    id: string(row.id).slice(0, 300),
    text,
    url: safeSourceUrl(row.url || raw.post_url || raw.linkedinUrl || raw.url),
    platform: string(row.platform),
    publishedAt: string(row.publishedAt || raw.createdAt || raw.postedAt?.date || raw.Date || raw['Date Created']),
  };
}

function linkedStoryUrls(raw = {}) {
  const xLinks = Array.isArray(raw.entities?.urls) ? raw.entities.urls : [];
  return [
    raw.url_overridden_by_dest, raw.link, raw.article?.url, raw.article?.link,
    ...xLinks.slice(0, 30).map((link) => link?.unwound_url || link?.expanded_url || link?.expandedUrl),
  ];
}

function matchesStory({ url, text }, query, raw) {
  if (query.url) {
    if (storyUrl(url) === query.url) return true;
    if (linkedStoryUrls(raw).some((value) => storyUrl(value) === query.url)) return true;
    return (text.match(/https?:\/\/[^\s<>"')\]]+/g) || []).some((value) => storyUrl(value.replace(/[.,;]+$/, '')) === query.url);
  }
  const tokens = new Set(words(text));
  return query.tokens.every((token) => tokens.has(token));
}

function savedSourceReason(row, window = {}) {
  const start = window.startAt ? Date.parse(window.startAt) : window.startDate ? Date.parse(window.startDate + 'T00:00:00Z') : -Infinity;
  const end = window.endAt ? Date.parse(window.endAt) : window.endDate ? Date.parse(window.endDate + 'T00:00:00Z') + 86400000 : Infinity;
  const published = Date.parse(row.publishedAt);
  if (Number.isFinite(published) && (published < start || published >= end)) return 'outside-window';
  return 'collected';
}

const REASONS = {
  flagged: 'Cited by a Breaking News alert.',
  'in-trend': 'Used as evidence for a trend from this run.',
  eligible: 'Passed the discovery threshold. No saved trend or alert cites this post yet.',
  'below-threshold': 'Kept as evidence. Its engagement was below the discovery threshold or could not be measured.',
  'outside-window': 'Present in the saved source results and outside the run’s evidence window.',
  collected: 'Present in the saved source results. The run has no matching retained evidence for this post.',
};

const SUMMARY = {
  flagged: 'The run cited matching evidence in a Breaking News alert.',
  'in-trend': 'The run found matching evidence and used it in a trend.',
  eligible: 'Matching evidence passed the discovery threshold.',
  'below-threshold': 'Matching evidence did not pass the discovery threshold.',
  'outside-window': 'A matching post was collected outside the run’s evidence window.',
  collected: 'A matching post was collected and dropped before it became evidence, or evidence preparation is still pending.',
};

async function checkResearchStory({ query: input, run, program, items, datasets, readDataset }) {
  const inputText = string(input);
  if (inputText.length < 3 || inputText.length > 500) throw new Error('Enter a story headline or a link of 3 to 500 characters.');
  const query = { url: storyUrl(inputText), tokens: words(inputText).filter((token) => token.length > 1 && !STOP_WORDS.has(token)).slice(0, 16) };
  if (!query.url && (!query.tokens.length || /^https?:/i.test(inputText))) throw new Error('Enter a headline or a valid public story link.');
  const themes = run.discoveredThemes?.length ? run.discoveredThemes : run.themes || [];
  const flagged = new Set(themes.flatMap((theme) => theme.breakingNews?.evidenceIds || []));
  const surfaced = new Set(themes.flatMap((theme) => Array.isArray(theme.evidenceIds) ? theme.evidenceIds : []));
  const retained = new Map(items.flatMap((item) => item.sourceItemId ? [[item.sourceItemId, item]] : []));
  const matches = new Map();
  const rank = Object.keys(REASONS);
  function add(row, evidence, window = run.window || program?.window) {
    const status = evidence
      ? flagged.has(evidence.id) ? 'flagged' : surfaced.has(evidence.id) ? 'in-trend' : evidence.eligible?.discovery === true ? 'eligible' : evidence.eligible?.discovery === false ? 'below-threshold' : 'collected'
      : savedSourceReason(row, window);
    const key = storyUrl(row.url) || row.id;
    if (!key || (matches.has(key) && rank.indexOf(matches.get(key).status) <= rank.indexOf(status))) return;
    matches.set(key, { ...row, id: row.id || key, text: row.text.replace(/\s+/g, ' ').slice(0, 480), status, reason: REASONS[status] });
  }
  for (const item of items) {
    const row = sourceRow(item);
    if (matchesStory(row, query, item.raw || undefined)) add(row, item);
  }
  let skippedRows = false;
  let remaining = SOURCE_ROW_LIMIT;
  for (const dataset of datasets) {
    if (matches.size >= MATCH_LIMIT) break;
    if (!remaining) { skippedRows = true; break; }
    let payload;
    try { payload = await readDataset(dataset.id); } catch (_) { skippedRows = true; continue; }
    const rows = Array.isArray(payload?.items) ? payload.items : [];
    if (!Array.isArray(payload?.items)) skippedRows = true;
    const raws = Array.isArray(payload?.rawItems) && payload.rawItems.length === rows.length ? payload.rawItems : null;
    const jobWindow = run.collectionReceipt?.sourceCoverage?.find((job) => job.jobId === dataset.collectionJobId)?.window;
    const end = Math.min(rows.length, remaining);
    if (end < rows.length) skippedRows = true;
    remaining -= end;
    for (let index = 0; index < end && matches.size < MATCH_LIMIT; index++) {
      const item = rows[index];
      if (!item) continue;
      const raw = item.raw || raws?.[index];
      const row = sourceRow({ ...item, platform: item.platform || dataset.platform, raw });
      if (matchesStory(row, query, raw || undefined)) add(row, retained.get(row.id), jobWindow);
    }
  }
  const results = [...matches.values()].sort((a, b) => rank.indexOf(a.status) - rank.indexOf(b.status)).slice(0, MATCH_LIMIT);
  if (results.length) return { status: results[0].status, summary: SUMMARY[results[0].status], matches: results };
  const source = sourceOfStoryUrl(inputText);
  const groups = (program?.sourceGroups || []).filter((group) => group.enabled);
  const tracked = (group) => group.platform === source.platform && group.targets.some((target) => target.toLowerCase() === source.target);
  if (source && groups.length && !groups.some(tracked) && run.collectionSource === 'apify') return {
    status: 'source-not-tracked', summary: 'This account or community was outside the run’s followed sources. No matching post was found in the saved results.', matches: [],
  };
  if (!items.length && !datasets.length) return { status: 'unavailable', summary: 'This run has no saved source posts to check yet.', matches: [] };
  const receipt = run.collectionReceipt || {};
  const incompletePlatform = source && receipt.sourceCoverage?.some((job) => job.platform === source.platform && job.status !== 'complete');
  const incomplete = skippedRows || receipt.coverageComplete === false || Number(receipt.partialJobs) > 0 || ['queued', 'running', 'failed', 'partial', 'cancelled'].includes(run.status);
  return {
    status: 'not-found',
    summary: incompletePlatform
      ? `No saved post matched. Some ${source.platform === 'x' ? 'X' : 'Reddit'} source jobs had incomplete coverage.`
      : incomplete
      ? 'No saved post matched. The run or its saved source coverage was incomplete.'
      : 'No saved post matched. A missing match cannot establish what was available on the platform at the time.',
    matches: [],
  };
}

module.exports = { checkResearchStory };

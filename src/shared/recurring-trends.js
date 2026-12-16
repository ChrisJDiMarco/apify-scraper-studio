'use strict';

const { createHash } = require('node:crypto');

const list = (value) => Array.isArray(value) ? value : [];
const text = (value) => String(value || '').trim();
const kinds = new Set(['watch', 'resurfacing', 'development']);
const words = (value) => text(value).toLowerCase().replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();
const UNCONFIRMED = /\b(?:alleged|unconfirmed|unsubstantiated|rumou?r(?:ed|s)?|speculat(?:ion|ive))\b/i;

// Paraphrases that both cite just the same one source are one line of evidence.
function soleLink(value) {
  const links = new Set();
  for (const match of text(value).matchAll(/https?:\/\/[^\s<>"]+/g)) {
    try {
      const url = new URL(match[0].replace(/[.),;\]]+$/, ''));
      if (url.username || url.password || /^(?:t\.co|lnkd\.in)$/i.test(url.hostname)) continue;
      url.hash = '';
      for (const key of [...url.searchParams.keys()]) if (/^(?:utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
      url.searchParams.sort();
      links.add(url.href.replace(/\/$/, ''));
    } catch (_) { /* unusable link */ }
  }
  return links.size === 1 ? [...links][0] : '';
}

function fingerprint(post) {
  const identity = text(post?.externalId) || text(post?.url).split('?')[0] || [text(post?.author).toLowerCase(), words(post?.text)].join(':');
  return [post?.platform, post?.type || 'post', identity].join(':');
}

function freshEvidence(theme, posts, previous) {
  const ids = new Set(list(theme.evidenceIds));
  return posts.filter((post) => ids.has(post.id) && post.publishedAt && !previous.has(fingerprint(post)));
}

// Count a reposted statement once, including its author. Keep all cited IDs for source inspection.
function freshCounts(evidence) {
  const distinct = new Set();
  const authors = new Set();
  for (const post of evidence) {
    const body = words(post.text);
    if (!body || distinct.has(body)) continue;
    distinct.add(body);
    const author = words(post.author).replace(/^(?:@|u\/)/, '');
    if (author) authors.add(author);
  }
  return { freshPosts: distinct.size, freshAuthors: authors.size };
}

function resolveEditorial({ theme, proposal, exactId, history = [], posts = [], previous = new Set() }) {
  const related = new Set([...list(proposal?.relatedThemeIds), exactId].filter(Boolean));
  const prior = history.filter((item) => related.has(item.themeId));
  if (!prior.length) return null;
  const fresh = freshEvidence(theme, posts, previous);
  const cited = new Set(list(proposal?.evidenceIds));
  const evidence = fresh.filter((post) => cited.has(post.id));
  const { freshPosts, freshAuthors } = freshCounts(evidence);
  const reason = text(proposal?.reason);
  const newInformation = text(proposal?.newInformation);
  const references = [...new Map(prior.map((item) => [item.themeId, item])).values()].slice(0, 3);
  const result = { reason, freshPosts, freshAuthors, evidenceIds: evidence.map((post) => post.id).slice(0, 12), prior: references };
  if (!kinds.has(proposal?.kind)) return { ...result, kind: 'review', reason: 'Prior coverage exists. Review what is new before writing another report.' };
  if (proposal.kind === 'development') return evidence.length && newInformation
    ? { ...result, kind: 'development', newInformation }
    : { ...result, kind: 'review', reason: 'A possible development needs a fresh source that supports the specific change.' };
  if (proposal.kind === 'resurfacing' && freshPosts >= 4 && freshAuthors >= 3) return { ...result, kind: 'resurfacing' };
  return { ...result, kind: 'watch', reason: proposal.kind === 'resurfacing' ? 'The sample did not contain enough fresh posts from different authors to report renewed discussion.' : reason };
}

function editorialDisposition(theme, posts, previous) {
  const judgement = theme.editorialJudgement;
  const recurrence = theme.editorial;
  if (judgement?.disposition === 'discard') return 'discard';
  if (recurrence?.kind === 'watch') return 'watch';
  if (judgement?.disposition === 'watch') return theme.match?.matched ? 'watch' : 'discard';
  if (!judgement || judgement.disposition !== 'surface' || judgement.risk !== 'none' || !judgement.change ||
      recurrence?.kind === 'review' || UNCONFIRMED.test(`${theme.name} ${judgement.change}`)) return 'watch';
  if (theme.breakingNews) return 'surface';
  const seen = new Set();
  let independent = 0;
  for (const post of freshEvidence(theme, posts, previous)) {
    if (post.isRepost || !/^https:\/\//i.test(post.url || '') || !['post', 'tweet', 'submission', 'article'].includes(post.type || 'post')) continue;
    const author = words(post.author).replace(/^(?:@|u\/)/, '');
    const body = words(post.text);
    if (!author || !body) continue;
    const keys = [`author:${author}`, `text:${body}`, `url:${post.url.split(/[?#]/)[0]}`];
    const primary = soleLink(post.text);
    if (primary) keys.push(`primary:${primary}`);
    if (keys.some(key => seen.has(key))) continue;
    keys.forEach(key => seen.add(key));
    if (++independent >= 2) return 'surface';
  }
  return 'watch';
}

function breakingAlert({ candidate, theme, posts = [], now, previous = new Set() }) {
  if (!candidate || (theme.editorial && theme.editorial.kind !== 'development') || (theme.match?.matched && !theme.editorial)) return null;
  const end = Date.parse(now);
  const event = Date.parse(candidate.eventAt);
  if (!Number.isFinite(event) || event > end || end - event > 48 * 3600000) return null;
  const headline = text(candidate.headline).slice(0, 120);
  const development = text(candidate.development);
  if (!headline || !development || UNCONFIRMED.test(headline)) return null;
  const ids = new Set(list(candidate.evidenceIds));
  const distinct = new Set();
  const accepted = [];
  for (const post of freshEvidence(theme, posts, previous)) {
    const published = Date.parse(post.publishedAt);
    const author = words(post.author);
    const body = words(post.text);
    const identity = fingerprint(post);
    const source = soleLink(post.text);
    if (!ids.has(post.id) || !author || !body || !/^https:\/\//i.test(post.url || '') || !['post', 'tweet', 'submission', 'article'].includes(post.type || 'post')
      || !Number.isFinite(published) || published < event || published > end || distinct.has('author:' + author) || distinct.has('text:' + body) || (source && distinct.has('source:' + source))) continue;
    distinct.add('author:' + author); distinct.add('text:' + body);
    if (source) distinct.add('source:' + source);
    accepted.push({ id: post.id, url: post.url, platform: post.platform, hash: createHash('sha256').update(identity).digest('hex').slice(0, 20) });
  }
  if (accepted.length < 2) return null;
  const eventAt = new Date(event).toISOString();
  const key = createHash('sha256').update(`${eventAt.slice(0, 10)}:${words(headline)}`).digest('hex').slice(0, 20);
  return { key, headline, development, eventAt, evidenceIds: accepted.map((row) => row.id).slice(0, 5), sourceKeys: accepted.map((row) => row.hash).slice(0, 5), sources: accepted.slice(0, 5).map(({ url, platform }) => ({ url, platform })) };
}

module.exports = { editorialDisposition, fingerprint, freshEvidence, freshCounts, resolveEditorial, breakingAlert };

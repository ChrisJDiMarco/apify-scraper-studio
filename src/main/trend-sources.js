'use strict';

const research = require('../shared/research-program');
const { freshCounts } = require('../shared/recurring-trends');

function link(post) {
  if (!post || post.urlBasis === 'parent-post' || !/^https?:\/\//i.test(post.url)) return [];
  const { author, platform, publishedAt, url } = post;
  try {
    const parsed = new URL(url);
    if (parsed.username || parsed.password) return [];
  } catch { return []; }
  return [{ author, platform, publishedAt, url }];
}

// Synthesis numbers identify groups. Batch-local post numbers alone are ambiguous.
function sourceGroups(theme, merged, items) {
  const groups = {};
  const cited = new Set(theme.candidateIds);
  const included = new Set(theme.evidenceIds);
  merged.forEach((candidate, i) => {
    if (!cited.has(candidate.id)) return;
    const links = candidate.evidenceIds.flatMap(id => included.has(id) ? link(items.get(id)) : []);
    if (links.length) groups['c' + (i + 1)] = links;
  });
  return groups;
}

// Reconstruct the original order only when all the validated batches and both counts match.
function legacyCandidates(run, read, items) {
  try {
    const program = read('input.json').program;
    const discovery = run.editorialFlow ? items.map(item => item.publishedAt && item.url && item.author && !item.isRepost
      ? { ...item, eligible: { ...item.eligible, discovery: true } } : item) : items;
    const { batches } = research.buildDiscoveryBatches({ runId: run.id, items: discovery, batchSize: program.discoveryBatchSize });
    const candidates = batches.flatMap(batch => read(batch.id + '.validated.json').candidates);
    const merged = research.mergeCandidates(candidates);
    if (merged.length === run.candidateCount.merged && candidates.length === run.candidateCount.raw) return merged;
  } catch { /* Incomplete or incompatible older run. */ }
  return [];
}

// Only restore a unique continuation of the exact stored prefix from this step of this run.
// Otherwise mark the omission honestly, at a word boundary. Never rewrite the original record.
function restore(value, limits, originals) {
  if (!value || !limits.includes(value.length)) return value;
  const matches = new Set(originals().filter(text => typeof text === 'string').map(text => text.trim()).filter(text => text.startsWith(value)));
  if (matches.size === 1) return [...matches][0];
  if (/[.!?…]["’”)]?$/.test(value)) return value;
  return value.replace(/\S+$/, '').trimEnd().replace(/[,;:]$/, '') + '…';
}

// One pass per historical run. Retain small display patches only, not the raw AI output or the posts.
function createTrendProjection(load) {
  const memo = new WeakMap();
  return function project(run) {
    if (run.type !== 'research' || ['official-search', 'quick-scan'].includes(run.origin)) return run;
    const files = new Map();
    function read(name) {
      if (!files.has(name)) {
        try { files.set(name, load(run.id, name)); } catch { files.set(name, null); }
      }
      return files.get(name);
    }
    function outputs(step, field) {
      return ['', '-repair', '-retry', '-repair-retry'].flatMap(suffix => {
        const rows = read(step + suffix + '.raw.json')?.[field];
        return Array.isArray(rows) ? rows : [];
      });
    }
    const synthesis = () => outputs('theme-synthesis', 'themes');
    const matches = () => outputs('theme-matching', 'matches');
    let posts, merged, items;
    function present(theme) {
      if (memo.has(theme)) return memo.get(theme);
      const copy = { ...theme };
      if (run.editorialFlow) copy.description = restore(theme.description, [5000], () => synthesis().map(row => row?.description));
      if (theme.editorialJudgement) copy.editorialJudgement = { ...theme.editorialJudgement,
        change: restore(theme.editorialJudgement.change, [500], () => synthesis().map(row => row?.editorialJudgement?.change)),
        reason: restore(theme.editorialJudgement.reason, [400], () => synthesis().map(row => row?.editorialJudgement?.reason)) };
      if (theme.editorial) copy.editorial = { ...theme.editorial,
        newInformation: restore(theme.editorial.newInformation, [500, 5000], () => matches().map(row => row?.editorial?.newInformation)),
        reason: restore(theme.editorial.reason, [400], () => matches().map(row => row?.editorial?.reason)) };
      if (theme.breakingNews) copy.breakingNews = { ...theme.breakingNews,
        development: restore(theme.breakingNews.development, [320], () => synthesis().map(row => row?.breakingNews?.development)) };
      const prose = [copy.description, copy.editorialJudgement?.change, copy.editorialJudgement?.reason,
        copy.editorial?.newInformation, copy.editorial?.reason, copy.breakingNews?.development].join(' ');
      const legacy = !theme.sourceGroups && run.candidateCount?.merged && /\bc\d+\b/i.test(prose);
      const direct = /\bevidence-(?!(?:based|backed|driven|led|supported|informed)\b)[\w-]+|https?:\/\/|\b[\da-f]{7,24}\b/i.test(prose);
      const editorial = copy.editorial;
      const recount = editorial?.freshAuthors > editorial?.freshPosts || editorial?.evidenceIds?.length > editorial?.freshPosts;
      if (legacy || direct || recount) {
        if (!posts) {
          const saved = read('evidence.json')?.items;
          items = Array.isArray(saved) ? saved.filter(item => item?.id && (!item.runId || item.runId === run.id)) : [];
          posts = new Map(items.map(item => [item.id, item]));
        }
        if (legacy) {
          merged ??= legacyCandidates(run, read, items);
          copy.sourceGroups = sourceGroups(theme, merged, posts);
        }
        if (direct) {
          const groups = { ...copy.sourceGroups };
          const ids = theme.evidenceIds || [];
          for (const token of new Set(prose.match(/\bevidence-(?!(?:based|backed|driven|led|supported|informed)\b)[\w-]+|\b[\da-f]{7,24}\b/gi))) {
            const key = token.toLowerCase();
            const matching = ids.filter(id => id === key || (key.length >= 7 && id.replace(/^evidence-/, '').startsWith(key)));
            if (matching.length !== 1) continue;
            const links = link(posts.get(matching[0]));
            if (links.length) groups[key] = links;
          }
          for (const id of ids) {
            const post = posts.get(id);
            if (!post?.url || !prose.includes(post.url)) continue;
            const links = link(post);
            if (links.length) groups[post.url] = links;
          }
          if (Object.keys(groups).length) copy.sourceGroups = groups;
        }
        if (recount) {
          const ids = editorial.evidenceIds || [];
          const cited = ids.map(id => posts.get(id)).filter(Boolean);
          if (ids.length && cited.length === ids.length) Object.assign(editorial, freshCounts(cited));
          else if (editorial.freshAuthors > editorial.freshPosts) delete editorial.freshAuthors;
        }
      }
      memo.set(theme, copy);
      return copy;
    }
    return { ...run, themes: run.themes?.map(present), discoveredThemes: run.discoveredThemes?.map(present) };
  };
}

module.exports = { sourceGroups, createTrendProjection };

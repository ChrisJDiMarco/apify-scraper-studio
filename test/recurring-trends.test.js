import { describe, expect, it } from 'vitest';
import recurring from '../src/shared/recurring-trends.js';

const posts = [1, 2, 3, 4, 5].map((number) => ({ id: `p${number}`, externalId: String(number), platform: 'x', type: 'post', author: `author-${number}`, text: `Specific search conversation ${number}`, publishedAt: '2026-11-26' }));
const prior = { themeId: 'prior', runId: 'past-run', title: 'AI Overviews', assetId: 'past-report', at: '2026-11-20' };
const theme = { id: 'next', evidenceIds: posts.map((post) => post.id) };

describe('recurring editorial decision', () => {
  const judge = (decision, options = {}) => recurring.resolveEditorial({
    theme, proposal: { reason: 'Compared with the previous discussion.', relatedThemeIds: ['prior'], ...decision }, history: [prior], posts, ...options,
  });

  it('observes low-signal or repeated conversations without recommending a report', () => {
    expect(judge({ kind: 'watch', evidenceIds: [] })).toMatchObject({ kind: 'watch', prior: [prior] });
    const previous = new Set(posts.map(recurring.fingerprint));
    expect(judge({ kind: 'resurfacing', evidenceIds: theme.evidenceIds }, { previous })).toMatchObject({ kind: 'watch', freshPosts: 0 });
  });

  it('keeps renewed discussion distinct from a sourced factual development', () => {
    expect(judge({ kind: 'resurfacing', evidenceIds: theme.evidenceIds })).toMatchObject({ kind: 'resurfacing', freshPosts: 5, freshAuthors: 5, prior: [prior] });
    expect(judge({ kind: 'development', newInformation: 'The rollout expanded to a new market.', evidenceIds: ['p1', 'invented'] })).toMatchObject({ kind: 'development', evidenceIds: ['p1'], newInformation: 'The rollout expanded to a new market.' });
    expect(judge({ kind: 'development', newInformation: 'Possibly a new rollout.', evidenceIds: ['invented'] })).toMatchObject({ kind: 'review' });
    expect(judge({ kind: 'watch', relatedThemeIds: ['invented'] })).toEqual(null);
  });
});

it('raises breaking news only for a recent development corroborated by independent source posts', () => {
  const now = '2026-11-27T12:00:00Z';
  const newsPosts = posts.map((post) => ({ ...post, url: `https://x.com/${post.author}/status/${post.externalId}` }));
  const candidate = { headline: 'Rollout expands', development: 'The rollout added two markets.', eventAt: '2026-11-26T00:00:00Z', evidenceIds: ['p1', 'p2'] };
  expect(recurring.breakingAlert({ candidate, theme, posts: newsPosts, now })).toMatchObject({ headline: 'Rollout expands', evidenceIds: ['p1', 'p2'] });
  expect(recurring.breakingAlert({ candidate, theme: { ...theme, editorial: { kind: 'resurfacing' } }, posts: newsPosts, now })).toBeNull();
  expect(recurring.breakingAlert({ candidate: { ...candidate, eventAt: '2026-11-24T00:00:00Z' }, theme, posts: newsPosts, now })).toBeNull();
  expect(recurring.breakingAlert({ candidate, theme, posts: newsPosts.map((post) => ({ ...post, author: 'one' })), now })).toBeNull();
  expect(recurring.breakingAlert({ candidate, theme, posts: newsPosts.map((post) => ({ ...post, type: 'repost' })), now })).toBeNull();
  expect(recurring.breakingAlert({ candidate: { ...candidate, headline: 'Rumored reporting rollout' }, theme, posts: newsPosts, now })).toBeNull();
  expect(recurring.breakingAlert({ candidate, theme, posts: newsPosts.map((post, index) => ({ ...post, text: `${post.text} https://search.example/update?utm_source=${index}` })), now })).toBeNull();
});

it('counts the authors of the same deduplicated fresh posts, retaining all cited IDs', () => {
  const duplicate = { ...posts[0], id: 'p6', author: 'another', externalId: '6', text: posts[0].text + ' https://example.com' };
  const evidenceIds = [...theme.evidenceIds, duplicate.id];
  const result = recurring.resolveEditorial({ theme: { ...theme, evidenceIds }, exactId: prior.themeId, history: [prior],
    proposal: { kind: 'resurfacing', evidenceIds }, posts: [...posts, duplicate] });
  expect(result).toMatchObject({ freshPosts: 5, freshAuthors: 5, evidenceIds, kind: 'resurfacing' });
});

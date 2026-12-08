import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import receipt from '../src/shared/research-story-check.js';
import workspace from '../src/main/content-workspace.js';
const { checkResearchStory } = receipt;

const program = { sourceGroups: [{ enabled: true, platform: 'reddit', targets: ['seo'] }] };
const before = { startDate: '2026-12-07', endDate: '2026-12-07' };
const rolling = { startAt: '2026-12-07T12:00:00.000Z', endAt: '2026-12-08T14:00:00.000Z' };
const story = {
  id: 'reddit-row', platform: 'reddit', url: 'https://www.reddit.com/r/SEO/comments/abcd/december_spam_update/',
  title: 'December 2026 Spam Update', text: 'Google announced the rollout.', publishedAt: '2026-12-08T11:19:20.218Z',
};
const post = { ...story, id: 'kept', sourceItemId: story.id, eligible: { discovery: true } };
const datasets = [{ id: 'dataset-1', platform: 'reddit' }];
const check = (input = {}) => checkResearchStory({
  query: 'December spam update', run: { status: 'succeeded', collectionSource: 'apify', window: rolling }, program,
  items: [], datasets, readDataset: async () => ({ items: [story] }), ...input,
});

describe('read-only story check for a research run', () => {
  it('distinguishes a raw Reddit result outside the old UTC days from retained evidence', async () => {
    const result = await check({ run: { window: before } });
    expect(result).toMatchObject({ status: 'outside-window', matches: [{ url: story.url, publishedAt: story.publishedAt }] });
    expect(await check({ items: [post] })).toMatchObject({ status: 'eligible', matches: [{ id: 'kept' }] });
    expect(await check({ items: [{ ...post, eligible: { discovery: false } }] })).toMatchObject({ status: 'below-threshold' });
  });

  it('ties a flag to its exact evidence and matches alternate links to the same post', async () => {
    const result = await check({
      query: 'https://old.reddit.com/r/seo/comments/abcd/renamed/?utm_source=example',
      run: { window: rolling, discoveredThemes: [{ evidenceIds: ['kept'], breakingNews: { evidenceIds: ['kept'] } }] },
      items: [post],
    });
    expect(result).toMatchObject({ status: 'flagged', matches: [{ id: 'kept', status: 'flagged' }] });
    expect(result.matches).toHaveLength(1);
    expect(await check({ run: { window: rolling, themes: [{ evidenceIds: ['kept'], breakingNews: { evidenceIds: ['other'] } }] }, items: [post] })).toMatchObject({ status: 'in-trend' });
  });

  it('finds an official link cited by a social post without requesting the URL', async () => {
    const official = 'https://status.search.google.com/incidents/heo3hA3QQ3rnMjqxFW5z';
    const readDataset = vi.fn(async () => ({
      items: [{ ...story, title: '', text: '' }], rawItems: [{ title: story.title, content: `Google status: ${official}.` }],
    }));
    expect(await check({ query: official, readDataset })).toMatchObject({ status: 'collected', matches: [{ url: story.url }] });
    expect(readDataset).toHaveBeenCalledExactlyOnceWith(datasets[0].id);
  });

  it('matches destination links saved in source metadata and returns the post permalink', async () => {
    const article = 'https://example.com/search-update';
    const xPost = { id: 'x-row', platform: 'x', url: 'https://x.com/search/status/123', text: 'Update: https://t.co/example' };
    const linkedIn = { id: 'li-row', platform: 'linkedin', url: 'https://www.linkedin.com/feed/update/urn:li:activity:123/' };
    const rawItems = [
      { entities: { urls: [{ url: 'https://t.co/example', expanded_url: article + '?utm_source=x' }] } },
      { url_overridden_by_dest: article },
      { article: { url: article } },
    ];
    const result = await check({ query: article, readDataset: async () => ({ items: [xPost, story, linkedIn], rawItems }) });
    expect(result.matches.map(({ url }) => url)).toEqual([xPost.url, story.url, linkedIn.url]);
    expect(result.matches[0]).not.toHaveProperty('raw');
  });

  it('reports untracked sources and incomplete receipts without claiming a platform did not publish the post', async () => {
    expect(await check({ query: 'https://www.reddit.com/r/AskMarketing/comments/wxyz/announcement' })).toMatchObject({ status: 'source-not-tracked' });
    expect(await check({ query: 'not in evidence', run: { window: rolling, status: 'partial' } })).toMatchObject({ status: 'not-found', summary: expect.stringContaining('coverage was incomplete') });
    expect(await check({ datasets: [] })).toMatchObject({ status: 'unavailable' });
    await expect(check({ query: 'https://person:password@example.com/', datasets: [] })).rejects.toThrow(/valid public story link/);
  });

  it('checks only saved datasets connected to the selected run and enforces program scope', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'story-check-'));
    const used = { id: 'dataset-used', platform: 'reddit', workspaceId: 'general' };
    const other = { id: 'dataset-other', platform: 'reddit', workspaceId: 'general' };
    const readDataset = vi.fn(async () => ({ items: [story] }));
    let scope = null;
    try {
      const runAI = vi.fn();
      const api = workspace.createContentWorkspace({ root, runAI, getDatasets: () => [used, other], readDataset, getCallerPrograms: () => scope });
      const saved = api.saveResearchProgram({
        id: 'program-seo', name: 'SEO updates', sourceGroups: [{ platform: 'reddit', targets: ['seo'] }], window: before,
      });
      const run = api.startResearchRun({ programId: saved.id, datasetIds: [used.id] });
      await api.waitForIdle();
      readDataset.mockClear();
      const checked = await api.readStudioRun({ runId: run.id, storyQuery: story.url });
      expect(checked.storyCheck.status).toBe('outside-window');
      expect(readDataset).toHaveBeenCalledExactlyOnceWith(used.id);
      expect(api.readStudioRun({ runId: run.id })).not.toHaveProperty('storyCheck');
      scope = new Set(['another-program']);
      expect(() => api.readStudioRun({ runId: run.id, storyQuery: story.url })).toThrow();
      expect(readDataset).toHaveBeenCalledTimes(1);
      expect(runAI).not.toHaveBeenCalled();
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});

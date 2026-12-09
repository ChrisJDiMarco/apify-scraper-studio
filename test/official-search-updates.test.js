import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import feed from '../src/main/official-search-updates.js';
import workspace from '../src/main/content-workspace.js';
import programScope from '../src/main/program-scope.js';
import fixture from './helpers/research-ai-fixture.js';
import { buildTrendBoard } from '../src/shared/trend-board.js';
import { buildInbox } from '../src/renderer/src/inbox-model.js';

const ID = 'heo3hA3QQ3rnMjqxFW5z';
const updateUrl = `https://status.search.google.com/incidents/${ID}`;
const OTHER_ID = 'AXrqxXXdtSjj3672ux7X';
const NOW = new Date('2026-12-08T15:00:00.000Z');
const update = {
  id: ID, uri: `incidents/${ID}`, begin: '2026-12-08T08:29:00+00:00',
  external_desc: 'December 2026 spam update', affected_products: [{ id: 'rGHU1u87FJnkP6W2GwMi', title: 'Ranking' }],
  most_recent_update: { when: '2026-12-08T08:29:34+00:00', text: 'Released the December 2026 spam update <https://developers.google.com/search/docs/appearance/spam-updates>. The rollout may take up to a week to complete.', status: 'SERVICE_INFORMATION' },
};
const rolledOut = {
  ...update, end: '2026-12-14T08:00:00Z',
  most_recent_update: { when: '2026-12-14T08:15:34Z', text: 'The rollout was complete as of December 14, 2026.', status: 'AVAILABLE' },
};

describe('Google Search official updates', () => {
  it('recognizes the December 8 announcement independently of social collection and refuses untrusted records', () => {
    const records = [
      update,
      { ...update, id: OTHER_ID, uri: 'https://evil.example/seo' },
      { ...update, id: OTHER_ID, uri: `incidents/${OTHER_ID}`, affected_products: [{ title: 'Indexing' }] },
      { ...update, id: OTHER_ID, uri: `incidents/${OTHER_ID}`, external_desc: 'Rumor: December 2026 core update' },
    ];
    expect(feed.normalizeIncidents(records, NOW)).toEqual([{
      id: ID, title: 'December 2026 spam update', issueKey: 'december-2026-spam',
      url: `https://status.search.google.com/incidents/${ID}`, phase: 'started',
      summary: 'Released the December 2026 spam update. The rollout may take up to a week to complete.',
      eventAt: '2026-12-08T08:29:00.000Z', updatedAt: '2026-12-08T08:29:34.000Z',
    }]);
    const announcement = { ...update, most_recent_update: { ...update.most_recent_update, text: 'Preannounced the December 2026 spam update, which will be released later.' } };
    expect(feed.normalizeIncidents([announcement], NOW)[0]).toMatchObject({ phase: 'announced' });
  });

  it('uses the fixed official endpoint and a bounded, non-redirecting request', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify([update]), { headers: { 'content-type': 'application/json; charset=UTF-8' } }));
    expect(await feed.readOfficialSearchUpdates({ fetchImpl, now: NOW })).toHaveLength(1);
    expect(fetchImpl).toHaveBeenCalledWith('https://status.search.google.com/incidents.json', expect.objectContaining({ redirect: 'error', signal: expect.any(AbortSignal) }));
    const oversize = vi.fn(async () => new Response('x'.repeat(1024 * 1024 + 1), { headers: { 'content-type': 'application/json' } }));
    await expect(feed.readOfficialSearchUpdates({ fetchImpl: oversize })).rejects.toThrow('too large');
  });

  it('keeps one durable incident through reposts and changes phase only with official evidence', () => {
    const first = feed.mergeOfficialSearchUpdates([], feed.normalizeIncidents([update], NOW), NOW);
    const later = new Date('2026-12-08T15:15:00.000Z');
    expect(feed.mergeOfficialSearchUpdates(first, feed.normalizeIncidents([update], later), later)).toEqual(first);
    const sameWords = { ...update, most_recent_update: { ...update.most_recent_update, when: '2026-12-08T15:10:00Z' } };
    expect(feed.mergeOfficialSearchUpdates(first, feed.normalizeIncidents([sameWords], later), later)).toEqual(first);
    const completeCheck = new Date('2026-12-14T08:30:00Z');
    expect(feed.mergeOfficialSearchUpdates(first, feed.normalizeIncidents([rolledOut], completeCheck), completeCheck)).toEqual([
      expect.objectContaining({ id: ID, phase: 'complete', firstSeenAt: NOW.toISOString(), activityAt: completeCheck.toISOString() }),
    ]);
    expect(feed.mergeOfficialSearchUpdates([], feed.normalizeIncidents([update], completeCheck), completeCheck)).toEqual([]);
  });

  it('polls only for opted-in programs and projects alerts within the workspace and viewer’s programs', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-official-search-'));
    try {
      let now = NOW;
      const readOfficialSearchUpdates = vi.fn(async ({ now: readAt }) => feed.normalizeIncidents([update], readAt));
      const runAI = vi.fn();
      const host = workspace.createContentWorkspace({ root, runAI, clock: () => now, readOfficialSearchUpdates });
      const program = host.saveResearchProgram({ id: 'program-semrush', name: 'Semrush market' });
      await host.checkOfficialSearchUpdates();
      expect(readOfficialSearchUpdates).not.toHaveBeenCalled();
      host.saveResearchProgram({ ...program, officialSearchUpdates: true });
      host.saveResearchProgram({ id: 'program-unrelated', name: 'Unrelated' });
      await Promise.all([host.checkOfficialSearchUpdates(), host.checkOfficialSearchUpdates()]);
      expect(readOfficialSearchUpdates).toHaveBeenCalledOnce();
      expect(host.publicState().officialSearchUpdates).toMatchObject([{ id: ID, programIds: ['program-semrush'] }]);
      expect(programScope.scopeStudio(host.publicState(), new Set(['program-unrelated'])).officialSearchUpdates).toEqual([]);
      expect(programScope.scopeStudio(host.publicState(), new Set(['program-semrush'])).officialSearchUpdates).toMatchObject([{ id: ID, programIds: ['program-semrush'] }]);
      host.selectContentWorkspace('semrush');
      expect(host.publicState().officialSearchUpdates).toBeUndefined();
      now = new Date('2026-12-08T15:15:01.000Z');
      await host.checkOfficialSearchUpdates();
      expect(readOfficialSearchUpdates).toHaveBeenCalledTimes(2);
      const restarted = workspace.createContentWorkspace({ root, runAI, clock: () => now });
      restarted.selectContentWorkspace('general');
      expect(restarted.publicState().officialSearchUpdates).toMatchObject([{ id: ID, programIds: ['program-semrush'] }]);
      now = new Date('2026-12-08T15:31:00.000Z');
      restarted.saveResearchProgram({ ...program, officialSearchUpdates: false });
      expect(restarted.publicState().officialSearchUpdates).toBeUndefined();
      expect(runAI).not.toHaveBeenCalled();
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it('creates one verified review card without starting collection or paid work, then writes reports after approval', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-official-trend-'));
    try {
      let now = NOW;
      const collect = vi.fn();
      const runAI = vi.fn(async (request) => ({ output: fixture.researchOutput(request), receipt: { costUsd: 0.001, provider: 'fixture', paid: false } }));
      const deps = { root, collect, runAI, clock: () => now, readOfficialSearchUpdates: async () => feed.normalizeIncidents([now > NOW ? rolledOut : update], now) };
      const host = workspace.createContentWorkspace(deps);
      const program = host.saveResearchProgram({ id: 'program-search', name: 'Search market', officialSearchUpdates: true, autoApproveThemes: true });
      await host.checkOfficialSearchUpdates();
      const [run] = host.publicState().researchRuns;
      const [theme] = run.discoveredThemes;
      expect(theme.breakingNews).toMatchObject({ officialUpdateId: ID, updatedAt: '2026-12-08T08:29:34.000Z' });
      expect(buildTrendBoard(host.publicState()).cards).toMatchObject([{ name: update.external_desc, stage: 'potential', evidenceCount: 1 }]);
      const inbox = buildInbox({ state: { contentStudio: host.publicState() }, viewer: { role: 'editor', allowed: ['readTrendHistory'] }, now: now.getTime() }).items;
      expect(inbox).toContainEqual(expect.objectContaining({ kind: 'official-update', relatedTarget: expect.objectContaining({ id: theme.id, runId: run.id }) }));
      expect(() => host.checkResearchIdle({ programId: program.id })).not.toThrow();
      expect(() => host.continueResearchRun({ runId: run.id })).toThrow('Approve the research themes first.');
      expect(collect).not.toHaveBeenCalled(); expect(runAI).not.toHaveBeenCalled();
      host.decideResearchTheme({ runId: run.id, themeId: theme.id, decision: 'passed' });
      now = new Date('2026-12-14T08:30:00Z');
      const restarted = workspace.createContentWorkspace(deps);
      await restarted.checkOfficialSearchUpdates();
      expect(restarted.publicState().researchRuns).toMatchObject([{ id: run.id, decisions: { [theme.id]: 'passed' }, discoveredThemes: [{ id: theme.id, description: expect.stringContaining('Rollout complete') }] }]);
      expect(restarted.readTrendPosts({ runId: run.id, themeId: theme.id })).toMatchObject([{ platform: 'google', url: updateUrl }]);
      restarted.approveResearchThemes({ runId: run.id, themes: [theme.id] });
      restarted.continueResearchRun({ runId: run.id });
      await restarted.waitForIdle();
      const done = restarted.readStudioRun({ runId: run.id });
      expect(done.status, done.message).toBe('succeeded');
      expect(collect).not.toHaveBeenCalled();
      expect(runAI.mock.calls.map(([request]) => fixture.stageOf(request))).toEqual(['trend-report', 'toolkit']);
      const report = restarted.publicState().assets.find(asset => asset.deliverableId === 'evidence-report');
      expect(restarted.readStudioAsset({ assetId: report.id }).markdown).toContain(updateUrl);
      expect(runAI.mock.calls[0][0].prompt).toContain('OFFICIAL GOOGLE ANNOUNCEMENT');
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });

  it('pairs corroborating discussion with the official event and leaves a distinct story from the same source visible', () => {
    const official = feed.mergeOfficialSearchUpdates([], feed.normalizeIncidents([update], NOW), NOW).map((row) => ({ ...row, programIds: ['semrush'] }));
    const news = { key: 'social-claim', headline: 'Google starts rolling out the December 2026 spam update', eventAt: '2026-12-08T08:30:00Z', detectedAt: '2026-12-08T11:00:00Z', sourceKeys: ['post-a'] };
    const separate = { ...news, key: 'second-update', headline: 'Google launches a new AI reporting dashboard' };
    const research = { id: 'run-a', status: 'running', programId: 'semrush', discoveredThemes: [{ id: 'follow-up', breakingNews: news }, { id: 'other', breakingNews: separate }] };
    const state = { contentStudio: { programs: [{ id: 'semrush' }], officialSearchUpdates: official, researchRuns: [research] } };
    const editor = { role: 'editor', allowed: ['readTrendHistory'] };
    const results = buildInbox({ state, viewer: editor, now: NOW.getTime() }).items;
    expect(results).toMatchObject([
      { kind: 'official-update', title: 'Official update · December 2026 spam update', target: { kind: 'official-update', id: ID }, relatedTarget: { kind: 'trend', id: 'follow-up' } },
      { kind: 'breaking-news', title: 'Possible breaking news · Google launches a new AI reporting dashboard' },
    ]);
    const socialOnly = { contentStudio: { ...state.contentStudio, officialSearchUpdates: [] } };
    expect(buildInbox({ state: socialOnly, viewer: editor, now: NOW.getTime() }).items.filter(({ kind }) => kind === 'breaking-news')).toHaveLength(2);
    expect(buildInbox({ state, viewer: { role: 'editor', allowed: [] }, now: NOW.getTime() }).items).toEqual([]);
  });
});

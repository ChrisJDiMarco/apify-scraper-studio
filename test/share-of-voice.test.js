import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import voice from '../src/shared/share-of-voice.js';
import workspace from '../src/main/content-workspace.js';

const roots = [];
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true }); });
const track = { enabled: true, source: 'program', terms: ['AI search'], brands: [{ name: 'Semrush', aliases: ['Semrush One'] }, { name: 'Moz' }] };
const post = (externalId, text, platform = 'x', publishedAt = '2026-11-25T00:00:00Z') => ({ externalId, text, platform, publishedAt, author: 'Reader', url: `https://example.com/${externalId}` });

describe('program Share of Conversation', () => {
  it('deduplicates posts and counts one mention per brand while retaining unbranded topic posts', () => {
    const together = post('a', 'AI SEARCH with Semrush One and Moz. Semrush again.');
    const rows = [together, together, post('b', 'AI search with Mozilla'), post('c', 'AI search with Moz', 'linkedin'), post('d', 'Semrush alone'), post('e', 'AI search with Semrush', 'reddit', '2026-11-24T23:59:59Z')].map(voice.normalizePost);
    const config = voice.validateTracking(track);
    const summary = voice.trackingSummary(config, rows, { start: '2026-11-25', end: '2026-11-25' });
    expect(summary.postsCount).toBe(3);
    expect(summary.brandCounts).toEqual([1, 2]);
    expect(summary.platformCounts).toEqual({ x: 2, linkedin: 1, reddit: 0 });
    expect(summary.series).toEqual([{ date: '2026-11-25', posts: 3, brands: [1, 2] }]);
    const filtered = voice.trackingSummary(config, rows, { platform: 'x', brand: 1 });
    expect(filtered.postsCount).toBe(2);
    expect(filtered.posts.map(({ id }) => id)).toEqual(['x:a']);
    expect(() => voice.trackingSummary(config, rows, { start: '2026-02-31' })).toThrow('valid UTC');
  });

  it('validates imported platforms, date and post type and ignores malformed or repeated rows', () => {
    const csv = [
      'Post ID,Platform,Published At,Text,URL,Type',
      '1,Twitter,2026-11-25,"AI search, Semrush",https://x.com/example/status/1,post',
      '1,X,2026-11-25,AI search Semrush,https://x.com/example/status/1,post',
      '2,Reddit,2026-11-25,AI search discussion,javascript:alert(1),post',
      '3,Reddit,2026-11-25,AI search reply,,comment',
      '4,Reddit,,AI search,,post',
    ].join('\n');
    const result = voice.csvPosts(csv);
    expect(result.posts.map((row) => [row.id, row.url])).toEqual([['x:1', 'https://x.com/example/status/1'], ['reddit:2', '']]);
    expect(result.duplicates).toBe(1);
    expect(result.skipped).toBe(2);
    expect(voice.normalizePost(post('invalid', 'AI search', 'x', '2026-02-31T12:00:00Z'))).toBeNull();
    expect(voice.normalizePost(post('utc', 'AI search', 'x', '2026-11-25 12:15:00')).publishedAt).toBe('2026-11-25T12:15:00.000Z');
    expect(() => voice.validateTracking({ ...track, brands: [{ name: 'Semrush' }, { name: 'Other', aliases: ['SEMRUSH'] }] })).toThrow('only one tracked brand');
  });

  it('uses a platform-specific denominator and drills into posts without changing dashboard totals', () => {
    const config = voice.validateTracking({ ...track, terms: ['AI search', 'AI Overviews'] });
    const rows = [
      post('a', 'Semrush and Moz on AI search and AI Overviews', 'linkedin'),
      post('b', 'Moz on AI Overviews', 'x'),
      post('c', 'AI search advice', 'linkedin'),
      post('d', 'Moz on AI search', 'linkedin'),
    ].map(voice.normalizePost);
    const result = voice.trackingSummary(config, rows, { days: 1, topic: 1, brand: 1, postPlatform: 'linkedin' });
    expect(result.brandCounts).toEqual([1, 3]);
    expect(result.brandPlatformCounts).toEqual({ linkedin: [1, 2], x: [0, 1], reddit: [0, 0] });
    expect(result.topics).toEqual([
      { term: 'AI search', posts: 3, platforms: { linkedin: 3, x: 0, reddit: 0 } },
      { term: 'AI Overviews', posts: 2, platforms: { linkedin: 1, x: 1, reddit: 0 } },
    ]);
    expect(result.postsCount).toBe(4);
    expect(result.matches).toBe(1);
    expect(result.posts.map(({ id }) => id)).toEqual(['linkedin:a']);
  });

  it('compares equal periods only when both have daily source coverage on the same platforms', () => {
    const config = voice.validateTracking(track);
    const rows = [
      post('a', 'AI search in Semrush on Monday', 'x', '2026-11-25'),
      post('b', 'AI search and Moz', 'x', '2026-11-24'),
      post('c', 'An unrelated post gives coverage without a mention', 'reddit', '2026-11-25'),
      post('d', 'AI search and Moz', 'reddit', '2026-11-24'),
    ].map(voice.normalizePost);
    expect(voice.trackingSummary(config, rows, { days: 1 }).comparison).toEqual({
      start: '2026-11-24', end: '2026-11-24', platforms: ['x', 'reddit'], postsCount: 2, brandCounts: [0, 2], topicCounts: [2],
    });
    expect(voice.trackingSummary(config, rows.slice(0, -1), { days: 1 }).comparison).toBeNull();
    expect(voice.trackingSummary(config, rows.slice(0, -1), { days: 1, platform: 'x' }).comparison?.brandCounts).toEqual([0, 1]);
    expect(voice.trackingWindow({ days: 14 }, '2026-11-25').start).toBe('2026-11-12');
  });

  it('counts uncapped stored collection rows only for the selected program', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-tests-')); roots.push(root);
    const base = { root, runAI: async () => { throw new Error('No AI is needed for tracking.'); }, defaultWorkspaceId: 'semrush' };
    const service = workspace.createContentWorkspace(base);
    service.saveResearchProgram({ id: 'ai-search', name: 'AI Search', workspaceId: 'semrush' });
    service.saveShareOfVoice({ programId: 'ai-search', config: track });
    const filename = path.join(root, 'state.json');
    const saved = JSON.parse(fs.readFileSync(filename, 'utf8'));
    saved.researchRuns = [
      { id: 'main-run', programId: 'ai-search', workspaceId: 'semrush', counts: { retained: 1 }, window: { startDate: '2026-11-24', endDate: '2026-11-25' } },
      { id: 'later-run', programId: 'ai-search', workspaceId: 'semrush', window: { startDate: '2026-11-25', endDate: '2026-11-26' } },
      { id: 'manual-run', programId: 'ai-search', workspaceId: 'semrush' },
      { id: 'old-run', programId: 'ai-search', workspaceId: 'semrush', stage: 'collecting', status: 'failed', updatedAt: '2026-11-10T08:00:00Z', window: { startDate: '2026-11-01', endDate: '' } },
      { id: 'quick', programId: 'ai-search', workspaceId: 'semrush', origin: 'quick-scan' },
      { id: 'other-run', programId: 'other', workspaceId: 'semrush' },
    ];
    fs.writeFileSync(filename, JSON.stringify(saved));
    const manualRun = path.join(root, 'runs', 'manual-run');
    fs.mkdirSync(manualRun, { recursive: true });
    fs.writeFileSync(path.join(manualRun, 'input.json'), JSON.stringify({ datasetIds: ['attached', 'data-other-run', 'wrong-workspace', 'missing-index-entry'] }));
    const datasets = ['main-run', 'later-run', 'old-run', 'quick', 'other-run'].map((run) => ({ id: 'data-' + run, researchRunId: run, workspaceId: 'semrush', platform: run === 'old-run' ? 'linkedin' : 'x' }));
    datasets.push({ id: 'wrong-workspace', researchRunId: 'main-run', workspaceId: 'general', platform: 'x' });
    datasets.push({ id: 'attached', workspaceId: 'semrush', platform: 'reddit' });
    datasets.find((row) => row.id === 'data-old-run').createdAt = '2026-11-10T07:00:00Z';
    const duplicate = post('once', 'AI search in Semrush');
    const rows = {
      'data-main-run': [duplicate, post('two', 'AI search'), post('prior', 'Content that gives coverage for the previous day', 'x', '2026-11-24'), post('outside', 'AI search in Moz', 'x', '2026-11-30')],
      'data-later-run': [duplicate, post('three', 'AI search in Moz')],
      'data-old-run': [post('old-post', 'AI search in Moz', 'linkedin', '2026-11-05')],
      'data-other-run': [post('different-program', 'AI search in Moz')],
      attached: [post('imported-in-run', 'AI search', 'reddit')],
    };
    const opened = [];
    let caps = ['*'];
    const reopened = workspace.createContentWorkspace({ ...base, getCallerCapabilities: () => caps, getDatasets: () => datasets, readDataset: (id) => { opened.push(id); return { items: rows[id] || [] }; } });
    expect(() => reopened.startResearchRun({ programId: 'ai-search', datasetIds: ['data-other-run'] })).toThrow('from this program');
    expect(reopened.publicState().availableDatasets.find((row) => row.id === 'data-other-run')).toMatchObject({ programId: 'other' });
    const result = await reopened.readShareOfVoice({ programId: 'ai-search' });
    expect(opened).toEqual(['data-main-run', 'data-later-run', 'data-old-run', 'attached']);
    expect(result.postsCount).toBe(4);
    expect(result.brandCounts).toEqual([1, 1]);
    expect(result.lastDate).toBe('2026-11-25');
    expect(result.coverage).toMatchObject({ platforms: ['x', 'reddit'], failed: 0, datasets: 3 });
    expect((await reopened.readShareOfVoice({ programId: 'ai-search', platform: 'reddit' })).postsCount).toBe(1);
    expect(opened).toHaveLength(4);
    const fixed = await reopened.readShareOfVoice({ programId: 'ai-search', platform: 'x', start: '2026-11-25', end: '2026-11-25' });
    expect(fixed.comparison).toMatchObject({ start: '2026-11-24', end: '2026-11-24', brandCounts: [0, 0] });
    expect(result).toMatchObject({ canReadPosts: true, posts: expect.arrayContaining([expect.objectContaining({ author: 'Reader', url: 'https://example.com/once' })]) });
    caps = ['core', 'readAssets'];
    const aggregate = await reopened.readShareOfVoice({ programId: 'ai-search', collectionSample: true, candidate: track });
    expect(aggregate).toMatchObject({ canReadPosts: false, postsCount: result.postsCount, brandCounts: result.brandCounts, series: result.series, posts: [] });
    expect(JSON.stringify(aggregate)).not.toMatch(/Reader|example\.com|Semrush on AI search/);
  });

  it('persists imported history and settings through ordinary saves and scopes reads to the assigned program and workspace', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-tests-')); roots.push(root);
    const options = { root, runAI: async () => { throw new Error('No AI is needed for tracking.'); }, defaultWorkspaceId: 'semrush', clock: () => new Date('2026-11-25T12:00:00Z') };
    let scope = null;
    let caps = ['managePrograms'];
    const create = () => workspace.createContentWorkspace({ ...options, getCallerPrograms: () => scope, getCallerCapabilities: () => caps });
    let service = create();
    service.saveResearchProgram({ id: 'ai-search', name: 'AI Search', workspaceId: 'semrush' });
    const config = service.saveShareOfVoice({ programId: 'ai-search', config: { ...track, source: 'import' } });
    const csv = 'post_id,platform,published_at,text,author,url\n1,x,2026-11-25,Semrush on AI search,Fixture Author,https://example.com/private\n2,reddit,2026-11-25,Moz on AI search,,\n3,linkedin,2026-11-25,AI search discussion,,';
    expect(service.importShareOfVoice({ programId: 'ai-search', csv }).added).toBe(3);
    expect(service.importShareOfVoice({ programId: 'ai-search', csv }).added).toBe(0);
    service.saveResearchProgram({ id: 'ai-search', name: 'AI Search market', workspaceId: 'semrush' });
    service.saveResearchProgram({ id: 'other', name: 'Other program', workspaceId: 'semrush' });
    service.importSetup({ bundle: service.exportSetup() });
    service = create();
    expect((await service.readShareOfVoice({ programId: 'ai-search' })).settings.revision).toBe(config.revision);
    scope = new Set(['ai-search']);
    expect(() => service.saveResearchProgram({ id: 'other', name: 'Attempted change', workspaceId: 'semrush' })).toThrow('unavailable');
    expect(service.saveResearchProgram({ id: 'ai-search', name: 'AI Search', workspaceId: 'semrush' }).name).toBe('AI Search');
    expect(() => service.saveShareOfVoice({ programId: 'ai-search', config: track, revision: 'old-revision' })).toThrow('Reopen');
    scope = new Set(['ai-search']); caps = [];
    const assigned = await service.readShareOfVoice({ programId: 'ai-search' });
    expect(assigned.postsCount).toBe(3);
    expect(assigned.brandCounts).toEqual([1, 1]);
    expect(assigned.settings.brands[0]).toEqual({ name: 'Semrush' });
    expect(assigned).toMatchObject({ canReadPosts: false, posts: [] });
    expect(JSON.stringify(assigned)).not.toMatch(/Fixture Author|example\.com|Semrush on AI search/);
    expect(await service.readShareOfVoiceOverview()).toMatchObject({ rows: [{ id: 'ai-search', posts: 3 }] });
    caps = ['readResearch'];
    const boot = await service.readShareOfVoiceOverview({ includeDefaultReport: true });
    expect(boot.defaultReport).toMatchObject({
      programId: 'ai-search',
      data: { canReadPosts: true, postsCount: 3, brandCounts: [1, 1], posts: [], series: expect.any(Array) },
    });
    expect(JSON.stringify(boot)).not.toMatch(/Fixture Author|example\.com|Semrush on AI search/);
    expect(await service.readShareOfVoice({ programId: 'ai-search' })).toMatchObject({
      canReadPosts: true,
      posts: expect.arrayContaining([expect.objectContaining({ author: 'Fixture Author', text: 'Semrush on AI search', url: 'https://example.com/private' })]),
    });
    scope.clear();
    await expect(service.readShareOfVoice({ programId: 'ai-search' })).rejects.toThrow('unavailable');
    scope = null;
    await expect(service.withWorkspace('general', () => service.readShareOfVoice({ programId: 'ai-search' }))).rejects.toThrow('selected workspace');
  });
});

describe('Head-to-head index', () => {
  it('weights eligible program scores equally and counts only outright leads', () => {
    const report = (own, rivals, postsCount = 100) => ({
      settings: { enabled: true, brands: ['Own', ...rivals.map((_, index) => `Rival ${index + 1}`)].map((name) => ({ name })) },
      brandCounts: [own, ...rivals], postsCount,
    });
    const rows = [
      voice.indexRow({ id: 'a', name: 'A' }, report(20, [10, 8])),
      voice.indexRow({ id: 'b', name: 'B' }, report(0, [2000], 2500)),
      voice.indexRow({ id: 'c', name: 'C' }, report(6, [6])),
      voice.indexRow({ id: 'd', name: 'D' }, report(2, [0], 7)),
      voice.indexRow({ id: 'e', name: 'E' }, report(10, [])),
    ];
    expect(rows.map((row) => row.status)).toEqual(['measured', 'measured', 'measured', 'insufficient', 'conversation']);
    expect(rows[0]).toMatchObject({ rank: 1, own: 20, strongest: 10, mentions: 38 });
    expect(rows[0].score).toBeCloseTo(66.6667);
    expect(voice.indexSummary(rows)).toEqual({ score: 39, leading: 1, measured: 3, total: 5 });
  });
});

describe('derived tracking and program access', () => {
  it('uses saved post language and workspace brand profiles, and preserves manual tracking on retry', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-setup-')); roots.push(root);
    const base = { root, runAI: async () => {}, defaultWorkspaceId: 'semrush' };
    const setup = workspace.createContentWorkspace(base);
    setup.saveResearchProgram({ id: 'focus', name: 'Semrush market', query: 'How practitioners discuss AI search', workspaceId: 'semrush' });
    const filename = path.join(root, 'state.json');
    const saved = JSON.parse(fs.readFileSync(filename, 'utf8'));
    saved.researchRuns = [{ id: 'first-run', programId: 'focus', workspaceId: 'semrush' }];
    fs.writeFileSync(filename, JSON.stringify(saved));
    const calls = [];
    const service = workspace.createContentWorkspace({
      ...base,
      getDatasets: () => [{ id: 'posts', researchRunId: 'first-run', workspaceId: 'semrush', platform: 'x' }],
      readDataset: () => ({ items: [post('a', 'AI search with Semrush'), post('b', 'AI search with Moz')] }),
      voiceProfiles: () => [{ name: 'Semrush market', competitors: [{ name: 'Moz', domain: 'moz.com' }] }],
      suggestVoiceTracking: async (context) => { calls.push(context); return { clearFocus: true, terms: ['Semrush', 'AI search'], aliases: [], competitors: [] }; },
    });
    const results = await Promise.all([service.configureShareOfVoice({ programId: 'focus' }), service.configureShareOfVoice({ programId: 'focus' })]);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ brand: 'Semrush', competitors: [{ name: 'Moz' }], sample: expect.arrayContaining([{ platform: 'x', text: 'AI search with Moz' }]) });
    expect(results[0]).toMatchObject({ status: 'configured', sample: { posts: 2 } });
    const report = await service.readShareOfVoice({ programId: 'focus' });
    expect(report.settings).toMatchObject({ terms: ['AI search'], brands: [{ name: 'Semrush' }, { name: 'Moz' }] });
    service.saveShareOfVoice({ programId: 'focus', revision: report.settings.revision, config: { ...track, enabled: false } });
    expect(await service.configureShareOfVoice({ programId: 'focus' })).toEqual({ status: 'configured' });
    expect((await service.readShareOfVoice({ programId: 'focus' })).settings.enabled).toBe(false);
    expect(calls).toHaveLength(1);
  });

  it('uses a common UTC window and excludes forbidden programs before scoring', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-overview-')); roots.push(root);
    let allowed = null;
    const service = workspace.createContentWorkspace({ root, runAI: async () => {}, defaultWorkspaceId: 'semrush', clock: () => new Date('2026-11-30'), getCallerPrograms: () => allowed });
    for (const [id, day, brand] of [['mine', '2026-11-02', 'Semrush'], ['other', '2026-11-29', 'Moz'], ['old', '2026-10-31', 'Semrush']]) {
      service.saveResearchProgram({ id, name: id, workspaceId: 'semrush' });
      service.saveShareOfVoice({ programId: id, config: { ...track, source: 'import' } });
      const csv = ['Post ID,Platform,Published At,Text', ...Array.from({ length: 10 }, (_, i) => `${i},X,${day},AI search with ${brand}`)].join('\n');
      service.importShareOfVoice({ programId: id, csv });
    }
    expect(await service.readShareOfVoiceOverview()).toMatchObject({ start: '2026-11-01', end: '2026-11-30', score: 50, leading: 1, measured: 2 });
    expect(await service.readShareOfVoiceOverview({ days: 7 })).toMatchObject({ start: '2026-11-24', end: '2026-11-30', score: 0, leading: 0, measured: 1 });
    expect(await service.readShareOfVoiceOverview({ days: 30 })).toMatchObject({ score: 50, leading: 1, measured: 2 });
    allowed = new Set(['mine']);
    expect(await service.readShareOfVoiceOverview()).toMatchObject({ score: 100, total: 1, rows: [{ id: 'mine', status: 'measured' }] });
  });
});

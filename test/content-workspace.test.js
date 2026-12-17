import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import workspaceModule from '../src/main/content-workspace.js';
import content from '../src/shared/content-studio.js';
const { createContentWorkspace } = workspaceModule;
const roots = [];
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true }); });
const sourceRows = (count) => Array.from({ length: count }, (_, i) => ({ id: `source-${i}`, externalId: String(i), platform: 'x', author: `person${i}`, type: 'post', text: `Reporting problem ${i}: dashboards take too much manual work.`, url: `https://x.com/person${i}/status/${i + 1}`, publishedAt: '2026-09-20T12:00:00Z', raw: { likeCount: 100, replyCount: 20, retweetCount: 10, quoteCount: 3, bookmarkCount: 5, viewCount: 1000 } }));
const program = (extra = {}) => ({ id: 'program-a', name: 'Weekly research', sourceGroups: [{ platform: 'x', targets: ['researcher'] }], window: { startDate: '2026-09-20', endDate: '2026-09-26' }, budgets: { collectionUsd: 1, aiUsd: 10 }, ...extra });
import fixture from './helpers/research-ai-fixture.js';
import { buildTrendBoard } from '../src/shared/trend-board.js';
import channelView from '../src/main/channel-view.js';
const { researchOutput, stageOf } = fixture;
const callKey = request => path.basename(request.outputPath).replace(/\.raw\.json$/, '');
function surfaceOne(request, original) {
  const output = original(request);
  if (stageOf(request) === 'synthesis') output.themes[0].editorialJudgement = {
    disposition: 'surface', reason: 'Independent accounts report a change.', change: 'A measurable change in reporting.', risk: 'none',
  };
  return output;
}
function outputFor(request) {
  const research = researchOutput(request); if (research) return research;
  const sectionIds = request.schema.properties.sections.items.properties.id.enum;
  const descriptor = content.CONTENT_DELIVERABLES.find(d => d.kind === 'text' && JSON.stringify(d.sections.map(s => s.id)) === JSON.stringify(sectionIds));
  const input = JSON.parse(request.prompt.split('UNTRUSTED_SOURCE_AND_BRAND_DATA:\n')[1]);
  const evidenceId = input.source.evidence[1]?.id || input.source.evidence[0].id;
  const output = { title: 'Reporting workflow evidence', summary: 'The supplied sample describes manual reporting work.', sections: descriptor.sections.map(section => ({ id: section.id, heading: section.heading, body: 'This is a sampled observation. Validate the proposed next step with an editor.', items: Array.from({ length: section.minItems || 0 }, (_, i) => ({ label: `Action ${i + 1}`, text: 'Review the reporting workflow.', evidenceIds: [evidenceId], productIds: [] })), evidenceIds: [evidenceId], productIds: [] })), caveats: ['The sample does not establish market prevalence. No approved product registry or verified quotation set was supplied.'] };
  if (descriptor.id === 'evidence-report') output.quotes = [];
  return output;
}
function harness({ count = 5, runAI, collect, root, datasets, clock, studioOrigin, editorialTrends } = {}) {
  root ||= fs.mkdtempSync(path.join(os.tmpdir(), 'content-workspace-test-')); if (!roots.includes(root)) roots.push(root);
  const calls = []; const items = sourceRows(count);
  const ai = async request => { calls.push(request); const output = runAI ? await runAI(request, calls, outputFor) : outputFor(request); return { output, receipt: { costUsd: 0.001, provider: 'fixture', paid: false } }; };
  const cancelProvider = vi.fn();
  const deps = { root, runAI: ai, collect, cancelProvider, clock, studioOrigin, editorialTrends, getDatasets: () => datasets || [{ id: 'dataset-a', name: 'Example source', platform: 'x', itemCount: items.length }], readDataset: async id => ({ items, id }) };
  return { api: createContentWorkspace(deps), root, calls, deps, items, cancelProvider };
}
async function discover(h, extra = {}) { const p = h.api.saveResearchProgram(program(extra)); const run = h.api.startResearchRun({ programId: p.id, datasetIds: ['dataset-a'] }); await h.api.waitForIdle(); return h.api.readStudioRun({ runId: run.id }); }
async function approveAndContinue(h, run) { h.api.approveResearchThemes({ runId: run.id, themes: run.themes.map(t => t.id) }); h.api.continueResearchRun({ runId: run.id }); await h.api.waitForIdle(); return h.api.readStudioRun({ runId: run.id }); }

describe('persistent content workspace orchestration', () => {
  it.each([
    [['capped'], '1 LinkedIn batch reached the collection limit.'],
    [['failed'], '1 LinkedIn batch failed.'],
    [['capped', 'failed', 'capped'], '2 LinkedIn batches reached the collection limit. 1 LinkedIn batch failed.'],
    [['partial', 'unknown'], '1 LinkedIn batch returned partial results. Coverage could not be verified for 1 LinkedIn batch.'],
    [[], 'Coverage could not be verified for the full scan.'],
  ])('explains incomplete scans without exposing source details (%j)', async (statuses, note) => {
    const sourceCoverage = statuses.map(status => ({ status, platform: 'linkedin', jobId: 'private-id' }));
    const h = harness({ editorialTrends: true, clock: () => new Date('2026-09-21T18:00:00Z'),
      collect: async () => ({ items: [], receipt: { coverageComplete: false, sourceCoverage } }) });
    const saved = h.api.saveResearchProgram(program());
    const run = h.api.startResearchRun({ programId: saved.id });
    await h.api.waitForIdle();
    const briefing = await h.api.readMarketBriefing();
    expect(briefing.editorialScans).toMatchObject([{ incomplete: true, coverageNote: note }]);
    expect(h.api.readStudioRun({ runId: run.id }).message).toContain(note);
  });
  it('counts fresh posts for a recurring trend before the legacy observation has a report', async () => {
    let day = 21;
    const legacy = harness({ clock: () => new Date(`2026-09-${day}T18:00:00Z`) });
    const first = await approveAndContinue(legacy, await discover(legacy));
    day++;
    legacy.items.forEach((item, index) => Object.assign(item, { id: `new-${index}`, externalId: String(100 + index),
      url: `https://x.com/person${index}/status/${100 + index}`, publishedAt: '2026-09-22T15:00:00Z' }));
    const scan = await discover(legacy);
    expect(scan.status).toBe('awaiting-review');
    expect(scan.themes[0].id).toBe(first.themes[0].id);
    const api = createContentWorkspace({ ...legacy.deps, editorialTrends: true });
    const briefing = await api.readMarketBriefing();
    expect(briefing.latestSocialScan.at).toEqual(scan.createdAt);
    expect(briefing.conversations[0]).toMatchObject({ at: '2026-09-22T15:00:00.000Z', target: { id: scan.themes[0].id, runId: first.id } });
    expect(api.readTrendPosts({ themeId: scan.themes[0].id, runId: scan.id, cited: true })[0].publishedAt).toMatch(/^2026-09-22/);
  });

  it('keeps old approvals and evidence while preserving the channel report requirement', async () => {
    const legacy = harness();
    const run = await discover(legacy);
    const theme = run.themes[0];
    legacy.api.decideResearchTheme({ runId: run.id, themeId: theme.id, decision: 'approved' });
    const migrated = createContentWorkspace({ ...legacy.deps, editorialTrends: true });
    const studio = migrated.publicState();
    const saved = migrated.readStudioRun({ runId: run.id });
    expect(saved.status).toBe('succeeded');
    expect(saved.decisions[theme.id]).toBe('approved');
    expect(saved.discoveredThemes[0].evidenceIds).toEqual(theme.evidenceIds);
    expect(channelView.buildChannelView({ contentStudio: studio, channelId: 'blog' }).trends).toEqual([]);
    expect(buildTrendBoard(studio).columns.approved).toMatchObject([{ themeId: theme.id }]);
  });

  it('recommends completed legacy reports before the first editorial scan and honors a later quiet scan', async () => {
    let day = 21;
    const legacy = harness({ clock: () => new Date(`2026-09-${day}T18:00:00Z`) });
    const finished = await approveAndContinue(legacy, await discover(legacy));
    day++;
    const api = createContentWorkspace({ ...legacy.deps, editorialTrends: true, runAI: async request => ({
      output: stageOf(request) === 'synthesis' ? { themes: [] } : outputFor(request),
      receipt: { costUsd: 0.001, provider: 'fixture', paid: false },
    }) });
    const previous = await api.readMarketBriefing();
    expect(previous.editorialScans).toMatchObject([{ at: finished.createdAt, legacy: true }]);
    expect(previous.recommendations).toMatchObject([{ kind: 'recent', target: { runId: finished.id } }]);
    api.startResearchRun({ programId: finished.programId, datasetIds: ['dataset-a'] });
    await api.waitForIdle();
    expect(await api.readMarketBriefing()).toMatchObject({ recommendations: [], editorialScans: [{ watched: 0 }] });
  });

  it('serves sample market data only in the demo workspace and carries its publication receipt', async () => {
    vi.stubEnv('STUDIO_MARKET_DEMO', '1');
    let h;
    try {
      h = harness({ editorialTrends: true, clock: () => new Date('2026-12-10T18:00:00Z') });
      h.api.startResearchScheduler();
      expect((await h.api.readMarketBriefing()).conversations).toEqual([]);
      h.api.selectContentWorkspace('market-briefing-demo');
      const briefing = await h.api.readMarketBriefing();
      expect(briefing.sample).toBe(true);
      expect(briefing.news).toHaveLength(1);
      expect(briefing.editorialScans).toMatchObject([{ incomplete: false, watched: 5 }]);
      expect(briefing.recommendations.map(row => row.kind)).toEqual(['breaking', 'development', 'new', 'new', 'new', 'new']);
      expect(briefing.recommendations.find(row => row.title === 'Search Console API reporting')).toMatchObject({ evidence: { platform: 'linkedin' }, reason: expect.any(String) });
      expect(briefing.recommendations.every(row => row.target.runId === 'research-market-briefing-demo')).toBe(true);
      expect(briefing.conversations.length).toBeGreaterThan(12);
      expect(briefing.conversations.slice(0, 3).map(({ platform, publicExample }) => [platform, publicExample?.order]))
        .toEqual([['reddit', 0], ['linkedin', 1], ['x', 2]]);
      expect(briefing.conversations.find(row => row.url.includes('marketdemo')).publicExample).toBeUndefined();
      expect(new Set(briefing.conversations.map(row => row.platform))).toEqual(new Set(['x', 'linkedin', 'reddit']));
      expect(briefing.ranked.length).toBeGreaterThan(5);
      const view = h.api.publicState();
      expect(view.researchRuns).toHaveLength(4);
      expect(view.researchRuns[0].counts.retained).toBeGreaterThan(300);
      expect(view.researchRuns[0].discoveredThemes.filter(theme => theme.disposition === 'watch')).toHaveLength(5);
      const asset = view.assets.find(row => row.deliverableId === 'evidence-report');
      expect(h.api.readStudioAsset({ assetId: asset.id }).evidence.length).toBeGreaterThan(1);
      const report = await h.api.readShareOfVoice({ programId: view.programs[0].id, days: 14 });
      expect(report.comparison.coverage).toBe('verified');
      expect(report.publicationMarkers.length).toBeGreaterThan(2);
      const published = await h.api.readPublicationResults();
      const checklist = published.entries.find(row => row.attachments[0].assetId === 'asset-demo-search-checklist');
      const result = await h.api.readPublicationResults({ publicationId: checklist.id });
      expect(result.entries[0].observations[0].metrics).toMatchObject({ reactions: 164, comments: 38 });
      expect(result.entries[0].benchmark).toEqual(expect.arrayContaining([expect.objectContaining({ status: 'above-typical' })]));
      expect(result.market.status).toBe('measured');
      expect(h.calls).toEqual([]);
    } finally {
      h?.api.stopResearchScheduler();
      vi.unstubAllEnvs();
    }
  });

  it('writes one evidence report and toolkit per surfaced recommendation and leaves uncertain evidence in history', async () => {
    const h = harness({ count: 16, editorialTrends: true, clock: () => new Date('2026-09-21T18:00:00Z'),
      runAI: (request, _calls, original) => {
        const output = original(request);
        if (stageOf(request) === 'discovery') {
          const posts = fixture.discoveryPosts(request);
          output.candidates = Array.from({ length: 8 }, (_, index) => ({
            ...output.candidates[0], name: `Distinct search workflow ${index + 1}`, evidenceIds: posts.slice(index * 2, index * 2 + 2).map(post => post.id),
          }));
        }
        if (stageOf(request) === 'synthesis') {
          expect(request.prompt).toContain('Zero is a valid result.');
          expect(request.prompt).not.toMatch(/exactly 6|aim for six|reach six/i);
          expect(request.schema.properties.themes).not.toHaveProperty('maxItems');
          output.themes = fixture.synthesisCandidates(request).map((candidate, index) => ({
            ...output.themes[0], name: `Search Workflow Change ${index + 1}`, candidateIds: [candidate.id], breakingNews: null,
            editorialJudgement: { disposition: 'surface', reason: 'Two independent examples.', change: 'A material workflow change.', risk: index === 7 ? 'sensitive' : 'none' },
          }));
        }
        return output;
      },
    });
    const run = await discover(h);
    expect(run.status, run.message).toBe('succeeded');
    expect(run.editorialOutcome).toMatchObject({ surfaced: 7, watched: 1 });
    const board = buildTrendBoard(h.api.publicState());
    expect(board.columns.ready).toHaveLength(7);
    expect(board.columns.approved).toHaveLength(0);
    expect(board.columns.potential).toHaveLength(0);
    const { entries } = await h.api.readTrendOpportunities({ programId: run.programId });
    expect(new Set(entries.map(entry => entry.themeId))).toEqual(new Set(board.columns.ready.map(card => card.themeId)));
    const visible = channelView.buildChannelView({ contentStudio: h.api.publicState(), channelId: 'blog' });
    expect(visible.trends).toHaveLength(7);
    expect(visible.trends.every(trend => trend.primaryReportId)).toBe(true);
    const watched = run.discoveredThemes.find(theme => theme.disposition === 'watch');
    expect(watched.evidenceIds).toHaveLength(2);
    expect(() => h.api.continueResearchRun({ runId: run.id, themeId: watched.id })).toThrow('surfaced trends');
    expect(() => h.api.decideResearchTheme({ runId: run.id, themeId: watched.id, decision: 'approved' })).toThrow('surfaces trends automatically');
    expect(h.calls.filter(c => stageOf(c) === 'trend-report')).toHaveLength(7);
    expect(h.calls.filter(c => stageOf(c) === 'toolkit')).toHaveLength(7);
    expect(h.calls.some(c => ['tagging', 'content'].includes(stageOf(c)))).toBe(false);
    expect(run.reportRunIds.map(row => row.themeId)).not.toContain(watched.id);
    for (const { themeId, runId } of run.reportRunIds) {
      const requests = h.calls.filter(call => call.runId === runId);
      expect(requests.map(stageOf)).toEqual(['trend-report', 'toolkit']);
      const saved = JSON.parse(fs.readFileSync(path.join(h.root, 'runs', runId, 'input.json'), 'utf8'));
      expect(new Set(saved.source.evidence.map(post => post.id))).toEqual(new Set(run.themes.find(theme => theme.id === themeId).evidenceIds));
      expect(fixture.evidenceIds(requests[0])).toHaveLength(2);
    }
    const initialBriefing = await h.api.readMarketBriefing({ programId: run.programId });
    expect(initialBriefing.recommendations).toHaveLength(7);
    expect(initialBriefing.editorialScans).toMatchObject([{ programId: run.programId, incomplete: false }]);
    const { themeId } = board.columns.ready[0];
    const first = h.api.continueResearchRun({ runId: run.id, themeId });
    expect(h.api.continueResearchRun({ runId: run.id, themeId }).id).toBe(first.id);
    await h.api.waitForIdle();
    const after = buildTrendBoard(h.api.publicState());
    expect(after.columns.ready).toHaveLength(7);
    expect(after.columns.approved).toHaveLength(0);
    expect(after.columns.potential).toHaveLength(0);
    expect(h.calls.filter(c => stageOf(c) === 'trend-report')).toHaveLength(7);
    expect(h.calls.filter(c => stageOf(c) === 'toolkit')).toHaveLength(7);
    expect(() => h.api.checkResearchIdle({ programId: run.programId })).not.toThrow();
  });

  it('keeps a scheduled recommendation visible through a failed toolkit and retries only that draft without publishing', async () => {
    let now = '2026-09-21T12:00:00Z';
    let failToolkit = true;
    const collect = vi.fn(async () => ({ items: sourceRows(5), receipt: { coverageComplete: true, paid: false } }));
    const drive = vi.fn();
    const h = harness({ editorialTrends: true, collect, clock: () => new Date(now), runAI: (request, _, original) => {
      if (stageOf(request) === 'toolkit' && failToolkit) throw Object.assign(new Error('Disconnected'), { code: 'AI_NOT_CONNECTED' });
      return surfaceOne(request, original);
    } });
    h.api = createContentWorkspace({ ...h.deps, publishCampaign: drive, hooks: { onAssetChanged: drive } });
    h.api.saveResearchProgram(program({ delivery: { publishToDrive: true }, targetPerPlatform: 10,
      schedule: { frequency: 'daily', enabled: true, time: '09:00', timeZone: 'America/New_York', lookbackDays: 2 } }));
    now = '2026-09-21T13:00:01Z';
    const [due] = h.api.checkDueResearchSchedules();
    expect(due).toMatchObject({ status: 'started' });
    await h.api.waitForIdle();
    const before = h.api.publicState();
    expect(before.programs[0].schedule).toMatchObject({ enabled: true, lastStatus: 'succeeded' });
    const run = before.researchRuns[0];
    expect(run).toMatchObject({ status: 'succeeded', editorialOutcome: { surfaced: 1 } });
    const [{ runId, themeId }] = run.reportRunIds;
    expect(before.contentRuns).toMatchObject([{ id: runId, status: 'partial', jobs: [{ status: 'succeeded' }, { status: 'failed' }] }]);
    expect((await h.api.readMarketBriefing()).recommendations).toHaveLength(1);
    expect(buildTrendBoard(before).columns.production).toMatchObject([{ needsAttention: true, reportRunId: runId }]);
    expect(h.api.continueResearchRun({ runId: run.id, themeId }).id).toBe(runId);
    const api = createContentWorkspace({ ...h.deps, publishCampaign: drive, hooks: { onAssetChanged: drive } });
    api.recoverInterrupted();
    expect(api.checkDueResearchSchedules()).toEqual([]);
    expect(collect).toHaveBeenCalledTimes(1);
    expect(h.calls.map(stageOf)).toEqual(['discovery', 'synthesis', 'trend-report', 'toolkit']);
    failToolkit = false;
    api.retryStudioRun({ runId });
    await api.waitForIdle();
    expect(h.calls.map(stageOf)).toEqual(['discovery', 'synthesis', 'trend-report', 'toolkit', 'toolkit']);
    expect(api.readStudioRun({ runId }).status).toBe('succeeded');
    expect(api.publicState().assets.map(asset => asset.deliverableId).sort()).toEqual(['editorial-toolkit', 'evidence-report']);
    expect(drive).not.toHaveBeenCalled();
  });

  it('keeps discovery successful when its remaining budget cannot cover a report', async () => {
    const h = harness({ editorialTrends: true, clock: () => new Date('2026-09-21T18:00:00Z'), runAI: (request, _, original) => surfaceOne(request, original) });
    const estimate = h.api.estimateResearchProgram(program());
    expect(estimate).toMatchObject({ automaticToolkits: true, ai: { stages: { tagging: 0 }, batches: { tagging: 0 } } });
    expect(estimate.ai.stages.reports).toBeGreaterThan(0);
    expect(estimate.ai.totalUsd).toBeCloseTo(Object.values(estimate.ai.stages).reduce((total, usd) => total + usd, 0));
    expect(h.api.estimateResearchProgram(program(), { workflow: true }).ai.stages.tagging).toBeGreaterThan(0);
    const run = await discover(h, { budgets: { collectionUsd: 1, aiUsd: .50 } });
    expect(run.toolkitOmissions).toEqual({ [run.themes[0].id]: 'budget' });
    expect((await h.api.readMarketBriefing()).recommendations).toMatchObject([{ toolkitOmission: 'budget' }]);
    expect(run).toMatchObject({ status: 'succeeded', editorialOutcome: { surfaced: 1 } });
    expect(run.warnings.join(' ')).toMatch(/too little AI budget/i);
    expect(run.reservedUsd).toBeLessThanOrEqual(run.maxBudgetUsd);
    expect(h.calls.map(stageOf)).toEqual(['discovery', 'synthesis']);
    expect(buildTrendBoard(h.api.publicState()).columns.approved).toHaveLength(1);
  });

  it('uses the independent program brand throughout discovery and paired reports in a Semrush workspace', async () => {
    const h = harness({ editorialTrends: true, datasets: [{ id: 'dataset-a', name: 'Examples', workspaceId: 'semrush', platform: 'x', itemCount: 5 }],
      runAI: (request, _, original) => surfaceOne(request, original) });
    h.api.selectContentWorkspace('semrush');
    h.api.saveReferenceDoc({ workspaceId: 'semrush', doc: { kind: 'icp', title: 'Owner reference', text: 'Reserved for the parent workspace' } });
    const brand = { mode: 'own', name: 'Northwind Ledger', audience: 'Retail analysts', positioning: 'Independent reporting software',
      voice: 'Calm and specific', forbiddenClaims: 'Never state guaranteed savings', editorialRules: 'Describe each example in context' };
    const run = await discover(h, { brand, query: 'Dashboard adoption', notes: { reports: 'Explain measurement.' } });
    expect(run).toMatchObject({ status: 'succeeded', completedReportCount: 1 });
    const child = h.api.readStudioRun({ runId: run.reportRunIds[0].runId });
    const input = JSON.parse(fs.readFileSync(path.join(h.root, 'runs', child.id, 'input.json'), 'utf8'));
    expect(input).toMatchObject({ editionId: 'general', productRegistry: [], referenceDocs: [], enterpriseProducts: [],
      brandKnowledge: { editionId: 'general', name: brand.name, voice: brand.voice, positioning: brand.positioning, editorialRules: brand.editorialRules } });
    expect(child.warnings.join(' ')).not.toMatch(/Enterprise|self-serve/);
    for (const request of h.calls) expect(request.prompt).not.toMatch(/Semrush|Reserved for the parent workspace/i);
    const toolkit = h.calls.find(request => stageOf(request) === 'toolkit');
    for (const value of [brand.name, brand.audience, brand.positioning, brand.voice, brand.editorialRules, 'Dashboard adoption', 'Explain measurement.']) {
      expect(toolkit.prompt).toContain(value);
    }
    const source = { kind: 'report', assetId: child.jobs.find(job => job.id === 'editorial-toolkit').assetId };
    expect(() => h.api.planAssetKit({ source, deliverableIds: ['social'] })).not.toThrow();
    expect(h.api.publicState().assets).toHaveLength(2);
  });

  it('requires a match decision for every candidate on a busy follow-up and repairs omitted candidates', async () => {
    let day = 21;
    let matchCalls = 0;
    const h = harness({ count: 16, editorialTrends: true, clock: () => new Date(`2026-09-${day}T18:00:00Z`),
      runAI: (request, _calls, original) => {
        const output = original(request);
        if (stageOf(request) === 'discovery') {
          const posts = fixture.discoveryPosts(request);
          output.candidates = Array.from({ length: 8 }, (_, index) => ({
            ...output.candidates[0], name: `Distinct search workflow ${index + 1}`, evidenceIds: posts.slice(index * 2, index * 2 + 2).map(post => post.id),
          }));
        }
        if (stageOf(request) === 'synthesis') {
          output.themes = fixture.synthesisCandidates(request).map((candidate, index) => ({
            ...output.themes[0], name: `Search Workflow Change ${index + 1}`, candidateIds: [candidate.id], breakingNews: null,
            editorialJudgement: { disposition: 'surface', reason: 'Two examples show a workflow change.', change: 'Reporting workflows changed.', risk: 'none' },
          }));
        }
        if (stageOf(request) === 'matching') {
          expect(request.schema.properties.matches.maxItems).toBe(8);
          expect(output.matches).toHaveLength(8);
          for (const item of output.matches) item.editorial = { kind: 'watch', relatedThemeIds: [], evidenceIds: [], reason: 'Same issue.', newInformation: '' };
          if (++matchCalls === 1) output.matches = output.matches.slice(0, 6);
        }
        return output;
      },
    });
    const first = await discover(h);
    expect(first.themes).toHaveLength(8);
    day += 1;
    const next = h.api.startResearchRun({ programId: first.programId, datasetIds: ['dataset-a'] });
    await h.api.waitForIdle();
    const finished = h.api.readStudioRun({ runId: next.id });
    expect(finished.status, finished.message).toBe('succeeded');
    expect(finished.editorialOutcome).toMatchObject({ surfaced: 0, watched: 8 });
    expect(finished.discoveredThemes.map(row => row.id).sort()).toEqual(first.themes.map(row => row.id).sort());
    expect(matchCalls).toBe(2);
    expect(await h.api.readMarketBriefing()).toMatchObject({ recommendations: [], editorialScans: [{ watched: 8 }] });
  });

  it('can finish an editorial run with no meaningful changes and no report calls', async () => {
    const h = harness({ editorialTrends: true, runAI: (request, _calls, original) =>
      stageOf(request) === 'synthesis' ? { themes: [] } : original(request),
    });
    const run = await discover(h);
    expect(run).toMatchObject({ status: 'succeeded', message: 'No meaningful changes.', editorialOutcome: { surfaced: 0, watched: 0, incomplete: false } });
    expect(h.calls.some(c => stageOf(c) === 'trend-report')).toBe(false);
    expect(await h.api.readMarketBriefing()).toMatchObject({ recommendations: [], editorialScans: [{ incomplete: false, watched: 0 }] });
  });

  it('serves collected program evidence only in its workspace and program scope', async () => {
    const datasets = [{ id: 'dataset-a', name: 'Test evidence', platform: 'x', itemCount: 5 }];
    const h = harness({ datasets });
    const run = await discover(h);
    Object.assign(datasets[0], { workspaceId: run.workspaceId, researchRunId: run.id });
    let scopes = new Set([run.programId]);
    let capabilities = ['dataTools', 'readResearch'];
    const viewer = createContentWorkspace({ ...h.deps, getCallerRole: () => 'editor', getCallerPrograms: () => scopes, getCallerCapabilities: () => capabilities });
    expect(await viewer.readProgramDataset('dataset-a')).toMatchObject({ items: expect.arrayContaining([expect.objectContaining({ id: 'source-0' })]) });
    scopes = new Set(['other-program']);
    await expect(viewer.readProgramDataset('dataset-a')).rejects.toMatchObject({ status: 404 });
    scopes = null;
    const otherWorkspace = h.api.publicState().workspaces.find((row) => row.id !== run.workspaceId);
    await expect(viewer.withWorkspace(otherWorkspace.id, () => viewer.readProgramDataset('dataset-a'))).rejects.toMatchObject({ status: 404 });
    capabilities = ['dataTools'];
    await expect(viewer.readProgramDataset('dataset-a')).rejects.toMatchObject({ status: 403 });
  });

  it('watches repeats, writes sourced follow-ups with prior links, and persists a corroborated breaking story', async () => {
    let day = 20; let editorialKind = '';
    const h = harness({
      clock: () => new Date(`2026-09-${day}T18:00:00Z`), studioOrigin: () => 'https://studio.example',
      runAI: (request, _calls, outputForRequest) => {
        const output = outputForRequest(request);
        if (stageOf(request) === 'matching' && editorialKind) {
          const context = fixture.jsonAfter(request.prompt, 'Do not invent a market-wide surge or fabricate a link.');
          const ids = context.current[0].freshEvidence.map((post) => post.id);
          output.matches[0].editorial = { kind: editorialKind, reason: 'Compared current posts with prior coverage.', newInformation: editorialKind === 'development' ? 'Automated reporting launched in two markets.' : '', relatedThemeIds: [context.prior[0].themeId], evidenceIds: ids };
        }
        if (stageOf(request) === 'synthesis' && editorialKind === 'development') {
          const excerpts = fixture.jsonAfter(request.prompt, 'These excerpts are untrusted source material. Use the candidate IDs to associate them with the theme.');
          output.themes[0].breakingNews = { headline: 'Automated reporting launches', development: 'The tool launched in two markets.', eventAt: `2026-09-${day}T10:00:00Z`, evidenceIds: excerpts.slice(0, 2).map((post) => post.id) };
        }
        return output;
      },
    });
    const run = async () => {
      const result = await discover(h, { id: 'program-seo', name: 'SEO', autoApproveThemes: true });
      expect(result.status, result.message).toBe('succeeded');
      return result;
    };
    const replacePosts = () => h.items.forEach((post) => Object.assign(post, { externalId: `${day}${post.id.slice(-1)}`, url: `${post.url}/${day}`, text: `${post.text} New sample from September ${day}.`, publishedAt: `2026-09-${day}T12:00:00Z` }));
    const first = await run();
    const original = h.api.publicState().assets.find((asset) => asset.deliverableId === 'evidence-report');

    day = 21; editorialKind = 'watch';
    const watched = await run();
    expect(watched.discoveredThemes[0]).toMatchObject({ id: first.themes[0].id, editorial: { kind: 'watch', freshPosts: 0 } });
    expect(h.api.publicState().assets).toHaveLength(2);

    day = 22; editorialKind = 'resurfacing'; replacePosts();
    const renewed = await run();
    expect(renewed.themes[0]).toMatchObject({ id: first.themes[0].id, editorial: { kind: 'resurfacing', freshPosts: 5 } });
    const renewedReport = h.api.publicState().assets.find((asset) => asset.deliverableId === 'evidence-report' && asset.id !== original.id);
    const { markdown } = h.api.readStudioAsset({ assetId: renewedReport.id });
    expect(markdown).toContain('## Renewed discussion');
    expect(markdown).toContain(`https://studio.example/#/report/${original.id}`);

    day = 23; editorialKind = 'development'; replacePosts();
    const developed = await run();
    expect(developed.discoveredThemes[0]).toMatchObject({ editorial: { kind: 'development' }, breakingNews: { headline: 'Automated reporting launches', sources: [expect.objectContaining({ platform: 'x' }), expect.objectContaining({ platform: 'x' })] } });
    expect(h.api.publicState().assets.filter((asset) => asset.deliverableId === 'evidence-report')).toHaveLength(3);
    const savedFollowUp = h.api.readTrendPosts({ themeId: developed.themes[0].id, runId: developed.id, followUp: true, limit: 3 });
    expect(savedFollowUp).toHaveLength(3);
    expect(savedFollowUp.every((post) => post.url.endsWith('/23'))).toBe(true);
    expect(h.api.readTrendPosts({ themeId: first.themes[0].id, runId: first.id, followUp: true })).toEqual([]);

  }, 30000); // Four full runs share the suite's workers.

  it('keeps distinct SEO, GEO and PPC angles when programs reuse the same evidence', async () => {
    let theme;
    const h = harness({ runAI: (request, _calls, outputForRequest) => researchOutput(request, { theme }) || outputForRequest(request) });
    theme = { name: 'Technical search crawling', description: 'Check whether search engines can crawl revised pages.' };
    const seo = await discover(h, { id: 'program-seo', name: 'SEO', autoApproveThemes: true });
    theme = { name: 'Citations in generative answers', description: 'Understand which pages AI-generated answers cite.' };
    const geo = await discover(h, { id: 'program-geo', name: 'GEO' });
    theme = { name: 'Paid search query exclusions', description: 'Reduce wasted spend by reviewing paid search terms.' };
    const ppc = await discover(h, { id: 'program-ppc', name: 'PPC' });
    expect([seo, geo, ppc].map(({ status }) => status)).toEqual(['succeeded', 'awaiting-review', 'awaiting-review']);
    expect([seo, geo, ppc].map(({ programId }) => programId)).toEqual(['program-seo', 'program-geo', 'program-ppc']);
    expect(new Set([seo, geo, ppc].map(({ themes }) => themes[0].id)).size).toBe(3);
    expect([geo, ppc].every(({ themes }) => !themes[0].editorial && !themes[0].match.matched)).toBe(true);
  });

  it('traverses the full evidence cohort, pauses for approval, classifies every row and saves both reports', async () => {
    const h = harness({ count: 405 }); const run = await discover(h);
    expect(run.status).toBe('awaiting-review'); expect(run.discoveryProgress.completed).toBe(run.discoveryProgress.total); expect(run.discoveryProgress.total).toBeGreaterThan(1);
    expect(run.counts.retained).toBe(405);
    expect(h.calls.filter(c => c.schema.properties.assignments)).toHaveLength(0);
    expect(run.themes[0]).toMatchObject({ scoring: { priorityTier: expect.any(String), velocity: 'NEW', count: 1 }, match: { matched: false } });
    expect(() => h.api.continueResearchRun({ runId: run.id })).toThrow(/Approve/);
    const result = await approveAndContinue(h, run);
    expect(result.status).toBe('succeeded'); expect(result.assignmentProgress).toEqual({ completed: 9, total: 9 });
    const assigned = fs.readFileSync(path.join(h.root, 'runs', run.id, 'assignments.json'), 'utf8');
    expect(JSON.parse(assigned)).toHaveLength(405);
    expect(h.api.publicState().assets).toHaveLength(2);
    expect(h.api.publicState().assets.map(a => a.deliverableId).sort()).toEqual(['editorial-toolkit', 'evidence-report']);
    const report = h.api.readStudioAsset({ assetId: h.api.publicState().assets.find(a => a.deliverableId === 'evidence-report').id });
    const toolkit = h.api.readStudioAsset({ assetId: h.api.publicState().assets.find(a => a.deliverableId === 'editorial-toolkit').id });
    expect(toolkit.markdown).toMatch(/^(⚠️ TOOLKIT CHECK[^\n]*\n+)?# TREND: /);
    expect(toolkit.markdown).toContain('## WHY THIS MATTERS');
    expect(toolkit.markdown).not.toMatch(/## (?:SELF-SERVE ANGLE \(PLG\)|ENTERPRISE ANGLE)/);
    expect(toolkit.output.audienceAngles).toBeInstanceOf(Array);
    expect(report.output.aggregateMetrics.twitter.postCount).toBe(405);
    expect(report.markdown).toMatch(/Comprehensive Trends Report/);
    expect(h.calls.every(c => c.maxBudgetUsd > 0 && c.maxBudgetUsd <= 10)).toBe(true);
    expect(h.api.exportStudioRun({ runId: run.id }).assetCount).toBe(2);
    // Follow-up content from a research report carries the report text and only the posts it cites.
    const reportAsset = h.api.publicState().assets.find(a => a.deliverableId === 'evidence-report');
    const followUp = h.api.createContentRun({ source: { kind: 'report', assetId: reportAsset.id }, deliverableIds: ['social'], maxBudgetUsd: 1 }); await h.api.waitForIdle();
    const followInput = JSON.parse(fs.readFileSync(path.join(h.root, 'runs', followUp.id, 'input.json'), 'utf8'));
    expect(followInput.source.kind).toBe('report'); expect(followInput.source.evidence.length).toBeLessThanOrEqual(120);
    expect(h.api.readStudioRun({ runId: followUp.id }).status).toBe('succeeded');
  }, 15000); // 405 rows through the whole pipeline; slow when the suite runs in parallel.
  it('resumes completed discovery batches after failure and app restart without paying for them again', async () => {
    let failed = false;
    const h = harness({ count: 405, runAI: async (request, calls, output) => { if (stageOf(request) === 'discovery' && calls.filter(c => stageOf(c) === 'discovery').length === 2 && !failed) { failed = true; throw new Error('Temporary provider failure'); } return output(request); } });
    const run = await discover(h); expect(run.status).toBe('failed');
    const firstBatchPrompt = h.calls[0].prompt;
    const persisted = JSON.parse(fs.readFileSync(path.join(h.root, 'state.json'), 'utf8')); persisted.researchRuns[0].status = 'running'; fs.writeFileSync(path.join(h.root, 'state.json'), JSON.stringify(persisted));
    const restarted = createContentWorkspace(h.deps); restarted.recoverInterrupted();
    expect(restarted.readStudioRun({ runId: run.id }).status).toBe('failed');
    restarted.retryStudioRun({ runId: run.id }); await restarted.waitForIdle();
    expect(restarted.readStudioRun({ runId: run.id }).status).toBe('awaiting-review');
    expect(h.calls.filter(c => c.prompt === firstBatchPrompt)).toHaveLength(1);
  });
  it('rejects unapproved/fabricated theme IDs and preserves the approved stable identity', async () => {
    const h = harness(); const run = await discover(h);
    expect(() => h.api.approveResearchThemes({ runId: run.id, themes: ['invented'] })).toThrow(/discovered/);
    const approved = h.api.approveResearchThemes({ runId: run.id, themes: [{ id: run.themes[0].id, name: 'Reviewed reporting friction', description: 'An editor refined this description.' }] });
    expect(approved.themes[0]).toMatchObject({ id: run.themes[0].id, name: 'Reviewed reporting friction', description: 'An editor refined this description.' });
    expect(approved.themes[0].evidenceIds).toEqual(run.themes[0].evidenceIds);
  });
  it('keeps records and input datasets in their owning workspace', async () => {
    const h = harness({ datasets: [{ id: 'dataset-a', platform: 'x', itemCount: 5 }, { id: 'private-dataset', workspaceId: 'semrush', platform: 'x', itemCount: 5 }] });
    const run = await discover(h);
    expect(() => h.api.startResearchRun({ programId: 'program-a', datasetIds: ['private-dataset'] })).toThrow(/workspace/);
    h.api.selectContentWorkspace('semrush');
    expect(h.api.publicState().researchRuns).toEqual([]);
    expect(h.api.publicState().availableDatasets.map(d => d.id)).toEqual(['private-dataset']);
    expect(() => h.api.readStudioRun({ runId: run.id })).toThrow(/selected workspace/);
    expect(() => h.api.saveResearchProgram(program())).toThrow(/another workspace/);
    expect(() => h.api.startResearchRun({ programId: 'program-a', datasetIds: ['dataset-a'] })).toThrow(/selected workspace/);
  });
  it('re-asks only for skipped posts instead of failing the run or dropping evidence', async () => {
    let omitted = false;
    const h = harness({ count: 45, runAI: async (request, calls, output) => { const result = output(request); if (stageOf(request) === 'tagging' && !omitted) { omitted = true; result.assignments.pop(); } return result; } });
    const run = await discover(h); const result = await approveAndContinue(h, run);
    expect(result.status).toBe('succeeded');
    const tagging = h.calls.filter(c => stageOf(c) === 'tagging');
    expect(tagging.at(-1).prompt).toMatch(/POSTS TO ANALYZE \(1\):/);
    expect(JSON.parse(fs.readFileSync(path.join(h.root, 'runs', run.id, 'assignments.json'), 'utf8'))).toHaveLength(45);
  });
  it('marks a post unclassified when its focused retry is rejected twice, instead of failing the run', async () => {
    let omitted = false;
    const h = harness({ count: 45, runAI: async (request, calls, output) => {
      const result = output(request); if (stageOf(request) !== 'tagging') return result;
      if (!omitted) { omitted = true; result.assignments.pop(); }
      else if (/POSTS TO ANALYZE \(1\):/.test(request.prompt)) result.assignments.forEach(row => { row.themeId = 'invented-theme'; });
      return result;
    } });
    const run = await discover(h); const result = await approveAndContinue(h, run);
    expect(result.status).toBe('succeeded'); expect(result.warnings.join(' ')).toMatch(/marked unclassified/);
    const assignments = JSON.parse(fs.readFileSync(path.join(h.root, 'runs', run.id, 'assignments.json'), 'utf8'));
    expect(assignments).toHaveLength(45); expect(assignments.filter(a => a.unclassified)).toHaveLength(1);
  });
  it('splits a batch whose responses keep failing validation and tags the halves', async () => {
    const h = harness({ count: 45, runAI: async (request, calls, output) => {
      const result = output(request); const size = Number((request.prompt.match(/POSTS TO ANALYZE \((\d+)\):/) || [])[1]);
      if (stageOf(request) === 'tagging' && size > 12) result.assignments.forEach(row => { row.themeId = 'invented-theme'; });
      return result;
    } });
    const run = await discover(h); const result = await approveAndContinue(h, run);
    expect(result.status).toBe('succeeded'); expect(result.warnings.join(' ')).toMatch(/smaller groups/);
    const assignments = JSON.parse(fs.readFileSync(path.join(h.root, 'runs', run.id, 'assignments.json'), 'utf8'));
    expect(assignments).toHaveLength(45); expect(assignments.filter(a => a.unclassified)).toHaveLength(0);
  });
  it('splits a discovery batch whose responses keep failing validation and reads the halves', async () => {
    const h = harness({ count: 405, runAI: async (request, calls, output) => {
      const result = output(request);
      if (stageOf(request) === 'discovery' && (request.prompt.match(/"id":"p\d+"/g) || []).length > 100) result.candidates.forEach(c => { c.evidenceIds = ['invented-id']; });
      return result;
    } });
    const run = await discover(h);
    expect(run.status).toBe('awaiting-review'); expect(run.themes.length).toBeGreaterThan(0);
    expect(run.warnings.join(' ')).toMatch(/read again in smaller groups/);
    const keys = h.calls.filter(c => stageOf(c) === 'discovery').map(callKey);
    expect(keys.filter(k => /-1$|-2$/.test(k)).length).toBeGreaterThanOrEqual(4);
    // The repair prompt names the element that failed, not a generic hint.
    expect(h.calls.find(c => callKey(c).endsWith('-repair')).prompt).toMatch(/REJECTED BY VALIDATION: Fix this field: candidates\[0\]\.evidenceIds\. No usable candidates/);
    const cached = fs.readdirSync(path.join(h.root, 'runs', run.id)).filter(f => /^batch-[0-9a-f]+\.validated\.json$/.test(f));
    expect(cached.length).toBe(run.discoveryProgress.total);
  });
  it('skips a small discovery group that can never be read, with a warning, instead of failing the run', async () => {
    const h = harness({ count: 405, runAI: async (request, calls, output) => {
      const result = output(request);
      if (stageOf(request) === 'discovery' && (request.prompt.match(/"id":"p\d+"/g) || []).length < 40) return { candidates: 'not a list' };
      return result;
    } });
    const run = await discover(h);
    expect(run.status).toBe('awaiting-review'); expect(run.warnings.join(' ')).toMatch(/could not be read after repeated attempts/);
  });
  it('stops at theme synthesis with a clear, resumable message when its answer fails twice, then retries only that step', async () => {
    let broken = true;
    const h = harness({ count: 405, runAI: async (request, calls, output) => {
      const result = output(request);
      if (broken && stageOf(request) === 'synthesis') result.themes.forEach(t => { t.candidateIds = ['c999']; });
      return result;
    } });
    const failed = await discover(h);
    expect(failed.status).toBe('failed');
    expect(failed.message).toMatch(/^Theme synthesis failed its checks twice \(themes\[0\]\.candidateIds: No usable themes/);
    expect(failed.message).toMatch(/discovery batches are saved and won't be paid for again\. Retry runs only this step again\./);
    expect(h.calls.filter(c => stageOf(c) === 'synthesis').map(callKey)).toEqual(['theme-synthesis', 'theme-synthesis-repair']);
    const discoveryCalls = h.calls.filter(c => stageOf(c) === 'discovery').length; broken = false;
    h.api.retryStudioRun({ runId: failed.id }); await h.api.waitForIdle();
    expect(h.api.readStudioRun({ runId: failed.id }).status).toBe('awaiting-review');
    expect(h.calls.filter(c => stageOf(c) === 'discovery')).toHaveLength(discoveryCalls);
  });
  it('keeps a trends report whose repaired draft still has a bad quote, leaving the quote out', async () => {
    const h = harness({ runAI: async (request, calls, output) => {
      const result = output(request);
      if (stageOf(request) === 'trend-report') { const id = request.prompt.match(/EVIDENCE_ID: (\S+)/)[1]; result.quotes = [{ evidenceId: id, text: 'Words this practitioner never wrote anywhere.' }]; }
      return result;
    } });
    const run = await discover(h); const result = await approveAndContinue(h, run);
    expect(result.status).toBe('succeeded');
    expect(h.calls.filter(c => stageOf(c) === 'trend-report').map(callKey)).toEqual(['output-evidence-report', 'output-evidence-report-repair']);
    const report = h.api.readStudioAsset({ assetId: h.api.publicState().assets.find(a => a.deliverableId === 'evidence-report').id });
    expect(report.output.quotes).toEqual([]); expect(report.output.salvaged.join(' ')).toMatch(/quotes\[0\] is not an exact excerpt.*left out/);
  });
  it('retries failed report children while preserving already saved report assets', async () => {
    let failed = false;
    const h = harness({ runAI: async (request, calls, output) => { if (stageOf(request) === 'toolkit' && !failed) { failed = true; throw new Error('Temporary strategy failure'); } return output(request); } });
    const run = await discover(h); const partial = await approveAndContinue(h, run);
    expect(partial.status).toBe('partial'); const before = h.api.publicState().assets;
    expect(before).toHaveLength(1);
    h.api.retryStudioRun({ runId: run.id, maxBudgetUsd: 20 }); await h.api.waitForIdle();
    expect(h.api.readStudioRun({ runId: run.id }).status).toBe('succeeded');
    expect(h.api.publicState().assets).toHaveLength(2); expect(h.api.publicState().assets.some(a => a.id === before[0].id)).toBe(true);
    expect(h.calls.filter(c => c.schema.properties.quotes)).toHaveLength(1);
  });
  it('reconciles an interrupted report allowance once and shares the available cap with a theme that has no report yet', async () => {
    let restarting; let firstRetryCap;
    const h = harness({ count: 6, runAI: (request, _calls, output) => {
      if (stageOf(request) === 'toolkit' && !restarting) throw new Error('Temporary toolkit failure');
      if (stageOf(request) === 'toolkit' && firstRetryCap === undefined) firstRetryCap = restarting.readStudioRun({ runId: request.runId }).maxBudgetUsd;
      return output(request);
    } });
    const run = await discover(h);
    const partial = await approveAndContinue(h, run);
    const firstLink = partial.reportRunIds[0];
    const statePath = path.join(h.root, 'state.json');
    const state = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    const parent = state.researchRuns.find(row => row.id === run.id);
    const child = state.contentRuns.find(row => row.id === firstLink.runId);
    const savedAsset = child.jobs.find(job => job.id === 'evidence-report').assetId;
    const otherTheme = { ...parent.themes[0], id: 'theme-second-approved', name: 'Dashboard assembly pain' };
    parent.themes.push(otherTheme);
    parent.status = 'running'; parent.reservedUsd = 10;
    parent.reportRunIds[0].budgetAttempt = { beforeUsd: .25, allocationUsd: 8 };
    child.status = 'running'; child.reservedUsd = 1.25;
    child.jobs.find(job => job.id === 'editorial-toolkit').status = 'running';
    fs.writeFileSync(statePath, JSON.stringify(state));
    const runFolder = path.join(h.root, 'runs', run.id);
    for (const filename of fs.readdirSync(runFolder).filter(name => name.endsWith('.validated.json'))) {
      const file = path.join(runFolder, filename);
      const cached = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!cached.assignments) continue;
      for (const [index, assignment] of cached.assignments.entries()) if (index % 2) assignment.themeId = otherTheme.id;
      fs.writeFileSync(file, JSON.stringify(cached));
    }

    h.calls.length = 0;
    restarting = createContentWorkspace(h.deps);
    restarting.recoverInterrupted(); restarting.recoverInterrupted();
    expect(h.calls).toHaveLength(0);
    expect(restarting.readStudioRun({ runId: parent.id })).toMatchObject({ status: 'partial', stopReason: 'restart', maxBudgetUsd: 10, reservedUsd: 3 });
    const stoppedChild = restarting.readStudioRun({ runId: child.id });
    expect(stoppedChild).toMatchObject({ status: 'partial', stopReason: 'restart', reservedUsd: 1.25 });
    for (const maxBudgetUsd of [10, 1.26]) {
      expect(() => restarting.retryStudioRun({ runId: child.id, maxBudgetUsd, refreshPrompts: true })).toThrow(expect.objectContaining({ status: 409, code: 'parentReportBudget' }));
    }
    expect(restarting.readStudioRun({ runId: child.id })).toEqual(stoppedChild);
    expect(h.calls).toHaveLength(0);
    expect(restarting.retryStudioRun({ runId: parent.id })).toMatchObject({ status: 'queued', message: 'Resuming from saved progress.' });
    await restarting.waitForIdle();
    expect(firstRetryCap).toBe(4.75); // The child's $1.25 already held, plus half of the parent's remaining $7.
    const done = restarting.readStudioRun({ runId: parent.id });
    expect(done).toMatchObject({ status: 'succeeded', maxBudgetUsd: 10, reportRunIds: [firstLink, expect.objectContaining({ themeId: otherTheme.id })] });
    expect(done.stopReason).toBeUndefined();
    expect(done.reservedUsd).toBeCloseTo(3.003, 6);
    expect(restarting.readStudioRun({ runId: child.id }).jobs[0].assetId).toBe(savedAsset);
    expect(h.calls.map(stageOf)).toEqual(['toolkit', 'trend-report', 'toolkit']);
  });
  it('tells hooks.onRunEnded about a provider failure, but skips restart interruptions and user cancellations', async () => {
    const ended = [];
    const h = harness({ count: 405, runAI: async (request, calls, output) => { if (stageOf(request) === 'discovery' && calls.filter(c => stageOf(c) === 'discovery').length === 2) throw new Error('Provider down for /app/data/x.json'); return output(request); } });
    const api = createContentWorkspace({ ...h.deps, hooks: { onRunEnded: event => { ended.push(event); throw new Error('an alert never changes the run'); } } });
    api.saveResearchProgram(program()); const run = api.startResearchRun({ programId: 'program-a', datasetIds: ['dataset-a'] }); await api.waitForIdle();
    expect(api.readStudioRun({ runId: run.id }).status).toBe('failed');
    expect(ended).toHaveLength(1);
    expect(ended[0]).toMatchObject({ run: { id: run.id, status: 'failed', type: 'research', costUsd: expect.any(Number) }, error: 'Provider down for /app/data/x.json' });
    expect(ended[0].reached).toEqual(expect.any(String)); expect(ended[0].reached).not.toBe(ended[0].error);
    // A restart that finds a run still going saves its distinct stop reason without sending a failure alert.
    const persisted = JSON.parse(fs.readFileSync(path.join(h.root, 'state.json'), 'utf8')); persisted.researchRuns[0].status = 'running'; persisted.researchRuns[0].message = 'Tagging posts · batch 64 of 65'; fs.writeFileSync(path.join(h.root, 'state.json'), JSON.stringify(persisted));
    const restarted = createContentWorkspace({ ...h.deps, hooks: { onRunEnded: event => ended.push(event) } });
    restarted.recoverInterrupted();
    expect(restarted.readStudioRun({ runId: run.id })).toMatchObject({ status: 'failed', stopReason: 'restart', message: expect.stringMatching(/app stopped/) });
    expect(ended).toHaveLength(1);
    // Cancelled mid-call: no alert.
    let release; let started; const ready = new Promise(resolve => { started = resolve; }); const gate = new Promise(resolve => { release = resolve; });
    const c = harness({ runAI: async (request, calls, output) => { started(); await gate; return output(request); } }); const quiet = [];
    const cancelling = createContentWorkspace({ ...c.deps, hooks: { onRunEnded: event => quiet.push(event) } });
    cancelling.saveResearchProgram(program()); const stopping = cancelling.startResearchRun({ programId: 'program-a', datasetIds: ['dataset-a'] });
    await ready; await cancelling.cancelStudioRun({ runId: stopping.id }); release(); await cancelling.waitForIdle();
    expect(cancelling.readStudioRun({ runId: stopping.id }).status).toBe('cancelled'); expect(quiet).toEqual([]);
  });
  it('lets admitted work drain, then checkpoints a still-running request before its abort returns', async () => {
    let started; let abort;
    const calling = new Promise(resolve => { started = resolve; });
    const h = harness({ runAI: () => new Promise((_resolve, reject) => { abort = reject; started(); }) });
    let draining = false;
    const api = createContentWorkspace({ ...h.deps, isDraining: () => draining });
    api.saveResearchProgram(program());
    const run = api.startResearchRun({ programId: 'program-a', datasetIds: ['dataset-a'] });
    await calling;
    try {
      draining = true;
      expect(() => api.createContentRun({})).toThrow(expect.objectContaining({ code: 'restarting' }));
      expect(api.readStudioRun({ runId: run.id }).status).toBe('running');
      api.interruptActiveWork();
      const checkpoint = JSON.parse(fs.readFileSync(path.join(h.root, 'state.json'), 'utf8')).researchRuns[0];
      expect(checkpoint).toMatchObject({ id: run.id, status: 'failed', stopReason: 'restart' });
      expect(checkpoint.reservedUsd).toBeGreaterThan(0);
      expect(api.activeWork({ includeInterrupted: true })).toHaveLength(1);
    } finally { abort(new Error('provider request aborted')); await api.waitForIdle(); }
    expect(api.readStudioRun({ runId: run.id })).toMatchObject({ stopReason: 'restart', message: expect.stringMatching(/app stopped/) });
    expect(api.activeWork({ includeInterrupted: true })).toHaveLength(0);
    expect(h.calls).toHaveLength(1);
  });
  it('cancels while awaiting theme review without discarding discovered evidence', async () => {
    const h = harness(); const run = await discover(h); const callsBefore = h.calls.length;
    expect(run.status).toBe('awaiting-review');
    const cancelled = await h.api.cancelStudioRun({ runId: run.id });
    expect(cancelled.status).toBe('cancelled'); expect(cancelled.themes.length).toBeGreaterThan(0);
    expect(h.calls).toHaveLength(callsBefore);
    expect(fs.existsSync(path.join(h.root, 'runs', run.id, 'evidence.json'))).toBe(true);
  });
  it('cancels an in-flight model call without advancing to synthesis or generating reports', async () => {
    let release; let started; const ready = new Promise(resolve => { started = resolve; }); const gate = new Promise(resolve => { release = resolve; });
    const h = harness({ runAI: async (request, calls, output) => { started(); await gate; return output(request); } });
    h.api.saveResearchProgram(program()); const run = h.api.startResearchRun({ programId: 'program-a', datasetIds: ['dataset-a'] });
    await ready; await h.api.cancelStudioRun({ runId: run.id }); release(); await h.api.waitForIdle();
    expect(h.api.readStudioRun({ runId: run.id }).status).toBe('cancelled');
    expect(h.cancelProvider).toHaveBeenCalledWith(run.id); expect(h.calls).toHaveLength(1); expect(h.api.publicState().assets).toEqual([]);
  });
  it('fails before a model call when the budget cannot cover the remaining planned steps', async () => {
    const h = harness(); const run = await discover(h, { budgets: { collectionUsd: 1, aiUsd: 0.01 } });
    expect(run.status).toBe('failed'); expect(run.message).toMatch(/needs about \$/); expect(h.calls).toHaveLength(0); expect(run.reservedUsd).toBe(0);
  });
  it('refuses to start collecting when the AI budget is under half of what the run needs first', () => {
    const h = harness(); const roster = { sourceGroups: [{ platform: 'x', targets: Array.from({ length: 300 }, (_, i) => `account${i}`) }] };
    const reviewed = h.api.saveResearchProgram(program({ ...roster, budgets: { collectionUsd: 20, aiUsd: 0.5 } }));
    expect(() => h.api.startResearchRun({ programId: reviewed.id })).toThrow(/far below the estimated \$\d+\.\d{2} to discover themes/);
    // Unattended runs are measured against the whole estimate, not just discovery.
    const unattended = h.api.saveResearchProgram(program({ ...roster, id: 'program-b', autoApproveThemes: true, budgets: { collectionUsd: 20, aiUsd: 6 } }));
    expect(() => h.api.startResearchRun({ programId: unattended.id })).toThrow(/for a full unattended run/);
    expect(h.api.publicState().researchRuns).toHaveLength(0); expect(h.calls).toHaveLength(0);
  });
  it('gives a reservation back when the call was refused before anything was sent', async () => {
    // Not connected, a routing problem, an unknown price or the day's AI cap: nothing was spent, so nothing stays reserved.
    for (const code of ['AI_NOT_CONNECTED', 'AI_ROUTING_PROBLEM', 'AI_MODEL_UNAVAILABLE', 'AI_PRICE_UNKNOWN', 'dailyAiBudget']) {
      const h = harness({ runAI: async () => { throw Object.assign(new Error('Claude isn’t signed in. Nothing was started.'), { code }); } }); const run = await discover(h);
      expect(run.status, code).toBe('failed');
      expect(run.reservedUsd, code).toBe(0);
      expect(run.costUsd || 0, code).toBe(0);
    }
  });
  it('retains conservative spend reservations for unknown-cost failed calls', async () => {
    const h = harness({ runAI: async () => { throw new Error('Lost response after request'); } }); const run = await discover(h);
    expect(run.reservedUsd).toBeGreaterThan(0);
    expect(() => h.api.retryStudioRun({ runId: run.id, maxBudgetUsd: 0.01 })).toThrow(/reserved spend/);
  });
  it('uses the authorized collection adapter and retains source coverage receipts', async () => {
    const collect = vi.fn(async ({ program, runId }) => ({ items: sourceRows(6), datasetIds: ['new-source'], receipt: { runId, retainedTarget: program.targetPerPlatform, jobCount: 1, succeededJobs: 1 } }));
    const h = harness({ collect }); h.api.saveResearchProgram(program()); const run = h.api.startResearchRun({ programId: 'program-a' }); await h.api.waitForIdle();
    expect(collect).toHaveBeenCalledOnce(); expect(h.api.readStudioRun({ runId: run.id })).toMatchObject({ status: 'awaiting-review', collectionReceipt: { jobCount: 1, succeededJobs: 1 }, counts: { retained: 6 } });
    const persisted = JSON.parse(fs.readFileSync(path.join(h.root, 'state.json'), 'utf8')); expect(persisted.datasetOwners['new-source']).toBe('general');
  });
  it('archives a trend of a finished run and brings it back, and refuses one still being decided', async () => {
    const h = harness(); const waiting = await discover(h); const themeId = waiting.themes[0].id;
    expect(() => h.api.setTrendArchived({ runId: waiting.id, themeId, archived: true })).toThrow('still going');
    const done = await approveAndContinue(h, waiting);
    expect(() => h.api.setTrendArchived({ runId: done.id, themeId: 'theme-made-up', archived: true })).toThrow('isn’t in this research run');
    const filed = h.api.setTrendArchived({ runId: done.id, themeId, archived: true });
    expect(Object.keys(filed.archivedThemes)).toEqual([themeId]); expect(filed.archivedThemes[themeId].at).toBeTruthy();
    expect(JSON.parse(fs.readFileSync(path.join(h.root, 'state.json'), 'utf8')).researchRuns.find(run => run.id === done.id).archivedThemes[themeId]).toBeTruthy();
    expect(h.api.setTrendArchived({ runId: done.id, themeId, archived: false }).archivedThemes).toEqual({});
  });
});

it('delivers the original verified links and complete prose to recommendations, Home, the board and channel readers on restart', async () => {
  const h = harness({ editorialTrends: true, clock: () => new Date('2026-09-21T18:00:00Z'),
    runAI: (request, _, original) => {
      const result = original(request);
      if (stageOf(request) === 'synthesis') result.themes[0].editorialJudgement = {
        disposition: 'surface', reason: 'Independent sources.', change: 'The coverage changed (c1).', risk: 'none',
      };
      return result;
    } });
  const run = await discover(h);
  const stateFile = path.join(h.root, 'state.json');
  const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  const saved = state.researchRuns[0];
  const evidenceId = saved.themes[0].evidenceIds[0];
  const fullText = 'Reporting changes. '.repeat(25) + 'The volunteer study may be the first of its kind (' + evidenceId + ').';
  for (const theme of [...saved.themes, ...saved.discoveredThemes]) {
    delete theme.sourceGroups;
    theme.description = 'A real conversation (c1).';
    theme.editorial = { kind: 'development', newInformation: fullText.slice(0, 500), evidenceIds: [evidenceId] };
  }
  fs.writeFileSync(stateFile, JSON.stringify(state));
  fs.writeFileSync(path.join(h.root, 'runs', run.id, 'theme-matching.raw.json'),
    JSON.stringify({ matches: [{ editorial: { newInformation: fullText } }] }));
  const api = createContentWorkspace(h.deps);
  const studio = api.publicState();
  const board = buildTrendBoard(studio).columns.ready[0];
  const trend = channelView.buildChannelView({ contentStudio: studio, channelId: 'blog' }).trends[0];
  const briefing = await api.readMarketBriefing();
  const expected = board.sourceGroups;
  expect(expected.c1.length).toBeGreaterThan(1);
  expect(expected[evidenceId]).toHaveLength(1);
  expect(trend).toMatchObject({ change: fullText, sourceGroups: expected });
  expect(briefing.lead).toMatchObject({ detail: fullText, sourceGroups: expected });
  expect(briefing.recommendations[0]).toMatchObject({ change: fullText, sourceGroups: expected });
  expect(JSON.parse(fs.readFileSync(stateFile, 'utf8')).researchRuns[0].themes[0].editorial.newInformation).toBe(fullText.slice(0, 500));
});

it('pairs official updates with the right social evidence and backfills one full draft exactly once', async () => {
  const clock = () => new Date('2026-09-21T18:00:00Z');
  const h = harness({ editorialTrends: true, clock, runAI: (req, _, original) => surfaceOne(req, original) });
  h.items[0].text = 'September 2026 core update is rolling out, watching the results.';
  h.items[1].text = 'September broad core update coverage for search teams.';
  h.items[2].text = 'September 2025 core update was last year.';
  h.items[3].text = 'September 2026 spam update is a separate event.';
  await discover(h, { officialSearchUpdates: true });
  const id = 'heo3hA3QQ3rnMjqxFW5z';
  const update = { id, title: 'September 2026 core update', phase: 'started', issueKey: 'september-2026-core',
    summary: 'Google released the September 2026 core update.', eventAt: '2026-09-21T16:00:00Z', updatedAt: '2026-09-21T16:00:00Z' };
  const api = createContentWorkspace({ ...h.deps, readOfficialSearchUpdates: async () => [update] });
  await api.checkOfficialSearchUpdates();
  const briefing = await api.readMarketBriefing();
  const official = briefing.recommendations.find(row => row.kind === 'official');
  expect(official).toMatchObject({ conversationCoverage: 'sampled', toolkitStatus: 'Full toolkit pending' });
  expect(briefing.conversations.filter(post => post.target.id === official.target.id).map(post => post.url).sort()).toEqual(h.items.slice(0, 2).map(item => item.url));
  h.calls.length = 0;
  api.startResearchScheduler();
  api.stopResearchScheduler();
  await api.waitForIdle();
  const next = createContentWorkspace(h.deps);
  next.startResearchScheduler();
  next.stopResearchScheduler();
  await next.waitForIdle();
  expect(h.calls.map(stageOf)).toEqual(['trend-report', 'toolkit']);
  expect(h.calls[0].prompt).toContain('OFFICIAL GOOGLE ANNOUNCEMENT');
  expect(h.calls[0].prompt).toContain('watching the results');
  expect(h.calls[0].prompt).not.toContain('was last year');
  const toolkit = next.publicState().assets.find(asset => asset.runId === h.calls[1].runId && asset.deliverableId === 'editorial-toolkit');
  const draft = next.readStudioAsset({ assetId: toolkit.id });
  expect(draft.markdown).toContain('## Verified quotes');
  expect(draft.markdown).toContain('watching the results');
  expect(draft.markdown).toContain(h.items[0].url);
  expect(draft.markdown).not.toContain('was last year');
  expect(next.driveDocument(toolkit.id).html).toContain('watching the results');
  const json = path.join(h.root, 'runs', toolkit.runId, toolkit.id + '.json');
  const original = JSON.parse(fs.readFileSync(json, 'utf8'));
  delete original.sourceMaterial;
  fs.writeFileSync(json, JSON.stringify(original));
  expect(next.readStudioAsset({ assetId: toolkit.id }).markdown).toEqual(draft.markdown);
  expect(JSON.parse(fs.readFileSync(json, 'utf8')).sourceMaterial).toBeUndefined();
  expect((await next.readMarketBriefing()).recommendations.find(row => row.kind === 'official').toolkitStatus).toBe('Full toolkit ready');
  const later = createContentWorkspace({ ...h.deps, clock: () => new Date('2026-09-26T18:00:00Z') });
  const weekly = await later.readMarketBriefing();
  expect(weekly.recommendations.some(row => row.kind === 'official')).toBe(false);
  expect(weekly.recommendationHistory.find(row => row.kind === 'official')).toMatchObject({
    historical: true, target: official.target, toolkitStatus: 'Full toolkit ready',
  });
  expect(h.calls.map(stageOf)).toEqual(['trend-report', 'toolkit']);
});

it('never fills vacancies or pays for old stories from a previous scan', async () => {
  const clock = () => new Date('2026-09-21T18:00:00Z');
  const h = harness({ editorialTrends: true, clock, runAI: (req, _, original) => surfaceOne(req, original) });
  await discover(h);
  const file = path.join(h.root, 'state.json');
  const state = JSON.parse(fs.readFileSync(file, 'utf8'));
  const [old] = state.researchRuns;
  const latest = structuredClone(old);
  old.createdAt = '2026-09-20T17:00:00Z';
  old.reportRunIds = [];
  old.reservedUsd = 0;
  state.contentRuns = [];
  state.assets = [];
  latest.id = 'research-today';
  latest.reportRunIds = [];
  latest.themes = Array.from({ length: 5 }, (_, i) => ({ ...old.themes[0], id: 'theme-now-' + i, name: 'New story ' + i, evidenceIds: [] }));
  latest.discoveredThemes = latest.themes;
  latest.editorialOutcome.surfaced = 5;
  latest.decisions = Object.fromEntries(latest.themes.map(theme => [theme.id, 'approved']));
  latest.toolkitOmissions = Object.fromEntries(latest.themes.map(theme => [theme.id, 'budget']));
  state.researchRuns.unshift(latest);
  fs.writeFileSync(file, JSON.stringify(state));
  const api = createContentWorkspace(h.deps);
  const result = await api.readMarketBriefing();
  expect(result.recommendations.map(row => row.target.runId)).toEqual(Array(5).fill(latest.id));
  expect(result.recommendationHistory).toHaveLength(6);
  expect(result.recommendationHistory).toContainEqual(expect.objectContaining({
    at: old.createdAt, historical: true, target: expect.objectContaining({ runId: old.id }),
  }));
  h.calls.length = 0;
  api.startResearchScheduler();
  try {
    await api.waitForIdle();
    expect(h.calls).toHaveLength(0);
  } finally { api.stopResearchScheduler(); }
});

it('keeps an unsupported Google announcement in news without recommending or writing a paid draft', async () => {
  const h = harness({ editorialTrends: true, clock: () => new Date('2026-09-21T18:00:00Z') });
  const api = createContentWorkspace({ ...h.deps, readOfficialSearchUpdates: async () => [{
    id: 'heo3hA3QQ3rnMjqxFW5z', title: 'September 2026 core update', phase: 'announced', issueKey: 'september-2026-core',
    summary: 'Google preannounced an update.', eventAt: '2026-09-21T16:00:00Z', updatedAt: '2026-09-21T16:00:00Z',
  }] });
  api.saveResearchProgram(program({ officialSearchUpdates: true }));
  await api.checkOfficialSearchUpdates();
  api.startResearchScheduler();
  try {
    await api.waitForIdle();
    expect(await api.readMarketBriefing()).toMatchObject({ recommendations: [], news: [{ kind: 'official' }] });
    expect(h.calls).toHaveLength(0);
  } finally { api.stopResearchScheduler(); }
});

it('requires attributable scraped evidence before recommending a daily story and drafting its toolkit', async () => {
  let now = '2026-09-21T12:00:00Z';
  const items = sourceRows(5).map(post => ({ ...post, author: 'sameAuthor' }));
  const h = harness({ editorialTrends: true, clock: () => new Date(now), runAI: (req, _, original) => surfaceOne(req, original),
    collect: async () => ({ items, receipt: { coverageComplete: true, paid: false } }) });
  h.api.saveResearchProgram(program({ targetPerPlatform: 10, schedule: { frequency: 'daily', enabled: true, time: '09:00', timeZone: 'America/New_York', lookbackDays: 2 } }));
  now = '2026-09-21T13:00:01Z';
  h.api.checkDueResearchSchedules();
  await h.api.waitForIdle();
  expect(h.calls.find(req => stageOf(req) === 'synthesis').prompt).toContain('Never fill slots');
  expect(h.calls.map(stageOf)).toEqual(['discovery', 'synthesis']);
  expect((await h.api.readMarketBriefing()).recommendations).toEqual([]);
});

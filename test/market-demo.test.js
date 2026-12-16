import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import workspace from '../src/main/content-workspace.js';
import channelView from '../src/main/channel-view.js';
import { trendNotes } from '../src/renderer/src/trend-copy.js';

let root;
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  if (root) fs.rmSync(root, { recursive: true, force: true });
});

function demo() {
  vi.stubEnv('STUDIO_MARKET_DEMO', '1');
  // Exercise the real files and renames, without waiting on disk flushes for every sample export.
  vi.spyOn(fs, 'fsyncSync').mockImplementation(() => {});
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'market-demo-'));
  const runAI = vi.fn();
  const collect = vi.fn();
  const actor = { id: 'editor', name: 'Sample editor' };
  let now = Date.parse('2026-12-16T18:00Z');
  const api = workspace.createContentWorkspace({ root, runAI, collect, editorialTrends: true,
    actor: () => actor, clock: () => new Date(now) });
  function refresh(hours) {
    now += hours * 3600000;
    try { api.startResearchScheduler(); } finally { api.stopResearchScheduler(); }
  }
  refresh(0);
  api.selectContentWorkspace('market-briefing-demo');
  return { api, refresh, actor, runAI, collect };
}

it('opens a paired report and editorial toolkit for every surfaced sample in channel view without provider calls', async () => {
  const { api, runAI, collect } = demo();
  const state = api.publicState();
  const { trends } = channelView.buildChannelView({ contentStudio: state, channelId: 'newsletter', editionId: 'semrush' });
  const { recommendations } = await api.readMarketBriefing();
  expect(trends).toHaveLength(10);
  expect(new Set(state.contentRuns.map(run => run.id)).size).toBe(state.contentRuns.length);
  expect(recommendations).toHaveLength(6);
  for (const { target } of recommendations) {
    expect(trends).toContainEqual(expect.objectContaining({ themeId: target.id, researchRunId: target.runId }));
  }
  const titles = new Set();
  for (const trend of trends) {
    const notes = trendNotes(trend.description, true);
    expect(notes.map(note => note.title)).toEqual(['', 'What research found', 'What it suggests', 'What to do with it', 'Evidence limits']);
    for (const ref of notes.flatMap(note => note.refs)) expect(trend.sourceGroups[ref][0].url).toMatch(/^https:/);
    expect(trend.reportAssets).toHaveLength(2);
    const [report, toolkit] = ['evidence-report', 'editorial-toolkit'].map(deliverableId => {
      const file = trend.reportAssets.find(row => row.deliverableId === deliverableId);
      const result = api.readStudioAsset({ assetId: file.id });
      expect(api.isTrendReport(result.asset)).toBe(true);
      expect(result.markdown).toContain('# Sample');
      expect(result.markdown).not.toMatch(/marketdemo\d|sample_research|activity:91\d+/);
      return result;
    });
    expect(trend.primaryReportId).toBe(toolkit.asset.id);
    expect(report.asset.runId).toBe(toolkit.asset.runId);
    expect(report.output.coverage.matchedCount).toBe(trend.evidenceCount);
    expect(report.output.aggregateMetrics).toEqual(toolkit.output.aggregateMetrics);
    expect(report.output.quotes.every(quote => quote.platform !== 'reddit' &&
      report.evidence.some(post => post.id === quote.evidenceId && post.text.includes(quote.text)))).toBe(true);
    expect(report.output.quotes.length).toBeGreaterThan(1);
    expect(report.markdown).toContain('## Evidence & Validation');
    expect(report.markdown).toContain('## Top 3 Pain Points');
    expect(report.markdown).toContain('## Opportunities & Requests');
    expect(report.markdown).toContain('## Technical Details');
    expect(toolkit.markdown).toContain('## HOW TO TALK ABOUT IT');
    expect(toolkit.output.approvedProducts).toEqual([]);
    expect(toolkit.output.enterpriseAngle.productId).toBe('');
    expect(toolkit.output.selfServeAngle.productId).toBe('');
    expect(toolkit.output.headlines).toHaveLength(5);
    for (const title of toolkit.output.headlines) titles.add(title);
  }
  expect(titles.size).toBe(50);
  const ai = trends.find(row => row.name === 'AI search referrals');
  expect(ai.primaryReportId).toBe('asset-demo-toolkit-0');
  expect(api.readStudioAsset({ assetId: ai.primaryReportId }).markdown).toContain('A two-visit test for AI search traffic');
  expect(api.readStudioAsset({ assetId: 'asset-demo-brief-0' }).markdown).toContain('server logs');
  expect(runAI).not.toHaveBeenCalled();
  expect(collect).not.toHaveBeenCalled();
});

it('retains edits, restores, reviews and archived trends when the sample refreshes', () => {
  const { api, refresh, actor } = demo();
  const assetId = 'asset-demo-brief-0';
  const other = 'asset-demo-toolkit-0';
  const markdown = '# My saved notes';
  api.editStudioAsset({ assetId, markdown });
  api.editStudioAsset({ assetId: other, markdown });
  api.restoreStudioAsset({ assetId: other });
  api.setAssetStatus({ assetId, status: 'in-review' });
  const runId = 'research-market-briefing-demo';
  const themeId = 'theme-market-demo-0';
  api.setTrendArchived({ runId, themeId, archived: true });
  const before = api.readStudioAsset({ assetId });
  refresh(13);
  const after = api.readStudioAsset({ assetId });
  expect(after.asset.createdAt).not.toBe(before.asset.createdAt);
  expect(after).toMatchObject({ markdown, asset: { edited: { by: actor }, reviewStatus: 'in-review', review: { by: actor } } });
  expect(api.readStudioAsset({ assetId: other }).asset.restored.by).toEqual(actor);
  expect(api.readStudioRun({ runId }).archivedThemes[themeId].by).toEqual(actor);
});

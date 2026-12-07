import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import workspaceModule from '../src/main/content-workspace.js';
import storeModule from '../src/main/workbooks.js';
const { createContentWorkspace } = workspaceModule;
const { createWorkbookStore } = storeModule;

// Someone invited to one research program reads trend history, the Trend tracker and Ask AI's trend and post lookups
// built from that program's runs only (review FIX-5: these reads used to span every program).
const roots = [];
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true }); });
const theme = (id, name) => ({ id, name, description: `${name}.`, matchingKeywords: [], taxonomyCategory: 'AI Search', evidenceCount: 10, platforms: ['x'] });
const run = (id, programId, day, themes) => ({ id, workspaceId: 'general', programId, type: 'research', title: `Run ${id}`, status: 'succeeded', stage: 'reports', createdAt: `2026-10-${day}T10:00:00Z`, updatedAt: `2026-10-${day}T11:00:00Z`, counts: { retained: 100, discoveryEligible: 100, platforms: { x: 100 } }, discoveredThemes: themes, themes, decisions: {}, jobs: [] });

function studio({ shared = false, influencers = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'program-scope-trends-')); roots.push(root);
  let scope = null;
  const deps = { root, runAI: async () => ({ output: {}, receipt: {} }), clock: () => new Date('2026-10-20T12:00:00Z'), getCallerPrograms: () => scope };
  // Saving a program writes the first state.json.
  createContentWorkspace(deps).saveResearchProgram({ id: 'program-mine', name: 'Mine', sourceGroups: [{ platform: 'x', targets: ['researcher'] }], window: { startDate: '2026-01-01', endDate: '2026-01-07' }, budgets: { collectionUsd: .5, aiUsd: 1 } });
  const file = path.join(root, 'state.json'); const state = JSON.parse(fs.readFileSync(file, 'utf8'));
  state.researchRuns = [
    run('run-mine', 'program-mine', '10', [theme('t-mine', 'Agentic checkout')]),
    run('run-theirs', 'program-theirs', '12', [theme('t-theirs', 'Firefly licensing leak')]),
  ];
  if (shared) {
    state.researchRuns[0].themes.push(theme('t-shared', 'Allowed shared trend'));
    state.researchRuns[1].themes.push(theme('t-shared', 'Private shared trend'));
    state.themes = [
      { ...theme('t-shared', 'Private shared trend'), workspaceId: 'general', lastRunId: 'run-theirs', detectionCount: 2, aliases: ['Private alias'] },
      { ...theme('t-theirs', 'Private standalone trend'), workspaceId: 'general', lastRunId: 'run-theirs', detectionCount: 1 },
    ];
    state.history = [
      { workspaceId: 'general', runId: 'run-mine', themeId: 't-shared', matchedCount: 5 },
      { workspaceId: 'general', runId: 'run-theirs', themeId: 't-shared', matchedCount: 99 },
    ];
    state.detections = state.researchRuns.map(({ id }) => ({ workspaceId: 'general', runId: id, themeId: 't-shared', name: id === 'run-mine' ? 'Allowed shared trend' : 'Private shared trend' }));
    for (const [index, observation] of state.researchRuns.entries()) {
      const side = index === 0 ? 'allowed' : 'private';
      const reportRunId = `report-${side}`; const reportId = `asset-${side}`; const kitRunId = `kit-${side}`; const pictureId = `picture-${side}`;
      fs.mkdirSync(path.join(root, 'runs', observation.id), { recursive: true });
      fs.writeFileSync(path.join(root, 'runs', observation.id, 'evidence.json'), JSON.stringify({ items: [] }));
      fs.writeFileSync(path.join(root, 'runs', observation.id, 'input.json'), JSON.stringify({ program: {}, datasetIds: [] }));
      observation.reportRunIds = [{ themeId: 't-shared', runId: reportRunId }];
      observation.googleDelivery = { assets: [{ assetId: reportId, files: [{ url: `https://docs.google.com/document/d/${side}-report` }] }] };
      state.contentRuns.push(
        { id: reportRunId, workspaceId: 'general', type: 'content', status: 'succeeded', researchRunId: observation.id },
        { id: kitRunId, workspaceId: 'general', type: 'content', status: 'succeeded', createdAt: observation.createdAt, kit: { themeId: 't-shared', reportAssetId: reportId } },
      );
      state.assets.push(
        { id: reportId, runId: reportRunId, workspaceId: 'general', kind: 'text', deliverableId: 'evidence-report', title: `${side} report`, createdAt: observation.createdAt },
        { id: pictureId, runId: kitRunId, workspaceId: 'general', kind: 'image', deliverableId: 'brand-image', title: `${side} picture`, createdAt: observation.createdAt },
      );
    }
  }
  if (influencers) {
    state.programs.push({ ...state.programs[0], id: 'program-theirs', name: 'Private program' });
    state.researchRuns.push(run('run-mine-newer', 'program-mine', '14', []));
    const post = { platform: 'x', author: 'example_author', type: 'post', url: 'https://x.com/example_author/status/1', text: 'A useful observation.', metrics: { likes: 12 } };
    for (const [runId, items] of [
      ['run-mine', [post]],
      ['run-mine-newer', [{ ...post, url: 'https://twitter.com/example_author/status/1?ref=fixture' }, { ...post, type: 'comment', externalId: 'comment-1' }, { ...post, platform: 'reddit', url: 'https://www.reddit.com/r/seo/comments/xyz/' }, { ...post, author: '' }, { ...post, url: '' }]],
      ['run-theirs', [{ ...post, author: 'private_author' }]],
    ]) {
      fs.mkdirSync(path.join(root, 'runs', runId), { recursive: true });
      fs.writeFileSync(path.join(root, 'runs', runId, 'evidence.json'), JSON.stringify({ items }));
    }
  }
  fs.writeFileSync(file, JSON.stringify(state));
  const workspace = createContentWorkspace(deps);
  const workbooks = createWorkbookStore({ root: path.join(root, 'workbooks'), contentWorkspace: workspace, activeWorkspaceId: () => workspace.publicState().activeWorkspaceId, clock: () => new Date('2026-10-20T12:00:00Z') });
  return { workspace, workbooks, as: (ids) => { scope = ids ? new Set(ids) : null; } };
}
const names = (history) => history.trends.map((trend) => trend.name).sort();

describe('trend reads follow the caller’s research programs', () => {
  it('summarizes linked authors from this program’s stored evidence, deduplicating repeat posts by platform', () => {
    const h = studio({ influencers: true });
    h.as(['program-mine']);
    const result = h.workspace.readProgramInfluencers({ programId: 'program-mine' });
    expect(result).toMatchObject({ runCount: 2, total: 2, candidates: [
      { author: 'example_author', platform: 'x', evidenceCount: 2, example: { metrics: { likes: 12 } } },
      { author: 'example_author', platform: 'reddit', evidenceCount: 1 },
    ] });
    expect(JSON.stringify(result)).not.toContain('private_author');
    expect(() => h.workspace.readProgramInfluencers({ programId: 'program-theirs' })).toThrow('unavailable');
    expect(h.workspace.readProgramInfluencers({ programId: 'program-mine', runId: 'run-mine' })).toMatchObject({ runCount: 1, total: 1, candidates: [{ author: 'example_author', evidenceCount: 1 }] });
    expect(() => h.workspace.readProgramInfluencers({ programId: 'program-mine', runId: 'run-theirs' })).toThrow();
  });
  it('gives an admin every program’s trends', () => {
    const h = studio();
    expect(names(h.workspace.readTrendHistory({}))).toEqual(['Agentic checkout', 'Firefly licensing leak']);
    expect(h.workspace.listTrendHistorySources().runs.map((row) => row.runId).sort()).toEqual(['run-mine', 'run-theirs']);
  });

  it('builds history, the digest and the run list from the invited programs only', () => {
    const h = studio(); h.as(['program-mine']);
    const history = h.workspace.readTrendHistory({});
    expect(names(history)).toEqual(['Agentic checkout']);
    expect(JSON.stringify(history)).not.toMatch(/Firefly|run-theirs|t-theirs/);
    expect(JSON.stringify(h.workspace.trendMemory())).not.toMatch(/Firefly/);
    expect(h.workspace.listTrendHistorySources()).toMatchObject({ trendCount: 1, runs: [{ runId: 'run-mine' }] });
    expect(JSON.stringify(h.workspace.readTrendHistorySource())).not.toMatch(/Firefly|run-theirs/);
  });

  it('finds no trend, by id or by name, from a program the caller wasn’t invited to', () => {
    const h = studio(); h.as(['program-mine']);
    expect(h.workspace.readTrendRecord({ name: 'Firefly licensing leak' })).toBeNull();
    expect(h.workspace.readTrendRecord({ trendId: 't-theirs' })).toBeNull();
    expect(h.workspace.readTrendPosts({ themeId: 't-theirs' })).toEqual([]);
    expect(h.workspace.readTrendRecord({ name: 'Agentic checkout' })).toMatchObject({ name: 'Agentic checkout' });
    h.as(null);
    expect(h.workspace.readTrendRecord({ name: 'Firefly licensing leak' })).toMatchObject({ name: 'Firefly licensing leak' });
  });

  it('uses scoped observations and snapshots for a trend that another program also found', () => {
    const h = studio({ shared: true });
    h.as(['program-mine']);
    const source = h.workspace.readTrendHistorySource();
    expect(source.repository).toMatchObject([{ id: 't-shared', name: 'Allowed shared trend', lastRunId: 'run-mine', detectionCount: 1 }]);
    expect(source.history).toMatchObject([{ runId: 'run-mine', matchedCount: 5 }]);
    expect(JSON.stringify(source)).not.toMatch(/Private|run-theirs/);
    h.as(null);
    expect(h.workspace.readTrendHistorySource().history).toHaveLength(2);
  });

  it('someone invited to a program with no runs gets an empty history, not everyone’s', () => {
    const h = studio(); h.as(['program-empty']);
    expect(h.workspace.readTrendHistory({}).trends).toEqual([]);
    expect(h.workspace.listTrendHistorySources()).toMatchObject({ trendCount: 0, runs: [] });
  });

  it('opens the Trend tracker with the invited programs’ rows, and only the edits on those rows', async () => {
    const h = studio();
    const whole = await h.workbooks.read({ workbookId: 'trend-tracker' });
    const timeline = whole.sheets[0]; const theirs = timeline.rowKeys[timeline.rows.findIndex((row) => JSON.stringify(row).includes('Firefly'))];
    expect(theirs).toBeTruthy();
    h.workbooks.saveEdits({ workbookId: 'trend-tracker', changes: [{ sheetId: timeline.id, rowKey: theirs, columnKey: timeline.columns[0], value: 'SECRET NOTE', base: null }] });
    h.as(['program-mine']);
    const scoped = await h.workbooks.read({ workbookId: 'trend-tracker' });
    expect(JSON.stringify(scoped)).not.toMatch(/Firefly|SECRET NOTE|run-theirs/);
    expect(JSON.stringify(scoped)).toMatch(/Agentic checkout/);
    h.as(null);
    expect(JSON.stringify(await h.workbooks.read({ workbookId: 'trend-tracker' }))).toMatch(/SECRET NOTE/);
  });

  it('scopes the research workbook and saved edits after the admin view has populated the cache', async () => {
    const h = studio({ shared: true });
    const target = { workbookId: 'run-mine' };
    const whole = await h.workbooks.read(target);
    expect(JSON.stringify(whole)).toMatch(/private picture|Private standalone trend/);
    h.workbooks.saveEdits({ ...target, changes: [{ sheetId: 'velocity', rowKey: 't-theirs', columnKey: 'Description', value: 'Private edit', base: null }] });
    h.as(['program-mine']);
    expect(h.workspace.listResearchWorkbookSources().map((row) => row.runId)).toEqual(['run-mine']);
    await expect(h.workspace.readResearchWorkbookSource({ runId: 'run-theirs' })).rejects.toMatchObject({ code: 'outOfProgram' });
    const scoped = await h.workbooks.read(target);
    expect(JSON.stringify(scoped)).not.toMatch(/Private|private|run-theirs/);
    expect(JSON.stringify(scoped)).toContain('allowed picture');
    expect(JSON.stringify(scoped)).toContain('https://docs.google.com/document/d/allowed-report');
    const source = await h.workspace.readResearchWorkbookSource({ runId: 'run-mine' });
    expect(source).toMatchObject({ trendRuns: 1, runs: [{ id: 'run-mine' }], detections: [{ runId: 'run-mine' }], repositoryReports: { 't-shared': [{ title: 'allowed report' }] } });
    const reply = h.workbooks.saveEdits({ ...target, changes: [{ sheetId: 'velocity', rowKey: 't-theirs', columnKey: 'Description', value: 'Guessed edit', base: null }] }, { workbook: scoped });
    expect(reply).toMatchObject({ conflicts: [], edits: { sheets: {} } });
    h.as(null);
    expect(JSON.stringify(await h.workbooks.read(target))).toContain('Private edit');
  });
});

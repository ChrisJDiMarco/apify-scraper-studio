import { afterEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import workspaceModule from '../src/main/content-workspace.js';
import { buildTrendBoard } from '../src/shared/trend-board.js';
import fixture from './helpers/research-ai-fixture.js';
const { createContentWorkspace } = workspaceModule;
const roots = [];
afterEach(() => { vi.useRealTimers(); for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true }); });
const program = extra => ({ id: 'program-a', name: 'Scheduled research', sourceGroups: [{ platform: 'x', targets: ['researcher'] }], window: { startDate: '2026-01-01', endDate: '2026-01-07' }, budgets: { collectionUsd: .5, aiUsd: 1 }, schedule: { frequency: 'daily', enabled: true, time: '09:00', timeZone: 'America/New_York', weekday: 1, dayOfMonth: 1, lookbackDays: 1 }, ...extra });
function harness({ collect: customCollect, review = false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'research-scheduler-test-')); roots.push(root);
  let now = '2026-09-27T12:00:00Z';
  const readState = () => JSON.parse(fs.readFileSync(path.join(root, 'state.json'), 'utf8'));
  const rows = endDate => [{ id: 'row-1', externalId: '1', platform: 'x', author: 'researcher', type: 'post', text: 'Manual reporting needs better tools.', url: 'https://x.com/researcher/status/1', publishedAt: `${endDate}T12:00:00Z`, raw: { likeCount: 100, replyCount: 20, retweetCount: 10, quoteCount: 3, bookmarkCount: 5, viewCount: 1000 } }];
  const collect = vi.fn(async request => customCollect ? customCollect(request, readState) : ({ items: rows(request.program.window.endDate || '2026-09-26'), receipt: { provider: 'fixture', paid: false, runId: request.runId, jobCount: 1 } }));
  const runAI = vi.fn(async request => {
    // Without review data discovery finds nothing, so a scheduled run finishes without themes.
    const stage = fixture.stageOf(request);
    const output = stage === 'discovery' && !review ? { candidates: [] } : fixture.researchOutput(request, { theme: { name: 'Reporting Friction Surge', description: 'Reporting takes manual work.' } });
    return { output, receipt: { provider: 'fixture', costUsd: 0, paid: false } };
  });
  const deps = { root, collect, runAI, clock: () => new Date(now) };
  return { root, deps, api: createContentWorkspace(deps), collect, runAI, readState, setTime: value => { now = value; } };
}
describe('durable research scheduling', () => {
  it('does not activate old programs or a chosen cadence without explicit enabling', async () => {
    const h = harness();
    h.api.saveResearchProgram(program({ schedule: undefined }));
    expect(h.api.publicState().programs[0].schedule).toMatchObject({ frequency: 'manual', enabled: false, nextRunAt: '' });
    h.api.saveResearchProgram(program({ schedule: { frequency: 'daily' } }));
    h.setTime('2027-09-27T16:00:00Z');
    expect(h.api.checkDueResearchSchedules()).toEqual([]);
    expect(h.collect).not.toHaveBeenCalled();
  });
  it('owns next-run metadata and preserves the occurrence across unrelated edits/restarts', () => {
    const h = harness(); const saved = h.api.saveResearchProgram(program());
    expect(saved.schedule.nextRunAt).toBe('2026-09-27T13:00:00.000Z');
    h.setTime('2026-09-27T12:30:00Z');
    const edited = h.api.saveResearchProgram({ ...saved, name: 'Edited title', schedule: { ...saved.schedule, nextRunAt: '2020-01-01T00:00:00Z', lastRunId: 'forged', lastStatus: 'succeeded' } });
    expect(edited.schedule).toMatchObject({ nextRunAt: saved.schedule.nextRunAt, lastRunId: '', lastStatus: '' });
    const restart = createContentWorkspace(h.deps); restart.recoverInterrupted();
    expect(restart.publicState().programs[0].schedule.nextRunAt).toBe(saved.schedule.nextRunAt);
    expect(h.collect).not.toHaveBeenCalled();
  });
  it('claims on disk before collection, executes only once, and retains fixed manual dates', async () => {
    let claim;
    const h = harness({ collect: async (request, readState) => { claim = { request, state: readState() }; return { items: [], receipt: {} }; } });
    h.api.saveResearchProgram(program()); h.setTime('2026-09-27T13:00:01Z');
    const [started] = h.api.checkDueResearchSchedules();
    expect(started.status).toBe('started'); expect(h.api.checkDueResearchSchedules()).toEqual([]);
    await h.api.waitForIdle();
    expect(h.collect).toHaveBeenCalledOnce();
    expect(claim.state.programs[0].schedule).toMatchObject({ lastRunId: started.runId, lastScheduledFor: '2026-09-27T13:00:00.000Z', nextRunAt: '2026-09-28T13:00:00.000Z' });
    expect(claim.state.researchRuns[0].id).toBe(started.runId);
    expect(claim.request.program.window).toEqual({ startDate: '2026-09-26', endDate: '2026-09-26' });
    expect(h.api.publicState().programs[0].window).toEqual({ startDate: '2026-01-01', endDate: '2026-01-07' });
  });
  it('uses the latest due period after a long sleep, with no replay backlog', async () => {
    const h = harness(); h.api.saveResearchProgram(program()); h.setTime('2026-10-08T15:00:00Z');
    h.api.checkDueResearchSchedules(); await h.api.waitForIdle();
    // Discovery found no candidates, so synthesis is skipped (nothing to synthesize).
    expect(h.collect).toHaveBeenCalledOnce(); expect(h.runAI).toHaveBeenCalledTimes(1);
    const saved = h.api.publicState();
    expect(saved.researchRuns[0]).toMatchObject({ status: 'succeeded', scheduledFor: '2026-10-08T13:00:00.000Z', window: { startDate: '2026-10-07', endDate: '2026-10-07' } });
    expect(saved.programs[0].schedule.nextRunAt).toBe('2026-10-09T13:00:00.000Z');
    expect(h.api.checkDueResearchSchedules()).toEqual([]);
  });
  it('anchors a rolling window to the actual launch and admits overnight evidence across providers', async () => {
    const h = harness({ collect: async () => ({ items: [
      { id: 'overnight', platform: 'x', text: 'Overnight announcement', publishedAt: '2026-12-08T08:00:00Z' },
      { id: 'too-old', platform: 'reddit', text: 'Old post', publishedAt: '2026-12-07T12:01:30.249Z' },
      { id: 'at-cutoff', platform: 'linkedin', text: 'Post at cutoff', publishedAt: '2026-12-08T14:01:30.250Z' },
      { id: 'just-before-cutoff', platform: 'linkedin', text: 'Post just before cutoff', publishedAt: '2026-12-08T14:01:30.249Z' },
    ], receipt: {} }) });
    h.setTime('2026-12-08T13:00:00Z');
    h.api.saveResearchProgram(program({ schedule: { ...program().schedule, windowMode: 'rolling' } }));
    h.setTime('2026-12-08T14:01:30.250Z');
    const [started] = h.api.checkDueResearchSchedules();
    expect(started.status).toBe('started');
    await h.api.waitForIdle();
    const window = { startDate: '2026-12-07', endDate: '2026-12-08', startAt: '2026-12-07T12:01:30.250Z', endAt: '2026-12-08T14:01:30.250Z' };
    expect(h.collect.mock.calls[0][0].program.window).toEqual(window);
    expect(h.api.publicState().researchRuns[0]).toMatchObject({ window, createdAt: window.endAt, scheduledFor: '2026-12-08T14:00:00.000Z', counts: { retained: 2, platforms: { x: 1, linkedin: 1 } } });
  });
  it('bridges the previous complete-day cutoff once when the program switches to rolling', async () => {
    const h = harness();
    h.setTime('2026-12-08T13:00:00Z');
    h.api.saveResearchProgram(program());
    h.setTime('2026-12-08T14:00:00Z');
    h.api.checkDueResearchSchedules(); await h.api.waitForIdle();
    const saved = h.api.publicState().programs[0];
    h.api.saveResearchProgram({ ...saved, schedule: { ...saved.schedule, windowMode: 'rolling' } });
    h.setTime('2026-12-09T14:00:00Z');
    h.api.checkDueResearchSchedules(); await h.api.waitForIdle();
    expect(h.collect.mock.calls[1][0].program.window).toMatchObject({ startAt: '2026-12-08T00:00:00.000Z', endAt: '2026-12-09T14:00:00.000Z' });
    h.setTime('2026-12-10T14:00:00Z');
    h.api.checkDueResearchSchedules(); await h.api.waitForIdle();
    expect(h.collect.mock.calls[2][0].program.window).toMatchObject({ startAt: '2026-12-09T12:00:00.000Z', endAt: '2026-12-10T14:00:00.000Z' });
  });
  it('skips while research is executing, then starts the next occurrence with the earlier trends still on the board', async () => {
    const h = harness({ review: true }); h.api.saveResearchProgram(program()); h.setTime('2026-09-27T13:01:00Z');
    const [first] = h.api.checkDueResearchSchedules();
    h.setTime('2026-09-28T13:01:00Z');
    expect(h.api.checkDueResearchSchedules()[0]).toMatchObject({ status: 'skipped', runId: first.runId });
    expect(h.api.publicState().programs[0].schedule.skippedReason).toBe('The previous run is still active.');
    await h.api.waitForIdle(); expect(h.api.publicState().researchRuns[0].status).toBe('awaiting-review');
    const restart = createContentWorkspace(h.deps); restart.recoverInterrupted();
    h.setTime('2026-09-29T13:01:00Z');
    const [second] = restart.checkDueResearchSchedules();
    expect(second.status).toBe('started');
    expect(restart.checkDueResearchSchedules()).toEqual([]);
    await restart.waitForIdle();
    const studio = restart.publicState();
    expect(h.collect).toHaveBeenCalledTimes(2);
    expect(studio.researchRuns).toMatchObject([
      { id: second.runId, status: 'awaiting-review', scheduledFor: '2026-09-29T13:00:00.000Z' },
      { id: first.runId, status: 'awaiting-review', scheduledFor: '2026-09-27T13:00:00.000Z' },
    ]);
    expect(buildTrendBoard(studio).columns.potential.map(card => card.runId)).toEqual([second.runId, first.runId]);
    expect(studio.contentRuns).toEqual([]);
    expect(studio.programs[0].schedule).toMatchObject({ enabled: true, lastRunId: second.runId, skippedReason: '', nextRunAt: '2026-09-30T13:00:00.000Z' });
  }, 30000); // several scheduled research runs; slow when the suite runs in parallel.
  it('allows scheduled collection while a manual run awaits review', async () => {
    const h = harness({ review: true }); h.api.saveResearchProgram(program());
    const manual = h.api.startResearchRun({ programId: 'program-a' }); await h.api.waitForIdle();
    h.setTime('2026-09-27T14:00:00Z');
    const [scheduled] = h.api.checkDueResearchSchedules();
    expect(scheduled.status).toBe('started');
    await h.api.waitForIdle();
    expect(buildTrendBoard(h.api.publicState()).columns.potential.map(card => card.runId)).toEqual([scheduled.runId, manual.id]);
    expect(h.collect).toHaveBeenCalledTimes(2);
  }, 30000);
  it('pauses after cancelling the latest scheduled run and resumes after explicit enable', async () => {
    const h = harness({ review: true }); h.api.saveResearchProgram(program());
    h.setTime('2026-09-27T13:01:00Z');
    const [first] = h.api.checkDueResearchSchedules();
    await h.api.waitForIdle();
    await h.api.cancelStudioRun({ runId: first.runId });
    expect(h.api.publicState().programs[0].schedule.enabled).toBe(false);
    const saved = h.api.publicState().programs[0];
    h.api.saveResearchProgram({ ...saved, schedule: { ...saved.schedule, enabled: true } });
    h.setTime('2026-09-28T13:01:00Z');
    expect(h.api.checkDueResearchSchedules()[0].status).toBe('started');
    await h.api.waitForIdle();
    expect(h.collect).toHaveBeenCalledTimes(2);
  });
  it('dispatches the owning workspace without switching the visible workspace', async () => {
    const h = harness(); h.api.selectContentWorkspace('semrush'); h.api.saveResearchProgram(program()); h.api.selectContentWorkspace('general');
    h.setTime('2026-09-27T14:00:00Z'); h.api.checkDueResearchSchedules(); await h.api.waitForIdle();
    expect(h.collect.mock.calls[0][0].workspaceId).toBe('semrush');
    expect(h.api.publicState()).toMatchObject({ activeWorkspaceId: 'general', researchRuns: [] });
    h.api.selectContentWorkspace('semrush'); expect(h.api.publicState().researchRuns).toHaveLength(1);
  });
  it.each([false, true])('keeps the next occurrence after a collection failure (unknown Actor start: %s)', async (uncertainStart) => {
    const source = { key: 'example-source', gapSince: '2026-09-26T13:00:00.000Z', coveredThrough: '', uncertainStart };
    const h = harness({ collect: async ({ program, coverage }) => {
      if (!coverage?.sources[source.key]) throw Object.assign(new Error('Provider unavailable'), {
        collectionReceipt: { sourceCoverage: [source], coverageComplete: false },
      });
      return { items: [], receipt: { sourceCoverage: [{ ...source, uncertainStart: false, status: 'complete', window: program.window }], coverageComplete: true } };
    } });
    h.api.saveResearchProgram(program({ schedule: { ...program().schedule, windowMode: 'rolling' } })); h.setTime('2026-09-27T14:00:00Z'); h.api.checkDueResearchSchedules(); await h.api.waitForIdle();
    expect(h.api.publicState().programs[0].schedule).toMatchObject({ enabled: true, nextRunAt: '2026-09-28T13:00:00.000Z', lastStatus: 'failed', lastError: expect.stringContaining('Provider unavailable') });
    expect(h.api.checkDueResearchSchedules()).toEqual([]); expect(h.collect).toHaveBeenCalledOnce();
    h.setTime('2026-09-28T13:01:00Z');
    const [next] = h.api.checkDueResearchSchedules();
    expect(next.status).toBe('started');
    await h.api.waitForIdle();
    const [first, second] = h.collect.mock.calls.map(([request]) => request);
    expect(second.runId).not.toBe(first.runId);
    expect(second.program.window.endAt > first.program.window.endAt).toBe(true);
    expect(second.coverage.sources[source.key].gapSince).toBe(source.gapSince);
    expect(h.api.publicState().programs[0].schedule).toMatchObject({ enabled: true, lastStatus: 'succeeded' });
    expect(h.runAI).not.toHaveBeenCalled();
  });
  it('keeps the cadence after restart during Apify collection without replaying the interrupted run', async () => {
    const h = harness(); const saved = h.api.saveResearchProgram(program({ schedule: { ...program().schedule, windowMode: 'rolling' } })); const state = h.readState();
    state.programs[0].schedule = { ...saved.schedule, lastRunId: 'interrupted-collection', lastStatus: 'running', nextRunAt: '2026-09-28T13:00:00.000Z' };
    state.researchRuns.push({ id: 'interrupted-collection', programId: 'program-a', workspaceId: 'general', type: 'research',
      status: 'running', stage: 'collecting', collectionSource: 'apify', scheduledFor: saved.schedule.nextRunAt,
      analysisWindow: { startAt: '2026-09-26T13:00:00.000Z', endAt: '2026-09-27T13:00:00.000Z' } });
    fs.writeFileSync(path.join(h.root, 'state.json'), JSON.stringify(state));
    h.setTime('2026-09-28T14:00:00Z'); const restart = createContentWorkspace(h.deps); restart.recoverInterrupted();
    expect(restart.publicState().programs[0].schedule).toMatchObject({ enabled: true, lastStatus: 'failed', nextRunAt: '2026-09-29T13:00:00.000Z' });
    expect(restart.checkDueResearchSchedules()).toEqual([]); expect(h.collect).not.toHaveBeenCalled();
    h.setTime('2026-09-29T13:01:00Z'); const [next] = restart.checkDueResearchSchedules();
    expect(next.status).toBe('started'); expect(next.runId).not.toBe('interrupted-collection');
    await restart.waitForIdle();
    expect(h.collect).toHaveBeenCalledOnce();
  });
  // A deploy or restart under a scheduled run says nothing about the program: its schedule stays on and moves to the
  // next occurrence from now, so nothing is bought the moment the server is back. A second interruption in a row pauses it.
  it('keeps the schedule on after a restart interrupts a scheduled run, without dispatching again at once', async () => {
    const h = harness(); const saved = h.api.saveResearchProgram(program()); const state = h.readState();
    state.programs[0].schedule = { ...saved.schedule, lastRunId: 'interrupted-run', lastStatus: 'queued', nextRunAt: '2026-09-28T13:00:00.000Z' };
    state.researchRuns.push({ id: 'interrupted-run', programId: 'program-a', workspaceId: 'general', type: 'research', status: 'queued', scheduledFor: saved.schedule.nextRunAt });
    fs.writeFileSync(path.join(h.root, 'state.json'), JSON.stringify(state));
    h.setTime('2026-09-29T14:00:00Z'); const restart = createContentWorkspace(h.deps); restart.recoverInterrupted();
    expect(restart.publicState().researchRuns.find(run => run.id === 'interrupted-run').status).toBe('failed');
    expect(restart.publicState().programs[0].schedule).toMatchObject({ enabled: true, lastStatus: 'failed', nextRunAt: '2026-09-30T13:00:00.000Z', lastError: expect.stringMatching(/restarted during the last scheduled run/) });
    expect(restart.checkDueResearchSchedules()).toEqual([]); expect(h.collect).not.toHaveBeenCalled();
    // The next scheduled run is interrupted too: now the schedule pauses, as it does after a failed run.
    const again = h.readState();
    again.programs[0].schedule = { ...again.programs[0].schedule, lastRunId: 'interrupted-again', lastStatus: 'queued' };
    again.researchRuns.push({ id: 'interrupted-again', programId: 'program-a', workspaceId: 'general', type: 'research', status: 'queued', scheduledFor: '2026-09-30T13:00:00.000Z' });
    fs.writeFileSync(path.join(h.root, 'state.json'), JSON.stringify(again));
    h.setTime('2026-09-30T13:30:00Z'); const second = createContentWorkspace(h.deps); second.recoverInterrupted();
    expect(second.publicState().programs[0].schedule).toMatchObject({ enabled: false, lastStatus: 'failed', nextRunAt: '' });
    expect(second.checkDueResearchSchedules()).toEqual([]); expect(h.collect).not.toHaveBeenCalled();
  });
  it('uses rolling dates on a manual start of a paused recurrence and restores fixed dates in one-time mode', async () => {
    const h = harness();
    let saved = h.api.saveResearchProgram(program({ schedule: { ...program().schedule, enabled: false } }));
    h.api.startResearchRun({ programId: saved.id }); await h.api.waitForIdle();
    expect(h.collect.mock.calls[0][0].program.window).toEqual({ startDate: '2026-09-26', endDate: '2026-09-26' });
    expect(h.api.publicState().programs[0].schedule).toMatchObject({ enabled: false, lastRunId: '' });
    saved = h.api.saveResearchProgram({ ...saved, schedule: { ...saved.schedule, frequency: 'manual' } });
    h.api.startResearchRun({ programId: saved.id }); await h.api.waitForIdle();
    expect(h.collect.mock.calls[1][0].program.window).toEqual({ startDate: '2026-01-01', endDate: '2026-01-07' });
  });
  it('supports pause/resume and does not start immediately when re-enabled', async () => {
    const h = harness(); const saved = h.api.saveResearchProgram(program());
    h.api.saveResearchProgram({ ...saved, schedule: { ...saved.schedule, enabled: false } });
    h.setTime('2026-09-28T14:00:00Z'); expect(h.api.checkDueResearchSchedules()).toEqual([]);
    const resumed = h.api.saveResearchProgram({ ...saved, schedule: { ...saved.schedule, enabled: true } });
    expect(resumed.schedule.nextRunAt).toBe('2026-09-29T13:00:00.000Z');
    expect(h.api.checkDueResearchSchedules()).toEqual([]); expect(h.collect).not.toHaveBeenCalled();
  });
  it('runs its host timer and stops it cleanly', async () => {
    vi.useFakeTimers(); const h = harness(); h.api.saveResearchProgram(program()); h.api.startResearchScheduler();
    h.setTime('2026-09-27T13:01:00Z'); await vi.advanceTimersByTimeAsync(30000); await h.api.waitForIdle();
    expect(h.collect).toHaveBeenCalledOnce(); h.api.stopResearchScheduler();
    h.setTime('2026-09-28T13:01:00Z'); await vi.advanceTimersByTimeAsync(60000); expect(h.collect).toHaveBeenCalledOnce();
  });
});

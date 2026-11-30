import { describe, expect, it, vi } from 'vitest';
import engineModule from '../src/main/workflow-engine.js';

const ownPlan = [{ id: 's1', kind: 'research', programId: 'program-mine' }, { id: 's2', kind: 'approve', mode: 'all' }];
const otherPlan = [{ ...ownPlan[0], programId: 'program-other' }, ownPlan[1]];
const editor = { id: 'editor', name: 'Editor', programScope: new Set(['program-mine']) };
const admin = { id: 'local', name: 'Admin', admin: true };
const denied = { status: 403, code: 'outOfProgram' };
const workspaceId = 'general';
const at = '2026-10-20T12:00:00Z';

function fixture({ canIdentityCall } = {}) {
  const mine = { id: 'workflow-mine', workspaceId, name: 'Allowed research', status: 'active', trigger: { kind: 'manual' }, steps: ownPlan, budget: { perMonthUsd: 50 }, lastRun: { id: 'nested-private', status: 'waiting-budget', at } };
  const other = { id: 'workflow-other', workspaceId, name: 'Private research', status: 'active', trigger: { kind: 'manual' }, steps: otherPlan, budget: { perMonthUsd: 500 } };
  const run = (id, properties = {}) => ({ id, workflowId: mine.id, workspaceId, plan: ownPlan, steps: [], status: 'succeeded', createdAt: at, spentUsd: 2, ...properties });
  const data = { workflows: [mine, other], playbooks: [], runs: [
    ...Array.from({ length: 11 }, (_, index) => run(`allowed-${index}`)),
    run('other-workflow', { plan: otherPlan, workflowId: other.id, spentUsd: 700 }),
    run('previous-program', { plan: otherPlan, spentUsd: 800 }),
    run('nested-private', { status: 'waiting-budget', spentUsd: 900, steps: [{ refs: { reportRuns: [{ reportAssetId: 'report-private' }] } }] }),
    run('legacy', { plan: undefined, steps: [{ refs: { researchRunId: 'research-mine' } }] }),
  ] };
  const studio = {
    programs: [{ id: 'program-mine', name: 'Mine' }, { id: 'program-other', name: 'Other' }],
    researchRuns: [{ id: 'research-mine', programId: 'program-mine' }, { id: 'research-other', programId: 'program-other' }],
    contentRuns: [{ id: 'content-private', researchRunId: 'research-other' }],
    assets: [{ id: 'report-private', runId: 'content-private' }],
  };
  const store = {
    read: () => structuredClone(data),
    change: vi.fn((change) => {
      const draft = structuredClone(data);
      const result = change(draft);
      Object.assign(data, draft);
      return structuredClone(result);
    }),
  };
  const preflight = vi.fn();
  const engine = engineModule.createWorkflowEngine({
    store, preflight, canIdentityCall, clock: () => new Date(at),
    workspace: { activeWorkspaceId: () => workspaceId, publicState: () => studio },
  });
  return { engine, store, preflight, mine, other };
}

describe('the workflow service enforces the caller’s program access', () => {
  it('refuses a saved workflow ID and nested draft and playbook sources outside the editor’s programs', async () => {
    const { engine, other, preflight, store } = fixture();
    const target = { workflowId: other.id };
    await expect(engine.estimate(target, editor)).rejects.toMatchObject(denied);
    await expect(engine.estimate({ workflow: { ...other, steps: ownPlan, trigger: { kind: 'program-run', programId: 'program-other' } } }, editor)).rejects.toMatchObject(denied);
    await expect(engine.setStatus({ ...target, status: 'paused' }, editor)).rejects.toMatchObject(denied);
    await expect(engine.run(target, editor)).rejects.toMatchObject(denied);
    await expect(engine.previewPlaybook({ playbookId: 'weekly-seo-trend-watch', inputs: { program: 'program-other' } }, editor)).rejects.toMatchObject(denied);
    expect(() => engine.save({ workflow: other }, editor)).toThrow(expect.objectContaining(denied));
    expect(() => engine.remove(target, editor)).toThrow(expect.objectContaining(denied));
    expect(store.change.mock.results.every(({ type }) => type === 'throw')).toBe(true);
    expect(preflight).not.toHaveBeenCalled();
  });

  it('uses a historical plan and nested report assets before reading, stopping, or retrying a run', async () => {
    const { engine, mine, preflight } = fixture();
    for (const runId of ['other-workflow', 'previous-program', 'nested-private']) {
      expect(() => engine.readRun({ runId }, editor)).toThrow(expect.objectContaining(denied));
      await expect(engine.cancelRun({ runId }, editor)).rejects.toMatchObject(denied);
      await expect(engine.retryRun({ runId }, editor)).rejects.toMatchObject(denied);
      expect(engine.readRun({ runId }, admin).id).toBe(runId);
    }
    expect(() => engine.remove({ workflowId: mine.id }, editor)).toThrow(expect.objectContaining(denied));
    expect(engine.readRun({ runId: 'legacy' }, editor).id).toBe('legacy');
    expect(preflight).not.toHaveBeenCalled();
  });

  it('counts only permitted runs across the whole month, including those outside the recent feed', () => {
    const { engine, mine } = fixture();
    const state = engine.publicState(workspaceId, { programScope: editor.programScope });
    expect(state.workflows).toMatchObject([{ id: mine.id, running: false, liveRunId: '', monthSpentUsd: 24 }]);
    expect(state.workflowRuns).toHaveLength(10);
    expect(state.workflowRuns.every((run) => run.id.startsWith('allowed-') || run.id === 'legacy')).toBe(true);
    expect(state.workflowSummary).toMatchObject({ active: 1, waiting: 0, monthSpentUsd: 24, monthCapUsd: 50 });
    expect(engine.publicState().workflowSummary).toMatchObject({ active: 2, waiting: 1, monthSpentUsd: 2424, monthCapUsd: 550 });
  });

  it('checks the scheduled owner’s current workspace and program before preflight', async () => {
    const canIdentityCall = vi.fn(() => false);
    const { engine, store, mine, preflight } = fixture({ canIdentityCall });
    store.change((data) => {
      data.runs = [];
      Object.assign(data.workflows[0], {
        owner: editor, trigger: { kind: 'schedule', schedule: { frequency: 'weekly', weekday: 2, time: '12:00', timeZone: 'UTC' } },
        nextRunAt: at,
      });
    });
    await engine.tick();
    expect(canIdentityCall).toHaveBeenCalledWith(editor.id, 'startResearchRun', { workspaceId, programs: ['program-mine'] });
    expect(preflight).not.toHaveBeenCalled();
    expect(engine.publicState().workflows.find((flow) => flow.id === mine.id)).toMatchObject({ status: 'paused', needsAdmin: true });
  });
});

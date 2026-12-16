// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PROGRAM_TABS, ProgramPage, programTab, runRows } from '../src/renderer/src/program-page.jsx';
import { ProgramRunReceipt } from '../src/renderer/src/program-run-receipt.jsx';
import { ConfirmProvider } from '../src/renderer/src/confirm-dialog.jsx';

afterEach(cleanup);
const workspace = { id: 'ws', name: 'Main', editionId: 'semrush' };
const program = { id: 'p', workspaceId: 'ws', name: 'AI search pulse', query: 'ai search', updatedAt: '2026-10-10T10:00:00.000Z', budgets: { collectionUsd: 5, aiUsd: 3 }, schedule: { frequency: 'manual', enabled: false, time: '09:00', timeZone: 'UTC', weekday: 1, dayOfMonth: 1, lookbackDays: 7 } };
const runs = [
  { id: 'r2', programId: 'p', status: 'awaiting-review', createdAt: '2026-10-14T10:00:00.000Z', discoveredThemes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], decisions: { a: 'approved', b: 'passed' } },
  { id: 'r1', programId: 'p', status: 'succeeded', createdAt: '2026-10-07T10:00:00.000Z', discoveredThemes: [{ id: 'a' }, { id: 'b' }], themes: [{ id: 'a' }], reportRunIds: [{ themeId: 'a', runId: 'c1' }], costUsd: 4.2 },
];
const state = { contentStudio: { capabilities: {} } };
const page = (props = {}) => {
  const api = { saveResearchProgram: vi.fn(async (payload) => ({ program: { ...program, ...payload, updatedAt: '2026-10-15T10:00:00.000Z' } })), estimateResearchProgram: vi.fn(async () => ({ ai: { totalUsd: 1 }, collection: { worstCaseUsd: 1 } })), ...props.api };
  const view = render(<ConfirmProvider><ProgramPage program={program} workspace={workspace} state={state} viewer={{}} runs={runs} {...props} api={api} /></ConfirmProvider>);
  return { api, ...view };
};

describe('runRows', () => {
  it('says what each run found, approved, wrote and cost', () => {
    expect(runRows(runs).map(({ id, label, found, approved, reports, costUsd }) => ({ id, label, found, approved, reports, costUsd }))).toEqual([
      { id: 'r2', label: 'Trends ready for review', found: 3, approved: 1, reports: 0, costUsd: null },
      { id: 'r1', label: 'Finished', found: 2, approved: 1, reports: 1, costUsd: 4.2 },
    ]);
  });
});

describe('programTab', () => {
  it('knows the page’s tabs and falls back to Runs', () => {
    expect(PROGRAM_TABS.map(([id]) => id)).toEqual(['runs', 'influencers', 'share-of-voice', 'basics', 'sources', 'when', 'budgets', 'ai', 'automation', 'advanced']);
    expect(programTab('budgets')).toBe('budgets');
    expect(programTab('prompts')).toBe('runs');
    expect(programTab('')).toBe('runs');
  });
});

describe('ProgramPage', () => {
  it('explains automatic toolkits in place of the manual approval switch for editorial programs', () => {
    page({ tab: 'automation', state: { contentStudio: { capabilities: { editorialTrends: true } } } });
    expect(screen.queryByText('Approve themes automatically')).toBeNull();
    expect(screen.getByText('Automatic editorial toolkits')).toBeInTheDocument();
    expect(screen.getByText(/recommended trend as the AI budget allows/)).toBeInTheDocument();
  });
  it('projects the full editorial cost without a manual review step or tagging', async () => {
    const saved = { ...program, schedule: { ...program.schedule, frequency: 'daily', enabled: true },
      sourceGroups: [{ id: 'x', sourceId: 'x', platform: 'x', enabled: true, targets: ['sample'] }] };
    const estimateResearchProgram = async () => ({ automaticToolkits: true, forecast: { runs: 30 },
      ai: { totalUsd: 8, stages: { discovery: 2, tagging: 0, reports: 6 } } });
    page({ program: saved, tab: 'when', state: { contentStudio: { capabilities: { editorialTrends: true } } }, api: { estimateResearchProgram } });
    const forecast = await screen.findByText(/About \$240\.00 AI including editorial toolkits/);
    expect(forecast.closest('.cs-estimate')).not.toHaveTextContent(/AI before review|continues after review|tagging batches|will not start with this AI budget/);
  });
  it('shows traceable evidence for this program to people who can read it', async () => {
    const readProgramInfluencers = vi.fn(async () => ({ runCount: 1, total: 1, candidates: [{ key: 'x:example', author: 'example', name: 'Example author', platform: 'x', evidenceCount: 2, example: { url: 'https://x.com/example/status/1', text: 'Relevant topic', metrics: { likes: 12 } } }] }));
    page({ tab: 'influencers', api: { readProgramInfluencers } });
    expect(await screen.findByRole('link', { name: 'Open source for Example author' })).toHaveAttribute('href', 'https://x.com/example/status/1');
    expect(screen.getByText('X · example · 2 evidence items')).toBeInTheDocument();
    expect(readProgramInfluencers).toHaveBeenCalledWith({ programId: program.id });
  });
  it('opens on the program’s runs, with Run now and a row per run', () => {
    const onOpenRun = vi.fn(); const onStartResearch = vi.fn();
    page({ onOpenRun, onStartResearch });
    expect(screen.getByRole('heading', { level: 1, name: 'AI search pulse' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /^Runs/, selected: true })).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(3);
    expect(screen.getByText('Trends ready for review')).toBeInTheDocument();
    expect(screen.getByText('AI $4.20 recorded')).toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /^Open the run from / })[1]);
    expect(onOpenRun).toHaveBeenCalledWith('r1');
    fireEvent.click(screen.getByRole('button', { name: 'View existing trends' }));
    expect(onOpenRun).toHaveBeenLastCalledWith('r2');
    expect(onStartResearch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Start fresh run' }));
    expect(onStartResearch).toHaveBeenCalledWith(program);
  });
  it('asks for the tab pressed', () => {
    const onTab = vi.fn();
    page({ onTab });
    fireEvent.click(screen.getByRole('tab', { name: 'Budget' }));
    expect(onTab).toHaveBeenCalledWith('budgets');
  });
  it('pairs the next scheduled start with the estimated search and catch-up windows', async () => {
    const due = '2026-10-14T10:00:00.000Z';
    const saved = { ...program, schedule: { ...program.schedule, frequency: 'daily', enabled: true, windowMode: 'rolling', nextRunAt: due },
      sourceGroups: [{ id: 'x', sourceId: 'x', platform: 'x', name: 'X accounts', enabled: true, targets: ['apify'] }] };
    page({ program: saved, tab: 'when', api: { estimateResearchProgram: vi.fn(async () => ({ forecast: { nextRunAt: due, window: { startAt: '2026-10-13T08:00:00Z', endAt: due }, catchUp: { sourceJobs: 1, startAt: '2026-10-12T08:00:00Z' } } })) } });
    expect(await screen.findByText('Next scheduled start')).toBeInTheDocument();
    expect(screen.getByText('Expected search window')).toBeInTheDocument();
    expect(screen.getByText(/One source job may search back/)).toHaveTextContent(/Oct 12/);
  });
  it('keeps one draft across tabs and saves the whole program from one bar', async () => {
    const onSaved = vi.fn();
    const onStartResearch = vi.fn();
    const { api, rerender } = page({ tab: 'basics', onSaved, onStartResearch });
    expect(screen.queryByRole('button', { name: /Save program/ })).toBeNull(); // nothing to save yet
    fireEvent.change(screen.getByLabelText('Program name'), { target: { value: 'AI search pulse, weekly' } });
    expect(screen.getByText('Unsaved changes')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start fresh run' })).toBeDisabled(); // save first
    // Another tab: the edit is still there, and so is the bar.
    rerender(<ConfirmProvider><ProgramPage program={program} workspace={workspace} state={state} viewer={{}} runs={runs} tab="budgets" api={api} onSaved={onSaved} /></ConfirmProvider>);
    expect(screen.getByRole('heading', { level: 1, name: 'AI search pulse, weekly' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Save program/ }));
    await waitFor(() => expect(api.saveResearchProgram).toHaveBeenCalledTimes(1));
    expect(api.saveResearchProgram.mock.calls[0][0]).toMatchObject({ id: 'p', name: 'AI search pulse, weekly', baseUpdatedAt: '2026-10-10T10:00:00.000Z' });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
  });
  it('opens the tab that has the problem when a save is refused by a check', async () => {
    const onTab = vi.fn();
    const { api } = page({ tab: 'budgets', onTab });
    fireEvent.change(screen.getByLabelText('Program name'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /Save program/ }));
    await waitFor(() => expect(onTab).toHaveBeenCalledWith('basics'));
    expect(api.saveResearchProgram).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
  it('shows the settings read-only to someone who can’t manage programs', () => {
    page({ tab: 'basics', viewer: { allowed: ['listResearchPrograms'], roleAllowed: ['listResearchPrograms'], capabilities: [] } });
    expect(screen.getByLabelText('Program name')).toBeDisabled();
    expect(screen.getByText(/Only people who manage research programs/)).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Cost' })).toBeNull();
  });
});

it('checks a story from the selected run and only opens safe source URLs', async () => {
  const readStudioRun = vi.fn(async () => ({ storyCheck: { status: 'below-threshold', summary: 'Both posts were collected.', matches: [
    { id: 'm1', url: 'https://www.reddit.com/r/SEO/comments/1', text: 'A real source', reason: 'Below the discovery threshold' },
    { id: 'm2', url: 'javascript:alert(1)', text: 'An unsafe URL', reason: 'Below the discovery threshold' },
  ] } }));
  const run = { ...runs[0], window: { startAt: '2026-10-13T08:00:00Z', endAt: '2026-10-14T10:00:00Z' }, coverage: { retainedCount: 8, discoveryEligibleCount: 6 },
    collectionReceipt: { coverageComplete: false, sourceCoverage: [
      { jobId: 'job-1', platform: 'reddit', sourceId: 'reddit', status: 'capped', targetCount: 4 },
      { jobId: 'job-2', platform: 'linkedin', sourceId: 'linkedin-search', status: 'unknown', uncertainStart: true },
    ] } };
  render(<ProgramRunReceipt program={program} run={run} api={{ readStudioRun }} canCheckStory={true} />);
  expect(screen.getByText('Searched window')).toBeInTheDocument();
  expect(screen.getByText('Reached collection limit')).toBeInTheDocument();
  expect(screen.getByText('LinkedIn keyword search')).toBeInTheDocument();
  expect(screen.getByText('Provider start could not be confirmed.')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /Open source/ })).toBeNull();
  fireEvent.change(screen.getByLabelText('Headline or source URL'), { target: { value: 'Spam update' } });
  fireEvent.click(screen.getByRole('button', { name: 'Check this run' }));
  expect(await screen.findByText('Both posts were collected.')).toBeInTheDocument();
  expect(readStudioRun).toHaveBeenCalledWith({ runId: 'r2', storyQuery: 'Spam update' });
  expect(screen.getByRole('link', { name: /Open source/ })).toHaveAttribute('href', 'https://www.reddit.com/r/SEO/comments/1');
});

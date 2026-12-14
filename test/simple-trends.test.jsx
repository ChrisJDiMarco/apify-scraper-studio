// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SimpleMode, askIntro, startersFor } from '../src/renderer/src/simple-mode.jsx';
import { ViewerContext } from '../src/renderer/src/viewer.js';
import { forgetTrendPosts } from '../src/renderer/src/trend-pulse.jsx';

// A plain in-memory Storage: the test runner's Node can leave window.localStorage undefined.
function memoryStorage() { const rows = new Map(); return { getItem: (key) => (rows.has(key) ? rows.get(key) : null), setItem: (key, value) => rows.set(key, String(value)), removeItem: (key) => rows.delete(key), clear: () => rows.clear() }; }
beforeEach(() => { vi.spyOn(window, 'confirm').mockReturnValue(true); Object.defineProperty(window, 'localStorage', { value: memoryStorage(), configurable: true, writable: true }); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); forgetTrendPosts(); });

const theme = (id, name) => ({ id, name, evidenceCount: 5, platforms: ['x'] });
function studio(runs) {
  return { activeWorkspaceId: 'ws', workspaces: [{ id: 'ws', name: 'Semrush workspace', editionId: 'semrush' }], programs: [{ id: 'p', workspaceId: 'ws', name: 'AI search pulse' }], researchRuns: runs, contentRuns: [], assets: [], themes: [] };
}
function api(extra = {}) {
  return { decideResearchTheme: vi.fn(async () => ({})), retryStudioRun: vi.fn(async () => ({ id: 'broken' })), readTrendHistory: vi.fn(async () => null), ...extra };
}
const admin = { id: 'member-alex', name: 'Alex', role: 'admin', base: 'admin', allowed: null, prefs: {} };
function trends({ runs, services = api(), viewer = admin, capabilities, marketBriefing } = {}) {
  const action = vi.fn(async (work) => work());
  const view = render(<ViewerContext.Provider value={viewer}><SimpleMode api={services} state={{ keys: { APIFY_API_TOKEN: true }, contentStudio: { ...studio(runs), capabilities } }} action={action} tab="trends" marketBriefing={marketBriefing} onTab={vi.fn()} tabs={['home', 'trends', 'reports', 'assets']} /></ViewerContext.Provider>);
  return { services, view };
}

describe('Simple Trends', () => {
  it('ignores an old saved search, clears new searches on exit, and retires the approval queue', () => {
    const runs = [{ id: 'latest', workspaceId: 'ws', programId: 'p', editorialFlow: true, status: 'succeeded',
      discoveredThemes: [theme('gsc', 'Search Console reporting'), theme('map', 'Map Pack changes'), { ...theme('watch', 'Keep watching'), disposition: 'watch' }],
      decisions: { gsc: 'approved', map: 'approved' } }];
    const services = api({ askHelp: vi.fn() });
    function Studio() {
      const [tab, setTab] = React.useState('trends');
      return <ViewerContext.Provider value={admin}>
        <button type="button" onClick={() => setTab('ask')}>Go to chat</button>
        <button type="button" onClick={() => setTab('trends')}>Go to trends</button>
        <SimpleMode api={services} state={{ keys: { APIFY_API_TOKEN: true },
          contentStudio: { ...studio(runs), capabilities: { editorialTrends: true } } }}
          action={async work => work()} tab={tab} onTab={setTab} tabs={['home', 'trends', 'ask']} />
      </ViewerContext.Provider>;
    }
    localStorage.setItem('studio.choice.member-alex.trends.filters', JSON.stringify({ query: 'old filter' }));
    render(<Studio />);
    fireEvent.click(screen.getByRole('tab', { name: 'All Trends' }));
    const search = () => screen.getByRole('searchbox', { name: 'Search trends' });
    expect(search()).toHaveValue('');
    fireEvent.change(search(), { target: { value: 'Map' } });
    expect(screen.getByText('1 of 2 trends match')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Clear search' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Go to chat' }));
    expect(screen.queryByText(/needs editor review|waiting for your OK/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Go to trends' }));
    expect(search()).toHaveValue('');
    expect(screen.getByText('2 trends')).toBeVisible();
    expect(screen.queryByRole('article', { name: 'Keep watching' })).not.toBeInTheDocument();
  });

  it('shows confirmed news in List independently of Share of Conversation rankings', async () => {
    const google = { ...theme('official', 'Google announces a rollout'), platforms: ['google'], breakingNews: { officialUpdateId: 'google' } };
    const stronger = theme('stronger', 'Larger opening');
    const weaker = theme('weaker', 'Smaller opening');
    const pending = theme('pending', 'Unverified claim');
    const programRun = { workspaceId: 'ws', programId: 'p', status: 'awaiting-review', editorialFlow: true };
    const readTrendOpportunities = vi.fn(async () => ({ entries: [
      { runId: 'social', themeId: pending.id, name: pending.name, score: 99 },
      { runId: 'social', themeId: stronger.id, name: stronger.name, score: 82, action: { platform: 'linkedin', url: 'https://www.linkedin.com/posts/example' } },
      { runId: 'social', themeId: weaker.id, name: weaker.name, score: 61 },
      { runId: 'google', themeId: google.id, name: google.name, score: null, reason: 'More comparable data is needed.' },
    ] }));
    trends({ services: api({ readTrendOpportunities }), capabilities: { editorialTrends: true }, runs: [
      { ...programRun, id: 'google', createdAt: '2026-12-09T14:00:00Z', discoveredThemes: [google], decisions: { official: 'approved' } },
      { ...programRun, id: 'social', createdAt: '2026-12-08T14:00:00Z', discoveredThemes: [weaker, stronger, pending], decisions: { weaker: 'approved', stronger: 'approved' } },
    ] });
    fireEvent.click(screen.getByRole('tab', { name: 'All Trends' }));
    const list = screen.getByRole('region', { name: 'All trends' });
    expect(within(list).getAllByRole('article')[0]).toHaveTextContent(google.name);
    expect(within(list).getByRole('article', { name: google.name })).toHaveTextContent('Available to the team');
    expect(readTrendOpportunities).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('tab', { name: 'All Opportunities' }));
    const ranked = await screen.findByRole('region', { name: 'Share of Conversation opportunity' });
    await within(ranked).findByRole('heading', { name: stronger.name });
    fireEvent.click(within(ranked).getByText('Needs more evidence (1)'));
    expect(within(ranked).getAllByRole('heading', { level: 3 }).map(heading => heading.textContent)).toEqual([stronger.name, weaker.name, google.name]);
    expect(within(ranked).getByRole('link', { name: 'Review LinkedIn post to comment' })).toHaveAttribute('href', 'https://www.linkedin.com/posts/example');
  });

  it('opens Recommended first with fresh actions and keeps the full trend history available', () => {
    const at = '2026-12-10T18:00:00Z';
    const current = theme('current', 'API gets new reporting fields');
    const historical = theme('older', 'Last week’s trend');
    const target = { id: current.id, runId: 'latest' };
    const readable = 'https://developers.google.com/search/blog/example';
    const url = 'https://x.com/search/status/3';
    const run = { workspaceId: 'ws', programId: 'p', status: 'awaiting-review', editorialFlow: true };
    trends({ capabilities: { editorialTrends: true }, runs: [
      { ...run, id: 'latest', createdAt: at, discoveredThemes: [current], decisions: { current: 'approved' } },
      { ...run, id: 'old', createdAt: '2026-12-01T18:00:00Z', discoveredThemes: [historical], decisions: { older: 'approved' } },
    ], marketBriefing: { now: Date.parse(at), data: {
      news: [], recommendations: [{ target, title: current.name, programId: 'p', kind: 'official', reason: 'Teams can update their dashboards.', evidence: { url: readable } }],
      editorialScans: [{ programId: 'p', program: 'AI search pulse', at, incomplete: true, coverageNote: '1 LinkedIn batch reached the collection limit.', watched: 0 }],
      conversations: [{ key: 'old', target, programId: 'p', platform: 'x', url: 'https://x.com/search/status/1', expiresAt: at },
        { key: 'fresh', target, programId: 'p', platform: 'x', url, expiresAt: '2026-12-11T18:00:00Z' }],
    } } });
    expect(screen.getByRole('tab', { name: 'Recommended' })).toHaveAttribute('aria-selected', 'true');
    const recommended = screen.getByRole('region', { name: 'Recommended trends' });
    expect(within(recommended).getByText('Coverage incomplete')).toBeVisible();
    expect(within(recommended).getByText('AI search pulse · 1 LinkedIn batch reached the collection limit.')).toBeVisible();
    expect(within(recommended).queryByText(/sources were unavailable/i)).toBeNull();
    expect(within(recommended).getByText('Teams can update their dashboards.')).toBeVisible();
    expect(within(recommended).getByRole('link', { name: 'Read announcement' })).toHaveAttribute('href', readable);
    expect(within(recommended).getByRole('link', { name: 'Join on X' })).toHaveAttribute('href', url);
    expect(screen.queryByText(historical.name)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'All Trends' }));
    const all = screen.getByRole('region', { name: 'All trends' });
    expect(within(all).getByText(historical.name)).toBeVisible();
    expect(within(all).getByRole('link', { name: 'Join on X' })).toHaveAttribute('href', url);
  });

  it('says a research run stopped, with Try again, instead of “all caught up”', async () => {
    const broken = { id: 'broken', workspaceId: 'ws', programId: 'p', title: 'AI search pulse', status: 'failed', message: 'The app stopped during this run.', createdAt: '2026-10-15T10:00:00Z', maxBudgetUsd: 25 };
    const { services } = trends({ runs: [broken] });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument(); // it stays for days, so it isn't read out on every visit
    const alert = screen.getAllByRole('status').find((row) => row.textContent.includes('Research stopped'));
    expect(alert).toHaveTextContent('Research stopped · AI search pulse');
    expect(alert).toHaveTextContent('The app stopped during this run.');
    expect(screen.queryByText('You’re all caught up')).not.toBeInTheDocument();
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(services.retryStudioRun).toHaveBeenCalledWith(expect.objectContaining({ runId: 'broken' })));
  });

  it('groups unfinished reports by run and offers a single retry in List and Board', () => {
    const themes = [theme('t-1', 'Agentic checkout'), theme('t-2', 'Zero click')];
    trends({ runs: [{ id: 'broken', workspaceId: 'ws', programId: 'p', status: 'failed', stopReason: 'restart', themes,
      discoveredThemes: themes, createdAt: '2026-10-15T10:00:00Z', maxBudgetUsd: 25 }] });
    function checkAttention() {
      const section = screen.getByRole('region', { name: 'Unfinished reports' });
      expect(section).toHaveTextContent('2 trends with unfinished reports');
      expect(section).toHaveTextContent('The app restarted while writing.');
      expect(within(section).getAllByRole('button', { name: 'Retry unfinished outputs' })).toHaveLength(1);
      expect(screen.getAllByText('Agentic checkout')).toHaveLength(1);
      expect(screen.queryByText('You’re all caught up')).not.toBeInTheDocument();
    }
    checkAttention();
    fireEvent.click(screen.getByRole('tab', { name: 'Board' }));
    checkAttention();
  });

  it('takes back a Skip with Undo in the toast, and keeps skipped trends reachable with Reconsider', async () => {
    const review = { id: 'r', workspaceId: 'ws', programId: 'p', status: 'awaiting-review', createdAt: '2026-10-15T10:00:00Z', discoveredThemes: [theme('t-1', 'Agentic checkout'), theme('t-2', 'Zero click')], decisions: { 't-2': 'passed' } };
    const { services } = trends({ runs: [review] });
    fireEvent.click(screen.getByRole('button', { name: 'Skip Agentic checkout' }));
    await waitFor(() => expect(services.decideResearchTheme).toHaveBeenCalledWith({ runId: 'r', themeId: 't-1', decision: 'passed' }));
    const toast = (await screen.findByText('Skipped “Agentic checkout”.')).closest('.studio-toast');
    fireEvent.click(within(toast).getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(services.decideResearchTheme).toHaveBeenLastCalledWith({ runId: 'r', themeId: 't-1', decision: 'pending' }));
    // The trend skipped earlier is under Skipped, with Reconsider.
    fireEvent.click(screen.getByText('Skipped', { selector: 'summary, summary *' }));
    fireEvent.click(screen.getByRole('button', { name: 'Reconsider Zero click' }));
    await waitFor(() => expect(services.decideResearchTheme).toHaveBeenLastCalledWith({ runId: 'r', themeId: 't-2', decision: 'pending' }));
  });

  it('remembers List or Board for each person on this device', () => {
    const review = { id: 'r', workspaceId: 'ws', programId: 'p', status: 'awaiting-review', createdAt: '2026-10-15T10:00:00Z', discoveredThemes: [theme('t-1', 'Agentic checkout')], decisions: {} };
    const first = trends({ runs: [review] });
    fireEvent.click(screen.getByRole('tab', { name: 'Board' }));
    first.view.unmount();
    trends({ runs: [review] });
    expect(screen.getByRole('tab', { name: 'Board' })).toHaveAttribute('aria-selected', 'true');
    cleanup();
    trends({ runs: [review], viewer: { ...admin, id: 'member-sam', name: 'Sam' } });
    expect(screen.getByRole('tab', { name: 'List' })).toHaveAttribute('aria-selected', 'true');
  });

  it('shows two real posts on a trend that needs an OK, free, and says so in place when they can’t be read', async () => {
    const review = { id: 'r', workspaceId: 'ws', programId: 'p', status: 'awaiting-review', createdAt: '2026-10-15T10:00:00Z', discoveredThemes: [theme('t-1', 'Agentic checkout'), theme('t-2', 'Zero click')], decisions: {} };
    const readTrendPosts = vi.fn(async ({ themeId }) => (themeId === 't-1' ? { posts: [{ platform: 'x', author: 'Riley', text: 'Checkout agents are buying for people now.', url: 'https://x.com/riley/status/1', engagement: 120 }] } : Promise.reject(new Error('Not found'))));
    trends({ runs: [review], services: api({ readTrendPosts }) });
    const [first, second] = screen.getAllByRole('button', { name: /Show 2 real posts/ });
    fireEvent.click(first);
    expect(await screen.findByText('Checkout agents are buying for people now.')).toBeInTheDocument();
    expect(readTrendPosts).toHaveBeenCalledWith({ themeId: 't-1', name: 'Agentic checkout', limit: 2 });
    fireEvent.click(second);
    await waitFor(() => expect(readTrendPosts).toHaveBeenCalledTimes(2));
    // The button that has focus stays, and the panel says what happened; closing and opening it asks again.
    expect(await screen.findByText('The posts couldn’t be read. Close this and try again.')).toHaveAttribute('role', 'status');
    expect(screen.getAllByRole('button', { name: /Show 2 real posts|Hide the posts/ })).toHaveLength(2);
    fireEvent.click(second); fireEvent.click(second);
    await waitFor(() => expect(readTrendPosts).toHaveBeenCalledTimes(3));
  });
});

describe('Ask AI starters and intro follow the role', () => {
  const all = () => true;
  const only = (...methods) => (method) => methods.includes(method);
  it('offers only what the role can do, and what is true now', () => {
    const editor = startersFor(only('decideResearchTheme', 'readTrendHistory', 'readStudioRun', 'approveResearchThemes', 'continueResearchRun'), { waiting: 2, approved: 1 });
    expect(editor.slice(0, 2)).toEqual(['Which trends still need my OK?', 'Write the reports for my approved trends']);
    expect(editor).not.toContain('Make every channel asset for my latest trend');
    const analyst = startersFor(only('readTrendHistory', 'readStudioRun'), { waiting: 3, reports: 2 });
    expect(analyst).not.toContain('Which trends still need my OK?');
    expect(analyst).toContain('What changed since my last research run?');
    expect(startersFor(all, { admin: true, imagesReady: false, latestTrend: 'Zero click', reports: 1 })).toContain('Show me where to turn on pictures');
    expect(startersFor(all, { admin: false, imagesReady: true, latestTrend: 'Zero click', reports: 1 })).toEqual(expect.arrayContaining(['Quick scan: what’s new on “Zero click” in the last 6 hours?', 'Make every channel asset for my latest trend']));
    expect(startersFor(all, {}).length).toBeLessThanOrEqual(6);
  });
  it('says what it can see and do for this role', () => {
    expect(askIntro(only('readStudioRun', 'readStudioAsset'))).toMatch(/^I can see your trends and how they move across runs and your reports and asset folders, and I can read any report\. Ask a question, or say “show me”/);
    expect(askIntro(() => true, { admin: true })).toContain('tell me what to do (I’ll offer a button, so nothing happens until you click), ask for a quick scan of the last few hours');
  });
});

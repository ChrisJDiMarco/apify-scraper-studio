// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../src/renderer/src/App.jsx';
import workflow from '../src/shared/asset-workflow.json';

const emptyState = () => ({
  projects: [], recipes: [], datasets: [], cards: [], assets: [], runs: [], analyses: [], jobs: [],
  keys: {}, settings: { maxItems: 1000, sheets: {}, uiMode: 'classic' },
  v5: { missions: [], jobs: [], recipeVersions: {}, commandPalette: [], evidenceSummary: { sample: [] } },
});

// The sidebar remembers Data tools and the rail on this device; every test starts from a fresh device.
afterEach(() => { cleanup(); delete window.apifyStudio; window.history.replaceState(null, '', '/'); try { window.localStorage.clear(); window.sessionStorage.clear(); } catch { /* no storage */ } });

async function openApp() {
  window.apifyStudio = {
    appMeta: vi.fn(async () => ({ version: 'test' })),
    state: vi.fn(async () => emptyState()),
    onStateChanged: vi.fn(() => () => {}),
    readDataset: vi.fn(async () => ({ items: [], rawItems: [] })),
  };
  render(<App />);
  await screen.findByRole('navigation', { name: 'Main' });
}

// One Main nav in every layout (studio-sidebar.jsx); names can carry a badge's words, so match the start.
function nav(name) { return within(screen.getByRole('navigation', { name: 'Main' })).getByRole('button', { name: typeof name === 'string' ? new RegExp(`^${name}`) : name }); }
async function researchData() {
  if (!screen.queryByRole('button', { name: /Open evidence library/ })) fireEvent.click(nav('Home'));
  fireEvent.click(await screen.findByRole('button', { name: /Open evidence library/ }));
  return screen.findByRole('heading', { level: 2, name: 'Evidence library' });
}
async function collect(command) {
  await researchData();
  fireEvent.click(screen.getByText('Collect one-off data', { selector: 'summary' }));
  fireEvent.click(screen.getByRole('button', { name: command, exact: true }));
}
const navLabels = () => within(screen.getByRole('navigation', { name: 'Main' })).getAllByRole('button').filter((button) => !button.classList.contains('sb-stage-toggle')).map((button) => button.querySelector('.sb-text')?.textContent || button.textContent);

describe('workspace navigation', () => {
  it.each(['admin', 'channel'])('opens filtered Home conversations in All Opportunities for %s without reloading the briefing', async (role) => {
    const now = Date.now();
    const conversations = Array.from({ length: 7 }, (_, index) => ({
      key: String(index), target: { kind: 'trend', id: 't' + (index % 4) }, trend: 'Trend ' + index % 4, text: 'An active post',
      platform: index < 5 ? 'reddit' : 'x', at: new Date(now - 3000).toISOString(), expiresAt: new Date(now + 3600000).toISOString(),
    }));
    const state = {
      ...emptyState(), viewer: { id: 'me', role, channelId: role === 'channel' ? 'blog' : null, prefs: {} },
      contentStudio: { activeWorkspaceId: 'semrush', workspaces: [{ id: 'semrush', name: 'Market', editionId: 'semrush' }],
        programs: [], capabilities: { editorialTrends: true }, channelView: { channel: { id: 'blog', name: 'Blog' }, trends: [] } },
    };
    window.apifyStudio = {
      appMeta: async () => ({ version: 'test', runtime: 'web' }), state: async () => state, onStateChanged: () => () => {},
      readShareOfVoice: vi.fn(), readShareOfVoiceOverview: async () => ({ total: 0, rows: [] }),
      readMarketBriefing: vi.fn(async () => ({ news: [], conversations })),
    };
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Reddit' }));
    const main = screen.getByRole('main');
    main.scrollTo = vi.fn();
    fireEvent.click(screen.getByRole('button', { name: 'Show all 5 opportunities' }));
    expect(await screen.findByRole('tab', { name: 'All Opportunities' })).toHaveAttribute('aria-selected', 'true');
    expect(main.scrollTo).toHaveBeenCalledWith({ top: 0 });
    expect(screen.getByRole('tab', { name: 'All Opportunities' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Reddit' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('figure')).toHaveLength(5);
    expect(window.apifyStudio.readMarketBriefing).toHaveBeenCalledTimes(1);
  });

  it('lists Home, the pipeline and Settings in the compact sidebar', async () => {
    await openApp();
    expect(navLabels()).toEqual(['Home', 'Trends', 'Assets', 'Results', 'Settings']);
    expect(screen.getByRole('button', { name: /Open evidence library/ })).toBeVisible();
    expect(screen.queryByRole('radiogroup', { name: 'Layout' })).not.toBeInTheDocument();
    // Search and Ask AI moved from the top bar into the sidebar.
    expect(screen.getByRole('button', { name: 'Search reports, trends and pages' })).toHaveAttribute('data-spot', 'nav.find');
    expect(document.querySelector('.topbar [data-spot="top.search"]')).toBeNull();
  });

  it('keeps the Share of Conversation numbers on return to Home and clears them on a workspace switch', async () => {
    const programs = [{ id: 'shared-id', name: 'Market' }];
    const state = (workspace) => ({ ...emptyState(), contentStudio: { activeWorkspaceId: workspace, programs } });
    const summary = (score) => ({ score, total: 1, measured: 1, leading: 0, rows: [{ ...programs[0], rival: 'Competitor', status: 'measured' }] });
    const refresh = Promise.withResolvers();
    const otherWorkspace = Promise.withResolvers();
    const readOverview = vi.fn()
      .mockResolvedValueOnce(summary(33))
      .mockReturnValueOnce(refresh.promise)
      .mockRejectedValueOnce(new Error('Connection lost'))
      .mockResolvedValueOnce(summary(46))
      .mockReturnValue(otherWorkspace.promise);
    let onState;
    window.apifyStudio = {
      appMeta: vi.fn(async () => ({ version: 'test' })),
      state: vi.fn(async () => state('original')),
      onStateChanged: vi.fn((listener) => { onState = listener; return () => {}; }),
      readShareOfVoiceOverview: readOverview,
      readShareOfVoice: vi.fn(),
    };
    render(<App />);
    const card = () => within(screen.getByRole('region', { name: 'Share of Conversation summary' }));
    expect(await screen.findByText('33', { selector: 'strong' })).toBeVisible();
    fireEvent.click(nav('Trends'));
    expect(screen.queryByRole('region', { name: 'Share of Conversation summary' })).not.toBeInTheDocument();
    fireEvent.click(nav('Home'));
    expect(card().getByText('33')).toBeVisible();
    expect(card().queryByText('Reading Share of Conversation…')).not.toBeInTheDocument();
    await waitFor(() => expect(readOverview).toHaveBeenCalledTimes(2));
    await act(() => refresh.resolve(summary(41)));
    expect(card().getByText('41')).toBeVisible();

    fireEvent.click(nav('Trends'));
    fireEvent.click(nav('Home'));
    expect(await card().findByRole('alert')).toHaveTextContent('Showing the last result');
    expect(card().getByText('41')).toBeVisible();
    fireEvent.click(card().getByRole('button', { name: 'Try again' }));
    expect(await card().findByText('46')).toBeVisible();
    expect(card().queryByRole('alert')).not.toBeInTheDocument();

    act(() => onState(state('other-workspace')));
    expect(card().queryByText('46')).not.toBeInTheDocument();
    expect(card().getByText('Reading Share of Conversation…')).toBeVisible();
    await act(() => otherWorkspace.resolve(summary(52)));
    expect(card().getByText('52')).toBeVisible();
  });

  it('restores Share of Conversation on browser reload only for the signed-in viewer', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const program = { id: 'market', name: 'Market', shareOfVoiceRevision: 'rules' };
    const summary = (score) => ({
      start: today, end: today, score, total: 1, measured: 1, leading: 0,
      rows: [{ ...program, rival: 'Competitor', status: 'measured' }],
    });
    function openBrowser(userId, readShareOfVoiceOverview) {
      window.apifyStudio = {
        appMeta: vi.fn(async () => ({ version: 'test', runtime: 'web' })),
        state: vi.fn(async () => ({
          ...emptyState(),
          viewer: { id: userId, role: 'admin', workspaceId: 'workspace', prefs: {} },
          contentStudio: { activeWorkspaceId: 'workspace', programs: [program] },
        })),
        onStateChanged: vi.fn(() => () => {}),
        readShareOfVoiceOverview,
        readShareOfVoice: vi.fn(),
      };
      return render(<App />);
    }
    const firstPage = openBrowser('member-one', vi.fn(async () => summary(33)));
    expect(await screen.findByText('33', { selector: 'strong' })).toBeVisible();
    firstPage.unmount();

    const fresh = Promise.withResolvers();
    const read = vi.fn(() => fresh.promise);
    const reloadedPage = openBrowser('member-one', read);
    const restored = within(await screen.findByRole('region', { name: 'Share of Conversation summary' }));
    expect(restored.getByText('33')).toBeVisible();
    expect(restored.queryByText('Reading Share of Conversation…')).not.toBeInTheDocument();
    await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
    await act(() => fresh.resolve(summary(41)));
    expect(restored.getByText('41')).toBeVisible();
    reloadedPage.unmount();

    openBrowser('member-two', vi.fn(() => new Promise(() => {})));
    const otherViewer = within(await screen.findByRole('region', { name: 'Share of Conversation summary' }));
    expect(otherViewer.queryByText('41')).not.toBeInTheDocument();
    expect(otherViewer.getByText('Reading Share of Conversation…')).toBeVisible();
  });

  it('folds overlapping tools into their new homes instead of listing them separately', async () => {
    await openApp();
    for (const removed of ['Content board', 'Asset library', 'Signal feed', 'Conversations', 'Topics', 'Source coverage', 'Brand context']) expect(screen.queryByRole('button', { name: removed })).not.toBeInTheDocument();
    for (const example of workflow.initialCards) expect(screen.queryByText(example.title)).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Run history' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'Activity' })).toBeInTheDocument();
  });

  it('returns to the scraper library after leaving a cancelled creation flow', async () => {
    await openApp();
    await collect('Saved scrapers');
    fireEvent.click(await screen.findByRole('button', { name: 'New scraper' }));
    expect(await screen.findByRole('heading', { name: 'Create a scraper' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'All scrapers' }));
    await collect('Saved scrapers');
    expect(await screen.findByRole('heading', { name: /Your scrapers/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Create a scraper' })).not.toBeInTheDocument();
  });

  it('opens the platform search from research data', async () => {
    await openApp();
    await collect('Search platforms');
    expect(await screen.findByRole('tab', { name: /Sources & filters/ })).toBeVisible();
    expect(window.location.hash).toBe('#/data/search');
  });
});

describe('Semrush studio shell', () => {
  async function openSemrush() {
    const workspaces = [{ id: 'semrush', name: 'Semrush workspace', editionId: 'semrush', knowledge: {}, products: [] }, { id: 'general', name: 'General studio', editionId: 'general', knowledge: {}, products: [] }];
    let current = { ...emptyState(), contentStudio: { activeWorkspaceId: 'semrush', workspaces, programs: [], researchRuns: [], contentRuns: [], assets: [], availableDatasets: [], availableReports: [], capabilities: {} } };
    window.apifyStudio = {
      appMeta: vi.fn(async () => ({ version: 'test' })), state: vi.fn(async () => current), onStateChanged: vi.fn(() => () => {}), readDataset: vi.fn(async () => ({ items: [] })),
      contentCatalog: vi.fn(async () => ({ editions: [{ id: 'general', label: 'General studio' }, { id: 'semrush', label: 'Semrush workspace' }], deliverables: [] })),
      selectContentWorkspace: vi.fn(async id => { current = { ...current, contentStudio: { ...current.contentStudio, activeWorkspaceId: id } }; return true; }),
      saveResearchProgram: vi.fn(async (program) => program),
    };
    const result = render(<App />);
    await screen.findByRole('heading', { name: 'This week in Semrush workspace' });
    return result;
  }
  it('uses the focused destinations, controls the Studio view, and keeps legacy tools reachable', async () => {
    const { container } = await openSemrush();
    expect(container.querySelector('.app-shell')).toHaveAttribute('data-edition', 'semrush');
    expect(screen.getByRole('img', { name: 'Semrush' })).toHaveAttribute('src', expect.stringContaining('semrush-2026-logo.svg'));
    expect(container.querySelector('.cs-hero-art')).not.toBeInTheDocument();
    expect(navLabels()).toEqual(['Home', 'Research programs', 'Trends', 'Assets', 'Results', 'Workbench', 'Studio setup']);
    expect(screen.queryByRole('navigation', { name: 'Content studio' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Workspace:/ })).toHaveLength(1);
    window.location.hash = '#/workbench/create';
    expect(await screen.findByLabelText('Source title')).toBeVisible();
    expect(nav('Assets')).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('heading', { name: 'This week in Semrush workspace' })).not.toBeInTheDocument();
    fireEvent.click(nav('Research programs'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Research programs' })).toBeVisible();
    expect(nav('Research programs')).toHaveAttribute('aria-current', 'page');
    // A program is edited on its own page, so the Workbench has no program form links.
    expect(screen.queryByRole('button', { name: 'Name & focus' })).not.toBeInTheDocument();
    await collect('Search platforms');
    expect(await screen.findByRole('tab', { name: 'Sources & filters' })).toBeVisible();
    fireEvent.click(nav('Assets'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Assets' })).toBeVisible();
  });
  it('keeps the sidebar workspace switcher available when leaving Semrush and switching back from General search', async () => {
    const { container } = await openSemrush();
    const switcher = () => screen.getByRole('button', { name: /^Workspace:/ });
    const switchTo = (name) => { fireEvent.click(switcher()); fireEvent.click(within(screen.getByRole('menu', { name: 'Workspaces' })).getByRole('menuitemradio', { name })); };
    switchTo('General studio');
    await waitFor(() => expect(container.querySelector('.app-shell')).toHaveAttribute('data-edition', 'general'));
    expect(window.apifyStudio.selectContentWorkspace).toHaveBeenCalledWith('general');
    expect(screen.queryByRole('img', { name: 'Semrush' })).not.toBeInTheDocument();
    expect(container.querySelector('.cs-hero-pattern')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Overview' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Workspace:/ })).toHaveLength(1);
    expect(switcher()).toHaveAccessibleName(/^Workspace: General studio\./);

    await collect('Search platforms');
    expect(await screen.findByRole('tab', { name: 'Sources & filters' })).toBeVisible();
    expect(switcher()).toBeVisible();
    switchTo('Semrush workspace');

    await waitFor(() => expect(container.querySelector('.app-shell')).toHaveAttribute('data-edition', 'semrush'));
    expect(window.apifyStudio.selectContentWorkspace.mock.calls).toEqual([['general'], ['semrush']]);
    expect(switcher()).toHaveAccessibleName(/^Workspace: Semrush workspace\./);
    expect(screen.getAllByRole('button', { name: /^Workspace:/ })).toHaveLength(1);
    expect(screen.getByRole('img', { name: 'Semrush' })).toBeVisible();
    expect(nav('Research programs')).toBeVisible();
    fireEvent.click(nav('Home'));
    expect(await screen.findByRole('heading', { name: 'This week in Semrush workspace' })).toBeVisible();
  });
});

describe('Simple mode', () => {
  const trendRun = { id: 'run-1', workspaceId: 'semrush', programId: 'p1', status: 'awaiting-review', createdAt: '2026-10-10T10:00:00Z', discoveredThemes: [{ id: 't1', name: 'AI search visibility', description: 'Teams ask how to show up in AI answers.', evidenceIds: ['a', 'b'], platforms: ['reddit'] }], decisions: {} };
  async function openSimple(overrides = {}) {
    const workspaces = [{ id: 'semrush', name: 'Semrush workspace', editionId: 'semrush', knowledge: {}, products: [] }];
    let current = { ...emptyState(), settings: { maxItems: 1000, sheets: {} }, keys: { APIFY_API_TOKEN: true }, contentStudio: { activeWorkspaceId: 'semrush', workspaces, programs: [{ id: 'p1', workspaceId: 'semrush', name: 'Weekly listening', budgets: { collectionUsd: 5, aiUsd: 3 } }], researchRuns: [trendRun], contentRuns: [], assets: [{ id: 'asset-1', workspaceId: 'semrush', kind: 'text', title: 'Evidence report: AI search', createdAt: '2026-10-11T10:00:00Z' }], availableDatasets: [], availableReports: [], capabilities: {} }, ...overrides };
    const api = {
      appMeta: vi.fn(async () => ({ version: 'test' })), state: vi.fn(async () => current), onStateChanged: vi.fn(() => () => {}), readDataset: vi.fn(async () => ({ items: [] })),
      contentCatalog: vi.fn(async () => ({ editions: [], deliverables: [] })),
      readStudioAsset: vi.fn(async () => ({ markdown: '# Evidence report: AI search\n\nPeople want answers.' })),
      decideResearchTheme: vi.fn(async () => true),
      saveResearchProgram: vi.fn(async (program) => program),
      saveSettings: vi.fn(async (settings) => { current = { ...current, settings: { ...current.settings, ...settings } }; return current; }),
      // The desktop main process mirrors the person's layout into settings.uiMode, as this mock does.
      setViewPrefs: vi.fn(async (prefs) => { current = { ...current, settings: { ...current.settings, ...prefs } }; return { viewer: null }; }),
      askHelp: vi.fn(async () => ({ answer: 'Sure.', pages: [], followUps: [], actions: [{ kind: 'approve-trend', label: 'Approve it', target: 'AI search visibility' }] })),
    };
    window.apifyStudio = api;
    render(<App />);
    await screen.findByRole('heading', { level: 1, name: /^This week in/ }); // Home is the weekly briefing
    return api;
  }

  it('opens in Simple mode by default with its pages, Settings, and Ask AI pinned above them', async () => {
    await openSimple();
    expect(navLabels()).toEqual(['Home', 'Research programs', 'Trends', 'Assets', 'Results', 'Workbench', 'Studio setup']);
    expect(screen.getByRole('button', { name: 'Ask AI' })).toHaveAttribute('data-spot', 'nav.ask');
    expect(nav('Trends')).toHaveAccessibleName('Trends, 1 needs your OK');
    expect(within(screen.getByRole('navigation', { name: 'Main' })).queryByRole('group', { name: 'Research' })).not.toBeInTheDocument();
    // Home is the weekly briefing; the trend waiting for an OK leads it.
    expect(screen.getByRole('heading', { level: 2, name: /^Needs your OK/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Yes, use it: AI search visibility/ })).toBeInTheDocument();
  });

  it('opens the Settings section a #/settings link names', async () => {
    const scrolled = [];
    Element.prototype.scrollIntoView = function scrollIntoView() { scrolled.push(this.id); };
    const frame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => { callback(0); return 1; });
    window.history.replaceState(null, '', '/#/settings/web-address');
    try {
      await openSimple();
      expect(await screen.findByRole('navigation', { name: 'Settings sections' })).toBeInTheDocument();
      await waitFor(() => expect(scrolled).toContain('settings-web-address'));
      expect(window.location.hash).toBe('#/settings/web-address'); // the address names the section, so a reload reopens it
    } finally { frame.mockRestore(); delete Element.prototype.scrollIntoView; window.history.replaceState(null, '', '/'); }
  });

  // A report that isn't a trend's (this one has no run) is in Assets: a search finds it and it opens in the reader there.
  const findReport = async () => {
    fireEvent.click(nav('Assets'));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Search assets' }), { target: { value: 'Evidence' } });
    fireEvent.click(await within(screen.getByRole('table', { name: 'Produced assets' })).findByRole('button', { name: /^Evidence report: AI search/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Open asset', exact: true }));
  };

  it('reads a report and decides a trend in one tap', async () => {
    const api = await openSimple();
    await findReport();
    expect(await screen.findByText('People want answers.')).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('button', { name: /Trends/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Yes, use it/ }));
    expect(api.decideResearchTheme).toHaveBeenCalledWith({ runId: 'run-1', themeId: 't1', decision: 'approved' });
  });

  it('asks about the open report with its text, and Esc never leaves the report', async () => {
    const api = await openSimple();
    await findReport();
    expect(await screen.findByText('People want answers.')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByText('People want answers.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: 'Assets' })).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: 'Ask AI about this' }));
    await waitFor(() => expect(api.askHelp).toHaveBeenCalled());
    const request = api.askHelp.mock.calls[0][0];
    expect(request.question).toMatch(/next steps/);
    expect(request.context).toContain('People want answers.'); // the report travels as the question's background
    expect(await screen.findByText('With the report you had open')).toBeInTheDocument();
  });

  it('runs an Ask AI action only when the button is clicked', async () => {
    const api = await openSimple();
    fireEvent.change(screen.getByRole('textbox', { name: 'Ask AI' }), { target: { value: 'Approve the AI search trend' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    const button = await screen.findByRole('button', { name: 'Approve it' });
    expect(api.decideResearchTheme).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(api.decideResearchTheme).toHaveBeenCalledWith({ runId: 'run-1', themeId: 't1', decision: 'approved' }));
    expect(await screen.findByText(/Approved “AI search visibility”/)).toBeInTheDocument();
  });

  it('shows Ask AI pictures and campaign visuals together in Assets', async () => {
    const api = await openSimple({ contentStudio: { activeWorkspaceId: 'semrush', workspaces: [{ id: 'semrush', name: 'Semrush workspace', editionId: 'semrush', knowledge: {}, products: [] }], programs: [], researchRuns: [], contentRuns: [], assets: [{ id: 'visual-1', workspaceId: 'semrush', kind: 'image', title: 'Campaign hero', channel: 'design', createdAt: '2026-10-08T10:00:00Z' }], availableDatasets: [], availableReports: [], capabilities: {} } });
    api.listHelpImages = vi.fn(async () => [{ id: 'help-image-1', title: 'Sky whales', prompt: 'Whales above a city', size: '1536x1024', createdAt: '2026-10-09T10:00:00Z', costUsd: 0.2 }]);
    api.readHelpImage = vi.fn(async () => ({ id: 'help-image-1', dataUrl: 'data:image/png;base64,AAAA' }));
    api.readStudioAsset = vi.fn(async () => ({ imageDataUrl: 'data:image/png;base64,BBBB' }));
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('button', { name: /Assets/ }));
    const table = await screen.findByRole('table', { name: 'Produced assets' });
    expect(await within(table).findByRole('button', { name: 'Campaign hero' })).toBeInTheDocument();
    fireEvent.click(await within(table).findByRole('button', { name: 'Sky whales' }));
    expect(await screen.findByRole('img', { name: 'Sky whales' })).toBeInTheDocument();
    expect(screen.queryByText('Whales above a city')).not.toBeInTheDocument();
  });

  it('opens a legacy tool link in place, with no layout to switch, and a Simple page closes it again', async () => {
    const api = await openSimple();
    expect(screen.queryByRole('radiogroup', { name: 'Layout' })).not.toBeInTheDocument();
    window.location.hash = '#/workbench/create';
    await waitFor(() => expect(document.querySelector('.studio-frame')).toHaveAttribute('data-mode', 'classic'));
    expect(nav('Assets')).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('region', { name: 'Advanced page' })).not.toBeInTheDocument(); // no Back to Simple bar
    fireEvent.click(nav('Trends'));
    await waitFor(() => expect(document.querySelector('.studio-frame')).toHaveAttribute('data-mode', 'simple'));
    expect(nav('Trends')).toHaveAttribute('aria-current', 'page');
    expect(api.setViewPrefs).not.toHaveBeenCalled();
    expect(api.saveSettings).not.toHaveBeenCalled();
  });
});

// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { createRequire } from 'node:module';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import App from '../src/renderer/src/App.jsx';

// Wave 2 as App wires it (SPEC-2): the Inbox, Calendar and Prompts pages in both layouts, share links opened after the
// studio loads, the New menu's kinds, and Yes with a note on Simple's trend cards.
const require = createRequire(import.meta.url);
const template = require('../src/shared/prompt-template.js');
const REGISTRY = template.registryFor('semrush');

afterEach(() => { cleanup(); delete window.apifyStudio; vi.restoreAllMocks(); try { window.localStorage.clear(); } catch { /* no storage */ } window.history.replaceState(null, '', '/'); });

const NOW = new Date().toISOString();
const workspaces = [{ id: 'semrush', name: 'Semrush workspace', editionId: 'semrush', knowledge: {}, products: [] }];
const trendRun = { id: 'run-1', workspaceId: 'semrush', programId: 'p1', status: 'awaiting-review', createdAt: NOW, updatedAt: NOW, discoveredThemes: [{ id: 't1', name: 'AI search visibility', description: 'Teams ask how to show up in AI answers.', evidenceIds: ['a', 'b'], platforms: ['reddit'] }], decisions: {} };
const baseState = (uiMode = 'simple') => ({
  projects: [], recipes: [], datasets: [], cards: [], assets: [], runs: [], analyses: [], jobs: [],
  keys: { APIFY_API_TOKEN: true }, settings: { maxItems: 1000, sheets: {}, uiMode },
  v5: { missions: [], jobs: [], recipeVersions: {}, commandPalette: [], evidenceSummary: { sample: [] } },
  contentStudio: {
    activeWorkspaceId: 'semrush', workspaces, programs: [{ id: 'p1', workspaceId: 'semrush', name: 'Weekly listening', budgets: { collectionUsd: 5, aiUsd: 3 } }],
    researchRuns: [trendRun], contentRuns: [], themes: [], availableDatasets: [], availableReports: [], capabilities: {}, promptChanges: [],
    assets: [{ id: 'asset-1', workspaceId: 'semrush', kind: 'text', title: 'Evidence report: AI search', createdAt: NOW }],
  },
});
const promptRow = (entry) => ({ id: entry.id, name: entry.name, group: entry.group, description: entry.description, powers: entry.powers, editable: entry.blocks.some((block) => block.editable), version: 0, custom: false, locked: false, updatedAt: '', updatedBy: null, defaultChanged: false });
const promptDetail = (id) => { const entry = REGISTRY.prompts.find((row) => row.id === id); return { prompt: entry, editionId: 'semrush', blocks: template.blocksFor(id, 'semrush'), defaults: template.defaultsFor(id, 'semrush'), customized: [], defaultChanged: [], version: 0, locked: false, lock: null, lockedForYou: false, updatedAt: '', updatedBy: null, history: [], tests: [], damaged: false, model: 'claude-opus-5-5', modelLabel: 'Claude Opus 5.5', effort: 'medium', route: 'claude-api', metered: true, testable: true }; };

async function openStudio({ uiMode = 'simple', hash = '', api: extra = {} } = {}) {
  if (hash) window.history.replaceState(null, '', `/${hash}`);
  let current = baseState(uiMode);
  const api = {
    appMeta: vi.fn(async () => ({ version: 'test' })), state: vi.fn(async () => current), onStateChanged: vi.fn(() => () => {}), readDataset: vi.fn(async () => ({ items: [] })),
    contentCatalog: vi.fn(async () => ({ editions: [], deliverables: [] })), listHelpImages: vi.fn(async () => []),
    readStudioAsset: vi.fn(async () => ({ markdown: '# Evidence report: AI search\n\nPeople want answers.' })),
    decideResearchTheme: vi.fn(async () => true), startResearchRun: vi.fn(async () => ({ id: 'research-2' })), saveResearchProgram: vi.fn(async (program) => ({ program })),
    saveSettings: vi.fn(async (settings) => { current = { ...current, settings: { ...current.settings, ...settings } }; return current; }),
    setViewPrefs: vi.fn(async (prefs) => { current = { ...current, settings: { ...current.settings, ...prefs } }; return { viewer: null }; }),
    askHelp: vi.fn(async () => ({ answer: 'Sure.', pages: [], followUps: [], actions: [] })), startQuickScan: vi.fn(), estimateQuickScan: vi.fn(),
    listPrompts: vi.fn(async () => ({ editionId: 'semrush', groups: REGISTRY.groups, prompts: REGISTRY.prompts.map(promptRow) })),
    readPrompt: vi.fn(async ({ id }) => promptDetail(id)),
    previewPrompt: vi.fn(async ({ id }) => ({ id, text: 'Prompt text', segments: [], chars: 11, tokens: 3, estimateUsd: 0.01, sampleLabel: 'Sample data', sample: 'bundled', problems: [] })),
    ...extra,
  };
  window.apifyStudio = api;
  render(<App />);
  // A share link leaves Home before its heading is drawn; the test waits for where the link leads instead.
  if (!hash) await screen.findByRole('heading', { level: 1, name: /^This week in/ });
  else await screen.findByRole('navigation', { name: 'Main' });
  return api;
}
const mainNav = () => within(screen.getByRole('navigation', { name: 'Main' }));
const navButton = (name) => mainNav().getByRole('button', { name: new RegExp(`^${name}`) });

describe('pages both layouts share', () => {
  it('shows the Inbox’s newest rows on Home, opens the Inbox from there, and Mark all read is saved for the person', async () => {
    const api = await openStudio();
    // Home carries the unread count and lists the newest rows under Recent; the whole Inbox opens from there.
    expect(navButton('Home')).toHaveAccessibleName(/^Home, 1 new in Recent$/);
    expect(mainNav().queryByRole('button', { name: /^Inbox/ })).not.toBeInTheDocument();
    const recent = await screen.findByRole('region', { name: /^Recent/ });
    fireEvent.click(within(recent).getByRole('button', { name: /Inbox/ }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Inbox' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /1 trend needs your OK/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }));
    await waitFor(() => expect(api.setViewPrefs).toHaveBeenCalledWith({ inboxSeenAt: expect.any(String) }));
  });

  it('opens Results and retains Upcoming in both layouts', async () => {
    await openStudio();
    fireEvent.click(navButton('Results'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Results' })).toBeInTheDocument();
    cleanup(); delete window.apifyStudio;
    await openStudio({ uiMode: 'classic' });
    fireEvent.click(navButton('Results'));
    expect((await screen.findAllByRole('heading', { level: 1, name: 'Results' })).length).toBeGreaterThan(0); // the top bar names the page too
    fireEvent.click(screen.getByRole('button', { name: 'Upcoming' }));
    expect(document.querySelector('.cal-page')).toBeInTheDocument();
    expect(navButton('Results')).toHaveAttribute('aria-current', 'page');
  });

  it('opens the existing calendar link on the planning grid in Results', async () => {
    await openStudio({ hash: '#/calendar' });
    expect(await screen.findByRole('heading', { name: 'Publishing plan' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upcoming' })).toHaveAttribute('aria-current', 'page');
  });

  it('lists Prompts in Studio setup and opens the Prompt Library there', async () => {
    const api = await openStudio();
    fireEvent.click(navButton('Studio setup'));
    const studio = within(await screen.findByRole('navigation', { name: 'Studio setup' }));
    fireEvent.click(studio.getByRole('button', { name: /^Prompts/ }));
    expect(await screen.findByRole('navigation', { name: 'All prompts' })).toBeInTheDocument();
    expect(api.listPrompts).toHaveBeenCalled();
  });
});

describe('share links', () => {
  it('opens a report link in the reader once the studio has loaded, and keeps the report’s address', async () => {
    const api = await openStudio({ hash: '#/report/asset-1' });
    expect(await screen.findByText('People want answers.')).toBeInTheDocument();
    expect(api.readStudioAsset).toHaveBeenCalledWith(expect.objectContaining({ assetId: 'asset-1' }));
    await waitFor(() => expect(window.location.hash).toBe('#/report/asset-1')); // a reload opens it again
  });

  it('puts every page in the address bar, and Back and Forward move between them', async () => {
    await openStudio();
    await waitFor(() => expect(window.location.hash).toBe('#/home'));
    fireEvent.click(document.querySelector('[data-spot="nav.trends"]'));
    await waitFor(() => expect(window.location.hash).toBe('#/trends'));
    fireEvent.click(document.querySelector('[data-spot="nav.calendar"]'));
    await waitFor(() => expect(window.location.hash).toBe('#/results'));
    act(() => { window.history.back(); });
    await waitFor(() => expect(document.querySelector('[data-spot="nav.trends"]')).toHaveAttribute('aria-current', 'page'));
    expect(window.location.hash).toBe('#/trends');
    act(() => { window.history.forward(); });
    await waitFor(() => expect(document.querySelector('[data-spot="nav.calendar"]')).toHaveAttribute('aria-current', 'page'));
  });

  it('opens an address typed into the bar', async () => {
    await openStudio();
    act(() => { window.location.hash = '#/trends'; });
    await waitFor(() => expect(document.querySelector('[data-spot="nav.trends"]')).toHaveAttribute('aria-current', 'page'));
  });

  it('opens a prompt link on the Prompts page', async () => {
    const api = await openStudio({ hash: '#/prompt/research.discovery' });
    await waitFor(() => expect(api.readPrompt).toHaveBeenCalledWith({ id: 'research.discovery' }));
    expect(await screen.findByRole('navigation', { name: 'All prompts' })).toBeInTheDocument();
  });

  it('says so when a report link isn’t in this workspace', async () => {
    await openStudio({ hash: '#/report/asset-gone' });
    expect(await screen.findByText(/That report isn’t in this workspace/)).toBeInTheDocument();
  });
});

describe('the New menu', () => {
  it('opens Ask AI with the quick scan sentence started for the person to finish', async () => {
    await openStudio();
    fireEvent.click(screen.getByRole('button', { name: /^New/ }));
    fireEvent.click(within(screen.getByRole('menu', { name: 'New' })).getByRole('menuitem', { name: 'Quick scan' }));
    expect(await screen.findByRole('textbox', { name: 'Question about Golden Thread' })).toHaveValue('Plan a quick scan on ');
  });

  it('opens the guided setup for a new research program, over the page you’re on', async () => {
    await openStudio({ uiMode: 'classic' });
    fireEvent.click(screen.getByRole('button', { name: /^New/ }));
    fireEvent.click(within(screen.getByRole('menu', { name: 'New' })).getByRole('menuitem', { name: 'Research program' }));
    const dialog = await screen.findByRole('dialog', { name: 'About' });
    expect(within(dialog).getByText(/New research program|Set up Golden Thread/)).toBeInTheDocument();
    expect(within(dialog).getByRole('textbox', { name: 'Company' })).toHaveValue('');
    expect(within(dialog).getByRole('list', { name: 'Steps' })).toHaveTextContent('1. About2. Sources3. Brand4. Schedule5. Review');
  });
});

describe('publication follow-ups with Calendar', () => {
  const dialog = HTMLDialogElement.prototype;
  const { showModal, close } = dialog;
  beforeAll(() => {
    dialog.showModal = function () { this.open = true; };
    dialog.close = function () { this.open = false; };
  });
  afterAll(() => { dialog.showModal = showModal; dialog.close = close; });

  it('opens a recording form from a publication reminder and returns to Calendar', async () => {
    const plan = { id: 'publication-plan:adoption-a:2026-12-11', title: 'AI search visibility',
      themeId: 't1', channelId: 'blog', due: true };
    const api = await openStudio({
      hash: '#/results/upcoming?plan=publication-plan%3Aadoption-a%3A2026-12-11',
      api: {
        readPublicationResults: vi.fn(async ({ remindersOnly }) => remindersOnly
          ? { reminders: [], plans: [plan], commitments: [plan] }
          : { entries: [], officialSocialAccounts: {} }),
        recordTrendPublication: vi.fn(async () => ({ publicationId: 'publication-1' })),
      },
    });
    const sheet = await screen.findByRole('dialog', { name: 'Record publication' });
    fireEvent.change(within(sheet).getByLabelText('Publication title'), { target: { value: 'AI search guide' } });
    fireEvent.change(within(sheet).getByLabelText('Live link'), { target: { value: 'https://example.com/guide' } });
    fireEvent.change(within(sheet).getByLabelText('Publication date'), { target: { value: '2026-12-01' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save publication' }));
    await waitFor(() => expect(api.recordTrendPublication).toHaveBeenCalledWith(expect.objectContaining({
      themeId: 't1', channelId: 'blog', title: 'AI search guide', link: 'https://example.com/guide',
    })));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('region', { name: 'Calendar, weeks by channel' })).toBeInTheDocument();
  });
});

describe('Yes, with a note, on Simple’s trend cards', () => {
  const dialog = HTMLDialogElement.prototype;
  const { showModal, close } = dialog;
  beforeAll(() => {
    dialog.showModal = function () { this.open = true; };
    dialog.close = function () { this.open = false; };
  });
  afterAll(() => { dialog.showModal = showModal; dialog.close = close; });

  async function openApproval() {
    fireEvent.click(navButton('Trends'));
    await screen.findByRole('heading', { level: 1, name: 'Trends' });
    fireEvent.click(screen.getByRole('button', { name: 'More ways to say yes to AI search visibility' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Yes, with a note/ }));
    return screen.findByRole('dialog', { name: 'AI search visibility' });
  }

  it('sends the note and the chosen channels with the decision', async () => {
    const api = await openStudio();
    const sheet = await openApproval();
    expect(within(sheet).getByRole('radio', { name: 'All channels' })).toBeChecked();
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Choose channels' }));
    expect(within(sheet).getByRole('button', { name: 'Approve' })).toBeDisabled();
    fireEvent.click(within(sheet).getByRole('checkbox', { name: /Semrush Social Team/ }));
    fireEvent.change(within(sheet).getByRole('textbox', { name: /Note for the channels/ }), { target: { value: 'Lead with the CTR data.' } });
    await act(async () => { fireEvent.click(within(sheet).getByRole('button', { name: 'Approve' })); });
    await waitFor(() => expect(api.decideResearchTheme).toHaveBeenCalledWith({ runId: 'run-1', themeId: 't1', decision: 'approved', note: 'Lead with the CTR data.', channels: ['social'] }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'AI search visibility' })).not.toBeInTheDocument());
  });

  it('keeps a note and channel selection available when approval fails', async () => {
    await openStudio({ api: { decideResearchTheme: vi.fn().mockRejectedValue(new Error('Please try again.')) } });
    const sheet = await openApproval();
    fireEvent.click(within(sheet).getByRole('radio', { name: 'Choose channels' }));
    const social = within(sheet).getByRole('checkbox', { name: /Semrush Social Team/ });
    fireEvent.click(social);
    const note = within(sheet).getByRole('textbox', { name: /Note for the channels/ });
    fireEvent.change(note, { target: { value: 'Lead with the CTR data.' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Approve' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('Please try again.');
    expect(note).toHaveValue('Lead with the CTR data.');
    expect(social).toBeChecked();
  });
});

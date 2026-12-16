// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ShareOfVoice } from '../src/renderer/src/share-of-voice.jsx';
import { ShareOfVoiceDashboard, ShareOfVoiceHome } from '../src/renderer/src/share-of-voice-overview.jsx';
import voice from '../src/shared/share-of-voice.js';

afterEach(() => { cleanup(); sessionStorage.clear(); });

it('shows the current program’s actual share, competitive share and rank on Home, and switches periods', async () => {
  const row = { id: 'program', name: 'Market', status: 'measured', ownName: 'Semrush', posts: 10000, own: 610, mentions: 2905, rank: 2, brandCount: 4 };
  const overview = { data: { total: 1, measured: 1, rows: [row] } };
  const api = { readShareOfVoiceOverview: vi.fn(async () => ({ ...overview.data, rows: [{ ...row, posts: 5000 }] })) };
  render(<ShareOfVoiceHome api={api} overview={overview} />);
  expect(screen.getByText('6.10%')).toBeVisible();
  expect(screen.getByText('21.0%')).toBeVisible();
  expect(screen.getByText('Rank 2 of 4 tracked brands')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '7d' }));
  expect(await screen.findByText('12.20%')).toBeVisible();
  expect(api.readShareOfVoiceOverview).toHaveBeenCalledWith({ days: 7 });
});

it('separates verified full-day collection records from saved posts in the selected period', async () => {
  const settings = voice.validateTracking({ enabled: true, terms: ['AI search'], brands: [{ name: 'Semrush' }, { name: 'Moz' }] });
  const posts = ['2026-11-24', '2026-11-25'].map((day, i) => voice.normalizePost({ text: 'Semrush on AI search', platform: 'x', externalId: String(i), publishedAt: day }));
  const days = [{ day: '2026-11-24', platforms: { x: 'unknown' } }, { day: '2026-11-25', platforms: { x: 'collected' } }];
  const api = { readShareOfVoice: async query => ({ settings, ...voice.trackingSummary(settings, posts, query), coverage: { platforms: ['x'], days } }) };
  render(<ShareOfVoice api={api} program={{ id: 'market', name: 'Market' }} />);
  expect(await screen.findByText(/Full coverage verified for 1 of 2 days/)).toBeVisible();
  expect(screen.getByText(/Saved posts still count on days marked Unknown/)).toBeVisible();
  expect(screen.getByText('Checked 2 saved posts on X · 2 on-topic posts')).toBeVisible();
  fireEvent.click(screen.getByText(/Full coverage verified for 1 of 2 days/));
  expect(screen.getByText(/every selected source across the entire UTC day/)).toBeVisible();
});

it('drills into brand/platform and keyword evidence while retaining the aggregate dashboard', async () => {
  const settings = voice.validateTracking({
    enabled: true, terms: ['AI search', 'AI Overviews'], brands: [{ name: 'Semrush' }, { name: 'Moz' }],
  });
  const posts = [
    { platform: 'linkedin', text: 'Semrush and Moz discuss AI search.', externalId: '1' },
    { platform: 'x', text: 'A Semrush guide to AI Overviews.', externalId: '2' },
    { platform: 'linkedin', text: 'A practitioner asks about AI Overviews.', externalId: '3' },
  ].map((row) => voice.normalizePost({ ...row, publishedAt: '2026-11-25' }));
  const api = { readShareOfVoice: vi.fn(async (query) => ({ settings, ...voice.trackingSummary(settings, posts, query) })) };
  render(<ShareOfVoice api={api} program={{ id: 'ai-search', name: 'AI search' }} />);
  const platformCell = await screen.findByRole('button', { name: 'Semrush on LinkedIn, 50.0% share, view 1 post' });
  expect(screen.getByRole('button', { name: '14 days' })).toBeInTheDocument();
  fireEvent.click(platformCell);
  const evidence = screen.getByRole('region', { name: 'Evidence posts' });
  expect(await within(evidence).findByText('1 matching post on LinkedIn')).toBeInTheDocument();
  expect(within(evidence).queryByText('A Semrush guide to AI Overviews.')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Semrush on X, 100.0% share, view 1 post' })).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'Platform' })).toHaveValue('');

  fireEvent.click(screen.getByRole('button', { name: 'View posts about AI Overviews' }));
  expect(await within(evidence).findByRole('heading', { name: 'Posts about AI Overviews' })).toBeInTheDocument();
  expect(within(evidence).getAllByRole('article')).toHaveLength(2);
  fireEvent.click(within(evidence).getByRole('button', { name: 'Clear post filter' }));
  expect(await within(evidence).findByText('3 matching posts')).toBeInTheDocument();
});

it('edits an alias from a zero row and reports when the stored-post recount finishes', async () => {
  const program = { id: 'market', name: 'AI search' };
  let settings = { ...voice.validateTracking({ enabled: true, terms: ['AI search'], brands: [{ name: 'Semrush' }, { name: 'Moz' }] }), revision: 'first' };
  const posts = ['AI search with Semrush', 'AI search with ExampleBrand', 'Unrelated post'].map((text, index) => voice.normalizePost({
    text, platform: 'reddit', externalId: String(index), publishedAt: '2026-11-25',
  }));
  let complete;
  const waitForRecount = new Promise(resolve => { complete = resolve; });
  const api = {
    readShareOfVoice: vi.fn(async query => {
      if (settings.revision === 'second') await waitForRecount;
      return { settings, ...voice.trackingSummary(settings, posts, query), coverage: { platforms: ['reddit'] } };
    }),
    saveShareOfVoice: vi.fn(async ({ config }) => {
      settings = { ...voice.validateTracking(config), revision: 'second' };
      return settings;
    }),
  };
  render(<ShareOfVoice api={api} program={program} editable />);
  const edit = await screen.findByRole('button', { name: 'Edit aliases for Moz' });
  expect(screen.getByText('0 matches')).toBeInTheDocument();
  fireEvent.click(edit);
  const alias = screen.getByRole('textbox', { name: 'Aliases for Moz' });
  expect(alias).toHaveFocus();
  fireEvent.change(alias, { target: { value: 'ExampleBrand' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save tracking settings' }));
  expect(await screen.findByText('Checking saved posts…')).toBeInTheDocument();
  await act(async () => complete());
  expect(await screen.findByText('Recount complete for the selected view.')).toBeInTheDocument();
  expect(screen.getByText('Checked 3 saved posts on Reddit · 2 on-topic posts')).toBeInTheDocument();
  expect(screen.queryByText('0 matches')).not.toBeInTheDocument();
});

it('opens a single program’s charts by default and opens its settings only for an editor with access', async () => {
  const program = { id: 'market', name: 'Semrush market' };
  const settings = { ...voice.validateTracking({ enabled: true, terms: ['AI search'], brands: [{ name: 'Semrush' }, { name: 'Ahrefs' }] }), revision: 'saved' };
  const posts = Array.from({ length: 12 }, (_, index) => voice.normalizePost({
    platform: 'reddit', text: `AI search with ${index < 4 ? 'Semrush' : 'Ahrefs'}`,
    externalId: String(index), publishedAt: `2026-11-${index < 6 ? 24 : 25}`,
  }));
  const start = '2026-11-01';
  const end = '2026-11-30';
  const report = voice.trackingSummary(settings, posts, { start, end });
  const rows = [voice.indexRow(program, { settings, ...report })];
  const api = {
    readShareOfVoice: vi.fn(async (query) => ({ settings, ...voice.trackingSummary(settings, posts, query), canReadPosts: false })),
    saveShareOfVoice: vi.fn(),
  };
  const props = { api, programs: [program], overview: { data: { start, end, rows, ...voice.indexSummary(rows) } } };
  const home = render(<ShareOfVoiceHome {...props} />);
  await screen.findAllByText('33.3%');
  fireEvent.click(screen.getByRole('button', { name: 'About competitive share' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('tracked brand mentions');
  home.unmount();
  const dashboard = render(<ShareOfVoiceDashboard {...props} />);
  expect(await screen.findByRole('heading', { name: 'Daily competitive share' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Competitive share by brand' })).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Evidence posts' })).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox', { name: 'Research program' }), { target: { value: '' } });
  expect(screen.getByRole('heading', { name: 'Research program comparison' })).toBeInTheDocument();
  dashboard.unmount();

  const readOnly = render(<ShareOfVoiceDashboard {...props} settingsProgramId={program.id} />);
  await screen.findByRole('heading', { name: 'Daily competitive share' });
  expect(screen.queryByRole('textbox', { name: 'Topic keywords' })).not.toBeInTheDocument();
  readOnly.unmount();
  render(<ShareOfVoiceDashboard {...props} editable settingsProgramId={program.id} />);
  expect(await screen.findByRole('textbox', { name: 'Topic keywords' })).toHaveValue('AI search');
  expect(api.saveShareOfVoice).not.toHaveBeenCalled();
});

it('renders the default report’s charts in the first dashboard paint and keeps them through a failed refresh', async () => {
  const program = { id: 'market', name: 'Semrush market' };
  const settings = voice.validateTracking({ enabled: true, terms: ['AI search'], brands: [{ name: 'Semrush' }, { name: 'Ahrefs' }] });
  const start = '2026-11-01';
  const end = '2026-11-30';
  const posts = [voice.normalizePost({ platform: 'x', text: 'Semrush and Ahrefs on AI search', externalId: '1', publishedAt: end })];
  const report = { settings, canReadPosts: true, ...voice.trackingSummary(settings, posts, { start, end }, undefined, undefined, { includePosts: false }) };
  const refresh = Promise.withResolvers();
  const api = { readShareOfVoice: vi.fn(() => refresh.promise) };
  const overview = { data: { start, end, rows: [], defaultReport: { programId: program.id, data: report } } };
  render(<ShareOfVoiceDashboard api={api} programs={[program]} overview={overview} />);
  expect(screen.getByRole('heading', { name: 'Daily competitive share' })).toBeVisible();
  expect(screen.getByRole('heading', { name: 'Competitive share by brand' })).toBeVisible();
  expect(screen.queryByText('Reading tracking settings…')).not.toBeInTheDocument();
  expect(screen.queryByText('No posts match these filters.')).not.toBeInTheDocument();
  await act(() => refresh.reject(new Error('Connection lost')));
  expect(screen.getByRole('alert')).toHaveTextContent('Showing the last report');
  expect(screen.getByRole('heading', { name: 'Competitive share by brand' })).toBeVisible();
});

it('restores a previously opened program’s charts without restoring source posts or edit controls', async () => {
  const program = { id: 'other-market', name: 'Other market', shareOfVoiceRevision: 'rules' };
  const start = '2026-11-01';
  const end = '2026-11-30';
  const settings = {
    ...voice.validateTracking({ enabled: true, terms: ['AI search'], brands: [{ name: 'Semrush', aliases: ['SMR alias'] }, { name: 'Ahrefs' }] }),
    revision: 'rules',
  };
  const text = 'SMR alias and Ahrefs discussion about AI search';
  const posts = [voice.normalizePost({ platform: 'x', text, externalId: '1', publishedAt: end })];
  const report = { settings, canReadPosts: true, ...voice.trackingSummary(settings, posts, { start, end }) };
  const request = Promise.withResolvers();
  const api = {
    readShareOfVoice: vi.fn().mockResolvedValueOnce(report).mockReturnValue(request.promise),
    saveShareOfVoice: vi.fn(),
  };
  const props = { api, program, editable: true, initialRange: { start, end }, reportScopeKey: 'member-one' };
  const oldPage = render(<ShareOfVoice {...props} />);
  expect(await screen.findByText(text)).toBeVisible();
  oldPage.unmount();

  const reopened = render(<ShareOfVoice {...props} startInSettings />);
  expect(screen.getByRole('heading', { name: 'Daily competitive share' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Close settings' })).toBeDisabled();
  expect(screen.queryByText(text)).not.toBeInTheDocument();
  expect(screen.getByText('Loading source posts…')).toBeVisible();
  reopened.unmount();

  render(<ShareOfVoice {...props} reportScopeKey="member-two" />);
  expect(screen.queryByRole('heading', { name: 'Daily competitive share' })).not.toBeInTheDocument();
  expect(screen.getByRole('status', { name: 'Loading Share of Conversation report' })).toBeVisible();
});

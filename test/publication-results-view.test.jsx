// @vitest-environment jsdom
import React, { useState } from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { PublicationResultsView } from '../src/renderer/src/publication-results-view.jsx';

import { pinClock } from './helpers/pin-clock.js';

pinClock('2026-12-08T18:00:00Z');

const asset = { id: 'asset-1', title: 'Social article response', channel: 'Social', reviewStatus: 'approved' };
const publication = {
  id: 'publication-1', url: 'https://www.linkedin.com/posts/semrush-example', platform: 'linkedin',
  publishedAt: '2026-12-07T15:12:34.000Z', revision: 'observation-1', metadataRevision: 'metadata-1',
  attachments: [{ assetId: asset.id, title: asset.title, themeTitle: 'Search release', channelId: 'social' }],
  reminders: [], observations: [],
};

const dialog = HTMLDialogElement.prototype;
const { showModal, close } = dialog;
beforeAll(() => {
  dialog.showModal = function () { this.open = true; };
  dialog.close = function () { this.open = false; };
});
afterAll(() => {
  dialog.showModal = showModal;
  dialog.close = close;
});
afterEach(cleanup);

function open({ initial = null, viewer = {}, request = {}, failSave = false, voiceHome, voiceDashboard } = {}) {
  let row = initial;
  const api = {
    readPublicationResults: vi.fn(async ({ channelId, publicationId }) => {
      const entries = row && (!channelId || channelId === 'social') && (!publicationId || publicationId === row.id) ? [row] : [];
      return { total: entries.length, entries, missingLinks: [], market: publicationId ? { status: 'waiting' } : null };
    }),
    setAssetStatus: vi.fn(async fields => {
      if (failSave) throw new Error('Try a different live link.');
      row = { ...publication, ...row, publishedAt: fields.publishedAt, url: fields.link };
      return { publicationId: row.id, adoptionSuggested: true, themeId: 'theme-1', channelId: 'social', link: fields.link };
    }),
    setTrendAdoption: vi.fn(async () => ({})),
    savePublicationObservation: vi.fn(async ({ metrics }) => {
      row = { ...row, observations: [{ observedAt: '2026-12-08T15:00:00Z', metrics, source: 'manual' }] };
    }),
  };
  const state = { contentStudio: { activeWorkspaceId: 'semrush', workspaces: [{ id: 'semrush', editionId: 'semrush' }], assets: [asset] } };
  function Harness() {
    const [route, navigate] = useState(request);
    return <PublicationResultsView voiceHome={voiceHome} voiceDashboard={voiceDashboard} api={api} state={state} viewer={viewer} request={route} onNavigate={navigate} onOpenTarget={vi.fn()} />;
  }
  render(<Harness />);
  return api;
}

it('combines post performance and Share of Conversation while keeping the publishing calendar', async () => {
  open({
    initial: { ...publication, checkpoints: [{ id: 'day-1', metrics: { comments: 0 } }, { id: 'day-7', metrics: null }] },
    voiceHome: <div>Market summary</div>, voiceDashboard: <div>Conversation charts</div>,
  });
  expect(await screen.findByRole('heading', { name: 'Recent posts by channel' })).toBeVisible();
  expect(screen.getByText('Market summary')).toBeVisible();
  expect(screen.getByText(/Day 1 · 1 measured · Day 7 · 0 measured/)).toBeVisible();
  const select = name => fireEvent.click(screen.getByRole('button', { name }));
  select('Share of Conversation');
  expect(screen.getByText('Conversation charts')).toBeVisible();
  expect(screen.queryByText('Market summary')).toBeNull();
  select('Post performance');
  expect(screen.getByRole('heading', { name: 'Publications' })).toBeVisible();
  select('Upcoming');
  expect(screen.getByRole('heading', { name: 'Publishing plan' })).toBeVisible();
});

it('records a real asset, preserves trend adoption, opens the new result and saves a zero count', async () => {
  const api = open();
  fireEvent.click(await screen.findByRole('button', { name: 'Record publication' }));
  expect(screen.queryByLabelText('Date range')).toBeNull();
  const form = within(screen.getByRole('dialog', { name: 'Record publication' }));
  fireEvent.change(form.getByLabelText('Asset'), { target: { value: asset.id } });
  fireEvent.change(form.getByLabelText('Live link'), { target: { value: publication.url } });
  fireEvent.change(form.getByLabelText('Publication date'), { target: { value: '2026-12-07' } });
  fireEvent.click(form.getByRole('button', { name: 'Save publication' }));
  const result = within(await screen.findByRole('dialog', { name: 'Publication result' }));
  expect(await result.findByText('Published, and the trend is marked as used for this channel.')).toBeInTheDocument();
  expect(await result.findByRole('heading', { name: 'Market conversation' })).toBeInTheDocument();
  expect(api.setAssetStatus).toHaveBeenCalledWith({ assetId: asset.id, status: 'published', link: publication.url, publishedAt: '2026-12-07' });
  expect(api.setTrendAdoption).toHaveBeenCalledWith({ themeId: 'theme-1', channelId: 'social', status: 'using', link: publication.url });
  fireEvent.click(result.getByRole('button', { name: 'Record results' }));
  fireEvent.change(result.getByLabelText('Reactions'), { target: { value: '0' } });
  fireEvent.click(result.getByRole('button', { name: 'Save measurement' }));
  expect(await result.findByText('Measurement saved.')).toBeInTheDocument();
  await waitFor(() => expect(result.getByText('0')).toBeInTheDocument());
  expect(api.savePublicationObservation).toHaveBeenCalledWith({ publicationId: publication.id, revision: 'observation-1', metrics: { reactions: 0 }, sourceUrl: '' });
});

it('offers the Semrush company account for a LinkedIn permalink and explains the measurement setup', async () => {
  const api = open();
  fireEvent.click(await screen.findByRole('button', { name: 'Record publication' }));
  const form = within(screen.getByRole('dialog'));
  fireEvent.change(form.getByLabelText('Asset'), { target: { value: asset.id } });
  const link = 'https://www.linkedin.com/feed/update/urn:li:activity:7403807399798427648/';
  fireEvent.change(form.getByLabelText('Live link'), { target: { value: link } });
  fireEvent.click(form.getByRole('button', { name: 'Use Semrush company account' }));
  expect(form.getByText(/Add the publication time to use day-7 benchmarks/)).toBeInTheDocument();
  fireEvent.click(form.getByRole('button', { name: 'Save publication' }));
  await waitFor(() => expect(api.setAssetStatus).toHaveBeenCalledWith(expect.objectContaining({ account: 'Semrush', link })));
});

it('shows the UTC reporting date for an evening publication with an offset', async () => {
  open({ initial: { ...publication, publishedAt: '2026-12-07T20:30:00-05:00' }, request: { id: publication.id } });
  const result = within(await screen.findByRole('dialog', { name: 'Publication result' }));
  expect(await result.findByText(/Dec 8, 2026 UTC/)).toBeInTheDocument();
});

it('distinguishes no filter matches from first use and keeps follow-ups visible', async () => {
  open({ initial: publication });
  const filter = await screen.findByLabelText('Channel');
  fireEvent.change(filter, { target: { value: 'blog' } });
  expect(await screen.findByText('No publications match these filters.')).toBeInTheDocument();
  expect(screen.queryByText('Record your first publication')).toBeNull();
  expect(screen.getByRole('heading', { name: 'Needs attention' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(await screen.findByRole('button', { name: `Open result for ${asset.title}` })).toBeInTheDocument();
});

it('opens shared links and preserves an unchanged publication instant and revision when editing', async () => {
  const api = open({ initial: publication, request: { id: publication.id } });
  fireEvent.click(await screen.findByRole('button', { name: 'Edit details' }));
  const form = within(screen.getByRole('dialog', { name: 'Edit publication details' }));
  expect(form.getByLabelText('Live link')).toHaveAttribute('readonly');
  fireEvent.change(form.getByLabelText('Publishing account', { exact: false }), { target: { value: 'Semrush' } });
  fireEvent.click(form.getByRole('button', { name: 'Save publication' }));
  await waitFor(() => expect(api.setAssetStatus).toHaveBeenCalledWith({
    assetId: asset.id, status: 'published', link: publication.url, publishedAt: publication.publishedAt,
    publicationRevision: 'metadata-1', account: 'Semrush',
  }));
});

it('keeps inputs when a publication save fails and disables recording in role preview', async () => {
  const api = open({ failSave: true });
  fireEvent.click(await screen.findByRole('button', { name: 'Record publication' }));
  const form = within(screen.getByRole('dialog'));
  fireEvent.change(form.getByLabelText('Asset'), { target: { value: asset.id } });
  fireEvent.change(form.getByLabelText('Live link'), { target: { value: publication.url } });
  fireEvent.click(form.getByRole('button', { name: 'Save publication' }));
  expect(await form.findByRole('alert')).toHaveTextContent('Try a different live link.');
  expect(form.getByLabelText('Live link')).toHaveValue(publication.url);
  expect(api.setTrendAdoption).not.toHaveBeenCalled();
  cleanup();
  open({ viewer: { preview: true, allowed: ['readPublicationResults'], roleAllowed: ['readPublicationResults', 'setAssetStatus'] } });
  expect(await screen.findByRole('button', { name: 'Record publication' })).toBeDisabled();
});

it('opens a channel owner’s reminder directly in the form and records external work', async () => {
  const plan = { id: 'publication-plan:commitment:2026-12-08', themeId: 'theme-1', channelId: 'social', title: 'Search release',
    dueAt: '2026-12-08T12:00:00Z' };
  const recordTrendPublication = vi.fn(async () => ({ publicationId: 'publication-1' }));
  render(<PublicationResultsView api={{ recordTrendPublication, readPublicationResults: async () => ({ entries: [], total: 0 }) }}
    viewer={{ role: 'channel', channelId: 'social', allowed: ['readPublicationResults', 'recordTrendPublication'] }}
    state={{ contentStudio: { activeWorkspaceId: 'semrush', channelView: { assets: [
      { ...asset, themeId: 'theme-1' }, { id: 'unrelated', title: 'Other trend asset', themeId: 'theme-2' },
    ] } }, resultNotices: { commitments: [plan], plans: [plan] } }}
    request={{ section: 'upcoming', planId: plan.id }} onNavigate={() => {}} onOpenTarget={() => {}} />);
  const form = within(screen.getByRole('dialog', { name: 'Record publication' }));
  expect(form.getByText('Search release')).toBeVisible();
  const assets = form.getByLabelText('Golden Thread asset (optional)');
  expect(within(assets).getByRole('option', { name: /Social article response/ })).toBeVisible();
  expect(within(assets).queryByRole('option', { name: /Other trend asset/ })).not.toBeInTheDocument();
  fireEvent.change(form.getByLabelText('Publication title'), { target: { value: 'Community post' } });
  fireEvent.change(form.getByLabelText('Live link'), { target: { value: 'https://example.com/post' } });
  fireEvent.click(form.getByRole('button', { name: 'Save publication' }));
  await waitFor(() => expect(recordTrendPublication).toHaveBeenCalledWith(expect.objectContaining({
    themeId: 'theme-1', channelId: 'social', title: 'Community post', publishedAt: '2026-12-08', link: 'https://example.com/post',
  })));
});

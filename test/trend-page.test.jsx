// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TrendPage, docOf, tabBlocked, tabOfDoc } from '../src/renderer/src/trend-page.jsx';
import { stageOf } from '../src/renderer/src/trend-stage.js';
import { hashForRoute, parseHash, parseRoute } from '../src/renderer/src/deep-links.js';

afterEach(cleanup);
const yes = () => true;
const base = { key: 'run:t', runId: 'run', themeId: 't', name: 'Zero click search', description: 'Fewer clicks reach publishers.', evidenceCount: 12, platforms: ['x', 'linkedin'], priorityTier: 'STRONG', programName: 'AI search pulse', discoveredAt: '2026-10-14T10:00:00.000Z', keywords: ['zero click'], detectionCount: 3 };
const waiting = { ...base, stage: 'potential', decision: 'pending', canDecide: true };
const ready = { ...base, stage: 'ready', decision: 'approved', canDecide: false, assetCount: 0, reportAssets: [{ id: 'a-kit', title: 'Toolkit', deliverableId: 'editorial-toolkit' }, { id: 'a-report', title: 'Report', deliverableId: 'evidence-report' }] };
const page = (card, props = {}) => render(<TrendPage card={card} stage={stageOf(card, { can: yes })} renderDoc={(id) => <p>Document {id}</p>} renderAssets={(id) => <p>Assets of {id}</p>} {...props} />);

describe('TrendPage', () => {
  it('formats research notes and opens only the sources saved with this run', async () => {
    const readTrendPosts = vi.fn(async () => [{ text: 'We tested our Maps listing.', url: 'https://x.com/maya/status/54', platform: 'x', author: 'Maya' }]);
    page({ ...ready, description: 'Observation: Reviews alone did not explain the ranking (c19 p54; evidence-abc). Inference: Other factors may matter. Limits: Small sample.' },
      { postsApi: { readTrendPosts } });
    expect(screen.getByRole('heading', { name: 'What research found' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Evidence limits' })).toBeVisible();
    expect(screen.getByRole('tabpanel')).not.toHaveTextContent(/c19|evidence-abc/);
    fireEvent.click(screen.getByRole('button', { name: 'View sources from this run' }));
    expect(await screen.findByRole('link', { name: 'View post' })).toHaveAttribute('href', 'https://x.com/maya/status/54');
    expect(readTrendPosts).toHaveBeenCalledWith(expect.objectContaining({ runId: ready.runId, themeId: ready.themeId, cited: true }));
  });
  it('shows a waiting trend with its stage, Approve and Skip, and no documents yet', () => {
    const onSkip = vi.fn();
    page(waiting, { yes: <button type="button">Yes, use it</button>, onSkip });
    expect(screen.getByRole('heading', { level: 1, name: 'Zero click search' })).toBeInTheDocument();
    expect(screen.getByText('Needs your OK')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Yes, use it' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Skip Zero click search' }));
    expect(onSkip).toHaveBeenCalled();
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    for (const name of ['Overview', 'Editorial toolkit', 'Channel assets']) expect(screen.getByRole('tab', { name })).toBeEnabled();
    expect(screen.getByRole('tab', { name: 'Editorial toolkit' })).toHaveAttribute('title', 'Reports are written after a trend is approved.');
    expect(screen.getByText('Fewer clicks reach publishers.')).toBeInTheDocument();
    expect(screen.getByText('3 research runs')).toBeInTheDocument();
  });
  it('offers the one next step for a trend whose report is ready', () => {
    const onNext = vi.fn();
    page(ready, { onNext });
    expect(screen.getByText('Report ready')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Make channel assets' }));
    expect(onNext).toHaveBeenCalledWith({ id: 'make-assets', assetId: 'a-report', label: 'Make channel assets' });
    expect(screen.queryByRole('button', { name: /^Skip/ })).toBeNull();
  });
  it('loads the saved evidence only on expansion and keeps supporting links without repeating the summary', async () => {
    const onTab = vi.fn();
    const readStudioAsset = vi.fn(async () => ({ markdown: '# Report\n## Executive Summary\nDuplicate introduction\n## Evidence & Validation\n### Direct Quotes\nA source said this.\n\nhttps://example.org/quoted\n## Top 3 Pain Points\nHard to measure.' }));
    page(ready, { onTab, api: { readStudioAsset } });
    const toggle = screen.getByRole('button', { name: /Evidence & analysis/ });
    expect(readStudioAsset).not.toHaveBeenCalled();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(await screen.findByText('A source said this.')).toBeVisible();
    expect(readStudioAsset).toHaveBeenCalledWith({ assetId: 'a-report' });
    expect(screen.getByText('Hard to measure.')).toBeVisible();
    expect(screen.queryByText('Duplicate introduction')).toBeNull();
    expect(screen.getByRole('link', { name: 'View source on example.org' })).toHaveAttribute('href', 'https://example.org/quoted');
    fireEvent.click(screen.getByRole('button', { name: 'Open original document' }));
    expect(onTab).toHaveBeenCalledWith('report');
    fireEvent.click(toggle);
    expect(screen.queryByText('A source said this.')).toBeNull();
  });
  it('recovers after a failed read and displays a custom document', async () => {
    const readStudioAsset = vi.fn().mockRejectedValueOnce(new Error('Offline')).mockResolvedValue({ markdown: '# Notes\n## Custom section\nEdited quote.' });
    page(ready, { api: { readStudioAsset } });
    fireEvent.click(screen.getByRole('button', { name: /Evidence & analysis/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Edited quote.')).toBeVisible();
  });
  it('keeps legacy report links within Overview alongside toolkit and assets tabs', () => {
    const onTab = vi.fn();
    const { rerender } = page(ready, { onTab, tab: 'report' });
    expect(screen.getByText('Document a-report')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Trends report' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Overview', selected: true })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Back to overview' }));
    expect(onTab).toHaveBeenCalledWith('overview');
    fireEvent.click(screen.getByRole('tab', { name: 'Editorial toolkit' }));
    expect(onTab).toHaveBeenCalledWith('toolkit');
    rerender(<TrendPage card={ready} stage={stageOf(ready, { can: yes })} tab="toolkit" renderDoc={(id) => <p>Document {id}</p>} />);
    expect(screen.getByText('Document a-kit')).toBeInTheDocument();
    rerender(<TrendPage card={ready} stage={stageOf(ready, { can: yes })} tab="assets" renderAssets={(id) => <p>Assets of {id}</p>} />);
    expect(screen.getByText('Assets of a-report')).toBeInTheDocument();
  });
  it('turns confirmed Google updates into a starter toolkit without creating an AI job or a channel asset', () => {
    const readStudioAsset = vi.fn();
    const card = { ...base, editorialFlow: true, stage: 'approved', breakingNews: { officialUpdateId: '123', sources: [{ url: 'https://status.search.google.com/' }] } };
    page(card, { tab: 'toolkit', api: { readStudioAsset } });
    expect(screen.getByRole('article', { name: 'Starter toolkit' })).toHaveTextContent('Zero click search');
    expect(screen.getByRole('link', { name: 'View Google’s announcement' })).toHaveAttribute('href', 'https://status.search.google.com/');
    expect(tabBlocked(card, 'assets')).not.toBe('');
    expect(readStudioAsset).not.toHaveBeenCalled();
  });
  it('gives trend sharing a distinct name and puts existing assets on the tab', () => {
    const onCopyLink = vi.fn(); const onTab = vi.fn();
    page({ ...ready, assetCount: 15 }, { tab: 'report', onCopyLink, onTab, onNext: vi.fn() });
    const reportTab = screen.getByRole('tab', { name: 'Overview' });
    expect(screen.queryByRole('button', { name: 'Open channel assets' })).toBeNull();
    expect(screen.getByRole('tab', { name: 'Channel assets, 15 files' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Copy trend link' }));
    expect(onCopyLink).toHaveBeenCalledOnce();
    fireEvent.keyDown(reportTab, { key: 'End' });
    expect(onTab).toHaveBeenCalledWith('assets');
    expect(screen.getByRole('tab', { name: 'Channel assets, 15 files' })).toHaveFocus();
  });
  it('falls back to Overview for an unavailable legacy report', () => {
    page(waiting, { tab: 'report' });
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText(/^Document a-/)).toBeNull();
  });
  it('lets a recurring trend switch research runs', () => {
    const onRun = vi.fn();
    page(ready, { runs: [ready, { ...waiting, runId: 'newer', discoveredAt: '2026-10-21T10:00:00.000Z' }], onRun });
    fireEvent.change(screen.getByRole('combobox', { name: 'Research run' }), { target: { value: 'newer' } });
    expect(onRun).toHaveBeenCalledWith('newer');
  });
  it('lists the channels using it', () => {
    page(ready, { uses: [{ channelId: 'blog', name: 'Semrush Blog', link: 'https://example.com/post' }, { channelId: 'social', name: 'Social', link: '' }] });
    expect(screen.getByText('Semrush Blog')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open link/ })).toHaveAttribute('href', 'https://example.com/post');
    expect(screen.getByText('No link yet')).toBeInTheDocument();
  });
});

describe('trend page helpers', () => {
  it('maps documents to tabs and back', () => {
    expect(docOf(ready, 'report').id).toBe('a-report');
    expect(docOf(ready, 'toolkit').id).toBe('a-kit');
    expect(tabOfDoc({ deliverableId: 'editorial-toolkit' })).toBe('toolkit');
    expect(tabOfDoc({ deliverableId: 'evidence-report' })).toBe('report');
  });
  it('says why a tab is empty', () => {
    expect(tabBlocked(ready, 'assets')).toBe('');
    expect(tabBlocked({ ...waiting, stage: 'passed' }, 'report')).toMatch(/skipped/);
    expect(tabBlocked({ ...waiting, stage: 'production' }, 'toolkit')).toMatch(/still being written/);
  });
});

describe('trend addresses', () => {
  it('reads a tab and a run from the address', () => {
    expect(parseHash('#/trend/theme-1/overview')).toEqual({ kind: 'trend', id: 'theme-1', tab: 'overview' });
    expect(parseHash('#/trend/theme-1/assets?run=research-2')).toEqual({ kind: 'trend', id: 'theme-1', tab: 'assets', run: 'research-2' });
    expect(parseRoute('#/trend/theme-1/toolkit')).toEqual({ kind: 'trend', id: 'theme-1', tab: 'toolkit' });
  });
  it('keeps the share link people already have', () => {
    expect(parseHash('#/trend/theme-1')).toEqual({ kind: 'trend', id: 'theme-1' });
  });
  it('refuses a tab it does not know', () => {
    expect(parseHash('#/trend/theme-1/settings')).toBeNull();
  });
  it('writes the address of an open trend page', () => {
    expect(hashForRoute({ kind: 'trend', id: 'theme-1', tab: 'overview' })).toBe('#/trend/theme-1/overview');
    expect(hashForRoute({ kind: 'trend', id: 'theme-1', tab: 'report', run: 'research-2' })).toBe('#/trend/theme-1/report?run=research-2');
    expect(hashForRoute({ kind: 'trend', id: 'theme-1' })).toBe('#/trend/theme-1');
  });
});

it('opens the evidence for a numbered citation without exposing research identifiers', () => {
  page({ ...waiting, description: 'Practitioners discussed this (c8).', sourceGroups:{ c8:[{author:'Sam',platform:'linkedin',url:'https://linkedin.com/posts/a'}] } });
  expect(screen.queryByText(/c8/)).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'Show source 1'}));
  expect(screen.getByRole('link',{name:/Sam/})).toHaveAttribute('href','https://linkedin.com/posts/a');
});

it('numbers mixed citations once across descriptions, changes and reasons, dropping unverified identifiers', () => {
  const one = { url: 'https://x.com/sam/status/9', author: 'Sam' };
  const two = { url: 'https://linkedin.com/posts/abc', author: 'Alex' };
  page({ ...ready, description: 'Observation: Lower traffic (c33 p20; c45). Inference: More tests needed (evidence-missing).',
    judgement: { change: 'The sample grew (evidence-cd50e501ab60385eb07fb1ec).', reason: 'The author shared data at https://x.com/sam/status/9.' },
    sourceGroups: { c33: [one], c45: [two], 'evidence-cd50e501ab60385eb07fb1ec': [two], [one.url]: [one], c1: [{url:'javascript:alert(1)'}] } });
  expect(screen.getByRole('tabpanel')).not.toHaveTextContent(/c33|p20|c45|evidence-|https:|javascript:/);
  expect(screen.getAllByRole('button', { name: 'Show source 1' })).toHaveLength(2);
  expect(screen.getAllByRole('button', { name: 'Show source 2' })).toHaveLength(2);
  expect(screen.queryByText('Source 3 · 1 post')).toBeNull();
  fireEvent.click(screen.getAllByRole('button', { name: 'Show source 2' })[1]);
  expect(screen.getByRole('link', { name: /Alex/ })).toHaveAttribute('href', two.url);
});

it('folds duplicate change copy and its sources into the description without an empty heading', () => {
  const post = { url: 'https://x.com/sam/status/9', author: 'Sam' };
  page({ ...ready, description: 'Traffic changed.', judgement: { change: 'Traffic changed (c8).', reason: 'Traffic changed.' }, sourceGroups: { c8: [post] } });
  expect(screen.queryByRole('heading', { name: 'What changed' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Show source 1' })).toBeVisible();
});

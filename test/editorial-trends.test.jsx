// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { EditorialTrends, RecommendedTrends } from '../src/renderer/src/editorial-trends.jsx';

afterEach(cleanup);

it('lists recurring appearances once while retaining the same title in another program', () => {
  const first = { key: 'today:gsc', themeId: 'gsc', programId: 'search', name: 'GSC CTR', stage: 'approved' };
  const old = { ...first, key: 'yesterday:gsc', themeId: 'gsc-old' };
  const other = { ...first, key: 'today:other', themeId: 'gsc-other', programId: 'other' };
  const onOpen = vi.fn();
  render(<EditorialTrends cards={[first, old, other]} trendOf={() => null} filters={{ query: '' }} onOpen={onOpen} />);
  expect(screen.getByRole('status')).toHaveTextContent('Showing 2 of 2 trends');
  const rows = within(screen.getByRole('table')).getAllByRole('button', { name: 'GSC CTR' });
  fireEvent.click(rows[0]);
  expect(onOpen).toHaveBeenCalledWith(first);
});

it('renders a brief recommendation and lets the paired card focus on the original post', () => {
  const now = Date.parse('2026-12-11T14:00:00Z');
  const target = { id: 'gsc' };
  const data = {
    recommendations: [{ target, kind: 'recent', title: 'GSC CTR', change: 'Reporting changed (a6ef0d6e, d6910e00).',
      reason: 'Observation: Two teams shared tests (c19 p54; evidence-a). Inference: this could change reporting.' }],
    conversations: [{ target, key: 'post', platform: 'x', url: 'https://x.com/research/status/54', by: 'Maya', at: '2026-12-11T12:00:00Z',
      expiresAt: '2026-12-14T12:00:00Z', text: 'Here is our test.', context: 'Observation: This repeated text belongs on the trend.' }],
  };
  render(<RecommendedTrends briefing={{ data, now }} canOpen={() => true} onOpen={() => {}} />);
  expect(screen.getByText('Reporting changed.')).toBeVisible();
  expect(screen.getByText('Two teams shared tests.')).toBeVisible();
  expect(screen.getByText('Here is our test.')).toBeVisible();
  expect(screen.getByRole('region', { name: 'Recommended trends' })).not.toHaveTextContent(/a6ef0d6e|evidence-a|Observation:|repeated text/);
});

it('preserves feed order and keeps editor review accessible', () => {
  const first = { key: 'run:first', themeId: 'theme-first', name: 'First seen', stage: 'approved', evidenceCount: 10, description: 'A fresh discussion.' };
  const second = { key: 'run:second', themeId: 'theme-second', name: 'Earlier story', stage: 'approved', evidenceCount: 12, description: 'A new change.' };
  const third = { key: 'run:third', themeId: 'theme-third', name: 'Review coverage', stage: 'potential', description: 'A claim to verify.' };
  const onOpen = vi.fn();
  render(<EditorialTrends cards={[first, second, third]} trendOf={card => ({ momentum: card === second ? 'rising' : 'new', spark: [4, 6, 12], latestSharePct: 1.2 })}
    filters={{ query: '' }} onFilters={() => {}} viewer={{ prefs: { followedTrends: ['theme-first'] } }} onOpen={onOpen} />);
  const table = screen.getByRole('table');
  const trendOrder = within(table).getAllByRole('rowheader').filter(node => node.getAttribute('scope') === 'row').map(node => node.textContent);
  expect(trendOrder[0]).toContain('First seen');
  expect(trendOrder[1]).toContain('Earlier story');
  expect(within(table).getByText('Needs editor review')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Following/ })).not.toBeInTheDocument();
  fireEvent.click(within(table).getByRole('button', { name: 'First seen' }));
  expect(onOpen).toHaveBeenCalledWith(first);
});

it('does not present an official announcement as a measured share of social posts', () => {
  const card = { key: 'official:google', themeId: 'theme-google', name: 'Official update', stage: 'approved', evidenceCount: 1,
    platforms: ['google'], editorialFlow: true, breakingNews: { officialUpdateId: 'google' } };
  render(<EditorialTrends cards={[card]} trendOf={() => ({ latestSharePct: 100, latestPosts: 1, spark: [1] })}
    filters={{ query: '' }} onFilters={() => {}} viewer={{}} onOpen={() => {}} />);
  const row = screen.getByRole('row', { name: /Official update/ });
  expect(within(row).getByText('Confirmed by Google')).toBeInTheDocument();
  expect(within(row).getByText('Available to the team')).toBeInTheDocument();
  expect(within(row).queryByText('100%')).not.toBeInTheDocument();
  expect(within(row).queryByRole('img', { name: /Posts by run/ })).not.toBeInTheDocument();
});

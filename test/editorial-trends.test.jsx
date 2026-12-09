// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { EditorialTrends } from '../src/renderer/src/editorial-trends.jsx';

afterEach(cleanup);

it('preserves feed order and keeps editor review and followed trends accessible', () => {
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
  fireEvent.click(screen.getByRole('button', { name: /Following/ }));
  expect(within(table).queryByRole('button', { name: 'Earlier story' })).not.toBeInTheDocument();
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

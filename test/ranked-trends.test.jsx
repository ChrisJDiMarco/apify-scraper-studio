// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { RankedTrends } from '../src/renderer/src/ranked-trends.jsx';

afterEach(cleanup);

it('ranks scored trends on the main list and keeps unscored and followed trends accessible', () => {
  const first = { key: 'run:first', themeId: 'theme-first', name: 'First seen', stage: 'approved', evidenceCount: 10, description: 'A fresh discussion.' };
  const second = { key: 'run:second', themeId: 'theme-second', name: 'Best opportunity', stage: 'approved', evidenceCount: 12, description: 'A new change.' };
  const third = { key: 'run:third', themeId: 'theme-third', name: 'Review coverage', stage: 'potential', description: 'A claim to verify.' };
  const entries = new Map([[first.key, { score: 59, own: 1, mentions: 20 }], [second.key, { score: 82, own: 1, mentions: 22, action: { platform: 'linkedin', url: 'https://www.linkedin.com/posts/example' } }]]);
  const onOpen = vi.fn();
  render(<RankedTrends cards={[first, second, third]} trendOf={card => ({ momentum: card === second ? 'rising' : 'new', spark: [4, 6, 12], latestSharePct: 1.2 })}
    entries={entries} filters={{ query: '' }} onFilters={() => {}} viewer={{ prefs: { followedTrends: ['theme-first'] } }} onOpen={onOpen} />);
  const table = screen.getByRole('table');
  const trendOrder = within(table).getAllByRole('rowheader').filter(node => node.getAttribute('scope') === 'row').map(node => node.textContent);
  expect(trendOrder[0]).toContain('Best opportunity');
  expect(trendOrder[1]).toContain('First seen');
  expect(within(table).getByText('More data needed')).toBeInTheDocument();
  expect(within(table).getByRole('link', { name: 'Review LinkedIn discussion' })).toHaveAttribute('href', 'https://www.linkedin.com/posts/example');
  fireEvent.click(screen.getByRole('button', { name: /Following/ }));
  expect(within(table).queryByRole('button', { name: 'Best opportunity' })).not.toBeInTheDocument();
  fireEvent.click(within(table).getByRole('button', { name: 'First seen' }));
  expect(onOpen).toHaveBeenCalledWith(first);
});

it('does not present an official announcement as a measured share of social posts', () => {
  const card = { key: 'official:google', themeId: 'theme-google', name: 'Official update', stage: 'approved', evidenceCount: 1, platforms: ['google'] };
  render(<RankedTrends cards={[card]} trendOf={() => ({ latestSharePct: 100, latestPosts: 1, spark: [1] })}
    entries={new Map()} filters={{ query: '' }} onFilters={() => {}} viewer={{}} onOpen={() => {}} />);
  const row = screen.getByRole('row', { name: /Official update/ });
  expect(within(row).queryByText('100%')).not.toBeInTheDocument();
  expect(within(row).queryByRole('img', { name: /Posts by run/ })).not.toBeInTheDocument();
});

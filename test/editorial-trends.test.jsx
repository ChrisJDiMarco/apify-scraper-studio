// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { EditorialTrends, RecommendedTrends } from '../src/renderer/src/editorial-trends.jsx';

afterEach(cleanup);

it('groups category spellings and includes all their trends when filtering', () => {
  const cards = ['Analytics & Attribution', ' Analytics  and Attribution ', 'Content Strategy', 'Content strategy'].map((category, index) => ({
    category, key: String(index), themeId: String(index), name: 'Trend ' + index, stage: 'approved',
  }));
  render(<EditorialTrends cards={cards} onOpen={vi.fn()} />);
  const picker = screen.getByRole('combobox', { name: 'Category' });
  expect([...picker.options].map(option => option.text)).toEqual(['All categories', 'Analytics & Attribution', 'Content Strategy']);
  fireEvent.change(picker, { target: { value: 'Analytics & Attribution' } });
  expect(screen.getAllByRole('article').map(node => node.getAttribute('aria-label'))).toEqual(['Trend 0', 'Trend 1']);
  fireEvent.change(picker, { target: { value: 'Content Strategy' } });
  expect(screen.getAllByRole('article').map(node => node.getAttribute('aria-label'))).toEqual(['Trend 2', 'Trend 3']);
});

it('lists recurring appearances once while retaining the same title in another program', () => {
  const first = { key: 'today:gsc', themeId: 'gsc', programId: 'search', name: 'GSC CTR', stage: 'approved' };
  const old = { ...first, key: 'yesterday:gsc', themeId: 'gsc-old' };
  const other = { ...first, key: 'today:other', themeId: 'gsc-other', programId: 'other' };
  const onOpen = vi.fn();
  render(<EditorialTrends cards={[first, old, other]} trendOf={() => null} onOpen={onOpen} />);
  expect(screen.getByRole('status')).toHaveTextContent('2 trends');
  const rows = within(screen.getByRole('region', { name: 'All trends' })).getAllByRole('button', { name: 'GSC CTR' });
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

it('preserves feed order and omits trends held in history', () => {
  const first = { key: 'run:first', themeId: 'theme-first', name: 'First seen', stage: 'approved', evidenceCount: 10, description: 'A fresh discussion.' };
  const second = { key: 'run:second', themeId: 'theme-second', name: 'Earlier story', stage: 'approved', evidenceCount: 12, description: 'A new change.' };
  const third = { key: 'run:third', themeId: 'theme-third', name: 'Review coverage', stage: 'potential', description: 'A claim to verify.' };
  const onOpen = vi.fn();
  render(<EditorialTrends cards={[first, second, third]} trendOf={card => ({ momentum: card === second ? 'rising' : 'new', spark: [4, 6, 12], latestSharePct: 1.2 })}
    viewer={{ prefs: { followedTrends: ['theme-first'] } }} onOpen={onOpen} />);
  const feed = screen.getByRole('region', { name: 'All trends' });
  expect(within(feed).getAllByRole('article').map(node => node.getAttribute('aria-label'))).toEqual(['First seen', 'Earlier story']);
  expect(within(feed).queryByText('Review coverage')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Following|Needs editor review/ })).not.toBeInTheDocument();
  fireEvent.click(within(feed).getByRole('button', { name: 'First seen' }));
  expect(onOpen).toHaveBeenCalledWith(first);
});

it('does not present an official announcement as a measured share of social posts', () => {
  const card = { key: 'official:google', themeId: 'theme-google', name: 'Official update', stage: 'approved', evidenceCount: 1,
    platforms: ['google'], editorialFlow: true, breakingNews: { officialUpdateId: 'google' } };
  render(<EditorialTrends cards={[card]} trendOf={() => ({ latestSharePct: 100, latestPosts: 1, spark: [1] })}
    viewer={{}} onOpen={() => {}} />);
  const row = screen.getByRole('article', { name: 'Official update' });
  expect(within(row).getByText('Confirmed by Google')).toBeInTheDocument();
  expect(within(row).getByText('Available to the team')).toBeInTheDocument();
  expect(within(row).queryByText('100%')).not.toBeInTheDocument();
  expect(within(row).queryByRole('img', { name: /Posts by run/ })).not.toBeInTheDocument();
});

it('links recommendations to the right evidence, hides an unavailable score, and preserves zero', () => {
  const target = { id: 'first' };
  const url = 'https://x.com/reporter/status/2';
  const more = 'https://www.linkedin.com/posts/reviewer';
  const data = {
    recommendations: [{ target, kind: 'development', title: 'Daily change',
      change: 'Visibility changed (c33, evidence-missing).', reason: 'Two teams ran independent tests (evidence-cd50e501ab60385eb07fb1ec).',
      sourceGroups: { c33: [{ url }], 'evidence-cd50e501ab60385eb07fb1ec': [{ url: more }] } }],
    ranked: [{ target, score: null, reason: 'Insufficient comparable data' }],
  };
  const feed = () => <RecommendedTrends briefing={{ data, now: Date.now() }} canOpen={() => true} onOpen={() => {}} />;
  const { rerender } = render(feed());
  expect(screen.getByRole('link', { name: 'Open source 1' })).toHaveAttribute('href', url);
  expect(screen.getByRole('link', { name: 'Open source 2' })).toHaveAttribute('href', more);
  expect(screen.getByRole('article')).not.toHaveTextContent(/evidence-|c33|Opportunity score|Insufficient/);
  data.ranked[0] = { target, score: 0, reason: 'Measured opportunity' };
  rerender(feed());
  expect(screen.getByText('0/100')).toBeVisible();
});

it('explains official news before the next scan without implying zero interest', () => {
  const row = { kind: 'official', title: 'January 2027 core update', target: { id: 'google' },
    change: 'Announced today.', conversationCoverage: 'before', toolkitStatus: 'Preparing full toolkit' };
  render(<RecommendedTrends briefing={{ data: { recommendations: [row] }, now: Date.now() }} canOpen={() => true} onOpen={vi.fn()} />);
  expect(screen.getByText('Last scan predates the announcement')).toBeVisible();
  expect(screen.getByText('Preparing full toolkit')).toBeVisible();
  expect(screen.queryByText('0')).not.toBeInTheDocument();
});

it('ranks Tuesday’s picks after filtering by local date and opens the saved report for that appearance', () => {
  const pick = (day, title, priority, id = title) => ({
    title, priority, at: new Date(2026, 11, day, 0, 0).toISOString(), kind: 'new', sourceCount: 3,
    target: { id, runId: String(day) }, programId: 'p', toolkitStatus: 'Full toolkit ready',
  });
  const recommendationHistory = [pick(9, 'Wednesday', 85), pick(8, 'Last Tuesday', 99), pick(15, 'Today’s news', 45),
    pick(10, 'Earlier version', 95, 'repeat'), pick(13, 'Update', 60, 'repeat'), pick(12, 'Update', 50), pick(-20, 'Old', 100)];
  const onOpen = vi.fn();
  render(<RecommendedTrends briefing={{ now: +new Date(2026, 11, 15, 10), data: { recommendationHistory } }} canOpen={() => true} onOpen={onOpen} />);
  const titles = () => screen.getAllByRole('article').map(node => node.getAttribute('aria-label'));
  const choose = name => fireEvent.click(screen.getByRole('button', { name }));
  expect(titles()).toEqual(['Wednesday', 'Update', 'Today’s news']);
  choose('Today');
  expect(titles()).toEqual(['Today’s news']);
  choose('Last 30 days');
  expect(titles()).toEqual(['Last Tuesday', 'Wednesday', 'Update', 'Today’s news']);
  choose('Custom range');
  fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-10' } });
  expect(titles()).toEqual(['Earlier version', 'Wednesday']);
  fireEvent.click(within(screen.getByRole('article', { name: 'Earlier version' })).getByText('Open toolkit'));
  expect(onOpen).toHaveBeenCalledWith({ id: 'repeat', runId: '10', tab: 'toolkit' });
  fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-12' } });
  expect(screen.getByRole('status')).toHaveTextContent('Choose a start date');
  choose('Last 7 days');
  expect(titles()).toEqual(['Wednesday', 'Update', 'Today’s news']);
});

// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ConversationOpportunities, MarketAttention, trendMarketSignals } from '../src/renderer/src/market-briefing.jsx';
import opportunities from '../src/shared/trend-opportunity.js';

const clock = Date.parse('2026-12-09T18:00:00.000Z');
const hoursAgo = value => new Date(clock - value * 3600000).toISOString();
afterEach(cleanup);

it('selects fresh direct conversations across collected platforms, omitting duplicates, comments and own posts', () => {
  const post = (platform, url, hours, extra = {}) => ({ platform, url, publishedAt: hoursAgo(hours), author: 'Maya', text: 'An opportunity to discuss research', ...extra });
  const rows = opportunities.freshConversations([
    post('x', 'https://x.com/maya/status/1', 1),
    post('x', 'https://twitter.com/maya/status/1', 1),
    post('linkedin', 'https://www.linkedin.com/feed/update/urn:li:activity:317', 6),
    post('reddit', 'https://www.reddit.com/r/seo/comments/abc24/hello/', 25),
    post('reddit', 'https://www.reddit.com/r/seo/comments/abc24/hello/abcdef/', 2),
    post('x', 'https://x.com/maya/status/44', 168),
    post('x', 'https://x.com/own/status/66', 4, { author: 'My Brand' }),
    post('x', 'https://x.com/maya/status/88', 2, { type: 'comment' }),
    post('linkedin', 'https://www.linkedin.com/posts/testing', 72),
    post('linkedin', 'https://evil.example/posts/testing', 1),
  ], clock, ['My Brand']);
  expect(rows.map(row => row.platform)).toEqual(['x', 'linkedin', 'reddit']);
  expect(rows[0].expiresAt).toBe(hoursAgo(-71));
});

it('shows urgent and actionable items independently of numeric opportunity rankings and expires stale cards', () => {
  const target = { kind: 'trend', id: 'trend-a', page: 'trends' };
  const active = { key: 'fresh', target, platform: 'x', url: 'https://x.com/maya/status/1', at: hoursAgo(2), expiresAt: hoursAgo(-70), by: 'Maya', text: 'A fresh post', trend: 'Reporting workflows' };
  const data = { news: [{ key: 'news', kind: 'breaking', title: 'Time-sensitive release', at: hoursAgo(3), target }],
    conversations: [active, { ...active, key: 'old', at: hoursAgo(168), expiresAt: hoursAgo(96), text: 'Stale post' }],
    ranked: [{ target, score: 81, trend: active.trend, reason: 'A comparable sample' }],
    publications: { 'trend-a': { id: 'publication-a', count: 1 } } };
  const open = vi.fn();
  const results = vi.fn();
  render(<><MarketAttention briefing={{ data, now: clock }} onOpen={open} />
    <ConversationOpportunities briefing={{ data, now: clock }} onOpen={open} onOpenResults={results} showRanks /></>);
  fireEvent.click(screen.getByRole('button', { name: 'Read the update' }));
  expect(open).toHaveBeenCalledWith(target);
  const feed = screen.getByRole('region', { name: 'Share of Voice opportunities' });
  expect(within(feed).getByRole('link', { name: 'Open X post' })).toHaveAttribute('href', active.url);
  expect(within(feed).queryByText('Stale post')).not.toBeInTheDocument();
  expect(within(feed).getByText('81/100')).toBeVisible();
  expect(trendMarketSignals({ data, now: clock }).get(target.id)).toMatchObject({ count: 1, score: 81 });
  fireEvent.click(within(feed).getByRole('button', { name: /View results/ }));
  expect(results).toHaveBeenCalledWith('publication-a');
});

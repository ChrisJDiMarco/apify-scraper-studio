// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ConversationOpportunities, MarketAttention } from '../src/renderer/src/market-briefing.jsx';
import opportunities from '../src/shared/market-conversations.js';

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

it('opens urgent updates, groups related conversations, filters platforms and excludes expired posts', () => {
  const target = { kind: 'trend', id: 'trend-a', page: 'trends' };
  const fresh = { key: 'fresh', target, platform: 'x', url: 'https://x.com/maya/status/1', at: hoursAgo(2), expiresAt: hoursAgo(-70), by: 'Maya', text: 'A fresh post', trend: 'Reporting workflows' };
  const related = { ...fresh, key: 'related', platform: 'reddit', url: 'https://www.reddit.com/r/seo/comments/abc24/hello/', text: 'A related post' };
  const stale = { ...fresh, key: 'stale', expiresAt: hoursAgo(2), text: 'A stale post' };
  const data = { news: [{ key: 'update', kind: 'official', title: 'Time-sensitive release', at: hoursAgo(3), target }],
    conversations: [fresh, related, stale] };
  const open = vi.fn();
  render(<><MarketAttention briefing={{ data, now: clock }} onOpen={open} />
    <ConversationOpportunities briefing={{ data, now: clock }} onOpen={open} /></>);
  fireEvent.click(screen.getByRole('button', { name: 'Read the update' }));
  expect(open).toHaveBeenCalledWith(target);
  const feed = screen.getByRole('region', { name: 'Share of Voice opportunities' });
  const source = within(feed).getByRole('link', { name: 'Open post on X' });
  expect(source).toHaveAttribute('href', fresh.url);
  expect(source).toHaveAttribute('target', '_blank');
  expect(within(feed).getAllByRole('figure')).toHaveLength(1);
  const more = within(feed).getByText('+1 related').closest('details');
  expect(within(more).getByRole('link', { name: 'Join on Reddit', hidden: true })).toHaveAttribute('href', related.url);
  expect(within(feed).queryByText('A stale post')).not.toBeInTheDocument();
  fireEvent.click(within(feed).getByRole('button', { name: 'Show all 2 opportunities' }));
  expect(within(feed).getAllByRole('figure')).toHaveLength(2);
  fireEvent.click(within(feed).getByRole('button', { name: 'Reddit' }));
  expect(within(feed).getAllByRole('figure')).toHaveLength(1);
  expect(within(feed).queryByText('A fresh post')).not.toBeInTheDocument();
});

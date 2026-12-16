// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ConversationOpportunities, MarketAttention, trendMarketSignals, useMarketBriefing } from '../src/renderer/src/market-briefing.jsx';
import { forgetShareOfVoice, MARKET_STORAGE_KEY } from '../src/renderer/src/share-of-voice-cache.js';
import { TrendPosts } from '../src/renderer/src/trend-pulse.jsx';
import opportunities from '../src/shared/trend-opportunity.js';

const clock = Date.parse('2026-12-09T18:00:00.000Z');
const hoursAgo = value => new Date(clock - value * 3600000).toISOString();
afterEach(() => { cleanup(); sessionStorage.clear(); });

it('reuses only the current viewer, workspace and scan while refreshing, then clears cached conversations on logout', async () => {
  const data = { news: [], conversations: [{ text: 'Only in my workspace' }] };
  const refresh = Promise.withResolvers();
  const api = { readMarketBriefing: vi.fn().mockResolvedValueOnce(data).mockReturnValue(refresh.promise) };
  const options = { api, enabled: true, persist: true, scope: 'me-workspace-a', revision: 'scan-a' };
  const open = () => renderHook(useMarketBriefing, { initialProps: options });
  const first = open();
  await waitFor(() => expect(first.result.current.data).toEqual(data));
  first.unmount();
  const reopened = open();
  expect(reopened.result.current.data).toEqual(data);
  reopened.rerender({ ...options, scope: 'me-workspace-b' });
  expect(reopened.result.current.data).toBeUndefined();
  reopened.rerender({ ...options, revision: 'scan-b' });
  expect(reopened.result.current.data).toBeUndefined();
  await act(() => refresh.reject(new Error('Unavailable')));
  expect(reopened.result.current.error).toBe(true);
  expect(reopened.result.current.data).toBeUndefined();
  expect(sessionStorage.getItem(MARKET_STORAGE_KEY)).toContain('Only in my workspace');
  forgetShareOfVoice();
  expect(sessionStorage.getItem(MARKET_STORAGE_KEY)).toBeNull();
});

it('labels the weighted signal from a saved post as a score', async () => {
  const api = { readTrendPosts: async () => [{ text: 'Social discussion', engagement: 103.14, platform: 'x' }] };
  render(<TrendPosts api={api} card={{ themeId: 'score-test' }} />);
  fireEvent.click(screen.getByRole('button', { name: 'Show 2 real posts' }));
  expect(await screen.findByText('Weighted engagement score 103.14')).toBeVisible();
});

it('counts matching opportunities, recent posts and unique trends after both filters, including zero results', () => {
  const conversations = [['A', 'x', 2], ['B', 'reddit', 3], ['B', 'reddit', 26], ['C', 'reddit', 36], ['A', 'x', 1]].map(([id, platform, age], index) => ({
    key: String(index), target: { id }, trend: id, platform, at: hoursAgo(age), expiresAt: hoursAgo(age - 72), text: 'Collected post',
  }));
  const ranked = ['A', 'B', 'C'].map((id, i) => ({ target: { id }, trend: id, score: i === 2 ? null : 88 - i }));
  render(<ConversationOpportunities briefing={{ data: { conversations, ranked }, now: clock }} showRanks />);
  const totals = () => screen.getAllByRole('definition').map(node => Number(node.firstChild.textContent));
  expect(totals()).toEqual([5, 3, 3]);
  fireEvent.click(screen.getByRole('button', { name: 'Reddit' }));
  expect(totals()).toEqual([3, 1, 2]);
  expect(screen.queryByText('88/100')).not.toBeInTheDocument();
  expect(screen.getByText('87/100')).toBeVisible();
  fireEvent.change(screen.getByRole('combobox', { name: 'Trend' }), { target: { value: 'B' } });
  expect(totals()).toEqual([2, 1, 1]);
  fireEvent.click(screen.getByRole('button', { name: 'X' }));
  expect(totals()).toEqual([0, 0, 0]);
  expect(screen.getByText('No conversations match these filters')).toBeVisible();
  expect(screen.queryByText('87/100')).not.toBeInTheDocument();
});

it('summarizes the Home lead while keeping its full trend one click away', () => {
  const target = { kind: 'trend', id: 'maps', page: 'trends' };
  const lead = { kind: 'recent', at: hoursAgo(12), title: 'Map Pack Review Signal Breakdown', target, sourceCount: 8,
    sourceGroups: { c19: [{ url: 'https://x.com/seo/status/54' }] },
    detail: 'Observation: local practitioners report that review volume does not decide Maps rank (c19 p54; evidence-a). Richmond HVAC results varied. Inference: The ranking factors are unclear. Proposal: Try benchmarking. Limits: Small studies.' };
  const onOpen = vi.fn();
  render(<MarketAttention briefing={{ data: { news: [], lead }, now: clock }} lead onOpen={onOpen} />);
  const card = screen.getByRole('region', { name: lead.title });
  expect(within(card).getByText('Local practitioners report that review volume does not decide Maps rank. Richmond HVAC results varied.')).toBeVisible();
  expect(within(card).getByText('8 sources cited by research')).toBeVisible();
  expect(within(card).getByRole('link', { name: 'Open source 1' })).toHaveAttribute('href', 'https://x.com/seo/status/54');
  expect(card).not.toHaveTextContent(/c19|Inference:|Proposal:/);
  fireEvent.click(within(card).getByRole('button', { name: 'Open trend' }));
  expect(onOpen).toHaveBeenCalledWith(target);
});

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
  const feed = screen.getByRole('region', { name: 'Share of Conversation opportunities' });
  const source = within(feed).getByRole('link', { name: 'Open post on X' });
  expect(source).toHaveAttribute('href', active.url);
  expect(source).toHaveAttribute('target', '_blank');
  const preview = within(feed).getByRole('figure');
  expect(within(preview).getByText('Maya')).toBeVisible();
  expect(preview.querySelector('img')).toHaveAttribute('src', expect.stringContaining('market-x.png'));
  expect(within(feed).queryByText('Stale post')).not.toBeInTheDocument();
  expect(within(feed).getByText('81/100')).toBeVisible();
  expect(trendMarketSignals({ data, now: clock }).get(target.id)).toMatchObject({ count: 1, score: 81 });
  fireEvent.click(within(feed).getByRole('button', { name: /View results/ }));
  expect(results).toHaveBeenCalledWith('publication-a');
});

it('offers a direct source for public examples and groups related posts in the compact view', () => {
  const recent = { target: { kind: 'trend', id: 'trend-a' }, at: hoursAgo(2), expiresAt: hoursAgo(-70), trend: 'Reporting workflows' };
  const publicExample = { title: 'Share a reporting checklist', reason: 'Compare with your own export.' };
  const data = { sample: true, conversations: [
    { ...recent, key: 'first', platform: 'reddit', url: 'https://www.reddit.com/r/seo/comments/abc24/hello/', by: 'Maya', text: 'A fresh thread', publicExample },
    { ...recent, key: 'related', platform: 'x', url: 'https://x.com/editor/status/2', by: 'An editor', text: 'A related post', publicExample },
    { ...recent, key: 'fictional', target: { kind: 'trend', id: 'trend-b' }, platform: 'x', url: 'https://x.com/sample/status/1', text: 'A fictional post', trend: 'Sample topic' },
  ] };
  render(<ConversationOpportunities briefing={{ data, now: clock }} compact />);
  expect(screen.getAllByRole('figure')).toHaveLength(2);
  expect(screen.getByRole('link', { name: 'Join on Reddit' })).toHaveAttribute('href', data.conversations[0].url);
  expect(screen.getByRole('button', { name: 'Preview conversation' })).toBeVisible();
  const related = screen.getByText('+1 related').closest('details');
  expect(related).not.toHaveAttribute('open');
  expect(within(related).getByRole('link', { name: 'Open post on X' })).toHaveAttribute('href', data.conversations[1].url);
  fireEvent.click(screen.getByRole('button', { name: 'Show all 3 opportunities' }));
  expect(screen.getAllByRole('figure')).toHaveLength(3);
  expect(screen.getByRole('link', { name: 'Open post on X' })).toHaveAttribute('href', data.conversations[1].url);
});

it('routes compact opportunities with platform and related trend without expanding Home', () => {
  const all = vi.fn();
  const conversations = Array.from({length:6},(_,i) => ({key:String(i),at:hoursAgo(2),expiresAt:hoursAgo(-70),target:{kind:'trend',id:'t'+(i%4)},trend:'Story '+(i%4),platform:i===5?'reddit':'x',text:'Post '+i,url:'https://x.com/a/status/'+i}));
  render(<ConversationOpportunities briefing={{data:{conversations},now:clock,all}} compact />);
  fireEvent.click(screen.getByRole('button',{name:'X'}));
  fireEvent.click(screen.getByRole('button',{name:'+1 related'}));
  expect(all).toHaveBeenCalledWith('x','t0');
  fireEvent.click(screen.getByRole('button',{name:'Show all 5 opportunities'}));
  expect(all).toHaveBeenCalledWith('x');
  expect(screen.getAllByRole('figure')).toHaveLength(3);
});

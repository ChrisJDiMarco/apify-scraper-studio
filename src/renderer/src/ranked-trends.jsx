import React, { useState } from 'react';
import { ArrowRight, ArrowUpRight, Bell, Search } from 'lucide-react';
import { MomentumBadge, MOMENTUM_COPY, Sparkline } from './trend-pulse.jsx';
import { stageOf } from './trend-stage.js';
import { can, writeProps } from './viewer.js';
import { number } from './ui.jsx';
import { ShowMore } from './trend-kanban.jsx';
import { PAGE } from './trend-filters.js';
import './ranked-trends.css';

const FILTERS = ['new', 'rising', 'steady', 'fading'];

export function RankedTrends({ cards, trendOf, entries, loading, scoreError, onRetryScores, filters, onFilters, onOpen, onWrite, onReview, viewer, busy }) {
  const [momentum, setMomentum] = useState('all');
  const [category, setCategory] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const followed = new Set(viewer?.prefs?.followedTrends || []);
  const editor = can(viewer, 'decideResearchTheme');
  const writer = can(viewer, 'approveResearchThemes') && can(viewer, 'continueResearchRun');
  const categories = [...new Set(cards.map(card => card.category).filter(Boolean))].sort();
  const rows = cards.filter(card => !['passed', 'archived'].includes(card.stage)).map(card => {
    const observed = trendOf(card);
    const entry = entries.get(card.key);
    return { card, observed, entry, score: entry?.score ?? null, momentum: observed?.momentum || (card.detectionCount === 1 ? 'new' : null) };
  });
  const matches = rows.filter(row => (momentum === 'all' || (momentum === 'following' ? followed.has(row.card.themeId) : row.momentum === momentum)) && (!category || row.card.category === category));
  const order = (a, b) => (b.score ?? -1) - (a.score ?? -1) || Number(Boolean(b.entry?.urgent)) - Number(Boolean(a.entry?.urgent)) ||
    (b.card.priorityScore ?? -1) - (a.card.priorityScore ?? -1) || String(b.card.discoveredAt).localeCompare(String(a.card.discoveredAt)) || a.card.name.localeCompare(b.card.name);
  const active = matches.filter(row => row.momentum !== 'fading' || (row.observed?.momentumBasis?.missedRuns || 0) < 2);
  const fading = matches.filter(row => row.momentum === 'fading' && row.observed?.momentumBasis?.missedRuns >= 2);
  const groups = [['Active', active.sort(order)], ['Fading', fading.sort(order)]].filter(([, items]) => items.length);
  const ordered = groups.flatMap(([, items]) => items);
  const visible = new Set(ordered.slice(0, limit));
  const ranks = new Map(ordered.filter(row => row.score !== null).map(({ card }, index) => [card.key, index + 1]));
  const select = (value) => { setMomentum(value); setLimit(PAGE); };
  function renderRow({ card, observed, entry, score, momentum }) {
    const stage = stageOf(card);
    const officialOnly = card.platforms?.length === 1 && card.platforms[0] === 'google';
    const latestPosts = officialOnly ? null : observed?.latestPosts;
    const share = officialOnly ? null : observed?.latestSharePct;
    const rank = ranks.get(card.key);
    const openSpace = score !== null && entry.mentions > 0 && entry.own * 5 <= entry.mentions;
    return <tr key={card.key}>
      <td className="ranked-momentum">{momentum ? <MomentumBadge momentum={momentum} /> : <span className="ranked-muted">—</span>}</td>
      <th scope="row" className="ranked-story">
        <button type="button" className="simple-trend-open" onClick={() => onOpen(card)}>{card.name}</button>
        <p title={card.editorial?.newInformation || card.judgement?.change || card.description}>{card.editorial?.newInformation || card.judgement?.change || card.description}</p>
        {entry?.action && <a className="ranked-conversation" href={entry.action.url} target="_blank" rel="noreferrer">{entry.action.platform === 'linkedin' ? 'Review LinkedIn discussion' : 'Review discussion'}<ArrowUpRight size={12} aria-hidden="true" /></a>}
      </th>
      <td className="ranked-spark">{!officialOnly && observed?.spark?.length ? <Sparkline points={observed.spark} width={66} height={24} label={`Posts by run, oldest first: ${observed.spark.join(', ')}`} /> : <span className="ranked-muted">—</span>}</td>
      <td className="ranked-numeric" title={Number.isFinite(latestPosts) ? 'Posts in the latest observation' : 'Cited sources in this trend'}>{Number.isFinite(latestPosts) ? number(latestPosts) : card.evidenceCount && !officialOnly ? number(card.evidenceCount) : '—'}</td>
      <td className="ranked-numeric">{Number.isFinite(share) ? `${share.toLocaleString(undefined, { maximumFractionDigits: 2 })}%` : '—'}</td>
      <td className="ranked-opportunity" title={entry?.reason || 'A comparable Share of Voice sample is required for a score.'}>
        {score !== null ? <><strong aria-label={`Rank ${rank}, opportunity score ${score} out of 100`}>{score}<small> / 100</small><span className="ranked-place" aria-hidden="true">#{rank}</span></strong><span className={openSpace ? 'ranked-open-space' : 'ranked-muted'}>{openSpace ? 'Open space' : 'Contested'}</span></> : <span className="ranked-muted">{loading ? 'Checking…' : 'More data needed'}</span>}
      </td>
      <td className="ranked-state">
        <strong>{card.stage === 'potential' ? 'Needs editor review' : card.stage === 'approved' && !card.editorialFlow ? 'Ready to write' : stage.label}</strong>
        {card.stage === 'potential' && editor && <button className="studio-link" type="button" onClick={() => onReview(card)}>Review<ArrowRight size={12} aria-hidden="true" /></button>}
        {card.stage === 'approved' && writer && <button className="studio-link" type="button" {...writeProps(viewer, busy)} onClick={() => onWrite(card)}>Write report<ArrowRight size={12} aria-hidden="true" /></button>}
        {card.stage === 'ready' && <button className="studio-link" type="button" onClick={() => onOpen(card, 'report')}>Read report<ArrowRight size={12} aria-hidden="true" /></button>}
        {card.needsAttention && <button className="studio-link" type="button" onClick={() => onOpen(card)}>See why<ArrowRight size={12} aria-hidden="true" /></button>}
      </td>
    </tr>;
  }
  return <section className="ranked-trends" aria-label="Ranked trends">
    <div className="ranked-tools">
      <div className="ranked-segments" role="group" aria-label="Filter by momentum">
        {[['all', 'All'], ...FILTERS.map(id => [id, MOMENTUM_COPY[id].label]), ['following', 'Following']].map(([id, label]) => {
          const count = rows.filter(row => id === 'all' || (id === 'following' ? followed.has(row.card.themeId) : row.momentum === id)).length;
          return <button type="button" key={id} aria-pressed={momentum === id} onClick={() => select(id)}>{id === 'following' && <Bell size={12} aria-hidden="true" />}{label}<span>{number(count)}</span></button>;
        })}
      </div>
      <div className="ranked-search-tools">
        {categories.length > 0 && <select aria-label="Category" value={category} onChange={event => { setCategory(event.target.value); setLimit(PAGE); }}><option value="">All categories</option>{categories.map(name => <option key={name}>{name}</option>)}</select>}
        <label className="simple-search ranked-search"><Search size={15} aria-hidden="true" /><input type="search" aria-label="Search trends" placeholder="Search trends" value={filters.query} onChange={event => { setLimit(PAGE); onFilters({ ...filters, query: event.target.value }); }} /></label>
      </div>
    </div>
    {scoreError && <p className="ranked-muted" role="status">Opportunity scores are temporarily unavailable. <button type="button" className="studio-link" onClick={onRetryScores}>Try again</button></p>}
    <div className="ranked-table-wrap" role="region" aria-label="Trend rankings table" tabIndex={0}>
      <table className="ranked-table">
        <thead><tr><th scope="col">Momentum</th><th scope="col">Trend</th><th scope="col">Posts per run</th><th scope="col" className="ranked-numeric">Posts</th><th scope="col" className="ranked-numeric" title="This topic’s share of retained posts in its latest observation">Post share</th><th scope="col">Opportunity</th><th scope="col">Status</th></tr></thead>
        {groups.map(([label, items]) => {
          const displayed = items.filter(row => visible.has(row));
          return displayed.length > 0 && <tbody key={label} aria-label={label}>
            <tr className="ranked-group"><th scope="rowgroup" colSpan={7}>{label} <span>{number(items.length)}</span></th></tr>
            {displayed.map(renderRow)}
          </tbody>;
        })}
        {!matches.length && <tbody><tr><td colSpan={7} className="ranked-empty">{momentum === 'following' ? 'Follow a trend from its overview to see it here.' : 'No trends match these filters.'}</td></tr></tbody>}
      </table>
    </div>
    <ShowMore left={matches.length - visible.size} onMore={() => setLimit(limit + PAGE * 2)} />
  </section>;
}

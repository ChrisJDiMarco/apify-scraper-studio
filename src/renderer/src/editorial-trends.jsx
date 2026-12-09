import React, { useState } from 'react';
import { ArrowRight, Bell, Search } from 'lucide-react';
import { MomentumBadge, MOMENTUM_COPY, Sparkline } from './trend-pulse.jsx';
import { stageOf } from './trend-stage.js';
import { can, writeProps } from './viewer.js';
import { number } from './ui.jsx';
import { ShowMore } from './trend-kanban.jsx';
import { PAGE } from './trend-filters.js';
import { TrendMarketSignal, trendMarketSignals } from './market-briefing.jsx';
import './editorial-trends.css';

const FILTERS = ['new', 'rising', 'steady', 'fading'];

// The caller provides the editorial feed order from the trend board, newest first.
export function EditorialTrends({ cards, trendOf, filters, onFilters, onOpen, onWrite, onReview, viewer, busy, marketBriefing, onOpenResults }) {
  const [momentum, setMomentum] = useState('all');
  const [category, setCategory] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const followed = new Set(viewer?.prefs?.followedTrends || []);
  const editor = can(viewer, 'decideResearchTheme');
  const writer = can(viewer, 'approveResearchThemes') && can(viewer, 'continueResearchRun');
  const categories = [...new Set(cards.map(card => card.category).filter(Boolean))].sort();
  const rows = cards.filter(card => !['passed', 'archived'].includes(card.stage)).map(card => {
    const observed = trendOf(card);
    return { card, observed, momentum: observed?.momentum || (card.detectionCount === 1 ? 'new' : null) };
  });
  const matches = rows.filter(row => (momentum === 'all' || (momentum === 'following' ? followed.has(row.card.themeId) : row.momentum === momentum)) && (!category || row.card.category === category));
  const isFading = row => row.momentum === 'fading' && row.observed?.momentumBasis?.missedRuns >= 2;
  const groups = [['Active', matches.filter(row => !isFading(row))], ['Fading', matches.filter(isFading)]].filter(([, items]) => items.length);
  const ordered = groups.flatMap(([, items]) => items);
  const visible = new Set(ordered.slice(0, limit));
  const select = (value) => { setMomentum(value); setLimit(PAGE); };
  const marketSignals = trendMarketSignals(marketBriefing);
  function renderRow({ card, observed, momentum }) {
    const stage = stageOf(card);
    const officialOnly = card.platforms?.length === 1 && card.platforms[0] === 'google';
    const latestPosts = officialOnly ? null : observed?.latestPosts;
    const share = officialOnly ? null : observed?.latestSharePct;
    const newsLabel = card.breakingNews?.officialUpdateId ? 'Confirmed by Google' : card.breakingNews ? 'Breaking news' : '';
    return <tr key={card.key}>
      <td className="editorial-momentum">{momentum ? <MomentumBadge momentum={momentum} /> : <span className="editorial-muted">—</span>}</td>
      <th scope="row" className="editorial-story">
        <button type="button" className="simple-trend-open" onClick={() => onOpen(card)}>{card.name}</button>
        <p title={card.editorial?.newInformation || card.judgement?.change || card.description}>{card.editorial?.newInformation || card.judgement?.change || card.description}</p>
        {newsLabel && <span className="editorial-news">{newsLabel}</span>}
        <TrendMarketSignal signal={marketSignals.get(card.themeId)} onOpenResults={onOpenResults} />
      </th>
      <td className="editorial-spark">{!officialOnly && observed?.spark?.length ? <Sparkline points={observed.spark} width={66} height={24} label={`Posts by run, oldest first: ${observed.spark.join(', ')}`} /> : <span className="editorial-muted">—</span>}</td>
      <td className="editorial-numeric" title={Number.isFinite(latestPosts) ? 'Posts in the latest observation' : 'Cited sources in this trend'}>{Number.isFinite(latestPosts) ? number(latestPosts) : card.evidenceCount && !officialOnly ? number(card.evidenceCount) : '—'}</td>
      <td className="editorial-numeric">{Number.isFinite(share) ? `${share.toLocaleString(undefined, { maximumFractionDigits: 2 })}%` : '—'}</td>
      <td className="editorial-state">
        <strong>{card.stage === 'potential' ? 'Needs editor review' : card.stage === 'approved' && !card.editorialFlow ? 'Ready to write' : stage.label}</strong>
        {card.stage === 'potential' && editor && <button className="studio-link" type="button" onClick={() => onReview(card)}>Review<ArrowRight size={12} aria-hidden="true" /></button>}
        {card.stage === 'approved' && writer && !marketBriefing?.data?.sample && <button className="studio-link" type="button" {...writeProps(viewer, busy)} onClick={() => onWrite(card)}>Write report<ArrowRight size={12} aria-hidden="true" /></button>}
        {card.stage === 'ready' && <button className="studio-link" type="button" onClick={() => onOpen(card, 'report')}>Read report<ArrowRight size={12} aria-hidden="true" /></button>}
        {card.needsAttention && <button className="studio-link" type="button" onClick={() => onOpen(card)}>See why<ArrowRight size={12} aria-hidden="true" /></button>}
      </td>
    </tr>;
  }
  return <section className="editorial-trends" aria-label="Trend feed">
    <div className="editorial-tools">
      <div className="editorial-segments" role="group" aria-label="Filter by momentum">
        {[['all', 'All'], ...FILTERS.map(id => [id, MOMENTUM_COPY[id].label]), ['following', 'Following']].map(([id, label]) => {
          const count = rows.filter(row => id === 'all' || (id === 'following' ? followed.has(row.card.themeId) : row.momentum === id)).length;
          return <button type="button" key={id} aria-pressed={momentum === id} onClick={() => select(id)}>{id === 'following' && <Bell size={12} aria-hidden="true" />}{label}<span>{number(count)}</span></button>;
        })}
      </div>
      <div className="editorial-search-tools">
        {categories.length > 0 && <select aria-label="Category" value={category} onChange={event => { setCategory(event.target.value); setLimit(PAGE); }}><option value="">All categories</option>{categories.map(name => <option key={name}>{name}</option>)}</select>}
        <label className="simple-search editorial-search"><Search size={15} aria-hidden="true" /><input type="search" aria-label="Search trends" placeholder="Search trends" value={filters.query} onChange={event => { setLimit(PAGE); onFilters({ ...filters, query: event.target.value }); }} /></label>
      </div>
    </div>
    <div className="editorial-table-wrap" role="region" aria-label="Trends table" tabIndex={0}>
      <table className="editorial-table">
        <thead><tr><th scope="col">Momentum</th><th scope="col">Trend</th><th scope="col">Posts per run</th><th scope="col" className="editorial-numeric">Posts</th><th scope="col" className="editorial-numeric" title="This topic’s share of retained posts in its latest observation">Post share</th><th scope="col">Status</th></tr></thead>
        {groups.map(([label, items]) => {
          const displayed = items.filter(row => visible.has(row));
          return displayed.length > 0 && <tbody key={label} aria-label={label}>
            <tr className="editorial-group"><th scope="rowgroup" colSpan={6}>{label} <span>{number(items.length)}</span></th></tr>
            {displayed.map(renderRow)}
          </tbody>;
        })}
        {!matches.length && <tbody><tr><td colSpan={6} className="editorial-empty">{momentum === 'following' ? 'Follow a trend from its overview to see it here.' : 'No trends match these filters.'}</td></tr></tbody>}
      </table>
    </div>
    <ShowMore left={matches.length - visible.size} onMore={() => setLimit(limit + PAGE * 2)} />
  </section>;
}

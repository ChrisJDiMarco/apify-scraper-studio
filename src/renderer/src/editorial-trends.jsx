import React, { useId, useState } from 'react';
import { ArrowRight, ArrowUpRight, MessagesSquare, Search, TriangleAlert } from 'lucide-react';
import { MomentumBadge, MOMENTUM_COPY, Sparkline } from './trend-pulse.jsx';
import { stageOf } from './trend-stage.js';
import { can, writeProps } from './viewer.js';
import { number } from './ui.jsx';
import { ShowMore } from './trend-kanban.jsx';
import { PAGE } from './trend-filters.js';
import { ConversationCard, TrendMarketSignal, trendMarketSignals } from './market-briefing.jsx';
import { trendSummary } from './trend-copy.js';
import './editorial-trends.css';

const FILTERS = ['new', 'rising', 'steady', 'fading'];
const TREND_PAGE_SIZE = 25;

const RECOMMENDATION_LABELS = {
  official: 'Confirmed by Google', breaking: 'Breaking news', development: 'New development',
  resurfacing: 'Renewed discussion', new: 'New trend', recent: 'From recent research',
};
const SCAN_DATE = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export function RecommendedTrends({ briefing, programId, canOpen, onOpen, onAll, onReview, onConversations, reviewCount = 0 }) {
  const titleId = useId();
  const [expanded, setExpanded] = useState(false);
  const data = briefing?.data;
  const inProgram = row => !programId || row.programId === programId;
  const visible = (data?.recommendations || []).filter(row => inProgram(row) && canOpen(row.target));
  const rows = expanded ? visible : visible.slice(0, PAGE);
  const scans = (data?.editorialScans || []).filter(inProgram);
  const incomplete = scans.filter(scan => scan.incomplete);
  const watched = scans.reduce((count, scan) => count + scan.watched, 0);
  const conversations = new Map();
  const rank = new Map((data?.ranked || []).filter(inProgram).map(row => [row.target.id, row]));
  for (const post of data?.conversations || []) {
    if (!inProgram(post) || Date.parse(post.expiresAt) <= briefing.now) continue;
    const key = post.target.id;
    if (!conversations.has(key)) conversations.set(key, []);
    conversations.get(key).push(post);
  }
  return <section className="recommended-trends" aria-labelledby={titleId}>
    <header className="recommended-heading">
      <div><h2 id={titleId}>Recommended trends</h2>
        {scans.length > 0 && <p>{scans.length === 1 ? (scans[0].legacy ? 'Latest research with reports' : 'Latest research scan') : `Latest scans across ${number(scans.length)} programs`} · <time dateTime={scans[0].at}>{SCAN_DATE.format(Date.parse(scans[0].at))}</time>{data.sample && ' · Sample data'}</p>}
      </div>
      {onReview && reviewCount > 0 && <button className="market-text-button" type="button" onClick={onReview}>Needs editor review <span className="simple-pill">{number(reviewCount)}</span><ArrowRight size={14} aria-hidden="true" /></button>}
    </header>
    {incomplete.length > 0 && <div className="recommended-status recommended-warning" role="status">
      <TriangleAlert size={17} aria-hidden="true" /><div><strong>Coverage incomplete</strong>
        <p>{incomplete.map(scan => scan.program).join(', ')} · Some sources were unavailable for this scan.</p></div>
    </div>}
    {rows.length > 0 ? <ul className="recommended-list">
      {rows.map(row => {
        const posts = conversations.get(row.target.id) || [];
        const post = posts[0];
        const score = rank.get(row.target.id);
        const urgent = row.kind === 'official' || row.kind === 'breaking';
        const summary = trendSummary(row.change, { limit: 155 });
        const reason = trendSummary(row.reason, { limit: 160 });
        const why = reason && reason.toLowerCase() !== summary.toLowerCase() ? reason
          : score?.reason || (urgent ? 'New evidence supports a time-sensitive update.' : 'Recent research found supporting evidence.');
        return <li key={`${row.programId}:${row.target.id}`} className="recommended-pair">
          <article className="recommended-item" data-urgent={urgent || undefined}>
            <div className="recommended-meta"><strong>{RECOMMENDATION_LABELS[row.kind]}</strong>{!programId && <span>{row.program}</span>}</div>
            <h3><button type="button" className="simple-trend-open" onClick={() => onOpen(row.target)}>{row.title}</button></h3>
            {summary && <p>{summary}</p>}
            <div className="recommended-reason"><strong>Why recommended</strong><p>{why}</p></div>
            <div className="recommended-signals">
              <span title={score?.reason}><strong>{Number.isFinite(score?.score) ? `${score.score}/100` : '—'}</strong>
                <span>Opportunity score{!Number.isFinite(score?.score) && <small>Insufficient comparable data</small>}</span></span>
              {posts.length && onConversations ? <button type="button" onClick={() => onConversations(row.target.id)}><strong>{number(posts.length)}</strong><span>Active {posts.length === 1 ? 'conversation' : 'conversations'}<small>Past 72 hours</small></span></button>
                : <span><strong>{number(posts.length)}</strong><span>Active conversations<small>Past 72 hours</small></span></span>}
            </div>
            <div className="recommended-actions">
              <button type="button" className="market-text-button" onClick={() => onOpen(row.target)}>View trend <ArrowRight size={14} aria-hidden="true" /></button>
              {row.evidence && row.evidence.url !== post?.url && <a className="market-text-button" href={row.evidence.url} target="_blank" rel="noopener noreferrer">
                {row.kind === 'official' ? 'Read announcement' : 'Read evidence'} <ArrowUpRight size={14} aria-hidden="true" />
              </a>}
            </div>
          </article>
          {post ? <ConversationCard post={post} now={briefing.now} sample={data.sample} as="aside" join paired />
            : <aside className="market-empty"><MessagesSquare size={17} aria-hidden="true" /><div><strong>No active conversation</strong><p>New conversations appear here when recent posts match this trend.</p></div></aside>}
        </li>;
      })}
    </ul> : <div className="recommended-status" role="status"><div>
      <strong>{briefing?.error ? 'Recommendations are temporarily unavailable' : briefing && !data ? 'Checking the latest scan…'
        : incomplete.length ? 'No recommendations from the available sources' : scans.length ? 'No meaningful changes' : 'Waiting for a research scan'}</strong>
      {scans.length > 0 && !incomplete.length && <p>{watched > 0 ? `New discussion was saved to ${number(watched)} tracked ${watched === 1 ? 'trend' : 'trends'}.` : 'Supported stories and material updates will appear here.'}</p>}
      {onAll && <button type="button" className="market-text-button" onClick={onAll}>Browse all trends <ArrowRight size={14} aria-hidden="true" /></button>}
    </div></div>}
    {visible.length > PAGE && <button type="button" className="market-text-button market-show-all" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
      {expanded ? 'Show fewer' : `Show ${number(visible.length - PAGE)} more recommendations`} <ArrowRight size={14} aria-hidden="true" />
    </button>}
  </section>;
}


// The caller provides the editorial feed order from the trend board, newest first.
export function EditorialTrends({ cards, trendOf, filters, onFilters, onOpen, onWrite, onReview, viewer, busy, marketBriefing, onOpenResults, reviewOnly = false, onReviewFilter }) {
  const [momentum, setMomentum] = useState('all');
  const [category, setCategory] = useState('');
  const [limit, setLimit] = useState(TREND_PAGE_SIZE);
  const editor = can(viewer, 'decideResearchTheme');
  const writer = can(viewer, 'approveResearchThemes') && can(viewer, 'continueResearchRun');
  const stories = new Set();
  const titles = new Set();
  const rows = cards.filter(card => !['passed', 'archived'].includes(card.stage)).flatMap(card => {
    const observed = trendOf(card);
    if (reviewOnly && (card.stage !== 'potential' || !card.canDecide)) return [];
    const story = JSON.stringify([card.programId, observed?.trendId || card.themeId]);
    const title = JSON.stringify([card.programId, card.name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()]);
    if (!reviewOnly && (stories.has(story) || titles.has(title))) return [];
    stories.add(story);
    titles.add(title);
    return [{ card, observed, momentum: observed?.momentum || (card.detectionCount === 1 ? 'new' : null) }];
  });
  const categories = [...new Set(rows.map(({ card }) => card.category).filter(Boolean))].sort();
  const matches = rows.filter(row => (momentum === 'all' || row.momentum === momentum) && (!category || row.card.category === category));
  const isFading = row => row.momentum === 'fading' && row.observed?.momentumBasis?.missedRuns >= 2;
  const groups = [['Active', matches.filter(row => !isFading(row))], ['Fading', matches.filter(isFading)]].filter(([, items]) => items.length);
  const ordered = groups.flatMap(([, items]) => items);
  const visible = new Set(ordered.slice(0, limit));
  const select = (value) => { setMomentum(value); setLimit(TREND_PAGE_SIZE); };
  const marketSignals = trendMarketSignals(marketBriefing);
  function renderRow({ card, observed, momentum }) {
    const stage = stageOf(card);
    const officialOnly = card.platforms?.length === 1 && card.platforms[0] === 'google';
    const latestPosts = officialOnly ? null : observed?.latestPosts;
    const share = officialOnly ? null : observed?.latestSharePct;
    const newsLabel = card.breakingNews?.officialUpdateId ? 'Confirmed by Google' : card.breakingNews ? 'Breaking news' : '';
    const summary = trendSummary(card.editorial?.newInformation || card.judgement?.change || card.description);
    return <tr key={card.key}>
      <td className="editorial-momentum">{momentum ? <MomentumBadge momentum={momentum} /> : <span className="editorial-muted">—</span>}</td>
      <th scope="row" className="editorial-story">
        <button type="button" className="simple-trend-open" onClick={() => onOpen(card)}>{card.name}</button>
        {summary && <p>{summary}</p>}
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
        {[['all', 'All'], ...FILTERS.map(id => [id, MOMENTUM_COPY[id].label])].map(([id, label]) => {
          const count = rows.filter(row => id === 'all' || row.momentum === id).length;
          return <button type="button" key={id} aria-pressed={momentum === id} onClick={() => select(id)}>{label}<span>{number(count)}</span></button>;
        })}
        {editor && onReviewFilter && <button type="button" aria-pressed={reviewOnly} onClick={() => { onReviewFilter(!reviewOnly); select('all'); setCategory(''); }}>Needs editor review</button>}
      </div>
      <div className="editorial-search-tools">
        {categories.length > 0 && <select aria-label="Category" value={category} onChange={event => { setCategory(event.target.value); setLimit(TREND_PAGE_SIZE); }}><option value="">All categories</option>{categories.map(name => <option key={name}>{name}</option>)}</select>}
        <label className="simple-search editorial-search"><Search size={15} aria-hidden="true" /><input type="search" aria-label="Search trends" placeholder="Search trends" value={filters.query} onChange={event => { setLimit(TREND_PAGE_SIZE); onFilters({ ...filters, query: event.target.value }); }} /></label>
      </div>
    </div>
    {matches.length > 0 && <p className="editorial-muted editorial-count" role="status">Showing {number(visible.size)} of {number(matches.length)} {matches.length === 1 ? 'trend' : 'trends'}</p>}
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
        {!matches.length && <tbody><tr><td colSpan={6} className="editorial-empty">No trends match these filters.</td></tr></tbody>}
      </table>
    </div>
    <ShowMore left={matches.length - visible.size} batchSize={TREND_PAGE_SIZE} onMore={() => setLimit(value => value + TREND_PAGE_SIZE)} />
  </section>;
}

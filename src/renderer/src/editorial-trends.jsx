import React, { useId, useState } from 'react';
import { ArrowRight, ArrowUpRight, LayoutList, MessagesSquare, Search, Sparkles, TrendingUp, TriangleAlert, X } from 'lucide-react';
import { MomentumBadge, MOMENTUM_COPY, Sparkline } from './trend-pulse.jsx';
import { hasStarterToolkit, prepareLabel, stageOf } from './trend-stage.js';
import { can, writeProps } from './viewer.js';
import { number } from './ui.jsx';
import { ShowMore } from './trend-kanban.jsx';
import { filterCards, PAGE } from './trend-filters.js';
import { moveTab } from './tab-keys.js';
import { ConversationCard, TrendMarketSignal, trendMarketSignals } from './market-briefing.jsx';
import { TrendPreview } from './trend-citations.jsx';
import './editorial-trends.css';

const FILTERS = ['new', 'rising', 'steady', 'fading'];
const TREND_PAGE_SIZE = 25;

const RECOMMENDATION_LABELS = {
  official: 'Confirmed by Google', breaking: 'Breaking news', development: 'New development',
  resurfacing: 'Renewed discussion', new: 'New trend', recent: 'From recent research',
};
const SCAN_DATE = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

const TABS = [['recommended', 'Recommended', Sparkles], ['list', 'All Trends', LayoutList], ['opportunities', 'All Opportunities', TrendingUp]];
const DESCRIPTIONS = {
  recommended: 'Review daily picks by date, ranked by editorial priority.',
  list: 'Browse trends and their latest conversations.',
  opportunities: 'Find conversations your brand can join.',
};

export function TrendsHeader({ layout, onLayout, titleRef, children }) {
  return <header className="trends-header">
    <div><h1 ref={titleRef} tabIndex={-1}>Trends</h1><p>{DESCRIPTIONS[layout]}</p></div>
    <div className="trends-header-controls">
      <div className="trends-tabs" role="tablist" aria-label="Trends views" onKeyDown={moveTab}>
        {TABS.map(([id, label, Icon]) => <button type="button" role="tab" key={id} data-spot={`trends.layout-${id}`}
          aria-selected={layout === id} tabIndex={layout === id ? 0 : -1} onClick={() => onLayout(id)}>
          <Icon size={15} aria-hidden="true" />{label}
        </button>)}
      </div>
      {children && <div className="trends-header-actions">{children}</div>}
    </div>
  </header>;
}

function activeConversations(briefing, programId) {
  const byTrend = new Map();
  for (const post of briefing?.data?.conversations || []) {
    if ((programId && post.programId !== programId) || !(Date.parse(post.expiresAt) > briefing.now)) continue;
    const key = post.target.id;
    if (!byTrend.has(key)) byTrend.set(key, []);
    byTrend.get(key).push(post);
  }
  return byTrend;
}

function TrendPair({ children, post, briefing, urgent, title, coverage, historical }) {
  return <li className="recommended-pair" data-history={historical || undefined}>
    <article className="recommended-item" aria-label={title} data-urgent={urgent || undefined}>{children}</article>
    {historical ? null : post ? <ConversationCard post={post} now={briefing.now} sample={briefing.data.sample} as="aside" join paired />
      : <aside className="market-empty" aria-label={`Opportunities for ${title}`}><MessagesSquare size={17} aria-hidden="true" /><div><strong>{briefing?.error ? 'Opportunities unavailable' : briefing && !briefing.data ? 'Checking for conversations…' : coverage === 'before' ? 'Awaiting the next scan' : coverage === 'unavailable' ? 'Awaiting social coverage' : coverage === 'partial' ? 'Coverage incomplete' : 'No matching recent posts'}</strong><p>{coverage ? 'Google’s announcement is the primary source. Social posts appear separately when collected.' : 'Recent posts that match this trend appear here.'}</p></div></aside>}
  </li>;
}

const periods = { today: 'Today', week: 'Last 7 days', month: 'Last 30 days', custom: 'Custom range' };
const pickDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
function localDay(time, offset = 0) {
  const date = new Date(time);
  date.setDate(date.getDate() + offset);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}

function distinctPicks(rows) {
  const seen = new Set();
  return rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).filter(row => {
    const keys = [row.target.id, row.title.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ')]
      .map((value, i) => JSON.stringify([row.programId, i, value]));
    const duplicate = keys.some(key => seen.has(key));
    keys.forEach(key => seen.add(key));
    return !duplicate;
  }).sort((a, b) => b.priority - a.priority || b.sourceCount - a.sourceCount || Date.parse(b.at) - Date.parse(a.at));
}

export function RecommendedTrends({ briefing, programId, canOpen, onOpen, onAll, onConversations }) {
  const titleId = useId();
  const [expanded, setExpanded] = useState(false);
  const data = briefing?.data;
  const inProgram = row => !programId || row.programId === programId;
  const [localRange, setLocalRange] = useState(null);
  const now = briefing?.now ?? Date.now();
  const today = localDay(now);
  const range = briefing?.recommendationRange || localRange || { period: 'week', from: localDay(now, -6), to: today };
  const changeRange = patch => {
    setExpanded(false);
    (briefing?.setRecommendationRange || setLocalRange)({ ...range, ...patch });
  };
  const custom = range.period === 'custom';
  const from = custom ? range.from : localDay(now, { today: 0, week: -6, month: -29 }[range.period]);
  const to = custom ? range.to : today;
  const invalid = !from || !to || from > to;
  const history = data?.recommendationHistory;
  const inRange = row => !invalid && localDay(row.at) >= from && localDay(row.at) <= to;
  const visible = history
    ? distinctPicks(history.filter(row => inProgram(row) && inRange(row) && canOpen(row.target)))
    : (data?.recommendations || []).filter(row => inProgram(row) && canOpen(row.target));
  const rows = expanded ? visible : visible.slice(0, PAGE);
  const scans = (data?.editorialScans || []).filter(row => inProgram(row) && (!history || inRange(row)));
  const incomplete = scans.filter(scan => scan.incomplete);
  const watched = scans.reduce((count, scan) => count + scan.watched, 0);
  const conversations = activeConversations(briefing, programId);
  const rank = new Map((data?.ranked || []).filter(inProgram).map(row => [row.target.id, row]));
  return <section className="recommended-trends" aria-labelledby={titleId}>
    <header className="recommended-heading">
      <div><h2 id={titleId}>Recommended trends</h2>
        {history && !invalid && <p>{visible.length} {visible.length === 1 ? 'story' : 'stories'} · {pickDate.format(new Date(from + 'T12:00'))}{from !== to && ' – ' + pickDate.format(new Date(to + 'T12:00'))}{data.sample && ' · Sample data'}</p>}
        {!history && scans.length > 0 && <p>{scans.length === 1 ? (scans[0].legacy ? 'Latest research with reports' : 'Latest research scan') : `Latest scans across ${number(scans.length)} programs`} · <time dateTime={scans[0].at}>{SCAN_DATE.format(Date.parse(scans[0].at))}</time>{data.sample && ' · Sample data'}</p>}
      </div>
    </header>
    {history && <div className="editorial-segments recommendation-period" role="group" aria-label="Recommendation dates">
      {Object.entries(periods).map(([period, label]) => <button type="button" key={period} aria-pressed={range.period === period} onClick={() => changeRange({ period })}>{label}</button>)}
      {custom && <>
        <label>From <input type="date" value={from} onChange={event => changeRange({ from: event.target.value })} /></label>
        <label>To <input type="date" value={to} onChange={event => changeRange({ to: event.target.value })} /></label>
      </>}
    </div>}
    {incomplete.length > 0 && <div className="recommended-status recommended-warning" role="status">
      <TriangleAlert size={17} aria-hidden="true" /><div><strong>Coverage incomplete</strong>
        {incomplete.map(scan => <p key={scan.programId}>{scan.program} · {scan.coverageNote || 'Coverage could not be verified for the full scan.'}</p>)}</div>
    </div>}
    {rows.length > 0 ? <ul className="recommended-list">
      {rows.map((row, index) => {
        const posts = (conversations.get(row.target.id) || []).filter(post => !history || post.target.runId === row.target.runId);
        const post = posts[0];
        const score = row.historical ? null : rank.get(row.target.id);
        const urgent = row.kind === 'official' || row.kind === 'breaking';
        const measured = Number.isFinite(score?.score);
        const fallback = row.kind === 'official' ? 'Google updated its Search Status Dashboard. This recommendation is based on the announcement, independent of social activity.' : (measured && score.reason) || (urgent ? 'New evidence supports a time-sensitive update.' : 'Recent research found supporting evidence.');
        return <TrendPair key={`${row.programId}:${row.target.id}`} post={post} briefing={briefing} urgent={urgent} title={row.title} coverage={row.conversationCoverage} historical={row.historical}>
            <div className="recommended-meta">{history && <time dateTime={row.at}>#{index + 1} · {pickDate.format(Date.parse(row.at))}</time>}<strong>{RECOMMENDATION_LABELS[row.kind]}</strong>{!programId && <span>{row.program}</span>}</div>
            <h3><button type="button" className="trends-story-title" onClick={() => onOpen(row.target)}>{row.title}</button></h3>
            <TrendPreview detail={row.change} limit={155} sourceGroups={row.sourceGroups} reason={row.reason} fallback={fallback} />
            <div className="recommended-signals">
              {measured && <span title={score.reason}><strong>{score.score}/100</strong><span>Opportunity score</span></span>}
              {row.sourceCount > 0 && <span><strong>{number(row.sourceCount)}</strong><span>Saved {row.sourceCount === 1 ? 'source' : 'sources'}</span></span>}
              {row.historical ? null : !posts.length && row.conversationCoverage ? <span>{row.conversationCoverage === 'before' ? 'Last scan predates the announcement' : row.conversationCoverage === 'unavailable' ? 'Social activity unavailable' : row.conversationCoverage === 'partial' ? 'Partial social coverage' : 'No matching posts in the past 72 hours'}</span>
                : posts.length && onConversations ? <button type="button" onClick={() => onConversations(row.target.id)}><strong>{number(posts.length)}</strong><span>Active {posts.length === 1 ? 'conversation' : 'conversations'}<small>Past 72 hours</small></span></button>
                : <span><strong>{number(posts.length)}</strong><span>Active conversations<small>Past 72 hours</small></span></span>}
            </div>
            {row.toolkitStatus && <small>{row.toolkitStatus}</small>}
            <div className="recommended-actions">
              <button type="button" className="market-text-button" onClick={() => onOpen(row.target)}>View trend <ArrowRight size={14} aria-hidden="true" /></button>
              {row.toolkitStatus === 'Full toolkit ready' && <button type="button" className="market-text-button" onClick={() => onOpen({ ...row.target, tab: 'toolkit' })}>Open toolkit <ArrowRight size={14} aria-hidden="true" /></button>}
              {row.evidence && row.evidence.url !== post?.url && <a className="market-text-button" href={row.evidence.url} target="_blank" rel="noopener noreferrer">
                {row.kind === 'official' ? 'Read announcement' : 'Read evidence'} <ArrowUpRight size={14} aria-hidden="true" />
              </a>}
            </div>
        </TrendPair>;
      })}
    </ul> : <div className="recommended-status" role="status"><div>
      <strong>{briefing?.error ? 'Recommendations are temporarily unavailable' : briefing && !data ? 'Checking the latest scan…'
        : history ? (invalid ? 'Choose a start date on or before the end date.' : 'No recommendations for these dates')
        : incomplete.length ? 'No recommendations from the available sources' : scans.length ? 'No meaningful changes' : 'Waiting for a research scan'}</strong>
      {scans.length > 0 && !incomplete.length && <p>{watched > 0 ? `New discussion was saved to ${number(watched)} tracked ${watched === 1 ? 'trend' : 'trends'}.` : 'Supported stories and material updates will appear here.'}</p>}
      {onAll && <button type="button" className="market-text-button" onClick={onAll}>Browse all trends <ArrowRight size={14} aria-hidden="true" /></button>}
    </div></div>}
    {visible.length > PAGE && <button type="button" className="market-text-button market-show-all" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
      {expanded ? 'Show fewer' : `Show ${number(visible.length - PAGE)} more recommendations`} <ArrowRight size={14} aria-hidden="true" />
    </button>}
  </section>;
}


// Group spelling variants in the picker while retaining the newest display label and original taxonomy.
const categoryLabel = value => (value || '').normalize('NFKC').trim().replace(/\s+/g, ' ');
const categoryKey = value => categoryLabel(value).toLowerCase().replace(/\s*&\s*/g, ' and ').trim();

// Both roles pass their scoped trends in feed order, newest first.
export function EditorialTrends({ cards, trendOf = () => null, onOpen, onWrite, viewer, busy, marketBriefing, programId, onOpenResults, onConversations, controls }) {
  const [query, setQuery] = useState('');
  const [momentum, setMomentum] = useState('all');
  const [category, setCategory] = useState('');
  const [limit, setLimit] = useState(TREND_PAGE_SIZE);
  const writer = onWrite && can(viewer, 'approveResearchThemes') && can(viewer, 'continueResearchRun');
  const stories = new Set();
  const titles = new Set();
  const rows = cards.filter(card => !['potential', 'passed', 'archived'].includes(card.stage)).flatMap(card => {
    const observed = trendOf(card);
    const story = JSON.stringify([card.programId, observed?.trendId || card.themeId]);
    const title = JSON.stringify([card.programId, card.name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()]);
    if (stories.has(story) || titles.has(title)) return [];
    stories.add(story);
    titles.add(title);
    return [{ card, observed, momentum: observed?.momentum || (card.detectionCount === 1 ? 'new' : null) }];
  });
  const labels = new Map();
  for (const { card } of rows) {
    const key = categoryKey(card.category);
    if (key && !labels.has(key)) labels.set(key, categoryLabel(card.category));
  }
  const categories = [...labels.values()].sort((a, b) => a.localeCompare(b));
  const searched = new Set(filterCards(rows.map(row => row.card), { query }));
  const selectedCategory = categoryKey(category);
  const matches = rows.filter(row => searched.has(row.card) && (momentum === 'all' || row.momentum === momentum) && (!selectedCategory || categoryKey(row.card.category) === selectedCategory));
  const isFading = row => row.momentum === 'fading' && row.observed?.momentumBasis?.missedRuns >= 2;
  const visible = [...matches.filter(row => !isFading(row)), ...matches.filter(isFading)].slice(0, limit);
  const select = (value) => { setMomentum(value); setLimit(TREND_PAGE_SIZE); };
  const search = (value) => { setQuery(value); setLimit(TREND_PAGE_SIZE); };
  const clear = () => { search(''); select('all'); setCategory(''); };
  const marketSignals = trendMarketSignals(marketBriefing, programId);
  const conversations = activeConversations(marketBriefing, programId);
  function renderRow({ card, observed, momentum }) {
    const stage = stageOf(card);
    const officialOnly = card.platforms?.length === 1 && card.platforms[0] === 'google';
    const latestPosts = officialOnly ? null : observed?.latestPosts;
    const share = officialOnly ? null : observed?.latestSharePct;
    const newsLabel = card.breakingNews?.officialUpdateId ? 'Confirmed by Google' : card.breakingNews ? 'Breaking news' : '';
    const post = conversations.get(card.themeId)?.[0];
    return <TrendPair key={card.key} post={post} briefing={marketBriefing} title={card.name} urgent={Boolean(newsLabel)}>
      <div className="recommended-meta">
        {newsLabel && <strong>{newsLabel}</strong>}
        {momentum && <MomentumBadge momentum={momentum} />}
        {!programId && card.programName && <span>{card.programName}</span>}
        <span>{card.channelStatus || (card.stage === 'approved' ? 'Available to the team' : stage.label)}</span>
      </div>
      <h3><button type="button" className="trends-story-title" onClick={() => onOpen(card)}>{card.name}</button></h3>
      <TrendPreview detail={card.editorial?.newInformation || card.judgement?.change || card.description} limit={175} sourceGroups={card.sourceGroups} />
      <div className="trends-story-stats">
        <TrendMarketSignal signal={marketSignals.get(card.themeId)} onOpenResults={onOpenResults} />
        {Number.isFinite(latestPosts) ? <span>{number(latestPosts)} posts in the latest run</span> : card.evidenceCount > 0 && <span>{number(card.evidenceCount)} sources</span>}
        {Number.isFinite(share) && <span title="This topic’s share of retained posts in its latest observation">{share.toLocaleString(undefined, { maximumFractionDigits: 2 })}% of posts</span>}
        {!officialOnly && observed?.spark?.length > 0 && <Sparkline points={observed.spark} width={58} height={20} label={`Posts by run, oldest first: ${observed.spark.join(', ')}`} />}
      </div>
      <div className="recommended-actions">
        <button type="button" className="market-text-button" onClick={() => onOpen(card)}>View trend <ArrowRight size={14} aria-hidden="true" /></button>
        {card.stage === 'approved' && writer && !marketBriefing?.data?.sample && <button className="market-text-button" type="button" {...writeProps(viewer, busy)} onClick={() => onWrite(card)}>{prepareLabel(card)} <ArrowRight size={14} aria-hidden="true" /></button>}
        {(hasStarterToolkit(card) || (card.stage === 'ready' && card.reportAssets?.some(asset => asset.deliverableId === 'editorial-toolkit'))) && <button className="market-text-button" type="button" onClick={() => onOpen(card, 'toolkit')}>Open toolkit <ArrowRight size={14} aria-hidden="true" /></button>}
        {onConversations && conversations.get(card.themeId)?.length > 1 && <button className="market-text-button" type="button" onClick={() => onConversations(card.themeId)}>More conversations <ArrowRight size={14} aria-hidden="true" /></button>}
      </div>
    </TrendPair>;
  }
  return <section className="editorial-trends" aria-label="All trends">
    <div className="editorial-tools">
      <div className="editorial-segments" role="group" aria-label="Filter by momentum">
        {[['all', 'All'], ...FILTERS.map(id => [id, MOMENTUM_COPY[id].label])].map(([id, label]) => {
          const count = rows.filter(row => id === 'all' || row.momentum === id).length;
          return <button type="button" key={id} disabled={id !== 'all' && count === 0 && momentum !== id} aria-pressed={momentum === id} onClick={() => select(id)}>{label}<span>{number(count)}</span></button>;
        })}
      </div>
      <div className="editorial-search-tools">
        {controls}
        {categories.length > 0 && <select aria-label="Category" value={category} onChange={event => { setCategory(event.target.value); setLimit(TREND_PAGE_SIZE); }}><option value="">All categories</option>{categories.map(name => <option key={name}>{name}</option>)}</select>}
        <div className="editorial-search"><Search size={15} aria-hidden="true" /><input type="search" aria-label="Search trends" placeholder="Search trends" value={query} onChange={event => search(event.target.value)} />
          {query && <button type="button" aria-label="Clear search" onClick={() => search('')}><X size={14} aria-hidden="true" /></button>}
        </div>
      </div>
    </div>
    <p className="editorial-count" role="status">{query.trim() || matches.length !== rows.length
      ? `${number(matches.length)} of ${number(rows.length)} trends match`
      : `${number(rows.length)} ${rows.length === 1 ? 'trend' : 'trends'}`}</p>
    {visible.length < matches.length && <small className="editorial-count">Showing the first {number(visible.length)}</small>}
    {visible.length ? <ul className="recommended-list">{visible.map(renderRow)}</ul>
      : <div className="recommended-status"><div><strong>{rows.length ? 'No matching trends' : 'No trends available'}</strong>
        {rows.length > 0 && <button type="button" className="market-text-button" onClick={clear}>Clear filters</button>}
      </div></div>}
    <ShowMore left={matches.length - visible.length} batchSize={TREND_PAGE_SIZE} onMore={() => setLimit(value => value + TREND_PAGE_SIZE)} />
  </section>;
}

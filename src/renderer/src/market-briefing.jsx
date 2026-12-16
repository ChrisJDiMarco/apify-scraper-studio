import React, { useEffect, useId, useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, BellRing, MessagesSquare } from 'lucide-react';
import { number } from './ui.jsx';
import { ResultsSheet } from './publication-record-form.jsx';
import { TrendPreview } from './trend-citations.jsx';
import { MARKET_STORAGE_KEY } from './share-of-voice-cache.js';
import linkedinMark from './assets/market-linkedin.png';
import redditMark from './assets/market-reddit.png';
import xMark from './assets/market-x.png';
import './market-briefing.css';

const HOUR = 3600000;
const DAY = 24 * HOUR;
const COLLECTED_DATE = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const NETWORKS = {
  linkedin: { name: 'LinkedIn', action: 'Open post on LinkedIn', mark: linkedinMark },
  x: { name: 'X', action: 'Open post on X', mark: xMark },
  reddit: { name: 'Reddit', action: 'Join on Reddit', mark: redditMark },
};

// Never carry one viewer's results into the next workspace or role preview.
export function useMarketBriefing({ api, enabled, scope, revision, persist }) {
  const saved = useMemo(() => {
    if (persist && enabled) try {
      const cached = JSON.parse(sessionStorage.getItem(MARKET_STORAGE_KEY));
      if (cached?.scope === scope && cached.revision === revision && cached.at <= Date.now() &&
        Math.floor(cached.at / DAY) === Math.floor(Date.now() / DAY) && Array.isArray(cached.data?.news) && Array.isArray(cached.data.conversations)) return cached;
    } catch { /* Private browsing or corrupt cache. */ }
    return null;
  },[scope,revision,persist,enabled]);
  const [read, setRead] = useState(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!enabled || typeof api.readMarketBriefing !== 'function') return undefined;
    let alive = true;
    let pending = false;
    const refresh = async () => {
      if (pending) return;
      pending = true;
      try {
        const data = await api.readMarketBriefing({});
        if (alive) {
          const entry = { scope, revision, data, at:Date.now() };
          setRead(entry); setNow(entry.at);
          if (persist) try { sessionStorage.setItem(MARKET_STORAGE_KEY, JSON.stringify(entry)); } catch { /* storage full */ }
        }
      } catch (error) {
        if (!alive) return;
        const denied = [401,403].includes(error?.status);
        if (denied) try { sessionStorage.removeItem(MARKET_STORAGE_KEY); } catch { /* unavailable */ }
        setRead(old => ({ scope, revision, error: true, data: denied ? undefined : old?.scope === scope && old.revision === revision ? old.data : saved?.data }));
      } finally { pending = false; }
    };
    refresh();
    const clock = setInterval(() => setNow(Date.now()), 30000);
    const recheck = setInterval(() => { if (!document.hidden) refresh(); }, 180000);
    return () => { alive = false; clearInterval(clock); clearInterval(recheck); };
  }, [api, enabled, scope, revision, persist, saved]);
  if (!enabled || typeof api.readMarketBriefing !== 'function') return null;
  const state = read?.scope === scope && read.revision === revision ? read : saved;
  return { ...state, now };
}

function ageText(at, now) {
  const hours = Math.floor(Math.max(0, now - Date.parse(at)) / HOUR);
  return hours < 1 ? 'Less than an hour ago' : hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}

export function MarketAttention({ briefing, onOpen, lead = false, programId }) {
  const titleId = useId();
  const [expanded, setExpanded] = useState(false);
  if (!briefing || !onOpen) return null;
  if (!briefing.data) return lead && !briefing.error ? <div role="status" aria-label="Loading latest trend" className="market-placeholder market-lead-placeholder"><span /></div> : null;
  const news = (briefing.data.news || []).filter(row => (!programId || row.programId === programId) && briefing.now - Date.parse(row.at) < 2 * DAY);
  const [first, ...rest] = news;
  const recent = briefing.data.lead;
  const top = first || (lead && recent && briefing.now - Date.parse(recent.at) < 7 * DAY ? recent : null);
  if (!top) return null;
  const label = row => ({ official: 'Confirmed by Google', breaking: 'Breaking news', recent: 'Latest trend' }[row.kind]);
  const livePosts = lead ? (briefing.data.conversations || []).filter(post => post.target.id === top.target.id
    && post.programId === top.programId && Date.parse(post.expiresAt) > briefing.now).length : 0;
  return <section className={`market-attention${lead ? ' market-lead' : ''}${first ? '' : ' market-recent'}`} aria-labelledby={titleId}>
    <div className="market-attention-main">
      <span className="market-attention-icon"><BellRing size={19} aria-hidden="true" /></span>
      <div className="market-attention-copy">
        <div className="market-meta"><strong>{label(top)}</strong><time dateTime={top.at}>{ageText(top.at, briefing.now)}</time>{briefing.data.sample && <span>Sample data</span>}</div>
        <h2 id={titleId}>{top.title}</h2>
        {briefing.error && <small role="status">Refresh unavailable. Showing the last saved results.</small>}
        <TrendPreview detail={top.detail} limit={lead ? 330 : 210} sentences={2} sourceGroups={top.sourceGroups} />
        {lead && (livePosts > 0 || top.sourceCount > 0) && <p className="market-meta market-lead-evidence">
          {livePosts > 0 && <span>{number(livePosts)} matching {livePosts === 1 ? 'post' : 'posts'} in the past 72 hours</span>}
          {!livePosts && top.sourceCount > 0 && <span>{number(top.sourceCount)} {top.sourceCount === 1 ? 'source' : 'sources'} cited by research</span>}
        </p>}
      </div>
      <button type="button" className="market-action" onClick={() => onOpen(top.target)}>{first ? 'Read the update' : 'Open trend'} <ArrowRight size={15} aria-hidden="true" /></button>
    </div>
    {rest.length > 0 && <div className="market-more-news">
      <button type="button" className="market-text-button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Hide other updates' : `See ${rest.length} more ${rest.length === 1 ? 'update' : 'updates'}`}</button>
      {expanded && <ul>{rest.map(row => <li key={row.key}><button type="button" className="market-text-button" onClick={() => onOpen(row.target)}>{row.title}</button><span>{label(row)} · {ageText(row.at, briefing.now)}</span></li>)}</ul>}
    </div>}
  </section>;
}

export function TrendMarketSignal({ signal, onOpenResults }) {
  if (!signal || (!signal.count && !Number.isFinite(signal.score) && !signal.publication)) return null;
  return <div className="market-trend-signal">
    {Number.isFinite(signal.score) && <span title="Share of Conversation opportunity score"><strong>{signal.score}/100</strong> opportunity score</span>}
    {signal.count > 0 && <span><strong>{signal.count}</strong> {signal.count === 1 ? 'active conversation' : 'active conversations'}</span>}
    {signal.publication && onOpenResults && <button type="button" className="market-text-button" onClick={() => onOpenResults(signal.publication.id)}>
      View results · {number(signal.publication.count)} published <ArrowRight size={14} aria-hidden="true" />
    </button>}
  </div>;
}

export function trendMarketSignals(briefing, programId) {
  const signals = new Map();
  const at = id => {
    if (!signals.has(id)) signals.set(id, { count: 0 });
    return signals.get(id);
  };
  for (const row of briefing?.data?.ranked || []) if (!programId || row.programId === programId) at(row.target.id).score = row.score;
  for (const post of briefing?.data?.conversations || []) if ((!programId || post.programId === programId) && Date.parse(post.expiresAt) > briefing.now) at(post.target.id).count++;
  for (const [id, publication] of Object.entries(briefing?.data?.publications || {})) at(id).publication = publication;
  return signals;
}

export function ConversationSourceLink({ post, sample, primary = false, join = false }) {
  if (sample && !post.publicExample) return <span className="market-sample-link">Sample post</span>;
  return <a className={primary ? 'market-source-button' : 'market-text-button'} href={post.url} target="_blank" rel="noopener noreferrer">
    {join && NETWORKS[post.platform] ? `Join on ${NETWORKS[post.platform].name}` : NETWORKS[post.platform]?.action || 'Open original post'} <ArrowUpRight size={15} aria-hidden="true" />
  </a>;
}

export function ConversationCard({ post, related = [], onRelated, now, sample, onOpen, as: Card = 'li', join = false, paired = false }) {
  const [preview, setPreview] = useState(false);
  const network = NETWORKS[post.platform];
  const networkName = network?.name || post.platform;
  const example = post.publicExample;
  const context = paired ? '' : example?.reason;
  const published = Date.parse(post.at);
  return <Card className={`market-conversation${paired ? ' market-conversation-paired' : ''}`}>
    <h3>{example?.title || (paired ? 'Top opportunity' : join ? 'Join the conversation' : post.trend)}</h3>
    {!paired && onOpen && <button type="button" className="market-post-trend market-post-topic" onClick={() => onOpen(post.target)}>
      {example || join ? post.trend : 'View trend'} <ArrowRight size={13} aria-hidden="true" />
    </button>}
    <figure className="market-post-preview">
      <figcaption>
        {network?.mark && <span className="market-platform-mark" data-platform={post.platform}><img src={network.mark} width="16" height="16" alt="" /></span>}
        <span className="market-post-identity">
          <strong>{post.by || 'Public post'}</strong>
          <span>{[networkName, example?.channel].filter(Boolean).join(' · ')}</span>
        </span>
        {Number.isFinite(published) && <time dateTime={post.at} title={`Posted ${COLLECTED_DATE.format(published)}`}>{example
          ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(published) : ageText(post.at, now)}</time>}
      </figcaption>
      <blockquote>{post.text}</blockquote>
      {Number.isFinite(post.comments) && <p className="market-post-replies">{number(post.comments)} {post.comments === 1 ? 'reply' : 'replies'} when collected</p>}
    </figure>
    {context && <p className="market-post-context">{context}</p>}
    {related.length > 0 && onRelated && <button className="market-text-button" type="button" onClick={onRelated}>+{related.length} related</button>}
    {related.length > 0 && !onRelated && <details className="market-post-related">
      <summary aria-label={`Show ${related.length} related conversations for ${post.trend}`}>+{related.length} related</summary>
      <ul>{related.map(item => <li key={item.key}>
        <strong>{item.by || 'Public post'}</strong>
        <p>{item.text}</p>
        <ConversationSourceLink post={item} sample={sample} />
      </li>)}</ul>
    </details>}
    <div className="market-post-action">
      {sample && !example ? <button type="button" className="market-source-button" onClick={() => setPreview(true)}>Preview conversation</button>
        : <ConversationSourceLink post={post} sample={sample} primary join={join} />}
      {sample && !example && <span className="market-sample-link">Sample conversation</span>}
      {example && <span className="market-sample-link">Public example</span>}
    </div>
    {preview && <ResultsSheet title="Sample conversation" onClose={() => setPreview(false)}>
      <p className="results-meta">{[post.by, networkName].filter(Boolean).join(' · ')}</p><p>{post.text}</p>
      {context && <p className="market-post-context">{context}</p>}
    </ResultsSheet>}
  </Card>;
}

export function ConversationOpportunities({ briefing, onOpen, onOpenVoice, onOpenResults, programId, initialTrendId = '', compact = false, showRanks = false }) {
  const titleId = useId();
  const [expanded, setExpanded] = useState(false);
  const [platform, setPlatform] = useState(briefing?.landing?.platform || '');
  const [trendId, setTrendId] = useState(initialTrendId);
  if (!briefing) return null;
  const { data, now, error } = briefing;
  const lastScan = data?.latestSocialScan;
  const live = (data?.conversations || []).filter(post => (!programId || post.programId === programId) && Date.parse(post.expiresAt) > now);
  const platforms = [...new Set(live.map(post => post.platform))];
  const selectedPlatform = platforms.includes(platform) ? platform : '';
  const trendChoices = new Map(live.map(post => [post.target.id, post.trend]));
  const selectedTrend = trendChoices.has(trendId) ? trendId : '';
  const matches = live.filter(post => (!selectedPlatform || post.platform === selectedPlatform) && (!selectedTrend || post.target.id === selectedTrend));
  const limit = compact ? 3 : 12;
  const byTrend = new Map();
  for (const post of matches) {
    if (!byTrend.has(post.target.id)) byTrend.set(post.target.id, []);
    byTrend.get(post.target.id).push(post);
  }
  const featured = compact ? Array.from(byTrend.values(), ([post]) => post) : matches;
  const visible = expanded ? matches : featured.slice(0, limit);
  const filtered = Boolean(selectedTrend || selectedPlatform);
  const ranked = (data?.ranked || []).filter(row => Number.isFinite(row.score) && (!programId || row.programId === programId)
    && (!filtered || byTrend.has(row.target.id)));
  const navigateAll = compact && briefing.all;
  return <section className="market-opportunities" aria-labelledby={titleId}>
    <header className="market-section-head">
      <div><h2 id={titleId}>Share of Conversation opportunities</h2>
        <p>{data?.sample ? 'Sample conversations and illustrative scores.' : lastScan
          ? <>Last research scan <time dateTime={lastScan.at}>{COLLECTED_DATE.format(Date.parse(lastScan.at))}</time>{lastScan.incomplete && ` · ${lastScan.coverageNote || 'Coverage incomplete'}`}</>
          : 'Fresh conversations your brand can join.'}</p></div>
      {onOpenVoice && <button type="button" className="market-text-button" onClick={briefing.results || onOpenVoice}>View Share of Conversation <ArrowRight size={15} aria-hidden="true" /></button>}
    </header>
    {data && <dl className="market-metrics">
      {[
        ['Active opportunities', matches.length, 'Direct posts from the last 72 hours'],
        ['Posted in the last 24h', matches.filter(post => now - Date.parse(post.at) < DAY).length, 'Matching posts by original publish time'],
        ['Trends with opportunities', byTrend.size],
      ].map(([label, value, detail]) => <div key={label}><dt>{label}</dt><dd>{number(value)}{detail && <small>{detail}</small>}</dd></div>)}
    </dl>}
    {!compact && trendChoices.size > 0 && <label className="market-trend-filter">Trend
      <select value={selectedTrend} onChange={event => { setTrendId(event.target.value); setExpanded(false); }}>
        <option value="">All trends</option>
        {[...trendChoices.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([id, title]) => <option value={id} key={id}>{title}</option>)}
      </select>
    </label>}
    {platforms.length > 1 && <div className="market-platform-filter" role="group" aria-label="Filter opportunities by platform">
      {[['', 'All platforms'], ...platforms.map(id => [id, NETWORKS[id]?.name || id])].map(([id, label]) => <button type="button" key={id} aria-pressed={selectedPlatform === id}
        onClick={() => { setPlatform(id); setExpanded(false); }}>{label}</button>)}
    </div>}
    {!data && !error ? <div role="status" aria-label="Loading opportunities" className="market-metrics market-placeholder"><span /><span /><span /></div>
      : visible.length > 0 ? <ul className="market-conversations">{visible.map(post =>
      <ConversationCard key={post.key} post={post} now={now} sample={data?.sample} onOpen={onOpen}
        onRelated={compact && briefing.all ? () => briefing.all(selectedPlatform, post.target.id) : undefined}
        related={compact && !expanded ? byTrend.get(post.target.id).slice(1).filter(item => !post.publicExample || item.publicExample) : []} />
    )}</ul> : <div className="market-empty" role="status"><MessagesSquare size={18} aria-hidden="true" />
      <div><strong>{error ? 'Opportunities are temporarily unavailable' : filtered ? 'No conversations match these filters' : 'No active opportunities right now'}</strong>
        {data && <p>{filtered ? 'Try a different trend or platform.' : data.hasRecentSocialEvidence ? 'No recent posts in the collected sample matched a surfaced trend.' : 'Opportunities will appear when recent social evidence is available.'}</p>}</div>
    </div>}
    {matches.length > Math.min(limit, featured.length) && <button className="market-text-button market-show-all" type="button" aria-expanded={navigateAll ? undefined : expanded}
      onClick={() => navigateAll ? navigateAll(selectedPlatform) : setExpanded(value => !value)}>{expanded ? 'Show fewer opportunities' : `Show all ${number(matches.length)} opportunities`} <ArrowRight size={15} aria-hidden="true" /></button>}
    {showRanks && ranked.length > 0 && <div className="market-ranks">
      <h3>Top Share of Conversation opportunities by trend</h3>
      {selectedPlatform && <p>Scores use all platforms for each matching trend.</p>}
      <ol>{ranked.slice(0, 8).map(row => <li key={row.target.id}>
        <span><strong>{row.score}/100</strong></span>
        <div>{onOpen ? <button type="button" className="market-post-trend" onClick={() => onOpen(row.target)}>{row.trend}</button> : <strong>{row.trend}</strong>}
          <p>{row.reason}</p>{data.publications?.[row.target.id] && <TrendMarketSignal signal={{ publication: data.publications[row.target.id] }} onOpenResults={onOpenResults} />}</div>
      </li>)}</ol>
    </div>}
  </section>;
}

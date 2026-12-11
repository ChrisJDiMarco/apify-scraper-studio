import React, { useEffect, useId, useState } from 'react';
import { ArrowRight, ArrowUpRight, BellRing, MessagesSquare } from 'lucide-react';
import { number } from './ui.jsx';
import linkedinMark from './assets/market-linkedin.png';
import redditMark from './assets/market-reddit.png';
import xMark from './assets/market-x.png';
import './market-briefing.css';

const HOUR = 3600000;
const DAY = 24 * HOUR;
const NETWORKS = {
  linkedin: { name: 'LinkedIn', action: 'Open post on LinkedIn', mark: linkedinMark },
  x: { name: 'X', action: 'Open post on X', mark: xMark },
  reddit: { name: 'Reddit', action: 'Join on Reddit', mark: redditMark },
};

// Never carry one viewer's results into the next workspace or role preview.
export function useMarketBriefing({ api, enabled, scope, revision }) {
  const [read, setRead] = useState(null);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!enabled || typeof api.readMarketBriefing !== 'function') return undefined;
    let alive = true;
    const refresh = async () => {
      try {
        const data = await api.readMarketBriefing();
        if (alive) { setRead({ scope, data }); setNow(Date.now()); }
      } catch (_) {
        if (alive) setRead({ scope, error: true });
      }
    };
    refresh();
    const clock = setInterval(() => setNow(Date.now()), 30000);
    const recheck = setInterval(() => { if (!document.hidden) refresh(); }, 180000);
    return () => { alive = false; clearInterval(clock); clearInterval(recheck); };
  }, [api, enabled, scope, revision]);
  if (!enabled || typeof api.readMarketBriefing !== 'function') return null;
  const state = read?.scope === scope ? read : null;
  return { ...state, now };
}

function ageText(at, now) {
  const hours = Math.floor(Math.max(0, now - Date.parse(at)) / HOUR);
  return hours < 1 ? 'Less than an hour ago' : hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}

export function MarketAttention({ briefing, onOpen }) {
  const titleId = useId();
  const [expanded, setExpanded] = useState(false);
  if (!briefing?.data || !onOpen) return null;
  const news = briefing.data.news.filter(row => briefing.now - Date.parse(row.at) < 2 * DAY);
  const [first, ...rest] = news;
  const recent = briefing.data.lead;
  const top = first || (recent && briefing.now - Date.parse(recent.at) < 7 * DAY ? recent : null);
  if (!top) return null;
  const label = row => ({ official: 'Confirmed by Google', breaking: 'Breaking news', recent: 'Latest trend' }[row.kind]);
  return <section className={`market-attention market-lead${first ? '' : ' market-recent'}`} aria-labelledby={titleId}>
    <div className="market-attention-main">
      <span className="market-attention-icon"><BellRing size={19} aria-hidden="true" /></span>
      <div className="market-attention-copy">
        <div className="market-meta"><strong>{label(top)}</strong><time dateTime={top.at}>{ageText(top.at, briefing.now)}</time></div>
        <h2 id={titleId}>{top.title}</h2>
        {top.detail && <p>{top.detail}</p>}
      </div>
      <button type="button" className="market-action" onClick={() => onOpen(top.target)}>{first ? 'Read the update' : 'Open trend'} <ArrowRight size={15} aria-hidden="true" /></button>
    </div>
    {rest.length > 0 && <div className="market-more-news">
      <button type="button" className="market-text-button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? 'Hide other updates' : `See ${rest.length} more ${rest.length === 1 ? 'update' : 'updates'}`}</button>
      {expanded && <ul>{rest.map(row => <li key={row.key}><button type="button" className="market-text-button" onClick={() => onOpen(row.target)}>{row.title}</button><span>{label(row)} · {ageText(row.at, briefing.now)}</span></li>)}</ul>}
    </div>}
  </section>;
}

function ConversationSourceLink({ post, primary = false }) {
  return <a className={primary ? 'market-source-button' : 'market-text-button'} href={post.url} target="_blank" rel="noopener noreferrer">
    {NETWORKS[post.platform]?.action || 'Open original post'} <ArrowUpRight size={15} aria-hidden="true" />
  </a>;
}

function ConversationCard({ post, related, now, onOpen }) {
  const network = NETWORKS[post.platform];
  const networkName = network?.name || post.platform;
  return <li className="market-conversation">
    <h3>{post.trend}</h3>
    {onOpen && <button type="button" className="market-post-trend market-post-topic" onClick={() => onOpen(post.target)}>
      View trend <ArrowRight size={13} aria-hidden="true" />
    </button>}
    <figure className="market-post-preview">
      <figcaption>
        {network?.mark && <span className="market-platform-mark" data-platform={post.platform}><img src={network.mark} width="16" height="16" alt="" /></span>}
        <span className="market-post-identity">
          <strong>{post.by || 'Public post'}</strong>
          <span>{[networkName, post.community].filter(Boolean).join(' · ')}</span>
        </span>
        <time dateTime={post.at}>{ageText(post.at, now)}</time>
      </figcaption>
      <blockquote>{post.text}</blockquote>
      {Number.isFinite(post.comments) && <p className="market-post-replies">{number(post.comments)} {post.comments === 1 ? 'reply' : 'replies'} when collected</p>}
    </figure>
    {post.context && <p className="market-post-context">{post.context}</p>}
    {related.length > 0 && <details className="market-post-related">
      <summary aria-label={`Show ${related.length} related conversations for ${post.trend}`}>+{related.length} related</summary>
      <ul>{related.map(item => <li key={item.key}>
        <strong>{item.by || 'Public post'}</strong>
        <p>{item.text}</p>
        <ConversationSourceLink post={item} />
      </li>)}</ul>
    </details>}
    <div className="market-post-action">
      <ConversationSourceLink post={post} primary />
    </div>
  </li>;
}

export function ConversationOpportunities({ briefing, onOpen, onOpenVoice }) {
  const titleId = useId();
  const [expanded, setExpanded] = useState(false);
  const [platform, setPlatform] = useState('');
  if (!briefing) return null;
  const { data, now, error } = briefing;
  const live = (data?.conversations || []).filter(post => Date.parse(post.expiresAt) > now);
  const trendCount = new Set(live.map(post => post.target.id)).size;
  const platforms = [...new Set(live.map(post => post.platform))];
  const selectedPlatform = platforms.includes(platform) ? platform : '';
  const matches = live.filter(post => !selectedPlatform || post.platform === selectedPlatform);
  const limit = 3;
  const byTrend = new Map();
  for (const post of matches) {
    if (!byTrend.has(post.target.id)) byTrend.set(post.target.id, []);
    byTrend.get(post.target.id).push(post);
  }
  const featured = Array.from(byTrend.values(), ([post]) => post);
  const visible = expanded ? matches : featured.slice(0, limit);
  return <section className="market-opportunities" aria-labelledby={titleId}>
    <header className="market-section-head">
      <div><h2 id={titleId}>Share of Voice opportunities</h2><p>Fresh conversations your brand can join.</p></div>
      {onOpenVoice && <button type="button" className="market-text-button" onClick={onOpenVoice}>View Share of Voice <ArrowRight size={15} aria-hidden="true" /></button>}
    </header>
    {data && <dl className="market-metrics">
      {[
        ['Active opportunities', live.length, 'Direct posts from the last 72 hours'],
        ['Posted in the last 24h', live.filter(post => now - Date.parse(post.at) < DAY).length],
        ['Trends with opportunities', trendCount],
      ].map(([label, value, detail]) => <div key={label}><dt>{label}</dt><dd>{number(value)}{detail && <small>{detail}</small>}</dd></div>)}
    </dl>}
    {platforms.length > 1 && <div className="market-platform-filter" role="group" aria-label="Filter opportunities by platform">
      {[['', 'All platforms'], ...platforms.map(id => [id, NETWORKS[id]?.name || id])].map(([id, label]) => <button type="button" key={id} aria-pressed={selectedPlatform === id}
        onClick={() => { setPlatform(id); setExpanded(false); }}>{label}</button>)}
    </div>}
    {visible.length > 0 ? <ul className="market-conversations">{visible.map(post =>
      <ConversationCard key={post.key} post={post} now={now} onOpen={onOpen}
        related={!expanded ? byTrend.get(post.target.id).slice(1) : []} />
    )}</ul> : <div className="market-empty" role="status"><MessagesSquare size={18} aria-hidden="true" />
      <div><strong>{error ? 'Opportunities are temporarily unavailable' : !data ? 'Checking recent conversations…' : 'No active opportunities right now'}</strong>
        {data && <p>{data.hasRecentSocialEvidence ? 'No recent posts in the collected sample matched a surfaced trend.' : 'Opportunities will appear when recent social evidence is available.'}</p>}</div>
    </div>}
    {matches.length > Math.min(limit, featured.length) && <button className="market-text-button market-show-all" type="button" aria-expanded={expanded}
      onClick={() => setExpanded(value => !value)}>{expanded ? 'Show fewer opportunities' : `Show all ${number(matches.length)} opportunities`} <ArrowRight size={15} aria-hidden="true" /></button>}
  </section>;
}

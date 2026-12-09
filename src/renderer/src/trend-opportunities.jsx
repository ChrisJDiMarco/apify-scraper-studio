import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Clock3 } from 'lucide-react';
import { friendlyMessage } from './ui.jsx';

export function useTrendOpportunities({ api, program, programs = [], workspaceKey, cardsKey }) {
  const [read, setRead] = useState(null);
  const [retry, setRetry] = useState(0);
  const programKey = (program ? [program.id] : programs.map(row => row.id)).join(',');
  const scope = JSON.stringify([workspaceKey, programKey, cardsKey]);
  useEffect(() => {
    if (!programKey || typeof api?.readTrendOpportunities !== 'function') return undefined;
    let alive = true;
    Promise.allSettled(programKey.split(',').map(programId => api.readTrendOpportunities({ programId }))).then(results => {
      if (!alive) return;
      const entries = results.flatMap(row => row.status === 'fulfilled' ? row.value.entries || [] : []);
      const failed = results.find(row => row.status === 'rejected');
      setRead({ scope, entries, ...(failed && results.every(row => row.status === 'rejected') ? { error: friendlyMessage(failed.reason?.message || '') } : {}) });
    });
    return () => { alive = false; };
  }, [api, programKey, retry, scope]);
  return { result: read?.scope === scope ? read : null, retry: () => setRetry(value => value + 1) };
}

export function OpportunityScore({ entry }) {
  if (!entry || entry.score === null) return null;
  return <p className="trend-opportunity-note"><strong>Share of Voice opportunity {entry.score}/100</strong><span>{entry.reason}</span></p>;
}

export function TrendOpportunities({ program, result, retry, onOpen, cards }) {
  if (!program) return <p className="simple-empty-note">Choose a research program to rank its trends.</p>;
  const cardsById = new Map(cards.map(card => [card.key, card]));
  const resolved = (result?.entries || []).filter(row => cardsById.has(`${row.runId}:${row.themeId}`));
  const ranked = resolved.filter(row => row.score !== null);
  const unranked = resolved.filter(row => row.score === null);
  function row(entry, place) {
    const label = entry.action?.platform === 'linkedin' ? 'Review LinkedIn post to comment' : 'Review source discussion';
    return <li key={`${entry.runId}:${entry.themeId}`} className="opportunity-row">
      {place ? <span className="opportunity-position" aria-label={`Rank ${place}`}>{place}</span> : <span aria-hidden="true" />}
      <div><h3><button className="simple-link" type="button" onClick={() => onOpen(cardsById.get(`${entry.runId}:${entry.themeId}`))}>{entry.name}</button></h3>
        <p>{entry.reason}</p>
        {entry.score !== null && <p className="results-meta">{entry.sampledPosts} topic posts · {entry.previousPosts} in the preceding period</p>}
        {entry.action && <a className="simple-link" href={entry.action.url} target="_blank" rel="noreferrer">{label} <ArrowUpRight size={13} aria-hidden="true" /></a>}
        {entry.action?.text && <p className="results-meta">{entry.action.by ? `${entry.action.by} · ` : ''}{entry.action.text}</p>}
      </div>
      {entry.score !== null ? <div className="opportunity-score"><strong>{entry.score}</strong><span> / 100</span>{entry.urgent && <small><Clock3 size={14} aria-hidden="true" />Time-sensitive</small>}</div> : <span className="results-meta">Awaiting data</span>}
    </li>;
  }
  return <section className="trend-opportunities" aria-labelledby="opportunity-title">
    <h2 id="opportunity-title">Share of Voice opportunity</h2>
    <p>Ranked by discussion demand, room for your brand to be heard, topic fit, and an available conversation.</p>
    {result?.error ? <p role="alert">{result.error} <button type="button" className="simple-link" onClick={retry}>Try again</button></p>
      : !result ? <p role="status">Checking comparable evidence…</p>
      : !resolved.length ? <p>No recent trends match this view.</p>
      : <>
        {ranked.length > 0 && <ol className="opportunity-list">{ranked.map((entry, index) => row(entry, index + 1))}</ol>}
        {unranked.length > 0 && <details open={!ranked.length}><summary>Needs more evidence ({unranked.length})</summary><ul className="opportunity-list">{unranked.map(entry => row(entry, null))}</ul></details>}
        <details><summary>How scores are calculated</summary><p>Demand contributes up to 35 points, room to grow up to 30, topic fit up to 20, and a relevant conversation up to 15. The score uses the observed sample. Recent corroborated news breaks ties.</p></details>
      </>}
  </section>;
}

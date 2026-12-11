import React, { useEffect, useId, useState } from 'react';
import { formatDate, number } from './ui.jsx';
import { can, plural, useViewer, writeProps } from './viewer.js';
import './programs-page.css';

const platformNames = { x: 'X', linkedin: 'LinkedIn', reddit: 'Reddit' };

export function ProgramInfluencers({ api, programId, runId }) {
  const heading = useId();
  const viewer = useViewer();
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(null);
  const canDecide = !runId && typeof api.decideProgramInfluencer === 'function' && can(viewer, 'decideProgramInfluencer');
  async function decide(candidateKey, decision) {
    setBusy(true); setMessage('');
    try {
      const outcome = await api.decideProgramInfluencer({ programId, candidateKey, decision, baseUpdatedAt: result.programUpdatedAt });
      if (decision === 'estimate') { setPending({ candidateKey, ...outcome }); return; }
      setPending(null);
      setVersion(value => value + 1);
    } catch (error) { setMessage(error?.message || 'Could not save this decision.'); }
    finally { setBusy(false); }
  }
  const [result, setResult] = useState(null);
  const [problem, setProblem] = useState(false);
  useEffect(() => {
    let current = true;
    setProblem(false);
    api.readProgramInfluencers({ programId, ...(runId ? { runId } : {}) }).then((data) => {
      if (current) setResult(data);
    }).catch(() => { if (current) setProblem(true); });
    return () => { current = false; };
  }, [api, programId, runId, version]);
  const candidates = (result?.candidates || []).filter(row => row.decision !== 'dismiss').slice(0, runId ? 3 : 20);
  const watchlist = result?.watchlist?.filter(row => ['shortlist', 'following'].includes(row.decision)) || [];

  return <section className="program-influencers" aria-labelledby={heading}>
    {runId ? <h4 id={heading}>Leading influencers in this run</h4> : <h2 id={heading}>Influencer candidates</h2>}
    {message && <p className="simple-error" role="alert">{message}</p>}
    {!runId && watchlist.length > 0 && <details><summary>Watchlist ({watchlist.length})</summary>
      <ul>{watchlist.map(row => <li key={row.key}><a href={row.sourceUrl} target="_blank" rel="noreferrer">{row.name}</a> · {row.decision === 'following' ? 'Approved' : 'Shortlisted'}</li>)}</ul>
    </details>}
    {problem ? <p role="alert">Couldn’t load saved evidence. Reopen this view to retry.</p>
      : !result ? <p role="status">Reading saved evidence…</p>
      : !result.runCount ? <p>{runId ? 'This run has no saved evidence.' : 'This program has no saved evidence from a research run yet.'}</p>
      : <>
        {!runId && <p>{plural(result.runCount, 'recent run')}{result.firstRunAt && result.lastRunAt ? ` · ${formatDate(result.firstRunAt)}${result.lastRunAt.slice(0, 10) !== result.firstRunAt.slice(0, 10) ? ` to ${formatDate(result.lastRunAt)}` : ''}` : ''}.</p>}
        {candidates.length ? <>
          <p>{runId ? `Authors ordered by evidence count.` : `Updated from saved runs over the last 30 days. Authors who posted on two or more days come first.`} {result.total > candidates.length && `Showing ${number(candidates.length)} of ${number(result.total)} authors.`}</p>
          <ul className="program-influencer-list">
            {candidates.map((candidate) => {
              const { example } = candidate;
              const metrics = Object.entries(example.metrics).map(([name, value]) => `${number(value)} ${name}`).join(' · ');
              return <li key={candidate.key}>
                {runId ? <strong>{candidate.name}</strong> : <h3>{candidate.name}</h3>}
                <p>{platformNames[candidate.platform]}{candidate.name !== candidate.author ? ` · ${candidate.author}` : ''} · {plural(candidate.evidenceCount, 'evidence item')}</p>
                {!runId && <p>{plural(candidate.originalDays, 'day')} with original posts{candidate.decision === 'following' ? ' · Following' : candidate.decision === 'shortlist' ? ' · Shortlisted' : ''}</p>}
                {example.text && <p>{example.text}</p>}
                <p><a className="simple-link" href={example.url} target="_blank" rel="noreferrer" aria-label={`Open source for ${candidate.name}`}>Open source</a>
                  {metrics && <span> · {metrics}</span>}</p>
                {canDecide && candidate.decision !== 'following' && <div className="influencer-actions">
                  {candidate.decision !== 'shortlist' && <button type="button" className="simple-quiet" {...writeProps(viewer, busy)} onClick={() => decide(candidate.key, 'shortlist')}>Shortlist</button>}
                  <button type="button" className="simple-quiet" {...writeProps(viewer, busy)} onClick={() => decide(candidate.key, 'dismiss')}>Dismiss</button>
                  {candidate.canFollow && pending?.candidateKey !== candidate.key && <button type="button" className="simple-quiet" {...writeProps(viewer, busy)} onClick={() => decide(candidate.key, 'estimate')}>Review follow</button>}
                  {pending?.candidateKey === candidate.key && <div className="influencer-follow-review"><p>Follow this profile in future runs. It adds one collection target. Estimated increase ${pending.increaseUsd.toFixed(2)} per run, with the existing ${pending.capUsd.toFixed(2)} collection cap.</p>
                    <button type="button" className="simple-primary" {...writeProps(viewer, busy)} onClick={() => decide(candidate.key, 'follow')}>Approve follow</button>
                    <button type="button" className="simple-quiet" disabled={busy} onClick={() => setPending(null)}>Cancel</button>
                  </div>}
                </div>}
              </li>;
            })}
          </ul>
        </> : <p>No authors with source links were found in this evidence.</p>}
      </>}
  </section>;
}

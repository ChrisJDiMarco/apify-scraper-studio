import React, { useEffect, useId, useState } from 'react';
import { formatDate, number } from './ui.jsx';
import { plural } from './viewer.js';
import './programs-page.css';

const platformNames = { x: 'X', linkedin: 'LinkedIn', reddit: 'Reddit' };

export function ProgramInfluencers({ api, programId, runId }) {
  const heading = useId();
  const [result, setResult] = useState(null);
  const [problem, setProblem] = useState(false);
  useEffect(() => {
    let current = true;
    api.readProgramInfluencers({ programId, ...(runId ? { runId } : {}) }).then((data) => {
      if (current) setResult(data);
    }).catch(() => { if (current) setProblem(true); });
    return () => { current = false; };
  }, [api, programId, runId]);
  const candidates = result?.candidates.slice(0, runId ? 3 : result.candidates.length) || [];

  return <section className="program-influencers" aria-labelledby={heading}>
    {runId ? <h4 id={heading}>Leading influencers in this run</h4> : <h2 id={heading}>Influencer candidates</h2>}
    {problem ? <p role="alert">Couldn’t load saved evidence. Reopen this view to retry.</p>
      : !result ? <p role="status">Reading saved evidence…</p>
      : !result.runCount ? <p>{runId ? 'This run has no saved evidence.' : 'This program has no saved evidence from a research run yet.'}</p>
      : <>
        {!runId && <p>{plural(result.runCount, 'recent run')}{result.firstRunAt && result.lastRunAt ? ` · ${formatDate(result.firstRunAt)}${result.lastRunAt.slice(0, 10) !== result.firstRunAt.slice(0, 10) ? ` to ${formatDate(result.lastRunAt)}` : ''}` : ''}.</p>}
        {candidates.length ? <>
          <p>Authors ordered by how often they appear in saved evidence. {result.total > candidates.length && `Showing ${number(candidates.length)} of ${number(result.total)} authors.`}</p>
          <ul className="program-influencer-list">
            {candidates.map((candidate) => {
              const { example } = candidate;
              const metrics = Object.entries(example.metrics).map(([name, value]) => `${number(value)} ${name}`).join(' · ');
              return <li key={candidate.key}>
                {runId ? <strong>{candidate.name}</strong> : <h3>{candidate.name}</h3>}
                <p>{platformNames[candidate.platform]}{candidate.name !== candidate.author ? ` · ${candidate.author}` : ''} · {plural(candidate.evidenceCount, 'evidence item')}</p>
                {example.text && <p>{example.text}</p>}
                <p><a className="simple-link" href={example.url} target="_blank" rel="noreferrer" aria-label={`Open source for ${candidate.name}`}>Open source</a>
                  {metrics && <span> · {metrics}</span>}</p>
              </li>;
            })}
          </ul>
        </> : <p>No authors with source links were found in this evidence.</p>}
      </>}
  </section>;
}

import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, ExternalLink, Search } from 'lucide-react';
import { SOURCE_TYPES } from './program-editor.jsx';
import { coverageWindowLabel, researchRunFacts, scheduledDate } from './program-summary.js';
import { friendlyMessage, number } from './ui.jsx';

const list = (value) => Array.isArray(value) ? value : [];
const platforms = { x: 'X', linkedin: 'LinkedIn', reddit: 'Reddit' };
const jobLabels = { complete: 'Query completed', partial: 'Partial results', capped: 'Reached collection limit', failed: 'Failed', unknown: 'Coverage unavailable' };

function sourceLink(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

function SourceCoverage({ receipt, timeZone }) {
  if (!receipt) return <p className="research-receipt-muted">No source coverage receipt is saved for this run.</p>;
  const coverage = list(receipt.sourceCoverage);
  const lanes = Object.entries(receipt.lanes || {});
  return <>
    {receipt.coverageComplete === false && <p className="research-receipt-muted">Some source coverage is incomplete.</p>}
    {lanes.length > 0 && <dl className="research-receipt-counts">
      {lanes.map(([lane, values]) => <div key={lane}>
        <dt>{platforms[lane] || lane}</dt>
        <dd>{number(values.rows || 0)} items collected</dd>
      </div>)}
    </dl>}
    {coverage.length > 0 && <details className="research-receipt-sources">
      <summary>Source jobs ({number(coverage.length)})</summary>
      <ul>{coverage.map((source, index) => {
        const window = coverageWindowLabel(source.window, timeZone);
        const name = SOURCE_TYPES.find((type) => type.sourceId === source.sourceId)?.name || platforms[source.platform] || 'Source';
        const uncoveredBefore = scheduledDate(source.uncoveredBefore, timeZone);
        return <li key={source.jobId || source.key || index}>
          <span><strong>{name}</strong>{source.targetCount ? ` · ${number(source.targetCount)} ${source.targetCount === 1 ? 'target' : 'targets'}` : ''}</span>
          <span>{jobLabels[source.status] || jobLabels.unknown}</span>
          {window && <small>{window}</small>}
          {source.backfilledHours > 0 && <small>Extended to recover missed coverage.</small>}
          {source.uncoveredBefore && <small>{uncoveredBefore ? `Coverage before ${uncoveredBefore} remains incomplete.` : 'Earlier coverage remains incomplete.'}</small>}
          {source.uncertainStart && <small>Provider start could not be confirmed.</small>}
        </li>;
      })}</ul>
    </details>}
    {!coverage.length && receipt.partialJobs > 0 && <p className="research-receipt-muted">{number(receipt.partialJobs)} {receipt.partialJobs === 1 ? 'source job returned' : 'source jobs returned'} partial results.</p>}
    {!coverage.length && !lanes.length && !receipt.partialJobs && <p className="research-receipt-muted">Source-by-source coverage is unavailable for this run.</p>}
  </>;
}

function StoryCheck({ runId, api, timeZone }) {
  const [query, setQuery] = useState('');
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState(null);
  const [problem, setProblem] = useState('');
  async function check(event) {
    event.preventDefault();
    if (checking || !query.trim()) return;
    setChecking(true); setResult(null); setProblem('');
    try {
      const response = await api.readStudioRun({ runId, storyQuery: query.trim() });
      if (!response?.storyCheck) setProblem('A story check isn’t available for this run.');
      else setResult(response.storyCheck);
    } catch (error) { setProblem(friendlyMessage(error?.message || error) || 'The story couldn’t be checked.'); }
    finally { setChecking(false); }
  }
  return <section className="research-receipt-section" aria-label="Check a story">
    <h2>Check a story</h2>
    <form className="research-receipt-search" onSubmit={check}>
      <label>Headline or source URL<input type="text" maxLength={500} value={query} disabled={checking} onChange={(event) => { setQuery(event.target.value); setResult(null); setProblem(''); }} /></label>
      <button type="submit" className="simple-quiet" disabled={!query.trim() || checking}><Search size={15} aria-hidden="true" />{checking ? 'Checking…' : 'Check this run'}</button>
    </form>
    {problem && <p role="alert" className="pd-error">{problem}</p>}
    {result && <div className="research-receipt-answer" role="status">
      <p>{result.summary}</p>
      {list(result.matches).length > 0 && <ul className="research-receipt-matches">{result.matches.map((match, index) => {
        const url = sourceLink(match.url);
        return <li key={`${match.id || url}-${index}`}>
          <strong>{match.reason}</strong>
          <small>{[platforms[match.platform], scheduledDate(match.publishedAt, timeZone)].filter(Boolean).join(' · ')}</small>
          {match.text && <p>{match.text}</p>}
          {url && <a href={url} target="_blank" rel="noreferrer">Open source <ExternalLink size={12} aria-hidden="true" /></a>}
        </li>;
      })}</ul>}
    </div>}
  </section>;
}

export function ProgramRunReceipt({ program, run, api, canCheckStory, trends = [], onBack, onOpenTrend, onOpenSheets }) {
  const timeZone = program.schedule?.timeZone;
  const coverage = run?.coverage;
  const actual = coverageWindowLabel(run?.window || coverage?.window, timeZone);
  const analysis = coverageWindowLabel(run?.analysisWindow, timeZone);
  const facts = researchRunFacts(run || {});
  const retained = coverage?.retainedCount ?? run?.counts?.retained;
  const eligible = coverage?.discoveryEligibleCount ?? run?.counts?.discoveryEligible;
  const progress = run?.message || (typeof run?.error === 'string' ? run.error : run?.error?.message);
  return <div className="simple-page program-page research-receipt">
    <header className="trend-page-head">
      <div className="trend-page-top"><button type="button" className="simple-back" onClick={onBack}><ArrowLeft size={15} aria-hidden="true" />{program.name} runs</button></div>
      <div className="trend-page-title"><div><h1>{run ? 'Research run' : 'Research run unavailable'}</h1>
        {run && <p className="trend-page-detail">{[program.name, scheduledDate(run.createdAt, timeZone), facts.label].filter(Boolean).join(' · ')}</p>}
        {progress && <p className="trend-page-detail">{friendlyMessage(progress)}</p>}</div>
        {retained > 0 && onOpenSheets && <button type="button" className="simple-quiet" onClick={() => onOpenSheets(run.id)}>Open in Sheets<ArrowRight size={15} aria-hidden="true" /></button>}
      </div>
    </header>
    {run ? <>
      <section className="research-receipt-section" aria-label="Collection and evidence">
        <h2>Collection and evidence</h2>
        <dl className="research-receipt-counts">
          <div><dt>Searched window</dt><dd>{actual || 'Window unavailable'}</dd></div>
          {analysis && analysis !== actual && <div><dt>Reporting window</dt><dd>{analysis}</dd></div>}
          {Number.isFinite(retained) && <div><dt>Evidence retained</dt><dd>{number(retained)}</dd></div>}
          {Number.isFinite(eligible) && <div><dt>Eligible for trend discovery</dt><dd>{number(eligible)}</dd></div>}
        </dl>
        <SourceCoverage receipt={run.collectionReceipt} timeZone={timeZone} />
      </section>
      <section className="research-receipt-section" aria-label="Trends and reports">
        <h2>Trends and reports</h2>
        <p>{number(facts.found)} found · {number(facts.approved)} approved · {number(facts.reports)} reports ready</p>
        {onOpenTrend && trends.length > 0 && <ul className="research-receipt-trends">{trends.map((trend) => <li key={trend.themeId}>
          <button type="button" className="simple-link" onClick={() => onOpenTrend(trend)}>{trend.name}<ArrowRight size={14} aria-hidden="true" /></button>
        </li>)}</ul>}
      </section>
      {canCheckStory && <StoryCheck key={run.id} runId={run.id} api={api} timeZone={timeZone} />}
    </> : <div className="simple-empty"><p>This run isn’t available for this program.</p></div>}
  </div>;
}

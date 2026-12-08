import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUpRight, Bell, CalendarDays, ChartNoAxesCombined, ExternalLink } from 'lucide-react';
import { CalendarView, calendarEntries } from './calendar-view.jsx';
import { friendlyMessage, number } from './ui.jsx';
import { can as canCall, isChannelBase, writeProps } from './viewer.js';
import { hashForRoute } from './deep-links.js';
import './publication-results.css';

const METRICS = {
  reactions: 'Reactions', comments: 'Comments', shares: 'Shares', impressions: 'Impressions',
  clicks: 'Clicks', visits: 'Visits', conversions: 'Conversions',
};
const NETWORKS = { linkedin: 'LinkedIn', x: 'X', reddit: 'Reddit', web: 'Web' };
const date = (value) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: value.includes('T') ? undefined : 'UTC' }).format(new Date(value)) : 'Date needed';
const at = (value) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const attachmentTitle = (row) => row.attachments[0]?.title || 'Published asset';

function ObservationForm({ row, api, viewer, onSaved }) {
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const metrics = Object.fromEntries(Object.keys(METRICS).flatMap(key => data.get(key) ? [[key, Number(data.get(key))]] : []));
    setBusy(true); setProblem('');
    try {
      await api.savePublicationObservation({
        publicationId: row.id, revision: row.revision, metrics,
        ...(data.get('time') ? { observedAt: new Date(data.get('time')).toISOString() } : {}),
        sourceUrl: data.get('source') || '',
      });
      setExpanded(false); onSaved();
    } catch (error) { setProblem(friendlyMessage(error.message)); }
    finally { setBusy(false); }
  }
  if (row.legacy || typeof api.savePublicationObservation !== 'function' || !canCall(viewer, 'savePublicationObservation')) return null;
  if (!expanded) return <button className="simple-quiet" type="button" {...writeProps(viewer)} onClick={() => setExpanded(true)}>Record results</button>;
  return <form className="results-observation" onSubmit={submit}>
    <h3>Record a measurement</h3>
    <div className="results-form-grid">
      <label>Measured at <input name="time" type="datetime-local" /><small>Defaults to now.</small></label>
      <label>Measurement source link <input name="source" type="url" placeholder="https://…" /></label>
      {Object.entries(METRICS).map(([key, label]) => <label key={key}>{label}<input name={key} type="number" inputMode="numeric" min="0" step="1" /></label>)}
    </div>
    <div className="results-actions"><button className="simple-primary" {...writeProps(viewer, busy)} type="submit">Save measurement</button><button type="button" className="simple-quiet" disabled={busy} onClick={() => setExpanded(false)}>Cancel</button></div>
    {problem && <p role="alert">{problem}</p>}
  </form>;
}

function PublicationCard({ row, programs, api, viewer, reload, onNavigate, voice }) {
  const [problem, setProblem] = useState('');
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const newest = row.observations?.[0];
  const program = programs.find(item => item.id === row.attachments[0]?.programId);
  const win = row.benchmark?.find(item => item.status === 'above-typical');
  const benchmark = win || row.benchmark?.find(item => item.kind === 'measured') || row.benchmark?.[0];
  async function remind(reminder, action) {
    setPending(true); setProblem('');
    try { await api.savePublicationReminder({ publicationId: row.id, checkpoint: reminder.checkpoint, action }); reload(); }
    catch (error) { setProblem(friendlyMessage(error.message)); }
    finally { setPending(false); }
  }
  async function refresh() {
    setPending(true); setProblem('');
    try { await api.refreshLinkedInPublication({ publicationId: row.id }); setConfirming(false); reload(); }
    catch (error) { setProblem(friendlyMessage(error.message)); }
    finally { setPending(false); }
  }
  return <article className="results-card" aria-label={attachmentTitle(row)}>
    <div className="results-card-heading">
      <div><p className="results-meta">{[NETWORKS[row.platform], row.account, row.distribution === 'paid' ? 'Sponsored' : '', date(row.publishedAt)].filter(Boolean).join(' · ')}</p>
        <h2>{attachmentTitle(row)}</h2>
        {row.attachments[0]?.themeTitle && <p className="results-trend">Research trend · {row.attachments[0].themeTitle}</p>}</div>
      {win ? <span className="results-win"><ArrowUpRight size={15} aria-hidden="true" />Above typical</span> : !row.publishedAt ? <span className="results-tag">Confirm publication date</span> : null}
    </div>
    {newest ? <><dl className="results-metrics">{Object.entries(newest.metrics).map(([key, value]) => <div key={key}><dt>{METRICS[key]}</dt><dd>{number(value)}</dd></div>)}</dl><p className="results-meta">Measured {at(newest.observedAt)} · {newest.source === 'manual' ? 'Entered by the team' : newest.source === 'linkedin-public' ? 'Public LinkedIn via Apify' : 'Saved collection'}{newest.sourceUrl && <> · <a href={newest.sourceUrl} target="_blank" rel="noreferrer">Measurement source</a></>}</p></> : <p className="results-meta">Waiting for a measurement</p>}
    {benchmark?.kind === 'measured' && <p className="results-benchmark"><strong>{number(benchmark.value)} {METRICS[benchmark.metric].toLowerCase()}</strong> near day 7. Typical range {number(benchmark.low)}–{number(benchmark.high)}, median {number(benchmark.median)}, from {benchmark.count} similar organic posts.</p>}
    {benchmark?.kind === 'thin-sample' && <p className="results-meta">{benchmark.count} comparable posts so far. A benchmark appears after 10.</p>}
    {row.reminders?.length > 0 && <div className="results-reminders">{row.reminders.map(item => <div key={item.id}>
      <span><Bell size={14} aria-hidden="true" />{item.checkpoint === 'day-1' ? 'Day 1' : 'Day 7'} measurement due</span>
      {typeof api.savePublicationReminder === 'function' && canCall(viewer, 'savePublicationReminder') && <div><button type="button" className="simple-link" {...writeProps(viewer, pending)} onClick={() => remind(item, 'snooze')}>Snooze</button><button type="button" className="simple-link" {...writeProps(viewer, pending)} onClick={() => remind(item, 'dismiss')}>Dismiss</button></div>}
    </div>)}</div>}
    <div className="results-actions">
      <a className="simple-link" href={row.url} target="_blank" rel="noreferrer">Open publication <ExternalLink size={13} aria-hidden="true" /></a>
      {typeof api.openStudioAsset === 'function' && canCall(viewer, 'openStudioAsset') && <button className="simple-link" type="button" onClick={() => {
        api.openStudioAsset({ assetId: row.attachments[0].assetId }).catch(error => setProblem(friendlyMessage(error.message)));
      }}>Open asset file</button>}
      {program?.shareOfVoiceEnabled && canCall(viewer, 'readShareOfVoice') && <a className="simple-link" href={hashForRoute({ kind: 'page', page: 'share-of-voice', voice: { ...voice, program: program.id } })}>Share of Voice</a>}
      {onNavigate && <button className="simple-link" type="button" onClick={() => onNavigate({ id: row.id })}>Open result</button>}
    </div>
    {row.canMeasure && typeof api.refreshLinkedInPublication === 'function' && canCall(viewer, 'refreshLinkedInPublication') && (
      confirming ? <div className="results-observation"><p>Check this public Semrush LinkedIn post for reactions and comments. The Apify charge is capped at $0.01.</p>
        <div className="results-actions"><button type="button" className="simple-primary" {...writeProps(viewer, pending)} onClick={refresh}>{pending ? 'Checking…' : 'Check post'}</button>
          <button type="button" className="simple-quiet" disabled={pending} onClick={() => setConfirming(false)}>Cancel</button></div></div>
        : <button type="button" className="simple-quiet" {...writeProps(viewer, pending)} onClick={() => setConfirming(true)}>Refresh public counts</button>
    )}
    {problem && <p role="alert">{problem}</p>}
    <ObservationForm row={row} api={api} viewer={viewer} onSaved={reload} />
  </article>;
}

export function PublicationResultsView({ api, state, viewer, request = {}, onNavigate, onOpenTarget }) {
  const studio = state.contentStudio || {};
  const programs = studio.programs || [];
  const [programId, setProgramId] = useState('');
  const [response, setResponse] = useState(null);
  const [problem, setProblem] = useState('');
  const [loading, setLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  const scope = studio.activeWorkspaceId;
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [channelId, setChannelId] = useState('');
  const channel = isChannelBase(viewer);
  const planRows = calendarEntries({ state, mode: channel ? 'channel' : 'team' });
  const channels = [...new Map(planRows.map(row => [row.channelId, row.channel])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const upcoming = request.section === 'upcoming';
  const publicationId = request.id || '';
  const reload = () => setRevision(value => value + 1);
  const [planUpdates, setPlanUpdates] = useState([]);
  const plans = (state.resultNotices?.plans || []).filter(row => !planUpdates.includes(row.id));
  async function remindPlan(planId, action) {
    setProblem('');
    try {
      await api.savePublicationReminder({ planId, action });
      setPlanUpdates(previous => [...previous, planId]);
    } catch (error) { setProblem(friendlyMessage(error.message)); }
  }
  useEffect(() => {
    if (upcoming || typeof api.readPublicationResults !== 'function') return undefined;
    let alive = true;
    setResponse(null); setProblem(''); setLoading(true);
    api.readPublicationResults(publicationId ? { publicationId } : { programId, channelId, start, end }).then(
      result => { if (alive) setResponse(result); },
      error => { if (alive) setProblem(friendlyMessage(error.message)); },
    ).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [api, publicationId, programId, channelId, start, end, revision, scope, upcoming]);
  async function more() {
    if (loading || response?.nextCursor == null) return;
    const previous = response;
    setLoading(true); setProblem('');
    try {
      const result = await api.readPublicationResults({ programId, channelId, start, end, cursor: previous.nextCursor });
      setResponse(value => value === previous ? { ...result, entries: [...value.entries, ...result.entries] } : value);
    } catch (error) { setProblem(friendlyMessage(error.message)); }
    finally { setLoading(false); }
  }
  const entries = response?.entries || [];
  const wins = entries.filter(row => row.benchmark?.some(result => result.status === 'above-typical'));
  const winIds = new Set(wins.map(row => row.id));
  const queue = entries.filter(row => !winIds.has(row.id) && (!row.publishedAt || row.reminders?.length || !row.observations?.length));
  const queueIds = new Set(queue.map(row => row.id));
  const rest = entries.filter(row => !winIds.has(row.id) && !queueIds.has(row.id));
  const groups = publicationId ? [['', entries]] : [['Wins', wins], ['Needs measurement or details', queue], ['Measured publications', rest]];
  const renderCard = row => <PublicationCard key={row.id} row={row} api={api} viewer={viewer} programs={programs} reload={reload}
    onNavigate={publicationId ? undefined : onNavigate} voice={request.voice} />;
  return <main className="simple-page publication-results">
    <header className="trend-page-head">
      {publicationId && <button type="button" className="simple-back" onClick={() => onNavigate({})}><ArrowLeft size={15} aria-hidden="true" />All results</button>}
      <div className="trend-page-title"><div><h1>Results</h1><p className="trend-page-detail">Follow the work from what you planned to what it achieved.</p></div></div>
      <nav aria-label="Results views" className="results-tabs"><button className="simple-quiet" type="button" aria-current={!upcoming ? 'page' : undefined} onClick={() => onNavigate({})}><ChartNoAxesCombined size={16} aria-hidden="true" />Published</button><button className="simple-quiet" type="button" aria-current={upcoming ? 'page' : undefined} onClick={() => onNavigate({ section: 'upcoming' })}><CalendarDays size={16} aria-hidden="true" />Upcoming</button></nav>
    </header>
    {upcoming ? <>{plans.length > 0 && <div className="results-card"><h2>Publication links due</h2><ul>{plans.map(row => <li key={row.id}><button type="button" className="simple-link" onClick={() => onOpenTarget({ kind: 'trend', id: row.themeId, page: 'trends' })}>{row.title}</button> · {date(row.dueAt.slice(0, 10))}
      {typeof api.savePublicationReminder === 'function' && canCall(viewer, 'savePublicationReminder') && <span className="results-actions"><button type="button" className="simple-link" {...writeProps(viewer)} onClick={() => remindPlan(row.id, 'snooze')}>Snooze</button><button type="button" className="simple-link" {...writeProps(viewer)} onClick={() => remindPlan(row.id, 'dismiss')}>Dismiss</button></span>}</li>)}</ul>{problem && <p role="alert">{problem}</p>}</div>}<CalendarView state={state} viewer={viewer} api={api} mode={channel ? 'channel' : 'team'} embedded onOpenTarget={onOpenTarget} /></>
      : <>
        {!publicationId && programs.length > 1 && <label className="results-filter">Research program <select value={programId} onChange={event => setProgramId(event.target.value)}><option value="">All programs</option>{programs.map(program => <option key={program.id} value={program.id}>{program.name}</option>)}</select></label>}
        {!publicationId && <div className="results-actions results-filters">
          {channels.length > 0 && !channel && <label>Channel <select value={channelId} onChange={event => setChannelId(event.target.value)}><option value="">All channels</option>{channels.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>}
          <label>Published from <input type="date" aria-label="Published from" value={start} max={end || undefined} onChange={event => setStart(event.target.value)} /></label>
          <label>Through <input type="date" aria-label="Published through" value={end} min={start || undefined} onChange={event => setEnd(event.target.value)} /></label>
        </div>}
        {problem && <p role="alert">{problem} <button type="button" className="simple-link" onClick={reload}>Try again</button></p>}
        {loading && !response && <p role="status">Loading results…</p>}
        {response?.missingLinks?.length > 0 && <section className="results-card"><h2>Publication link needed</h2><ul>{response.missingLinks.map(asset => <li key={asset.id}>
          <button type="button" className="simple-link" onClick={() => onOpenTarget({ kind: 'report', page: 'assets', id: asset.id })}>{asset.title}</button>
          {' · '}{asset.publishedAt ? date(asset.publishedAt) : 'Date needed'}
        </li>)}</ul></section>}
        {!loading && response && !response.missingLinks?.length && !entries.length && <div className="results-card"><h2>{publicationId ? 'Result unavailable' : 'No publications yet'}</h2><p>{publicationId ? 'This result may belong to another program.' : 'Mark an asset Published and add its live link to see it here.'}</p></div>}
        {groups.map(([label, rows]) => rows.length > 0 && <section className="results-group" key={label} aria-label={label || undefined}>{label && <h2>{label}</h2>}{rows.map(renderCard)}</section>)}
        {publicationId && response?.market && <section className="results-card"><h2>Share of Voice around publication</h2>
          {response.market.status === 'measured' ? <><p>{response.market.delta > 0 ? '+' : ''}{response.market.delta.toFixed(1)} percentage points across the 7 days before and after. The publication day is excluded.</p><p>{response.market.before.brand} of {response.market.before.mentions} tracked mentions before · {response.market.after.brand} of {response.market.after.mentions} after.</p>{response.market.nearby > 1 && <p>{response.market.nearby} publications in this period.</p>}</> : <p>{response.market.status === 'waiting' ? 'Waiting for the full 7-day follow-up window.' : 'Comparable collection coverage and mentions are needed on both sides of the publication.'}</p>}
        </section>}
        {response?.nextCursor != null && <button className="simple-quiet" type="button" disabled={loading} onClick={more}><ArrowDown size={15} aria-hidden="true" />More publications</button>}
      </>}
  </main>;
}

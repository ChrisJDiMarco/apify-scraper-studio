import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, ChartNoAxesCombined, Settings2 } from 'lucide-react';
import { ShareOfVoice, VoiceMetricInfo } from './share-of-voice.jsx';
import { forgetShareOfVoice, rememberShareOfVoice, restoreShareOfVoice } from './share-of-voice-cache.js';

const count = new Intl.NumberFormat();
const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const displayDate = (value) => date.format(new Date(`${value}T00:00:00Z`));
const percent = (value, total, digits = 1) => total ? `${(100 * value / total).toFixed(digits)}%` : '—';
const statusLabel = {
  setup: 'Setup needed', paused: 'Paused', empty: 'No matching posts', insufficient: 'Too few mentions',
  unavailable: 'Unavailable', conversation: 'Competitors needed',
};

// Home and the dashboard share this read for the lifetime of the app shell.
export function useShareOfVoiceOverview({ api, programs, scopeKey, active, rememberOnReload }) {
  const [read, setRead] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const accessKey = JSON.stringify([scopeKey, programs.map((row) => row.id).sort()]);
  const snapshot = JSON.stringify(programs.map(({ id, name, shareOfVoiceEnabled, shareOfVoiceRevision, shareOfVoiceDataAt, publicationDataAt }) => [id, name, shareOfVoiceEnabled, shareOfVoiceRevision, shareOfVoiceDataAt, publicationDataAt]));
  const cacheKey = rememberOnReload
    ? JSON.stringify([accessKey, programs.map(({ id, shareOfVoiceEnabled, shareOfVoiceRevision, shareOfVoiceDataAt, publicationDataAt }) => [id, shareOfVoiceEnabled, shareOfVoiceRevision, shareOfVoiceDataAt, publicationDataAt]).sort()])
    : '';
  const reportDay = new Date().toISOString().slice(0, 10);
  const restored = useMemo(() => active && cacheKey ? restoreShareOfVoice(cacheKey, reportDay) : null, [active, cacheKey, reportDay]);
  useEffect(() => {
    if (!active) return;
    let current = true;
    Promise.resolve().then(() => api.readShareOfVoiceOverview({ includeDefaultReport: true })).then(
      (data) => {
        if (!current) return;
        if (cacheKey) rememberShareOfVoice(cacheKey, data);
        setRead({ api, accessKey, data });
      },
      (failure) => {
        if (!current) return;
        const denied = [401, 403].includes(failure?.status);
        if (denied && cacheKey) forgetShareOfVoice();
        setRead((previous) => {
          const lastResult = previous?.api === api && previous.accessKey === accessKey ? previous.data : restored;
          return { api, accessKey, data: denied ? undefined : lastResult, error: true };
        });
      },
    );
    return () => { current = false; };
  }, [api, snapshot, accessKey, attempt, active, cacheKey, restored]);
  const result = read?.api === api && read.accessKey === accessKey ? read : { data: restored };
  return { ...result, retry: () => setAttempt((value) => value + 1) };
}

function OverviewStatus({ data, error, retry, onSetup, showCoverage }) {
  if (error) return <p className="voice-roll-note" role="alert">{data ? 'Showing the last result. Share of Conversation couldn’t refresh.' : 'Share of Conversation couldn’t load.'} <button type="button" className="studio-link" onClick={retry}>Try again</button></p>;
  if (!data) return <p className="voice-roll-note" role="status">Reading Share of Conversation…</p>;
  if (!data.total) return <p className="voice-roll-note">No research programs are available.</p>;
  const setup = data.rows.find((row) => row.status === 'setup' || row.status === 'conversation');
  const counts = new Map();
  for (const row of data.rows) {
    if (statusLabel[row.status]) counts.set(row.status, (counts.get(row.status) || 0) + 1);
  }
  if (!counts.size && !showCoverage) return null;
  return <p className="voice-roll-note">
    {showCoverage && `${data.measured} of ${data.total} ${data.total === 1 ? 'program' : 'programs'} measured.`}
    {counts.size > 0 && <> {Array.from(counts, ([status, total]) => data.total === 1 ? statusLabel[status] : `${statusLabel[status]} (${total})`).join(' · ')}.</>}
    {setup && onSetup && <> <button type="button" className="studio-link" onClick={() => onSetup(setup.id)}>{setup.status === 'conversation' ? 'Review competitors' : 'Set up tracking'}</button></>}
  </p>;
}

const indexHelp = 'Each program scores from 0 to 100 based on its brand’s mentions versus its most-mentioned tracked competitor. A tie scores 50. A program needs a competitor and at least 10 combined mentions. Across programs, each measured program counts equally.';
const competitiveHelp = 'Your brand’s mentions divided by all tracked brand mentions in the collected posts. A post counts once for each tracked brand it names.';

function SummaryNumbers({ data, single }) {
  const share = single?.brandCount > 1 && single.mentions > 0;
  return <dl className="voice-roll-metrics">
    <div className="voice-roll-metric voice-roll-feature">
      <dt>Head-to-head index <VoiceMetricInfo label="Head-to-head index">{indexHelp}</VoiceMetricInfo></dt>
      <dd><strong>{data.score}</strong><small> / 100</small></dd>
      <dd className="voice-roll-context">{single ? `vs. ${single.rival}` : 'Across measured programs'}</dd>
    </div>
    {share ? <div className="voice-roll-metric">
      <dt>Competitive share <VoiceMetricInfo label="competitive share">{competitiveHelp}</VoiceMetricInfo></dt>
      <dd><strong>{percent(single.own, single.mentions)}</strong></dd>
      <dd className="voice-roll-context">Rank {single.rank} of {single.brandCount} tracked brands</dd>
    </div> : <div className="voice-roll-metric">
      <dt>Programs leading <VoiceMetricInfo label="programs leading">Counts measured programs where your brand has more mentions than every tracked competitor. Ties count toward coverage.</VoiceMetricInfo></dt>
      <dd><strong>{data.leading}</strong><small> / {data.measured}</small></dd>
      <dd className="voice-roll-context">Ahead of their top competitor</dd>
    </div>}
  </dl>;
}

export function ShareOfVoiceHome({ overview, onOpen, onSetup, api, results }) {
  const [days, setDays] = useState(30);
  const [short, setShort] = useState(null);
  const [programId, choose] = useState('');
  useEffect(() => {
    if (days !== 7) return;
    let live = true;
    api.readShareOfVoiceOverview({ days: 7 }).then(data => {
      if (live) setShort({ base: overview.data, data });
    }, () => { if (live) setShort({ base: overview.data, error: true }); });
    return () => { live = false; };
  }, [days, api, overview.data]);
  const result = days === 30 ? overview : short?.base === overview.data ? short || {} : {};
  const data = result.data;
  const single = data?.rows.find(row => row.id === programId) || data?.rows.find(row => row.posts) || data?.rows[0];
  const delta = single?.posts && single.previous?.posts && !single.partial ? 100 * (single.own / single.posts - single.previous.own / single.previous.posts) : null;
  return <section className="voice-roll-card wb-card" aria-label="Share of Conversation summary" aria-busy={!data && !result.error}>
    <header className="voice-roll-header">
      <div><h2><ChartNoAxesCombined size={20} aria-hidden="true" />Share of Conversation</h2><p>{single?.name || 'All programs'} · Last {days} days</p></div>
      <div className="voice-roll-actions">
        {data?.rows.length > 1 && <select aria-label="Performance program" value={single.id} onChange={event => choose(event.target.value)}>{data.rows.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select>}
        {api?.readShareOfVoiceOverview && [7,30].map(value => <button type="button" className={value === days ? 'simple-primary' : 'simple-quiet'} key={value} aria-pressed={days === value} onClick={() => setDays(value)}>{value}d</button>)}
        {single && onSetup && !['setup', 'conversation'].includes(single.status) && <button type="button" className="simple-quiet voice-roll-settings" onClick={() => onSetup(single.id)}><Settings2 size={16} aria-hidden="true" />Tracking settings</button>}
        <button type="button" className="simple-quiet voice-roll-open" onClick={onOpen}>{results ? 'View results' : 'View dashboard'} <ArrowRight size={16} aria-hidden="true" /></button>
      </div>
    </header>
    {single?.posts > 0 ? <dl className="voice-roll-metrics">
      <div className="voice-roll-metric voice-roll-feature"><dt>Share of Conversation</dt><dd><strong>{percent(single.own, single.posts, 2)}</strong></dd>
        <dd className="voice-roll-context">{count.format(single.own)} of {count.format(single.posts)} on-topic posts mention {single.ownName}</dd>
        <dd className="voice-roll-context">{delta == null ? 'No comparable prior period' : Math.abs(delta) < 0.05 ? 'Stable vs previous '+days+' days' : (delta > 0 ? '+' : '') + delta.toFixed(1) + ' pp vs previous ' + days + ' days'}</dd></div>
      <div className="voice-roll-metric"><dt>Competitive share <VoiceMetricInfo label="competitive share">{competitiveHelp}</VoiceMetricInfo></dt>
        <dd><strong>{single.brandCount > 1 ? percent(single.own, single.mentions) : '—'}</strong></dd>
        {single.brandCount > 1 && single.rank && <dd className="voice-roll-context">Rank {single.rank} of {single.brandCount} tracked brands</dd>}</div>
      <div className="voice-roll-metric"><dt>Daily share</dt><dd><svg width="132" height="36" preserveAspectRatio="none" role="img" aria-label="Daily share of conversation" viewBox="0 0 132 36">
        {single.series?.map((value,i) => value != null && <rect key={i} fill="currentColor" x={i*132/days} y={35-34*value} width={132/days-1} height={1+34*value}><title>{percent(value,1)}</title></rect>)}</svg></dd>
        <dd className="voice-roll-context">{single.partial && 'Partial coverage · '}{single.refreshedAt ? 'Updated ' + new Date(single.refreshedAt).toLocaleString() : 'Through ' + data.end}</dd></div>
    </dl> : data?.score != null && (!single || single.status === 'measured') && <SummaryNumbers data={data} single={single} />}
    <OverviewStatus {...result} retry={days === 30 ? overview.retry : () => setDays(30)} onSetup={onSetup} showCoverage={data?.total > 1 && data.measured !== data.total} />
  </section>;
}

export function ShareOfVoiceDashboard({ api, programs = [], viewer, overview, onBack, editable, brand, settingsProgramId, reportScopeKey, request }) {
  const { data } = overview;
  const canEdit = editable && typeof api.saveShareOfVoice === 'function' && !viewer?.preview;
  const [selection, setSelection] = useState(() => ({ id: request?.program || (canEdit && settingsProgramId ? settingsProgramId : undefined), settings: Boolean(canEdit && settingsProgramId) }));
  const selected = selection.id ?? (programs.length === 1 ? programs[0].id : '');
  const program = programs.find((row) => row.id === selected);
  const score = data?.rows.find((row) => row.id === program?.id)?.score;
  const initialReport = !request?.start && !request?.platform && data?.defaultReport?.programId === program?.id ? data?.defaultReport?.data : undefined;
  const showProgram = (id, settings = false) => setSelection({ id, settings });
  return <div className="simple-page voice-roll-page">
    <header className="simple-page-head"><div><button type="button" className="simple-back" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" /> Home</button><h1>Share of Conversation</h1>
      {data && !program && <p>{displayDate(data.start)} – {displayDate(data.end)} · UTC</p>}</div>
      {programs.length > 0 && <label className="voice-select"><span>Research program</span><select value={program?.id || ''} onChange={(event) => showProgram(event.target.value)}><option value="">All programs</option>{programs.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>}
    </header>
    {!program && data?.score != null && <section className="voice-roll-card wb-card" aria-label="All programs summary"><SummaryNumbers data={data} /></section>}
    {(!program || !data || overview.error) && <OverviewStatus {...overview} onSetup={canEdit ? (id) => showProgram(id, true) : undefined} showCoverage={Boolean(data?.total)} />}
    {program && data && <ShareOfVoice key={program.id} api={api} program={program} viewer={viewer} editable={canEdit} brand={brand} programHeading programIndex={score == null ? null : Math.round(score)} startInSettings={selection.settings} initialReport={initialReport} reportScopeKey={reportScopeKey} initialRange={{ start: request?.start || data.start, end: request?.end || data.end }} initialPlatform={request?.platform} />}
    {!program && data?.rows.length > 0 && <section className="voice-roll-card wb-card" aria-labelledby="voice-compare-title">
      <h2 id="voice-compare-title">Research program comparison</h2>
      <div className="voice-roll-table-wrap" role="region" aria-label="Research program comparison table" tabIndex={0}><table className="voice-roll-table">
        <thead><tr><th scope="col">Program</th><th scope="col">Head-to-head index</th><th scope="col">Competitive share</th><th scope="col">Share of Conversation</th><th scope="col">Strongest competitor</th></tr></thead>
        <tbody>{data.rows.map((entry) => <tr key={entry.id}>
          <th scope="row"><button type="button" className="studio-link voice-roll-drill" onClick={() => showProgram(entry.id)} aria-label={`View details for ${entry.name}`}>{entry.name} <ArrowRight size={14} aria-hidden="true" /></button>{entry.partial && <small>Partial coverage</small>}</th>
          <td>{entry.status === 'measured' ? `${Math.round(entry.score)} / 100` : statusLabel[entry.status]}</td>
          <td>{entry.brandCount > 1 ? percent(entry.own, entry.mentions) : '—'}</td>
          <td>{percent(entry.own, entry.posts)}{entry.posts > 0 && <small>{count.format(entry.posts)} posts</small>}</td>
          <td>{entry.strongest ? entry.rival : '—'}</td>
        </tr>)}</tbody>
      </table></div>
    </section>}

  </div>;
}

import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, ChartNoAxesCombined } from 'lucide-react';
import { ShareOfVoice } from './share-of-voice.jsx';

const count = new Intl.NumberFormat();
const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const displayDate = (value) => date.format(new Date(`${value}T00:00:00Z`));
const percent = (value, total) => total ? `${(100 * value / total).toFixed(1)}%` : '—';
const statusLabel = {
  setup: 'Setup needed', paused: 'Paused', empty: 'No matching posts', insufficient: 'Too few mentions',
  unavailable: 'Unavailable', conversation: 'Competitors needed',
};

function useOverview(api, programs, scopeKey) {
  const [read, setRead] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const accessKey = JSON.stringify([scopeKey, programs.map((row) => row.id)]);
  const snapshot = JSON.stringify(programs.map(({ id, name, shareOfVoiceEnabled, shareOfVoiceRevision, shareOfVoiceDataAt }) => [id, name, shareOfVoiceEnabled, shareOfVoiceRevision, shareOfVoiceDataAt]));
  useEffect(() => {
    let current = true;
    Promise.resolve().then(() => api.readShareOfVoiceOverview()).then(
      (data) => { if (current) setRead({ accessKey, data }); },
      () => { if (current) setRead({ accessKey, error: true }); },
    );
    return () => { current = false; };
  }, [api, snapshot, accessKey, attempt]);
  const result = read?.accessKey === accessKey ? read : null;
  return { ...result, retry: () => setAttempt((value) => value + 1) };
}

function OverviewStatus({ data, error, retry, onSetup }) {
  if (error) return <p className="voice-roll-note" role="alert">Share of Voice couldn’t load. <button type="button" className="studio-link" onClick={retry}>Try again</button></p>;
  if (!data) return <p className="voice-roll-note" role="status">Reading Share of Voice…</p>;
  if (!data.total) return <p className="voice-roll-note">No research programs are available.</p>;
  const setup = data.rows.find((row) => row.status === 'setup' || row.status === 'conversation');
  const counts = new Map();
  for (const row of data.rows) {
    if (statusLabel[row.status]) counts.set(row.status, (counts.get(row.status) || 0) + 1);
  }
  return <p className="voice-roll-note">
    {data.measured} of {data.total} programs measured.
    {counts.size > 0 && <> {Array.from(counts, ([status, total]) => `${statusLabel[status]} (${total})`).join(' · ')}.</>}
    {setup && onSetup && <> <button type="button" className="studio-link" onClick={() => onSetup(setup.id)}>{setup.status === 'conversation' ? 'Review competitors' : 'Set up tracking'}</button></>}
  </p>;
}

function IndexNumbers({ score, label, detail }) {
  return <dl className="voice-roll-metrics">
    <div><dt>Share of Voice Index</dt><dd><strong>{score ?? '—'}</strong>{score !== null && <small> / 100</small>}</dd></div>
    <div><dt>{label}</dt><dd>{detail}</dd></div>
  </dl>;
}

export function ShareOfVoiceHome({ api, programs = [], scopeKey, onOpen, onSetup }) {
  const status = useOverview(api, programs, scopeKey);
  const { data } = status;
  return <section className="voice-roll-card wb-card" aria-label="Share of Voice summary">
    <header className="voice-roll-header"><div><h2><ChartNoAxesCombined size={20} aria-hidden="true" />Share of Voice</h2><p>All programs · Last 30 days</p></div>
      <button type="button" className="simple-quiet" onClick={onOpen}>View dashboard <ArrowRight size={16} aria-hidden="true" /></button></header>
    {data?.score != null && <IndexNumbers score={data.score} label="Programs leading" detail={`${data.leading} of ${data.measured} measured`} />}
    <OverviewStatus {...status} onSetup={onSetup} />
  </section>;
}

export function ShareOfVoiceDashboard({ api, programs = [], viewer, scopeKey, onBack, editable, brand, onSetup }) {
  const status = useOverview(api, programs, scopeKey);
  const { data } = status;
  const [selected, setSelected] = useState('');
  const program = programs.find((row) => row.id === selected);
  const row = data?.rows.find((row) => row.id === program?.id);
  return <div className="simple-page voice-roll-page">
    <header className="simple-page-head"><div><button type="button" className="simple-back" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" /> Home</button><h1>Share of Voice</h1>
      {data && <p>{displayDate(data.start)} – {displayDate(data.end)} · UTC</p>}</div>
      {programs.length > 0 && <label className="voice-select"><span>Research program</span><select value={program?.id || ''} onChange={(event) => setSelected(event.target.value)}><option value="">All programs</option>{programs.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>}
    </header>
    {data && (program ? row?.score != null && <section className="voice-roll-card wb-card" aria-label="30-day program summary"><p className="voice-roll-note">Last 30 days</p><IndexNumbers score={Math.round(row.score)} label="Competitive rank" detail={`${row.rank} of ${row.brandCount} tracked brands`} /></section>
      : data.score != null && <section className="voice-roll-card wb-card" aria-label="All programs summary"><IndexNumbers score={data.score} label="Programs leading" detail={`${data.leading} of ${data.measured} measured`} /></section>)}
    {(!program || !data) && <OverviewStatus {...status} onSetup={onSetup} />}
    {program && data && <ShareOfVoice key={`${program.id}:${data.end}`} api={api} program={program} viewer={viewer} editable={editable} brand={brand} initialRange={{ start: data.start, end: data.end }} />}
    {!program && data?.rows.length > 0 && <section className="voice-roll-card wb-card" aria-labelledby="voice-compare-title">
      <h2 id="voice-compare-title">Research program comparison</h2>
      <div className="voice-roll-table-wrap" role="region" aria-label="Research program comparison table" tabIndex={0}><table className="voice-roll-table">
        <thead><tr><th scope="col">Program</th><th scope="col">Index</th><th scope="col">Competitive share</th><th scope="col">Share of conversation</th><th scope="col">Strongest competitor</th></tr></thead>
        <tbody>{data.rows.map((entry) => <tr key={entry.id}>
          <th scope="row"><button type="button" className="studio-link" onClick={() => setSelected(entry.id)}>{entry.name}</button>{entry.partial && <small>Partial coverage</small>}</th>
          <td>{entry.status === 'measured' ? `${Math.round(entry.score)} / 100` : statusLabel[entry.status]}</td>
          <td>{entry.brandCount > 1 ? percent(entry.own, entry.mentions) : '—'}</td>
          <td>{percent(entry.own, entry.posts)}{entry.posts > 0 && <small>{count.format(entry.posts)} posts</small>}</td>
          <td>{entry.strongest ? entry.rival : '—'}</td>
        </tr>)}</tbody>
      </table></div>
    </section>}
    <details className="voice-roll-note"><summary>How the index works</summary><p>Each program’s index is its own brand’s mentions divided by the combined mentions of that brand and its most-mentioned tracked competitor, multiplied by 100. A tie scores 50. A program needs a competitor and at least 10 combined mentions to count. Each eligible program contributes equally. Percentages and ranks describe the posts collected for that program.</p></details>
  </div>;
}

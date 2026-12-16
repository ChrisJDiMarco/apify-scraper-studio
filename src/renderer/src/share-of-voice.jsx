import { hashForRoute } from './deep-links.js';
import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpRight, ChartNoAxesCombined, ChevronLeft, ChevronRight, Database, Info, RefreshCw, Settings2, Upload } from 'lucide-react';
import { friendlyMessage, number } from './ui.jsx';
import { plural, writeProps } from './viewer.js';
import { Dialog, DialogClose } from './role-screens.jsx';
import { forgetShareOfVoice, rememberShareOfVoiceReport, restoreShareOfVoiceReport } from './share-of-voice-cache.js';
import './share-of-voice.css';

const NETWORKS = [['linkedin', 'LinkedIn'], ['x', 'X'], ['reddit', 'Reddit']];
const PERIODS = [[1, 'Latest day'], [7, '7 days'], [14, '14 days'], [30, '30 days'], [90, '90 days']];
const networkName = (id) => NETWORKS.find(([key]) => key === id)?.[1] || id;
const COLORS = ['var(--voice-ink)', 'var(--voice-network-x)', 'var(--voice-network-reddit)'];
const SHARE_TICKS = [1, .75, .5, .25, 0];
const ratio = (part, total) => total ? part / total : null;
const percent = (value, digits = 1) => value === null ? '—' : new Intl.NumberFormat('en', { style: 'percent', maximumFractionDigits: digits, minimumFractionDigits: digits }).format(value);
const dateLabel = (date, options = { month: 'short', day: 'numeric' }) => new Intl.DateTimeFormat('en', { ...options, timeZone: 'UTC' }).format(new Date(date));
const lines = (value) => value.split('\n').map((part) => part.trim()).filter(Boolean);
const sum = (values) => values.reduce((total, value) => total + value, 0);
const signed = (value) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(1)} pp`;
const windowLabel = (start, end) => start === end ? dateLabel(end) : `${dateLabel(start)} – ${dateLabel(end)}`;
const workspaceBrand = (program, brand) => program.brand?.mode === 'own' ? program.brand.name : brand;
const emptyConfig = (program, brand) => ({
  enabled: true, source: 'program', terms: '',
  brands: [{ name: workspaceBrand(program, brand) || '', aliases: '' }],
});
const formatSettings = (settings, program, brand) => settings.revision ? {
  enabled: settings.enabled, source: settings.source, conversationOnly: settings.conversationOnly, terms: settings.terms.join('\n'),
  brands: settings.brands.length ? settings.brands.map((row) => ({ name: row.name, aliases: row.aliases.filter((alias) => alias !== row.name).join(', ') })) : emptyConfig(program, brand).brands,
} : emptyConfig(program, brand);

export function VoiceMetricInfo({ label, children }) {
  const titleId = useId();
  const descriptionId = useId();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return <span className="voice-info">
    <button type="button" aria-label={`About ${label}`} aria-haspopup="dialog" onClick={() => setOpen(true)}><Info size={17} aria-hidden="true" /></button>
    {open && <Dialog labelledBy={titleId} describedBy={descriptionId} onClose={close} className="voice-info-dialog">
      <header className="studio-dialog-head"><h2 id={titleId}>{label[0].toUpperCase() + label.slice(1)}</h2><DialogClose onClose={close} /></header>
      <p id={descriptionId}>{children}</p>
    </Dialog>}
  </span>;
}

function DailyChart({ data, brands, rank, markers = [], voice, competitive = true }) {
  const traces = competitive ? [0, ...rank.filter(({ index, count }) => index !== 0 && count > 0).slice(0, 2).map(({ index }) => index)] : [];
  const totals = data.map((row) => sum(row.brands));
  const measuredDays = totals.filter(Boolean).length;
  const width = 800;
  const height = 190;
  const x = (index) => 8 + (width - 16) * (data.length === 1 ? 0.5 : index / (data.length - 1));
  const y = (value) => 5 + (height - 10) * (1 - value);
  if (!data.length) return null;
  return <figure className="voice-chart">
    <div className="voice-chart-head"><div><h3>{competitive ? 'Daily competitive share' : 'Publication timeline'}</h3><p>{measuredDays === 1 ? 'Tracked brands were mentioned on 1 day in this view.' : `Tracked brands were mentioned on ${measuredDays} of ${data.length} days.`} Gaps indicate days without tracked mentions.</p></div></div>
    <div className="voice-chart-grid">
      <div className="voice-chart-scale" aria-hidden="true">{SHARE_TICKS.map((level) => <span key={level}>{Math.round(level * 100)}%</span>)}</div>
      <svg role="img" aria-label={competitive ? 'Daily percentage of tracked brand mentions for your brand and top competitors' : 'Publication dates in the selected period'} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" className="voice-plot">
        {SHARE_TICKS.map((level) => <line key={level} x1="0" x2={width} y1={y(level)} y2={y(level)} stroke="var(--voice-rule)" strokeDasharray={level ? '3 4' : undefined} vectorEffect="non-scaling-stroke" />)}
        {data.map((row, index) => markers.some(marker => marker.day === row.date) && <line key={row.date} x1={x(index)} x2={x(index)} y1={0} y2={height} stroke="var(--s-accent-strong, #6837b2)" strokeDasharray="4 3" vectorEffect="non-scaling-stroke"><title>{dateLabel(row.date)} · Publication</title></line>)}
        {traces.map((index, trace) => {
          const values = data.map((row, tick) => ratio(row.brands[index], totals[tick]));
          const d = values.map((value, tick) => value === null ? '' : `${tick && values[tick - 1] !== null ? 'L' : 'M'}${x(tick)},${y(value)}`).join(' ');
          return <g key={index} color={COLORS[trace]}>
            <path d={d} fill="none" stroke="currentColor" strokeWidth={trace === 0 ? 2.8 : 1.8} vectorEffect="non-scaling-stroke" />
            {values.map((value, tick) => value !== null && (measuredDays <= 14 || values[tick - 1] == null && values[tick + 1] == null) ? <path key={data[tick].date} d={`M${x(tick)},${y(value)}h.01`} stroke="currentColor" strokeWidth={trace === 0 ? 7 : 5} strokeLinecap="round" vectorEffect="non-scaling-stroke"><title>{dateLabel(data[tick].date)} · {brands[index].name} · {percent(value)}</title></path> : null)}
          </g>;
        })}
      </svg>
      <div className="voice-chart-dates"><span>{dateLabel(data[0].date)}</span>{data.length > 1 && <span>{dateLabel(data.at(-1).date)}</span>}</div>
    </div>
    {markers.length > 0 && <ul className="voice-publications" aria-label="Publications in this range">{markers.map(marker => <li key={marker.id}><a href={hashForRoute({ kind: 'page', page: 'calendar', id: marker.id, voice })}><span>{dateLabel(marker.day)}</span> {marker.title}<ArrowUpRight size={13} aria-hidden="true" /></a></li>)}</ul>}
    <figcaption>{traces.map((index, trace) => <span key={index}><i style={{ background: COLORS[trace] }} />{brands[index].name}</span>)}</figcaption>
  </figure>;
}

const coverageLabels = { collected: 'Collected', partial: 'Partial', missing: 'Missing', unknown: 'Unknown' };
function CoverageStrip({ days = [], networks }) {
  if (!days.length) return null;
  const full = days.filter(day => Object.values(day.platforms).length && Object.values(day.platforms).every(status => status === 'collected')).length;
  const unknown = days.some(day => Object.values(day.platforms).includes('unknown'));
  return <details className="voice-coverage">
    <summary>Collection records · Full coverage verified for {full} of {days.length} {days.length === 1 ? 'day' : 'days'}
      {unknown && <span>Saved posts still count on days marked Unknown. Older scans may lack detailed collection records.</span>}
    </summary>
    <p>Full coverage requires a successful collection record for every selected source across the entire UTC day.</p>
    {networks.filter(([id]) => days.some(day => day.platforms[id])).map(([id, label]) => <div key={id} className="voice-coverage-row"><strong>{label}</strong><ul aria-label={`${label} coverage by day`}>
      {days.map(({ day, platforms }) => <li key={day} data-coverage={platforms[id] || 'unknown'} title={`${dateLabel(day)} · ${coverageLabels[platforms[id] || 'unknown']}`}><span className="sr-only">{dateLabel(day)} · {coverageLabels[platforms[id] || 'unknown']}</span></li>)}
    </ul></div>)}
    <div className="voice-coverage-legend">{Object.entries(coverageLabels).map(([id, label]) => <span key={id}><i data-coverage={id} />{label}</span>)}</div>
    <p>Partial means the scan covered only part of the day or source list. Missing means a collection failed. Unknown means there’s no record to verify the scan.</p>
  </details>;
}

function BrandShareChart({ brands, rank, total }) {
  const mentioned = rank.filter(({ count }) => count > 0);
  const top = mentioned.slice(0, 5);
  const visible = top.some(({ index }) => index === 0) ? top : [...top, rank.find(({ index }) => index === 0)];
  return <section className="voice-chart voice-brand-chart">
    <h3>Competitive share by brand</h3>
    <p>{number(total)} tracked brand mentions{mentioned.length > 5 && <> · Top 5{visible.length > 5 && ' and your brand'}</>}</p>
    <ul>{visible.map(({ index, count }) => <li key={index} className={index === 0 ? 'voice-chart-own' : undefined}>
      <span>{brands[index].name}{index === 0 && <small>Your brand</small>}</span><strong>{percent(ratio(count, total))}</strong>
      <span className="voice-share-track" aria-hidden="true"><i style={{ width: `${100 * count / total}%` }} /></span>
    </li>)}</ul>
  </section>;
}

function exportCsv(rows, filename) {
  const csvCell = (value) => {
    const safe = String(value ?? '');
    return '"' + (/^[=+\-@\t\r]/.test(safe) ? "'" : '') + safe.replaceAll('"', '""') + '"';
  };
  const body = rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', body], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function BrandBreakdown({ result, brands, rank, networks, pending, incomplete, onDrill, onEditAliases, sectionRef }) {
  const total = sum(result.brandCounts);
  const previous = result.comparison;
  const previousTotal = sum(previous?.brandCounts || []);
  const rows = rank.map(({ count, index }) => {
    const share = ratio(count, total);
    const before = ratio(previous?.brandCounts[index], previousTotal);
    return {
      count, index, share,
      change: share === null || before === null ? null : (share - before) * 100,
      platforms: networks.map(([id]) => {
        const counts = result.brandPlatformCounts?.[id] || [];
        return { id, count: counts[index], share: ratio(counts[index] || 0, sum(counts)) };
      }),
    };
  });
  const exportBrands = () => exportCsv([
    ['Start (UTC)', 'End (UTC)', 'Brand', 'Mentions', 'Competitive share', 'Change (pp)', ...networks.map(([, name]) => `${name} share`)],
    ...rows.map((row) => [result.start, result.end, brands[row.index].name, row.count, row.share === null ? '' : percent(row.share), row.change === null ? '' : row.change.toFixed(1), ...row.platforms.map(({ share }) => share === null ? '' : percent(share))]),
  ], `share-of-conversation-brands-${result.start}-${result.end}.csv`);
  return <section ref={sectionRef} className="voice-breakdown" aria-label="Share by brand and platform" tabIndex={-1}>
    <header className="voice-section-head">
      <div><h3>Share by brand and platform</h3>{onDrill && <p>Select a brand or a platform share to see the posts behind it.</p>}</div>
      <button type="button" className="simple-quiet" disabled={pending} onClick={exportBrands}><ArrowDownToLine size={15} aria-hidden="true" />Brands CSV</button>
    </header>
    <div className="voice-table-scroll" role="region" tabIndex={0} aria-label="Brand comparison table">
      <table className="voice-brand-table">
        <thead><tr><th scope="col">Brand</th><th scope="col">Mentions</th><th scope="col">Share</th><th scope="col">vs. prior</th>{networks.map(([id, label]) => <th scope="col" key={id}>{label}</th>)}</tr></thead>
        <tbody>{rows.map(({ index, count, share, change, platforms }) => <tr key={brands[index].name} className={index === 0 ? 'voice-own-brand' : undefined}>
          <th scope="row">{onDrill ? <button type="button" className="voice-table-link" disabled={pending || count === 0} onClick={() => onDrill(index)}>{brands[index].name}</button> : brands[index].name}{index === 0 && <span className="voice-own-label">Your brand</span>}
            {index > 0 && onEditAliases && <button type="button" className="studio-link voice-edit-aliases" disabled={pending}
              aria-label={`Edit aliases for ${brands[index].name}`} onClick={() => onEditAliases(index)}>Edit aliases</button>}
          </th>
          <td>{count ? number(count) : '0 matches'}</td>
          <td><div className="voice-share-cell"><span className="voice-share-track" aria-hidden="true"><i style={{ width: `${(share || 0) * 100}%` }} /></span><strong>{percent(share)}</strong></div></td>
          <td>{change === null ? <span aria-label="No comparable share">—</span> : signed(Math.abs(change) < 0.05 ? 0 : change)}</td>
          {platforms.map(({ id, count, share }) => <td key={id}>{count && onDrill ? <button type="button" className="voice-table-link" disabled={pending} aria-label={`${brands[index].name} on ${networkName(id)}, ${percent(share)} share, view ${plural(count, 'post')}`} onClick={() => onDrill(index, id)}>{percent(share)}</button> : percent(share)}</td>)}
        </tr>)}</tbody>
      </table>
    </div>
    {rows.some(({ count }) => !count) && <p className="voice-section-note">A zero means no matching name or alias in {number(result.postsCount)} on-topic posts in this view.{incomplete ? ' Source coverage is incomplete.' : ''}</p>}
    <p className="voice-section-note">Platform shares use tracked mentions on that platform. {previous ? `Change is in percentage points compared with ${windowLabel(previous.start, previous.end)} UTC.` : 'Prior period has insufficient comparable coverage.'}</p>
  </section>;
}

function TopicBreakdown({ result, networks, pending, onDrill, sectionRef }) {
  const [showAll, setShowAll] = useState(false);
  const sorted = (result.topics || []).map((row, index) => ({ ...row, index })).filter((row) => row.posts > 0).sort((a, b) => b.posts - a.posts || a.index - b.index);
  const ceiling = sorted[0]?.posts || 1;
  const exportTopics = () => exportCsv([
    ['Start (UTC)', 'End (UTC)', 'Tracked keyword', 'On-topic posts', ...networks.map(([, label]) => label)],
    ...(result.topics || []).map(({ term, posts, platforms }) => [result.start, result.end, term, posts, ...networks.map(([id]) => platforms[id])]),
  ], `share-of-conversation-topics-${result.start}-${result.end}.csv`);
  return <section ref={sectionRef} className="voice-breakdown" aria-label="Topics by platform" tabIndex={-1}>
    <header className="voice-section-head">
      <div><h3>Topics by platform</h3><p>Conversation volume for each tracked keyword.</p></div>
      <button type="button" className="simple-quiet" disabled={pending || !sorted.length} onClick={exportTopics}><ArrowDownToLine size={15} aria-hidden="true" />Topics CSV</button>
    </header>
    <div className="voice-topic-key">{networks.map(([id, label]) => <span key={id}><i data-network={id} aria-hidden="true" />{label}</span>)}</div>
    <ul className="voice-topics">
      {(showAll ? sorted : sorted.slice(0, 12)).map(({ term, posts, platforms, index }) => <li key={term}>
        <strong>{term}</strong>
        <div className="voice-topic-track" role="img" aria-label={networks.map(([id, label]) => `${label} ${number(platforms[id])}`).join(', ')} title={networks.map(([id, label]) => `${label} ${number(platforms[id])}`).join(' · ')}>
          {networks.map(([id]) => <i data-network={id} key={id} style={{ width: `${platforms[id] / ceiling * 100}%` }} />)}
        </div>
        <span className="voice-topic-total">{number(posts)}</span>
        {onDrill && <button type="button" className="simple-quiet" disabled={pending} onClick={() => onDrill(index)} aria-label={`View posts about ${term}`}>View posts<ArrowUpRight size={13} aria-hidden="true" /></button>}
      </li>)}
    </ul>
    {sorted.length > 12 && <button type="button" className="simple-quiet voice-show-topics" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>{showAll ? 'Show top 12 topics' : `Show all ${number(sorted.length)} topics`}</button>}
    <p className="voice-section-note">Posts can match several tracked keywords.</p>
  </section>;
}

function TopicSignals({ result, pending, onDrill, sectionRef }) {
  const previous = result.comparison;
  const signals = !previous ? [] : result.topics.map((row, index) => {
    const before = previous.topicCounts[index];
    return { ...row, index, before, change: row.posts - before };
  }).filter(({ before, change }) => Math.abs(change) >= Math.max(3, before / 2)).sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, 6);
  return <section ref={sectionRef} className="voice-breakdown" aria-label="Volume signals" tabIndex={-1}>
    <header className="voice-section-head"><div><h3>Volume signals</h3><p>{previous ? `Topic activity compared with ${windowLabel(previous.start, previous.end)} UTC.` : 'Comparison needs comparable collection coverage across both periods.'}</p></div></header>
    {signals.length ? <div className="voice-signal-grid">{signals.map(({ term, posts, index, before, change }) => <article className="voice-signal" key={term}>
      <div><strong>{term}</strong><span className="voice-signal-badge">{change > 0 ? 'Rose' : 'Fell'} by {number(Math.abs(change))}</span></div>
      <p>{plural(posts, 'post')} in this period · {number(before)} in the prior period</p>
      {onDrill && posts > 0 && <button type="button" className="simple-quiet" disabled={pending} onClick={() => onDrill(index)} aria-label={`View current posts about ${term}`}>View posts<ArrowUpRight size={13} aria-hidden="true" /></button>}
    </article>)}</div> : previous && <p className="voice-section-note">No tracked topic moved by at least three posts and 50%.</p>}
  </section>;
}

export function ShareOfVoice({ api, program, viewer, editable = false, brand = '', initialRange, initialPlatform = '', initialReport, reportScopeKey, startInSettings = false, programHeading = false, programIndex = null }) {
  const [query, setQuery] = useState(() => ({ days: 30, platform: initialPlatform, brand: -1, topic: -1, postPlatform: '', offset: 0, start: initialRange?.start || '', end: initialRange?.end || '' }));
  const reportKey = reportScopeKey && initialRange?.start && initialRange?.end
    ? JSON.stringify([reportScopeKey, program.id, program.shareOfVoiceRevision, program.shareOfVoiceEnabled, program.shareOfVoiceDataAt, program.publicationDataAt, initialRange.start, initialRange.end])
    : '';
  const [read, setRead] = useState(() => {
    const data = initialReport || (reportKey && restoreShareOfVoiceReport(reportKey));
    return data ? { data, query, aggregate: true } : null;
  });
  const result = read?.data;
  const settledQuery = read?.query;
  const showingSavedReport = Boolean(read?.aggregate);
  const [custom, setCustom] = useState(false);
  const [dates, setDates] = useState(initialRange || { start: '', end: '' });
  const [suggestion, setSuggestion] = useState(null);
  const [chosen, setChosen] = useState([]);
  const [newRival, setNewRival] = useState('');
  const [reviewTerms, setReviewTerms] = useState('');
  const canEdit = editable && typeof api.saveShareOfVoice === 'function' && !viewer?.preview;
  const [settingsOpen, setSettingsOpen] = useState(startInSettings && canEdit);
  const [editedDraft, setDraft] = useState(null);
  const settingsId = useId();
  const settingsRef = useRef(null);
  const aliasToFocus = useRef(null);
  const settingsShortcut = useRef(startInSettings && canEdit);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [message, setMessage] = useState('');
  const [recount, setRecount] = useState(false);
  const [pending, setPending] = useState(false);
  const [revision, refresh] = useState(0);
  const overviewRef = useRef(null);
  const brandsRef = useRef(null);
  const topicsRef = useRef(null);
  const signalsRef = useRef(null);
  const postsRef = useRef(null);
  const loading = Boolean(result) && !error && (settledQuery !== query || read?.revision !== revision || showingSavedReport);
  const saveDefaultReport = reportKey && query.days === 30 && query.start === initialRange.start && query.end === initialRange.end
    && !query.platform && query.brand === -1 && query.topic === -1 && !query.postPlatform && query.offset === 0;
  useEffect(() => {
    let live = true;
    api.readShareOfVoice({ programId: program.id, ...query }).then((data) => {
      if (!live) return;
      if (saveDefaultReport && data.settings?.enabled) rememberShareOfVoiceReport(reportKey, data);
      setRead({ data, query, revision }); setError('');
    }).catch((failure) => {
      if (!live) return;
      if ([401, 403].includes(failure?.status)) {
        forgetShareOfVoice();
        setRead(null);
      }
      setError(friendlyMessage(failure?.message || failure));
    });
    return () => { live = false; };
  }, [api, program.id, program.shareOfVoiceEnabled, program.shareOfVoiceRevision, query, revision, program.shareOfVoiceDataAt, program.publicationDataAt, reportKey, saveDefaultReport]);
  const settings = result?.settings;
  const enabled = Boolean(settings?.enabled);
  const draft = editedDraft || (settingsOpen && settings && !showingSavedReport ? { ...formatSettings(settings, program, brand), revision: settings.revision || '' } : null);
  const formVisible = Boolean(canEdit && settingsOpen && draft && !showingSavedReport && !error);
  useEffect(() => {
    if (!formVisible) return;
    if (aliasToFocus.current !== null) {
      document.getElementById(`${settingsId}-alias-${aliasToFocus.current}`)?.focus();
      aliasToFocus.current = null;
    } else if (settingsShortcut.current) {
      settingsShortcut.current = false;
      settingsRef.current?.focus();
    }
  }, [formVisible, settingsId]);
  function changeQuery(patch) { setError(''); setQuery((current) => ({ ...current, offset: 0, ...patch })); }
  function goTo(reference) {
    reference.current?.focus({ preventScroll: true });
    reference.current?.scrollIntoView?.({ block: 'start' });
  }
  function drillBrand(index, postPlatform = '') {
    changeQuery({ brand: index, topic: -1, postPlatform });
    goTo(postsRef);
  }
  function drillTopic(index) {
    changeQuery({ brand: -1, topic: index, postPlatform: '' });
    goTo(postsRef);
  }
  function openSettings(index = null) {
    aliasToFocus.current = index;
    setDraft({ ...formatSettings(settings, program, brand), revision: settings?.revision || '' });
    setSettingsOpen(true); setActionError(''); setMessage(''); setRecount(false);
  }
  function updateBrand(index, patch) {
    setDraft({ ...draft, brands: draft.brands.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row) });
  }
  async function autoSetup() {
    setPending(true); setActionError(''); setMessage(''); setRecount(false);
    try {
      const proposal = await api.configureShareOfVoice({ programId: program.id, review: Boolean(settings?.enabled && settings.brands.length === 1) });
      if (proposal.status === 'review') {
        setSuggestion(proposal); setChosen(proposal.competitors.map((row) => row.name));
        setReviewTerms(proposal.terms.join('\n')); setNewRival('');
      } else if (proposal.status === 'needs-focus') {
        setActionError('Give this research program a specific topic in Name & focus, then try again.');
      } else if (proposal.status === 'unavailable') {
        setActionError('Automatic setup is unavailable. Check the studio’s AI connection or open Tracking settings.');
      } else if (proposal.status === 'changed') {
        setActionError('The program changed during setup. Try again with the latest focus.');
      } else setMessage('Share of Conversation is configured.');
      refresh((value) => value + 1);
    } catch (failure) { setActionError(friendlyMessage(failure?.message || failure)); }
    finally { setPending(false); }
  }
  async function saveSuggestion() {
    if (!suggestion || !canEdit) return;
    const brands = [suggestion.own, ...suggestion.competitors.filter((row) => chosen.includes(row.name))];
    const rival = newRival.trim();
    if (rival && !brands.some((row) => row.name.toLowerCase() === rival.toLowerCase())) brands.push({ name: rival });
    setPending(true); setActionError('');
    try {
      await api.saveShareOfVoice({ programId: program.id, revision: suggestion.revision, programUpdatedAt: suggestion.programUpdatedAt, config: { enabled: true, source: 'program', terms: lines(reviewTerms), brands, conversationOnly: brands.length === 1 } });
      setSuggestion(null); setMessage(''); setRecount(true); refresh((value) => value + 1);
    } catch (failure) { setActionError(friendlyMessage(failure?.message || failure)); }
    finally { setPending(false); }
  }
  async function save(event) {
    event.preventDefault();
    if (!draft || !canEdit) return;
    const brands = draft.brands
      .filter((row, index) => index === 0 || row.name.trim() || row.aliases.trim())
      .map(({ name, aliases }) => ({ name: name.trim(), aliases: aliases.split(',').map(entry => entry.trim()).filter(Boolean) }));
    setPending(true); setActionError(''); setMessage(''); setRecount(false);
    try {
      await api.saveShareOfVoice({ programId: program.id, revision: draft.revision, config: { enabled: draft.enabled, source: draft.source, terms: lines(draft.terms), brands, conversationOnly: draft.conversationOnly } });
      setSettingsOpen(false);
      if (draft.enabled) setRecount(true);
      else setMessage('Tracking paused. Your settings and imported posts are saved.');
      changeQuery({ brand: -1, topic: -1, postPlatform: '' }); refresh((value) => value + 1);
    } catch (failure) { setActionError(friendlyMessage(failure?.message || failure)); refresh((value) => value + 1); }
    finally { setPending(false); }
  }
  async function importFile(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !canEdit) return;
    setPending(true); setActionError(''); setMessage(''); setRecount(false);
    try {
      if (file.size > 6 * 1024 * 1024) throw new Error('Choose a CSV of at most 6 MB.');
      const outcome = await api.importShareOfVoice({ programId: program.id, csv: await file.text() });
      setMessage(`Added ${number(outcome.added)} posts. ${number(outcome.accepted - outcome.added + outcome.duplicates)} duplicates merged${outcome.skipped ? ` · ${number(outcome.skipped)} unusable rows skipped` : ''}.`);
      changeQuery({ start: '', end: '' }); setCustom(false); refresh((value) => value + 1);
    } catch (failure) { setActionError(friendlyMessage(failure?.message || failure)); }
    finally { setPending(false); }
  }
  const retry = () => { setError(''); refresh((value) => value + 1); };
  if (!settings && error) return <div className="voice-empty"><p role="alert">{error}</p><button type="button" className="simple-quiet" onClick={retry}>Try again</button></div>;
  if (!settings) return <section className="voice voice-report-placeholder" role="status" aria-label="Loading Share of Conversation report">
    <div className="voice-metrics" aria-hidden="true"><div className="voice-metric" /><div className="voice-metric" /><div className="voice-metric voice-metric-feature" /></div>
    <div className="voice-chart-grid-pair" aria-hidden="true"><div className="voice-chart" /><div className="voice-chart" /></div>
  </section>;
  const brands = settings.brands;
  const rank = (result.brandCounts || []).map((count, index) => ({ count, index })).sort((a, b) => b.count - a.count || a.index - b.index);
  const totalMentions = sum(result.brandCounts || []);
  const own = brands[0]?.name || 'Your brand';
  const competitive = brands.length > 1;
  const brandCount = result.brandCounts?.[0] ?? 0;
  const observed = result.coverage?.platforms || [];
  const activePlatform = settledQuery?.platform || '';
  const networks = NETWORKS.filter(([id]) => !activePlatform || id === activePlatform);
  const missing = (result.coverage?.expected || []).filter((platform) => (!activePlatform || platform === activePlatform) && !observed.includes(platform));
  const scannedPosts = result.scannedPosts;
  const checkedScope = activePlatform ? networkName(activePlatform) : observed.map(networkName).join(', ');
  const interrupted = (result.coverage?.partial || 0) + (result.coverage?.failed || 0);
  const coverage = interrupted || missing.length;
  const completeDateRange = result.firstDate === result.start && result.lastDate === result.end;
  const canReadPosts = result.canReadPosts !== false;
  const postsTopic = result.topics?.[settledQuery?.topic]?.term;
  const postsBrand = brands[settledQuery?.brand]?.name;
  const postsNetwork = networkName(settledQuery?.postPlatform);
  const clearableEvidence = postsBrand || postsTopic || postsNetwork;
  const evidenceTitle = postsBrand ? `Posts mentioning ${postsBrand}` : postsTopic ? `Posts about ${postsTopic}` : 'Posts behind the numbers';
  const exportDaily = () => exportCsv([['Date (UTC)', 'On-topic posts', ...brands.map((row) => row.name)], ...result.series.map((row) => [row.date, row.posts, ...row.brands])], `share-of-conversation-daily-${result.start}-${result.end}.csv`);
  return <section className="voice">
    <header className={programHeading ? 'voice-intro voice-intro-embedded' : 'voice-intro'}>
      <div className={programHeading ? 'sr-only' : undefined}><h2>{programHeading ? program.name : 'Share of Conversation'}</h2>{!programHeading && <p>{enabled ? `${own} in the conversation about ${program.name}` : 'Measure how often your brand comes up alongside competitors in this program’s topic.'}</p>}</div>
      <div className="voice-roll-actions">
        {programIndex != null && <span className="voice-index-chip">30-day index <strong>{programIndex} / 100</strong></span>}
        {canEdit && <button type="button" className={enabled ? 'simple-quiet' : 'simple-primary'} onClick={() => settingsOpen ? setSettingsOpen(false) : openSettings()} disabled={showingSavedReport} aria-expanded={settingsOpen} aria-controls={settingsOpen ? settingsId : undefined}><Settings2 size={16} aria-hidden="true" />{settingsOpen ? 'Close settings' : enabled ? 'Tracking settings' : 'Set up tracking'}</button>}
      </div>
    </header>
    {error && <div className="voice-notice voice-review-actions"><p role="alert">Showing the last report. {error}</p><button type="button" className="simple-quiet" onClick={retry}>Try again</button><button type="button" className="simple-quiet" onClick={() => { setCustom(false); changeQuery({ start: '', end: '' }); }}>Reset dates</button></div>}
    {message && <p className="voice-notice" role="status">{message}</p>}
    {recount && !error && <p className="voice-notice" role="status">{loading ? 'Checking saved posts…' :
      !scannedPosts && interrupted ? 'Recount unavailable. The saved sources could not be read for this view.' :
      coverage ? 'Recount complete with incomplete source coverage.' : 'Recount complete for the selected view.'}</p>}
    {actionError && <p className="voice-warning" role="alert">{actionError}</p>}
    {suggestion && canEdit && <section className="voice-config voice-review" aria-labelledby="voice-review-title">
      <div><h3 id="voice-review-title">Review tracking</h3>{suggestion.reviewFocus ? <label>Topic phrases<textarea rows="3" value={reviewTerms} onChange={(event) => setReviewTerms(event.target.value)} /></label> : <p><strong>Topic phrases</strong> {suggestion.terms.join(', ')}</p>}<p>{number(suggestion.sample.posts)} posts matched the suggested phrases in the recent collection</p></div>
      {suggestion.competitors.length > 0 && <fieldset><legend>Competitors to track alongside {suggestion.own.name}</legend>
        {suggestion.competitors.map((row) => <label className="voice-checkbox" key={row.name}><input type="checkbox" disabled={pending} checked={chosen.includes(row.name)} onChange={(event) => setChosen((current) => event.target.checked ? [...current, row.name] : current.filter((name) => name !== row.name))} />{row.name}</label>)}
      </fieldset>}
      {chosen.length < 14 && <label>Another competitor (optional)<input type="text" maxLength={120} value={newRival} onChange={(event) => setNewRival(event.target.value)} /></label>}
      {suggestion.sample.examples.length > 0 && <details><summary>Sample matches</summary><ul>{suggestion.sample.examples.map((post) => <li key={post.id}>{post.text}</li>)}</ul></details>}
      <div className="voice-review-actions"><button type="button" className="simple-primary" {...writeProps(viewer, pending || !reviewTerms.trim())} onClick={saveSuggestion}>{chosen.length || newRival.trim() ? 'Confirm tracking' : 'Track Share of Conversation'}</button><button type="button" className="simple-quiet" disabled={pending} onClick={() => setSuggestion(null)}>Close review</button></div>
    </section>}
    {enabled && !competitive && canEdit && !showingSavedReport && !suggestion && typeof api.configureShareOfVoice === 'function' && <div className="voice-notice voice-review-actions"><p>Tracking Share of Conversation for {own}. Add competitors to measure competitive share.</p><button type="button" className="simple-quiet" {...writeProps(viewer, pending)} onClick={autoSetup}>{pending ? 'Checking the program…' : 'Review competitors'}</button></div>}
    {formVisible && <form id={settingsId} ref={settingsRef} tabIndex={-1} aria-label="Share of Conversation tracking settings" className="voice-config" onSubmit={save}>
      <label className="voice-checkbox"><input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} /> Track Share of Conversation</label>
      <label>Post source<select value={draft.source} onChange={(event) => setDraft({ ...draft, source: event.target.value })}><option value="program">Saved program collections</option><option value="import">Tracker CSV export</option></select></label>
      <div className="voice-config-field">
        <label htmlFor={`${settingsId}-terms`}>Topic keywords</label>
        <textarea id={`${settingsId}-terms`} rows="4" value={draft.terms} onChange={(event) => setDraft({ ...draft, terms: event.target.value })} placeholder={'AI search\nAI overviews\nanswer engine optimization'} aria-describedby={`${settingsId}-terms-hint`} />
        <small id={`${settingsId}-terms-hint`}>One phrase per line. A post matches if it contains any phrase.</small>
      </div>
      <fieldset className="voice-config-brands" aria-describedby={`${settingsId}-brands-hint`}>
        <legend>Tracked brands</legend>
        <small id={`${settingsId}-brands-hint`}>Separate aliases with commas. Include alternate names, handles, or domains as they appear in posts.</small>
        {draft.brands.map((row, index) => <div className="voice-brand-fields" key={index}>
          <label>{index === 0 ? 'Your brand' : `Competitor ${index}`}<input type="text" maxLength={120} value={row.name}
            onChange={event => updateBrand(index, { name: event.target.value })} /></label>
          <label>Aliases<input type="text" id={`${settingsId}-alias-${index}`} aria-label={`Aliases for ${row.name || (index === 0 ? 'your brand' : `competitor ${index}`)}`}
            placeholder="Alternate name, @handle" value={row.aliases} onChange={event => updateBrand(index, { aliases: event.target.value })} /></label>
          {index > 0 && <button type="button" className="simple-quiet" aria-label={`Remove ${row.name || `competitor ${index}`}`}
            onClick={() => setDraft({ ...draft, brands: draft.brands.filter((_, rowIndex) => rowIndex !== index) })}>Remove</button>}
        </div>)}
        {draft.brands.length < 15 && <button type="button" className="simple-quiet" onClick={() => setDraft({ ...draft, brands: [...draft.brands, { name: '', aliases: '' }] })}>Add competitor</button>}
      </fieldset>
      <button type="submit" className="simple-primary" {...writeProps(viewer, pending)}>{pending ? 'Saving…' : 'Save tracking settings'}</button>
    </form>}
    {!enabled ? <div className="voice-empty"><ChartNoAxesCombined size={28} aria-hidden="true" /><h3>Build a view of your market conversation</h3><p>{canEdit ? 'Use the research program’s focus and brand to set up tracking.' : 'Tracking is currently paused.'}</p>{canEdit && !settings.revision && !suggestion && typeof api.configureShareOfVoice === 'function' && <button type="button" className="simple-primary" {...writeProps(viewer, pending)} onClick={autoSetup}>{pending ? 'Checking the program…' : 'Set up automatically'}</button>}</div> : <>
      <div className="voice-toolbar">
        <div className="voice-period" aria-label="Reporting period">
          {PERIODS.map(([days, label]) => <button key={days} type="button" aria-pressed={!custom && query.days === days} onClick={() => { setCustom(false); changeQuery({ days, start: '', end: days === 1 ? '' : initialRange?.end || '' }); }}>{label}</button>)}
          <button type="button" aria-pressed={custom} onClick={() => { if (!custom) setDates({ start: result.firstDate > result.start ? result.firstDate : result.start, end: result.lastDate && result.lastDate < result.end ? result.lastDate : result.end }); setCustom(!custom); if (custom) changeQuery({ start: '', end: '' }); }}>Custom</button>
        </div>
        <label className="voice-select"><span className="sr-only">Platform</span><select value={query.platform} onChange={(event) => changeQuery({ platform: event.target.value, postPlatform: '' })}><option value="">All platforms</option>{NETWORKS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <button className="simple-quiet" type="button" onClick={retry} aria-label="Refresh Share of Conversation" title="Refresh"><RefreshCw size={15} aria-hidden="true" /></button>
        {loading && !recount && <span className="voice-loading" role="status">Updating view…</span>}
      </div>
      {custom && <form className="voice-toolbar voice-custom" onSubmit={(event) => { event.preventDefault(); changeQuery(dates); }}>
        <label>From<input type="date" required value={dates.start} min={result.firstDate || undefined} max={dates.end || result.lastDate || undefined} onChange={(event) => setDates({ ...dates, start: event.target.value })} /></label>
        <label>Through<input type="date" required value={dates.end} min={dates.start || result.firstDate || undefined} max={result.lastDate || undefined} onChange={(event) => setDates({ ...dates, end: event.target.value })} /></label>
        <button className="simple-quiet" type="submit">Apply dates</button>
      </form>}
      <div className="voice-source">
        <Database size={16} aria-hidden="true" />
        <div><strong>{settings.source === 'import' ? 'Tracker export' : 'Program collections'}</strong><span>{dateLabel(result.start)} – {dateLabel(result.end, { month: 'short', day: 'numeric', year: 'numeric' })} UTC{result.lastDate && !completeDateRange ? ` · Posts available ${dateLabel(result.firstDate, { month: 'short', day: 'numeric', year: 'numeric' })} to ${dateLabel(result.lastDate, { month: 'short', day: 'numeric', year: 'numeric' })}` : result.lastDate ? '' : ' · No dated posts yet'}{result.refreshedAt ? ` · Source updated ${dateLabel(result.refreshedAt)}` : ''}</span>
          {Number.isInteger(scannedPosts) && <span>{scannedPosts ? `Checked ${plural(scannedPosts, 'saved post')}${checkedScope ? ` on ${checkedScope}` : ''} · ${plural(result.postsCount, 'on-topic post')}` : 'No usable saved posts in this view'}</span>}
        </div>
        {settings.source === 'import' && canEdit && !showingSavedReport && <label className="simple-quiet voice-upload"><Upload size={15} aria-hidden="true" />{pending ? 'Importing…' : 'Import tracker CSV'}<input type="file" accept=".csv,text/csv" disabled={pending} aria-label="Import tracker CSV" onChange={importFile} /></label>}
      </div>
      {settings.source === 'import' && canEdit && <details className="voice-import-help"><summary>CSV format</summary><p>Include every on-topic post, including posts that name no tracked brand. CSV columns are platform, published_at, text, and optionally post_id, url, author, and type.</p></details>}
      {result.postsCount > 0 && <div className="voice-notice voice-takeaway">
        <strong>{!competitive ? `${own} appears in ${number(brandCount)} of ${number(result.postsCount)} on-topic posts`
          : !totalMentions ? 'No tracked brand mentions in this sample'
          : rank[0]?.index === 0 && (rank[1]?.count ?? 0) < brandCount ? `${own} leads with ${percent(ratio(brandCount, totalMentions))} of tracked mentions`
          : rank[0]?.count === brandCount ? `${own} is tied for the lead in this sample`
          : `${brands[rank[0].index].name} leads with ${percent(ratio(rank[0].count, totalMentions))} of tracked mentions`}</strong>
        <span>{number(result.postsCount)} on-topic posts · {number(totalMentions)} tracked mentions · {windowLabel(result.start, result.end)}</span>
      </div>}
      <CoverageStrip days={result.coverage?.days} networks={networks} />
      {Boolean(coverage) && <p className="voice-warning">{interrupted ? `${number(interrupted)} source collections were incomplete or unavailable. ` : ''}{missing.length ? `No saved coverage for ${missing.map(networkName).join(', ')}. ` : ''}Shares use the posts available in this sample.</p>}
      {result.publicationMarkers?.length > 0 && (!competitive || !totalMentions) && <DailyChart data={result.series} brands={brands} rank={rank} markers={result.publicationMarkers} voice={{ start: result.start, end: result.end, platform: settledQuery?.platform }} competitive={false} />}
      {!result.postsCount ? <div className="voice-empty"><ChartNoAxesCombined size={26} aria-hidden="true" /><h3>{scannedPosts === 0 && interrupted ? 'Source coverage is unavailable' : scannedPosts === 0 && result.lastDate ? 'No saved coverage in this view' : result.lastDate ? 'No on-topic posts in this view' : 'Waiting for the first posts'}</h3><p>{scannedPosts === 0 && interrupted ? 'Refresh to try reading the saved posts again.' : result.lastDate ? scannedPosts === 0 ? 'Try a wider date range or a different platform.' : 'Try a wider date range, a different platform, or review your topic keywords.' : settings.source === 'import' ? 'Import the tracker’s on-topic posts to populate this dashboard.' : 'Saved collections from this program will populate the dashboard as they arrive.'}</p></div> : <>
        <nav className="voice-jump" aria-label="Jump to Share of Conversation sections">
          {[['Overview', overviewRef], ['Brands', brandsRef], ['Topics', topicsRef], ['Signals', signalsRef], ...(canReadPosts ? [['Posts', postsRef]] : [])].map(([label, reference]) => <button type="button" key={label} onClick={() => goTo(reference)}>{label}</button>)}
        </nav>
        <div ref={overviewRef} className="voice-metrics" tabIndex={-1}>
          <article className="voice-metric"><span className="voice-metric-label">On-topic posts <VoiceMetricInfo label="on-topic posts">Unique collected posts matching at least one tracking keyword in this view.</VoiceMetricInfo></span><strong>{number(result.postsCount)}</strong><small>{NETWORKS.filter(([id]) => result.platformCounts[id]).map(([id, name]) => `${name} ${number(result.platformCounts[id])}`).join(' · ')}</small></article>
          <article className="voice-metric"><span className="voice-metric-label">Share of Conversation <VoiceMetricInfo label="Share of Conversation">The percentage of on-topic posts that mention your brand, including posts that name no tracked brand in the total.</VoiceMetricInfo></span><strong>{percent(ratio(brandCount, result.postsCount), 2)}</strong><small>{number(brandCount)} posts mentioning {own} / {number(result.postsCount)} on-topic posts</small></article>
          {competitive && <article className="voice-metric voice-metric-feature"><span className="voice-metric-label">Competitive share <VoiceMetricInfo label="competitive share">Your brand’s mentions divided by all tracked brand mentions. A post can count once for each brand it names.</VoiceMetricInfo></span><strong>{percent(ratio(brandCount, totalMentions))}</strong><small>{number(brandCount)} of {number(totalMentions)} tracked brand mentions{brandCount ? ` · Rank ${1 + rank.filter((row) => row.count > brandCount).length} of ${brands.length}` : ''}</small></article>}
        </div>
        {competitive && totalMentions > 0 && <div className="voice-chart-grid-pair">
          <DailyChart data={result.series} brands={brands} rank={rank} markers={result.publicationMarkers} voice={{ start: result.start, end: result.end, platform: settledQuery?.platform }} />
          <BrandShareChart brands={brands} rank={rank} total={totalMentions} />
        </div>}
        <BrandBreakdown result={result} brands={brands} rank={rank} networks={networks} pending={loading} onDrill={canReadPosts ? drillBrand : undefined} incomplete={Boolean(coverage)} onEditAliases={canEdit && !settingsOpen && !showingSavedReport && !error ? openSettings : undefined} sectionRef={brandsRef} />
        <TopicBreakdown result={result} networks={networks} pending={loading} onDrill={canReadPosts ? drillTopic : undefined} sectionRef={topicsRef} />
        <TopicSignals result={result} pending={loading} onDrill={canReadPosts ? drillTopic : undefined} sectionRef={signalsRef} />
        {canReadPosts ? <section ref={postsRef} className="voice-posts" aria-label="Evidence posts" tabIndex={-1} aria-busy={loading}>
          <header><div><h3>{evidenceTitle}</h3><p aria-live="polite">{plural(result.matches, 'matching post')}{postsNetwork ? ` on ${postsNetwork}` : ''}</p></div>
            {clearableEvidence && <button type="button" className="simple-quiet" disabled={loading} onClick={() => changeQuery({ brand: -1, topic: -1, postPlatform: '' })}>Clear post filter</button>}
            <button type="button" className="simple-quiet" disabled={loading} onClick={exportDaily}><ArrowDownToLine size={15} aria-hidden="true" />Daily counts CSV</button>
          </header>
          {showingSavedReport && <p className="voice-section-note">{error ? 'Source posts are unavailable while the report refresh is failing.' : 'Loading source posts…'}</p>}
          {!showingSavedReport && result.posts.length === 0 && <p className="voice-empty">No posts match these filters.</p>}
          {result.posts.map((post) => <article key={post.id}>
            <div className="voice-post-meta"><strong>{networkName(post.platform)}{post.author ? ` · ${post.author}` : ''}</strong><span>{dateLabel(post.publishedAt)}</span></div>
            <p>{post.text}</p>
            <div className="voice-post-foot"><span>{post.brands.map((index) => brands[index].name).join(' · ') || 'No tracked brand mentioned'}</span>{post.url && <a href={post.url} target="_blank" rel="noreferrer" onClick={typeof api.openSourceUrl === 'function' ? (event) => { event.preventDefault(); Promise.resolve(api.openSourceUrl(post.url)).catch((failure) => setActionError(friendlyMessage(failure?.message || failure))); } : undefined}>Original post <ArrowUpRight size={13} aria-hidden="true" /></a>}</div>
          </article>)}
          {!showingSavedReport && result.matches > 20 && <footer><button type="button" className="simple-quiet" disabled={loading || !result.offset} onClick={() => changeQuery({ offset: Math.max(0, result.offset - 20) })}><ChevronLeft size={16} />Previous</button><span>{number(result.offset + 1)}–{number(Math.min(result.offset + 20, result.matches))} of {number(result.matches)}</span><button type="button" className="simple-quiet" disabled={loading || result.offset + 20 >= result.matches} onClick={() => changeQuery({ offset: result.offset + 20 })}>Next<ChevronRight size={16} /></button></footer>}
        </section> : <div className="voice-toolbar"><button type="button" className="simple-quiet" disabled={loading} onClick={exportDaily}><ArrowDownToLine size={15} aria-hidden="true" />Daily counts CSV</button></div>}
      </>}
      <p className="voice-method">Shares describe this program’s saved sample. Accounts and search terms influence which posts are represented.{settings.changedAt && <> Tracking last updated {dateLabel(settings.changedAt.slice(0, 10))}.</>}</p>
      <details className="voice-method"><summary>How these numbers are counted</summary><p>We count distinct published posts matching any configured keyword, using UTC dates. Each post contributes one mention per tracked brand it names. Competitive share divides a brand’s mentions by all tracked brand mentions in the sample. A keyword breakdown counts a post once for each keyword it matches.</p><p>The prior period has the same number of days and ends the day before the selected period begins. Comparisons require observed posts for each sampled platform each day. Signals show changes of at least three posts and 50% of the prior count. When the prior count is zero, a three-post gain is enough.</p><p><strong>Topic keywords</strong> {settings.terms.join(', ')}</p></details>
    </>}
  </section>;
}

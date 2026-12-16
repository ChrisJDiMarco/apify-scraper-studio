import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowRight, ArrowUpRight, Bell, CalendarDays, ChartNoAxesCombined, ExternalLink, Link2, Plus } from 'lucide-react';
import { CalendarView } from './calendar-view.jsx';
import { channelOf, libraryChannels } from '../../shared/library-tree.js';
import { statusOf } from './asset-editor.jsx';
import { publicationReportingDay } from '../../shared/publication-placement.mjs';
import { PublicationRecordForm, ResultsSheet } from './publication-record-form.jsx';
import { friendlyMessage, number } from './ui.jsx';
import { can as canCall, isChannelBase, writeProps } from './viewer.js';
import { hashForRoute } from './deep-links.js';
import './publication-results.css';

const METRICS = {
  reactions: 'Reactions', comments: 'Comments', shares: 'Shares', impressions: 'Impressions',
  clicks: 'Clicks', visits: 'Visits', conversions: 'Conversions',
};
const NETWORKS = { linkedin: 'LinkedIn', x: 'X', reddit: 'Reddit', web: 'Web' };
const date = (value) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value)) : 'Date needed';
const at = (value) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const attachmentTitle = (row) => row.attachments[0]?.title || 'Published asset';

const SOCIAL_METRICS = ['reactions', 'comments', 'shares'];
const WEB_METRICS = ['visits', 'clicks', 'conversions'];
const hasWin = row => row.benchmark?.some(item => item.status === 'above-typical');
const checkpointLabel = value => value === 'day-1' ? 'Day 1' : 'Day 7';
const rowPlacement = (row, channels) => [
  NETWORKS[row.platform], channels.get(row.attachments[0]?.channelId), row.distribution === 'paid' ? 'Sponsored' : '', row.publishedAt ? date(row.reportingDay || publicationReportingDay(row.publishedAt)) + ' UTC' : 'Date needed',
].filter(Boolean).join(' · ');

function ObservationForm({ row, api, viewer, expanded, onExpanded, onSaved }) {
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
      onExpanded(false); onSaved('Measurement saved.');
    } catch (error) { setProblem(friendlyMessage(error.message)); }
    finally { setBusy(false); }
  }
  if (row.legacy || typeof api.savePublicationObservation !== 'function' || !canCall(viewer, 'savePublicationObservation')) return null;
  if (!expanded) return <button className="simple-primary" type="button" {...writeProps(viewer)} onClick={() => onExpanded(true)}>{row.observations?.length ? 'Record another measurement' : 'Record results'}</button>;
  const channel = row.attachments[0]?.channelId;
  const primaryMetrics = row.platform !== 'web' || channel === 'social' ? SOCIAL_METRICS : channel === 'newsletter' ? ['impressions', 'clicks'] : WEB_METRICS;
  const metricField = (key, index) => <label key={key}>{METRICS[key]}<input name={key} type="number" inputMode="numeric" min="0" step="1" autoFocus={index === 0 && key === primaryMetrics[0]} /></label>;
  return <form className="results-observation" onSubmit={submit}>
    <h3>Record a measurement</h3>
    <div className="results-form-grid">
      {primaryMetrics.map(metricField)}
    </div>
    <details className="results-more-fields">
      <summary>More metrics and source</summary>
      <div className="results-form-grid">
        {Object.keys(METRICS).filter(key => !primaryMetrics.includes(key)).map(metricField)}
        <label><span>Measured at <small>(defaults to now)</small></span><input name="time" type="datetime-local" /></label>
        <label><span>Measurement source link <small>(optional)</small></span><input name="source" type="url" placeholder="https://…" /></label>
      </div>
    </details>
    <div className="results-actions"><button className="simple-primary" {...writeProps(viewer, busy)} type="submit">Save measurement</button><button type="button" className="simple-quiet" disabled={busy} onClick={() => onExpanded(false)}>Cancel</button></div>
    {problem && <p role="alert">{problem}</p>}
  </form>;
}

function PublicationDetail({ row, market, programs, api, viewer, reload, voice, channels, onEdit, measureFirst }) {
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState('');
  const [pending, setPending] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [measuring, setMeasuring] = useState(measureFirst);
  const newest = row.observations?.[0];
  const program = programs.find(item => item.id === row.attachments[0]?.programId);
  const benchmark = row.benchmark?.find(item => item.status === 'above-typical')
    || row.benchmark?.find(item => item.kind === 'measured') || row.benchmark?.[0];
  async function remind(reminder, action) {
    setPending(true); setProblem(''); setNotice('');
    try {
      await api.savePublicationReminder({ publicationId: row.id, checkpoint: reminder.checkpoint, action });
      reload();
      setNotice(action === 'snooze' ? 'Reminder snoozed.' : 'Reminder dismissed.');
    } catch (error) { setProblem(friendlyMessage(error.message)); }
    finally { setPending(false); }
  }
  async function refresh() {
    setPending(true); setProblem(''); setNotice('');
    try {
      await api.refreshLinkedInPublication({ publicationId: row.id });
      setConfirming(false); reload(); setNotice('Public counts refreshed.');
    } catch (error) { setProblem(friendlyMessage(error.message)); }
    finally { setPending(false); }
  }
  return <>
    <section className="results-detail-title">
      <p className="results-meta">{rowPlacement(row, channels)}{row.account && ' · ' + row.account}</p>
      <h3>{attachmentTitle(row)}</h3>
      {row.attachments[0]?.themeTitle && <p className="results-meta">From the research trend “{row.attachments[0].themeTitle}”</p>}
      <div className="results-actions">
        <a className="simple-link" href={row.url} target="_blank" rel="noreferrer">Open live publication <ExternalLink size={13} aria-hidden="true" /></a>
        {row.attachments[0]?.assetId && typeof api.openStudioAsset === 'function' && canCall(viewer, 'openStudioAsset') && <button className="simple-link" type="button" onClick={() => {
          api.openStudioAsset({ assetId: row.attachments[0].assetId }).catch(error => setProblem(friendlyMessage(error.message)));
        }}>Open asset file</button>}
        {onEdit && <button className="simple-link" type="button" {...writeProps(viewer)} onClick={onEdit}>{row.publishedAt ? 'Edit details' : 'Add publication date'}</button>}
      </div>
    </section>
    <section className="results-subcard">
      <h3>Post performance</h3>
      {row.checkpoints?.map(point => <p className="results-meta" key={point.id}><b>{checkpointLabel(point.id)}</b> · {point.metrics ? Object.entries(point.metrics).map(([key,value]) => number(value)+' '+(METRICS[key] || key).toLowerCase()).join(' · ') : 'No measurement in this window'}</p>)}
      {row.platform === 'linkedin' && row.distribution === 'organic' && <details className="results-more-fields">
        <summary>How benchmarks work</summary>
        <p className="results-meta">Golden Thread compares reactions and comments separately against organic LinkedIn posts from the same account and asset format. It considers the latest 30 posts from the preceding 120 days and needs at least 10 with a measurement between day 6 and day 8. A result is above typical when it beats the top of the middle-half range.</p>
      </details>}
      {newest ? <>
        <dl className="results-metrics">{Object.entries(newest.metrics).map(([key, value]) => <div key={key}><dt>{METRICS[key]}</dt><dd>{number(value)}</dd></div>)}</dl>
        <p className="results-meta">Measured {at(newest.observedAt)} · {newest.source === 'manual' ? 'Entered by the team' : newest.source === 'linkedin-public' ? 'Public LinkedIn via Apify' : 'Saved collection'}{newest.sourceUrl && <> · <a href={newest.sourceUrl} target="_blank" rel="noreferrer">Measurement source</a></>}</p>
      </> : <p className="results-meta">Waiting for the first measurement.</p>}
      {benchmark?.kind === 'measured' && <p className="results-benchmark"><strong>{number(benchmark.value)} {METRICS[benchmark.metric].toLowerCase()}</strong> near day 7. Typical range {number(benchmark.low)}–{number(benchmark.high)}, median {number(benchmark.median)}, from {benchmark.count} similar organic posts.</p>}
      {benchmark?.kind === 'thin-sample' && <p className="results-meta">{benchmark.count} comparable posts so far. A benchmark appears after 10.</p>}
      {row.reminders?.length > 0 && <div className="results-reminders">{row.reminders.map(item => <div key={item.id}>
        <span><Bell size={14} aria-hidden="true" />{checkpointLabel(item.checkpoint)} measurement due</span>
        {typeof api.savePublicationReminder === 'function' && canCall(viewer, 'savePublicationReminder') && <div>
          <button type="button" className="simple-link" {...writeProps(viewer, pending)} onClick={() => remind(item, 'snooze')}>Snooze</button>
          <button type="button" className="simple-link" {...writeProps(viewer, pending)} onClick={() => remind(item, 'dismiss')}>Dismiss</button>
        </div>}
      </div>)}</div>}
      <div className="results-actions">
        <ObservationForm row={row} api={api} viewer={viewer} expanded={measuring} onExpanded={setMeasuring}
          onSaved={message => { reload(); setNotice(message); }} />
        {!measuring && row.canMeasure && typeof api.refreshLinkedInPublication === 'function' && canCall(viewer, 'refreshLinkedInPublication')
          && <button type="button" className="simple-quiet" {...writeProps(viewer, pending)} onClick={() => setConfirming(true)}>Refresh public counts</button>}
      </div>
      {confirming && <div className="results-observation">
        <p>Check this public Semrush LinkedIn post for reactions and comments. The Apify charge is capped at $0.01.</p>
        <div className="results-actions">
          <button type="button" className="simple-primary" {...writeProps(viewer, pending)} onClick={refresh}>{pending ? 'Checking…' : 'Check post'}</button>
          <button type="button" className="simple-quiet" disabled={pending} onClick={() => setConfirming(false)}>Cancel</button>
        </div>
      </div>}
      {problem && <p className="results-error" role="alert">{problem}</p>}
      {notice && <p className="results-meta" role="status">{notice}</p>}
    </section>
    <section className="results-subcard">
      <h3>Market conversation</h3>
      {market?.status === 'measured' ? <>
        <p><strong>{market.delta > 0 ? '+' : ''}{market.delta.toFixed(1)} percentage points</strong> in competitive share across the 7 days before and after publication.</p>
        <p className="results-meta">{market.before.brand} of {market.before.mentions} tracked mentions before · {market.after.brand} of {market.after.mentions} after. The comparison excludes publication day.{market.nearby > 1 && ` ${market.nearby} publications landed in this period.`}</p>
      </> : <p className="results-meta">{
        market?.status === 'waiting' ? 'Waiting for the full 7-day follow-up window.' :
        market?.status === 'unavailable' ? 'Share of Conversation data is temporarily unavailable.' :
        market ? 'Comparable collection coverage and mentions are needed on both sides of the publication.' :
        !row.publishedAt ? 'Add a publication date to compare the surrounding periods.' :
        'A comparison is available for publications linked to a program that tracks Share of Conversation.'
      }</p>}
      {program?.shareOfVoiceEnabled && canCall(viewer, 'readShareOfVoice') && <a className="simple-link" href={hashForRoute({ kind: 'page', page: 'share-of-voice', voice: { ...voice, program: program.id } })}>View Share of Conversation <ArrowUpRight size={14} aria-hidden="true" /></a>}
    </section>
  </>;
}

function usePublicationRead(api, query, revision) {
  const [state, setState] = useState(null);
  const active = useRef(null);
  useEffect(() => {
    if (!query) return undefined;
    const current = { query };
    active.current = current;
    api.readPublicationResults(query).then(
      data => { if (active.current === current) setState({ query, data }); },
      error => { if (active.current === current) setState({ query, problem: friendlyMessage(error.message) }); },
    );
    return () => { active.current = null; };
  }, [api, query, revision]);
  const shown = state?.query === query ? state : null;
  async function more() {
    const current = active.current;
    if (current?.query !== query || shown?.paging || shown?.data?.nextCursor == null) return;
    setState({ ...shown, paging: true, problem: '' });
    try {
      const data = await api.readPublicationResults({ ...query, cursor: shown.data.nextCursor });
      if (active.current === current) setState({ query, data: { ...data, entries: [...shown.data.entries, ...data.entries] } });
    } catch (error) {
      if (active.current === current) setState({ ...shown, problem: friendlyMessage(error.message) });
    }
  }
  return { ...shown, loading: Boolean(query && !shown), more };
}

function ResultRow({ symbol: Symbol, title, detail, action, children, tone = '' }) {
  return <li className="results-row">
    <span className={`results-row-icon ${tone}`}><Symbol size={17} aria-hidden="true" /></span>
    <div className="results-row-copy">
      {action ? <button type="button" className="results-row-title" aria-label={`Open result for ${title}`} onClick={action}>{title}</button> : <strong>{title}</strong>}
      <p className="results-meta">{detail}</p>
    </div>
    {children || (action && <span className="results-row-arrow"><ArrowRight size={18} aria-hidden="true" /></span>)}
  </li>;
}

// The Calendar keeps its planning grid. Links from reminders and assets open just the referenced publication.
export function CalendarPublicationDialog({ api, state, viewer, request, onClose }) {
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(false);
  const publicationId = request.id || '';
  const planId = request.planId || '';
  const query = useMemo(() => publicationId ? { publicationId } : planId ? {} : null, [publicationId, planId]);
  const read = usePublicationRead(api, query, revision);
  const reload = () => setRevision(value => value + 1);
  const studio = state.contentStudio || {};
  const channel = isChannelBase(viewer);
  const edition = (studio.workspaces || []).find(item => item.id === studio.activeWorkspaceId)?.editionId;
  const channels = new Map([...libraryChannels(edition), ...(studio.customChannels || [])].map(item => [item.id, item.name]));
  const assets = channel ? studio.channelView?.assets || [] : studio.assets || [];
  const plan = (state.resultNotices?.commitments || state.resultNotices?.plans || []).find(item => item.id === planId);
  const selected = publicationId ? read.data?.entries?.find(item => item.id === publicationId) : null;
  const editable = selected?.attachments.find(item => assets.some(asset => asset.id === item.assetId));
  const canEdit = Boolean(editable && canCall(viewer, 'setAssetStatus') && typeof api.setAssetStatus === 'function');
  const canRecordPlan = Boolean(plan && canCall(viewer, 'recordTrendPublication') && typeof api.recordTrendPublication === 'function');
  const canRemind = canRecordPlan && plan.due && canCall(viewer, 'savePublicationReminder') && typeof api.savePublicationReminder === 'function';
  if (read.data && (canRecordPlan || (editing && canEdit))) {
    const runs = new Map((studio.contentRuns || []).map(run => [run.id, run]));
    const candidates = canRecordPlan ? assets.filter(asset => channel
      ? asset.themeId === plan.themeId && viewer.channelId === plan.channelId
      : runs.get(asset.runId)?.kit?.themeId === plan.themeId && channelOf(asset.deliverableId, edition) === plan.channelId).map(asset => asset.id) : undefined;
    const record = canRecordPlan ? { candidates, plan: { ...plan, channelName: channels.get(plan.channelId) } }
      : { preset: editable.assetId, details: selected };
    return <PublicationRecordForm api={api} viewer={viewer} assets={assets} record={record}
      officialSocialAccounts={read.data.officialSocialAccounts}
      linkedinRefreshAvailable={canCall(viewer, 'refreshLinkedInPublication') && read.data.linkedinRefreshAvailable}
      onClose={canRecordPlan ? onClose : () => setEditing(false)}
      onReminderAction={canRemind ? action => api.savePublicationReminder({ planId, action }) : undefined}
      onSaved={() => { if (canRecordPlan) onClose(); else { setEditing(false); reload(); } }} />;
  }
  return <ResultsSheet title={planId ? 'Publication reminder' : 'Publication details'} onClose={onClose}>
    {(read.loading || (planId && !state.resultNotices)) && <p role="status">Loading publication…</p>}
    {read.problem && <p className="results-error" role="alert">{read.problem} <button type="button" className="simple-link" onClick={reload}>Try again</button></p>}
    {read.data && !selected && (!planId || state.resultNotices) && <p>This publication or commitment is unavailable in this workspace.</p>}
    {selected && <PublicationDetail row={selected} market={read.data.market} programs={studio.programs || []}
      api={api} viewer={viewer} channels={channels} voice={request.voice} reload={reload}
      onEdit={canEdit ? () => setEditing(true) : undefined} />}
  </ResultsSheet>;
}

const LIST_QUERY = {};
const choiceRank = { approved: 0, scheduled: 1, published: 2, 'in-review': 3, draft: 4 };
const daysAgo = days => {
  const then = new Date();
  then.setUTCDate(then.getUTCDate() - days);
  return publicationReportingDay(then);
};

export function PublicationResultsView({ voiceHome, voiceDashboard, api, state, viewer, request = {}, onNavigate, onOpenTarget }) {
  const studio = state.contentStudio || {};
  const programs = studio.programs || [];
  const edition = (studio.workspaces || []).find(item => item.id === studio.activeWorkspaceId)?.editionId;
  const channels = new Map([...libraryChannels(edition), ...(studio.customChannels || [])].map(item => [item.id, item.name]));
  const [programId, setProgramId] = useState('');
  const [range, setRange] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [channelId, setChannelId] = useState('');
  const [revision, setRevision] = useState(0);
  const [notice, setNotice] = useState('');
  const [record, setRecord] = useState(null);
  const [measureId, setMeasureId] = useState('');
  const [handledPlans, setHandledPlans] = useState([]);
  const [planProblem, setPlanProblem] = useState('');
  const [planPending, setPlanPending] = useState('');
  const [showAllFollowUps, setShowAllFollowUps] = useState(false);
  const conversation = voiceDashboard && request.section === 'conversation';
  const overview = voiceHome && !request.section && !request.id && !request.planId;
  const upcoming = request.section === 'upcoming' || Boolean(request.planId);
  const publicationId = request.id || '';
  const channel = isChannelBase(viewer);
  const allowRead = typeof api.readPublicationResults === 'function' && canCall(viewer, 'readPublicationResults');
  const canRecord = typeof api.setAssetStatus === 'function' && canCall(viewer, 'setAssetStatus');
  const canRecordPlan = typeof api.recordTrendPublication === 'function' && canCall(viewer, 'recordTrendPublication');
  const canMeasure = typeof api.savePublicationObservation === 'function' && canCall(viewer, 'savePublicationObservation');
  const assets = (channel ? studio.channelView?.assets || [] : studio.assets || []).slice().sort((a, b) => choiceRank[statusOf(a)] - choiceRank[statusOf(b)] || (b.createdAt || '').localeCompare(a.createdAt || ''));
  const runs = new Map((studio.contentRuns || []).map(run => [run.id, run]));
  const plans = (state.resultNotices?.plans || []).filter(plan => !handledPlans.includes(plan.id));
  const commitments = (state.resultNotices?.commitments || state.resultNotices?.plans || [])
    .filter(plan => !handledPlans.includes(plan.id));
  const assetsForPlan = plan => assets.filter(asset => channel
    ? asset.themeId === plan.themeId && viewer.channelId === plan.channelId
    : runs.get(asset.runId)?.kit?.themeId === plan.themeId && channelOf(asset.deliverableId, edition) === plan.channelId).map(asset => asset.id);
  const from = range === 'custom' ? start : range ? daysAgo(Number(range) - 1) : '';
  const through = range === 'custom' ? end : range ? daysAgo(0) : '';
  const filtered = Boolean(programId || channelId || range);
  const invalidRange = Boolean(from && through && from > through);
  const filterQuery = useMemo(() => allowRead && !upcoming && !invalidRange && (programId || channelId || from || through)
    ? { programId, channelId, start: from, end: through } : null, [allowRead, upcoming, programId, channelId, from, through, invalidRange]);
  const detailQuery = useMemo(() => allowRead && publicationId ? { publicationId } : null, [allowRead, publicationId]);
  const all = usePublicationRead(api, allowRead ? LIST_QUERY : null, revision);
  const narrowed = usePublicationRead(api, filterQuery, revision);
  const detail = usePublicationRead(api, detailQuery, revision);
  const list = filterQuery ? narrowed : all;
  const entries = list.data?.entries || [];
  const baseline = all.data?.entries || [];
  const missingLinks = all.data?.missingLinks || [];
  const followUps = baseline.filter(row => !row.publishedAt || row.reminders?.length || (!row.legacy && !row.observations?.length && canMeasure));
  const wins = baseline.filter(hasWin);
  const selected = detail.data?.entries?.[0];
  const editableAsset = selected?.attachments.find(item => assets.some(asset => asset.id === item.assetId));
  const currentRecord = record?.routeId === publicationId && record?.upcoming === upcoming ? record : null;
  const reload = () => setRevision(value => value + 1);
  const clear = () => { setProgramId(''); setChannelId(''); setRange(''); setStart(''); setEnd(''); };
  const go = (next = {}) => { setRecord(null); onNavigate({ voice: request.voice, ...next }); };
  function openResult(id, measure = false, message = '') {
    setMeasureId(measure ? id : '');
    setNotice(message);
    go({ id });
  }
  const openRecord = (options = {}) => setRecord({ routeId: publicationId, upcoming, ...options });
  const targetPlan = canRecordPlan && !publicationId && commitments.find(plan => plan.id === request.planId);
  const planOptions = plan => ({ candidates: assetsForPlan(plan), planId: plan.id, plan: { ...plan, channelName: channels.get(plan.channelId) } });
  const directRecord = !currentRecord && targetPlan ? planOptions(targetPlan) : null;
  const formRecord = currentRecord || directRecord;
  const canUpdatePlans = typeof api.savePublicationReminder === 'function' && canCall(viewer, 'savePublicationReminder');
  const firstUse = all.data && !all.data.total && !baseline.length && !missingLinks.length;
  const recordButton = <button className="simple-primary" type="button" {...writeProps(viewer)} onClick={() => openRecord()}><Plus size={17} aria-hidden="true" />Record publication</button>;

  async function remindPlan(planId, action) {
    setPlanProblem(''); setPlanPending(planId);
    try {
      await api.savePublicationReminder({ planId, action });
      setNotice(action === 'snooze' ? 'Reminder snoozed.' : 'Reminder dismissed.');
    } catch (error) { setPlanProblem(friendlyMessage(error.message)); }
    finally { setPlanPending(''); }
  }

  const planRow = (plan, due) => {
    const candidates = assetsForPlan(plan);
    return <ResultRow key={plan.id} symbol={CalendarDays} title={plan.title}
      detail={[(due ? 'Record publication' : plan.plannedFor ? 'Planned' : 'Follow-up'), channels.get(plan.channelId), date(plan.dueAt?.slice(0, 10) || plan.plannedFor)].filter(Boolean).join(' · ')}>
      <div className="results-row-actions">
        {canRecordPlan ? <button type="button" className="simple-quiet" {...writeProps(viewer)} onClick={() => openRecord(planOptions(plan))}>Record publication</button>
          : canRecord && candidates.length > 0
          ? <button type="button" className="simple-quiet" {...writeProps(viewer)} onClick={() => openRecord({ candidates, preset: candidates.length === 1 ? candidates[0] : undefined, planId: plan.id })}>Record publication</button>
          : <button type="button" className="simple-quiet" onClick={() => onOpenTarget({ kind: 'trend', id: plan.themeId, page: 'trends' })}>Open trend</button>}
        {due && canUpdatePlans && <>
          <button type="button" className="simple-link" {...writeProps(viewer, Boolean(planPending))} onClick={() => remindPlan(plan.id, 'snooze')}>Snooze</button>
          <button type="button" className="simple-link" {...writeProps(viewer, Boolean(planPending))} onClick={() => remindPlan(plan.id, 'dismiss')}>Dismiss</button>
        </>}
      </div>
    </ResultRow>;
  };
  const planRows = plans.map(plan => planRow(plan, true));
  const planList = commitments.length > 0 && <section className="results-panel"><h2>Publishing commitments</h2><ul className="results-rows">
    {commitments.map(plan => planRow(plan, plans.some(row => row.id === plan.id)))}
  </ul></section>;
  const attention = [
    ...missingLinks.map(asset => <ResultRow key={asset.id} symbol={Link2} title={asset.title || 'Untitled asset'} detail="Live link needed">
      {canRecord && assets.some(item => item.id === asset.id)
        ? <button type="button" className="simple-quiet" {...writeProps(viewer)} onClick={() => openRecord({ preset: asset.id })}>Add live link</button>
        : <button type="button" className="simple-quiet" onClick={() => onOpenTarget({ kind: 'report', page: 'assets', id: asset.id })}>Open asset</button>}
    </ResultRow>),
    ...planRows,
    ...followUps.map(row => {
      const canRecordResults = row.publishedAt && canMeasure && !row.legacy;
      const status = !row.publishedAt ? 'Publication date needed' : row.reminders?.length
        ? row.reminders.map(item => checkpointLabel(item.checkpoint)).join(' and ') + ' measurement due' : 'Waiting for first measurement';
      return <ResultRow key={row.id} symbol={Bell} title={attachmentTitle(row)} detail={status}>
        <button type="button" className="simple-quiet" onClick={() => openResult(row.id, Boolean(canRecordResults))}>
          {canRecordResults ? 'Record results' : 'Open result'}
        </button>
      </ResultRow>;
    }),
  ];
  const failure = list.problem || all.problem;
  return <main className="simple-page publication-results">
    <header className="trend-page-head results-head">
      <div className="trend-page-title results-title">
        <div><h1>Results</h1><p className="trend-page-detail">Track what you published and how it performed.</p></div>
        {canRecord && (upcoming || (all.data && !firstUse)) && recordButton}
        {canRecordPlan && !canRecord && !upcoming && commitments.length > 0 && <button type="button" className="simple-primary" onClick={() => go({ section: 'upcoming' })}><Plus size={17} aria-hidden="true" />Record publication</button>}
      </div>
      <nav aria-label="Results views" className="simple-segment results-tabs">
        {voiceHome && <button type="button" aria-current={overview ? 'page' : undefined} onClick={() => go()}>Overview</button>}
        <button type="button" aria-current={!overview && !conversation && !upcoming ? 'page' : undefined} onClick={() => go({ section: 'posts' })}><ChartNoAxesCombined size={16} aria-hidden="true" />{voiceHome ? 'Post performance' : 'Published'}</button>
        {voiceDashboard && <button type="button" aria-current={conversation ? 'page' : undefined} onClick={() => go({ section: 'conversation' })}>Share of Conversation</button>}
        <button type="button" aria-current={upcoming ? 'page' : undefined} onClick={() => go({ section: 'upcoming' })}><CalendarDays size={16} aria-hidden="true" />Upcoming</button>
      </nav>
    </header>
    {notice && !publicationId && <p className="results-notice" role="status">{notice}</p>}
    {planProblem && <p className="results-error" role="alert">{planProblem}</p>}
    {overview && <>{voiceHome}
      {baseline.length > 0 && <section className="results-panel"><h2>Recent posts by channel</h2>
        <p>Measured posts among the latest {baseline.length} publications</p>
        {[...new Set(baseline.map(row => row.attachments[0]?.channelId))].map(id => {
          const rows = baseline.filter(row => row.attachments[0]?.channelId === id);
          return <p key={id || 'other'}><b>{channels.get(id) || 'Other'}</b> · {rows.length} published · {['day-1','day-7'].map(key => checkpointLabel(key)+' · '+rows.filter(row => row.checkpoints?.some(point => point.id === key && point.metrics)).length+' measured').join(' · ')}</p>;
        })}</section>}
      <p className="results-meta">Compare publication dates with changes in conversation. Timing alone cannot establish causation.</p></>}
    {conversation ? voiceDashboard : upcoming ? <>
      {planList}
      <CalendarView state={state} viewer={viewer} api={api} mode={channel ? 'channel' : 'team'} embedded onOpenTarget={onOpenTarget} />
    </> : <>
      {failure && <p className="results-error" role="alert">{failure} <button type="button" className="simple-link" onClick={reload}>Try again</button></p>}
      {all.loading && <div className="results-panel"><p role="status" className="results-meta">Loading results…</p></div>}
      {!allowRead && <div className="results-panel"><p className="results-meta">Publication results are unavailable for this view.</p></div>}
      {firstUse && <section className="results-panel results-empty">
        <span className="results-empty-icon"><ArrowUpRight size={24} aria-hidden="true" /></span>
        <h2>{canRecord ? 'Record your first publication' : 'No publications yet'}</h2>
        <p className="results-description">{canRecord ? 'Connect a live post or article to the Golden Thread asset it came from.' : 'Live publications and their results will appear here.'}</p>
        <div className="results-actions">
          {canRecord && recordButton}
          <button type="button" className="simple-link" onClick={() => go({ section: 'upcoming' })}>View publishing plan <ArrowRight size={15} aria-hidden="true" /></button>
        </div>
      </section>}
      {all.data && !firstUse && <>
        {attention.length > 0 && <section className="results-panel">
          <h2>Needs attention</h2>
          <ul className="results-rows">{showAllFollowUps ? attention : attention.slice(0, 5)}</ul>
          {attention.length > 5 && <button className="simple-quiet results-more" type="button" aria-expanded={showAllFollowUps} onClick={() => setShowAllFollowUps(value => !value)}>
            {showAllFollowUps ? 'Show fewer' : `Show ${attention.length - 5} more`}
          </button>}
        </section>}
        {wins.length > 0 && <section className="results-panel">
          <h2>Wins</h2>
          <ul className="results-rows">{wins.map(row => <ResultRow key={row.id} symbol={ArrowUpRight} tone="is-win" title={attachmentTitle(row)}
            detail={rowPlacement(row, channels) + ' · Above typical for similar posts'} action={() => openResult(row.id)} />)}</ul>
        </section>}
        <section className="results-panel">
          <h2>Publications</h2>
          <div className="results-filters">
            {programs.length > 1 && <select aria-label="Research program" value={programId} onChange={event => setProgramId(event.target.value)}><option value="">All programs</option>{programs.map(program => <option key={program.id} value={program.id}>{program.name}</option>)}</select>}
            {!channel && <select aria-label="Channel" value={channelId} onChange={event => setChannelId(event.target.value)}><option value="">All channels</option>{[...channels].map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>}
            <select aria-label="Date range" value={range} onChange={event => setRange(event.target.value)}><option value="">All dates</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="custom">Custom range</option></select>
            {range === 'custom' && <>
              <label>From <input type="date" value={start} max={end || undefined} onChange={event => setStart(event.target.value)} /></label>
              <label>Through <input type="date" value={end} min={start || undefined} onChange={event => setEnd(event.target.value)} /></label>
            </>}
            {filtered && <button type="button" className="simple-link" onClick={clear}>Clear filters</button>}
          </div>
          {range && <p className="results-meta">Dates use UTC, matching the Share of Conversation chart.</p>}
          {invalidRange ? <p className="results-error" role="alert">Choose an end date on or after the start date.</p> :
            list.loading ? <p className="results-meta" role="status">Finding publications…</p> :
            entries.length ? <ul className="results-rows">{entries.map(row => {
              const metrics = row.observations?.[0]?.metrics;
              const totals = metrics ? Object.entries(metrics).slice(0, 2).map(([key, value]) => `${number(value)} ${METRICS[key].toLowerCase()}`).join(' · ') : 'Awaiting measurement';
              return <ResultRow key={row.id} title={attachmentTitle(row)} symbol={hasWin(row) ? ArrowUpRight : Link2} tone={hasWin(row) ? 'is-win' : ''}
                detail={rowPlacement(row, channels) + ' · ' + totals} action={() => openResult(row.id)} />;
            })}</ul> : list.data && <p className="results-list-empty">{filtered ? 'No publications match these filters.' : 'Publications will appear here when their live links are added.'}</p>}
          {!invalidRange && list.data?.nextCursor != null && <button className="simple-quiet results-more" type="button" disabled={list.paging} onClick={list.more}><ArrowDown size={15} aria-hidden="true" />{list.paging ? 'Loading…' : 'More publications'}</button>}
        </section>
      </>}
      {firstUse && planRows.length > 0 && <section className="results-panel"><h2>Needs attention</h2><ul className="results-rows">{planRows}</ul></section>}
    </>}
    {publicationId && !currentRecord && <ResultsSheet title="Publication result" onClose={() => go()}>
      {notice && <p className="results-notice" role="status">{notice}</p>}
      {detail.loading && <p role="status">Loading publication…</p>}
      {detail.problem && <p className="results-error" role="alert">{detail.problem} <button type="button" className="simple-link" onClick={reload}>Try again</button></p>}
      {detail.data && !selected && <p>This publication is unavailable in this workspace.</p>}
      {selected && <PublicationDetail key={selected.id} row={selected} market={detail.data.market} programs={programs} api={api} viewer={viewer}
        channels={channels} voice={request.voice} reload={reload} measureFirst={measureId === selected.id}
        onEdit={canRecord && editableAsset ? () => openRecord({ preset: editableAsset.assetId, details: selected }) : undefined} />}
    </ResultsSheet>}
    {formRecord && <PublicationRecordForm key={formRecord.planId || "publication"} api={api} viewer={viewer} assets={assets} record={formRecord}
      officialSocialAccounts={all.data?.officialSocialAccounts}
      linkedinRefreshAvailable={canCall(viewer, 'refreshLinkedInPublication') ? all.data?.linkedinRefreshAvailable : false}
      onClose={() => { setRecord(null); if (request.planId) go({ section: 'upcoming' }); }} onBrowse={() => { setRecord(null); onOpenTarget({ kind: 'page', page: 'assets' }); }}
      onSaved={(id, message) => {
        if (formRecord.planId) setHandledPlans(previous => [...previous, formRecord.planId]);
        reload();
        if (request.planId && formRecord.planId === request.planId) {
          setNotice(message);
          go({ section: 'upcoming' });
        } else openResult(id, false, message);
      }} />}
  </main>;
}

import { Direction } from './editorial-desk.jsx';
import { stageOf } from './trend-stage.js';
import { TrendPage, tabOfDoc } from './trend-page.jsx';
import { PublicationRecordForm } from './publication-record-form.jsx';
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CalendarDays, Check, Clapperboard, ChevronDown, ChevronLeft, ChevronRight, CircleStop, ClipboardCopy, Clock, Download, ExternalLink, FileText, FolderDown, FolderOpen, Image as ImageIcon, LayoutList, LayoutTemplate, Link2, LoaderCircle, MessageSquareQuote, Pencil, RefreshCw, RotateCcw, Search, Send, Sparkles, SquareKanban, TriangleAlert, TrendingUp } from 'lucide-react';
import { draftParts, EditorialNotes } from './asset-draft.jsx';
import { MarkdownContent } from './markdown-content.jsx';
import { VideoPlayer, VideoTile } from './video-preview.jsx';
import { Dialog, DialogClose, MoreMenu, copyText, useNarrow, useToast } from './role-screens.jsx';
import { useConfirm } from './confirm-dialog.jsx';
import { PREVIEW_TITLE, can, firstName, formatDay, plural, useViewer, writeProps } from './viewer.js';
import { ASSET_STATUSES, AssetStatusMenu, statusOf } from './asset-editor.jsx';
import { AssetCatalogTable, compareAssets, defaultAssetSort } from './asset-catalog.jsx';
import { AssetInspector, AssetPreviewDrawer, assetFormat } from './asset-preview-card.jsx';
import { ReportDocument } from './report-editor/ReportDocument.jsx';
import { liveDocsOn } from './report-editor/NoteCount.jsx';
import { CalendarView } from './calendar-view.jsx';
import { LINK_COPIED, linkFor } from './deep-links.js';
import { decidedLine } from './trend-pulse.jsx';
import { ConversationOpportunities, TrendMarketSignal, trendMarketSignals } from './market-briefing.jsx';
import { EditorialTrends, RecommendedTrends, TrendsHeader } from './editorial-trends.jsx';
import { trendSummary } from './trend-copy.js';
import './channel-owner.css';

// The channel owner's whole studio: Trends (read the brief, Generate for my channel, say whether it was used) and
// My assets (the drafts made for their channel, by trend). Alex's verb is "Generate" everywhere. Owners never see
// money, models or other channels; the server already projected all of that out of `view` (state.contentStudio.channelView).
const ACTIVE = new Set(['queued', 'running']);
const list = (value) => (Array.isArray(value) ? value : []);
const PRIORITY = { top: 'Top priority', strong: 'Strong', watch: 'Worth watching' };
const byNewest = (key) => (a, b) => String(b?.[key] || '').localeCompare(String(a?.[key] || ''));
// "Blog — Short News Update" → "Short News Update": the channel name is already on screen.
export const fileLabel = (label) => String(label || '').replace(/^[^—]+—\s*/, '') || String(label || '');
const domId = (prefix, id) => `${prefix}-${String(id || 'x').replace(/[^a-zA-Z0-9_-]/g, '-')}`;
const headingId = (themeId) => domId('channel-trend', themeId);
const DAY = 86400000;

function dayGroup(value) {
  const then = new Date(value || 0);
  if (!value || Number.isNaN(then.getTime())) return 'Older';
  const now = new Date();
  const days = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(then.getFullYear(), then.getMonth(), then.getDate())) / DAY);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return 'This week';
  if (days < 31) return 'This month';
  return then.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}
const groupBy = (rows, keyOf) => rows.reduce((all, row) => { const key = keyOf(row); const found = all.find((entry) => entry.key === key); if (found) found.rows.push(row); else all.push({ key, rows: [row] }); return all; }, []);

// Links: bare domains get https://, and anything that isn't a plain web address is refused (on Save only). The result
// is written exactly as the server stores it (URL.href: "semrush.com" → "https://semrush.com/"), so an answer shown
// before the save lands matches the saved one and gives way to it.
export function normalizeLink(raw) {
  const text = String(raw || '').trim();
  if (!text || /\s/.test(text) || text.length > 2048) return '';
  const value = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text.replace(/^\/+/, '')}`;
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname.includes('.') && !url.username && !url.password && url.href.length <= 2048 ? url.href : '';
  } catch { return ''; }
}
export function linkLabel(link) {
  try {
    const url = new URL(link);
    const text = `${url.hostname.replace(/^www\./, '')}${url.pathname === '/' ? '' : url.pathname}`;
    return text.length > 44 ? `${text.slice(0, 43)}…` : text;
  } catch { return String(link || ''); }
}
const sameAnswer = (a, b) => (!a && !b) || (Boolean(a) && Boolean(b) && a.status === b.status && (a.link || '') === (b.link || '') && (a.note || '') === (b.note || '') && (a.plannedFor || '') === (b.plannedFor || ''));
// "2026-10-20" → "Tue, Oct 20" (a local calendar day, never shifted a day west of UTC).
export const plannedLabel = (day) => (/^\d{4}-\d{2}-\d{2}$/.test(String(day || '')) ? new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) : '');
const todayKey = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`; };
// The trend arrived more than 14 days before this person joined (the server's "earlier" rule).
const beforeJoining = (readyAt, memberSince) => Boolean(readyAt && memberSince) && new Date(readyAt).getTime() < new Date(memberSince).getTime() - 14 * DAY;

// Answers show the instant they're given and are forgotten once the saved state agrees, like Simple's decide().
function useAnswers({ api, viewer, trends, onError }) {
  const [local, setLocal] = useState({});
  const errorRef = useRef(onError); errorRef.current = onError;
  useEffect(() => {
    setLocal((current) => {
      const keys = Object.keys(current); if (!keys.length) return current;
      const next = { ...current }; let changed = false;
      for (const themeId of keys) { if (sameAnswer(trends.find((trend) => trend.themeId === themeId)?.adoption || null, current[themeId])) { delete next[themeId]; changed = true; } }
      return changed ? next : current;
    });
  }, [trends]);
  const of = (trend) => (Object.prototype.hasOwnProperty.call(local, trend.themeId) ? local[trend.themeId] : trend.adoption || null);
  function save(trend, next, { saveFirst = false } = {}) {
    if (!api?.setTrendAdoption) return Promise.resolve(false);
    const before = of(trend);
    // plannedFor goes only when the person set or cleared it; otherwise the server keeps the date it has.
    const planned = next && next.status === 'using' ? (next.plannedFor !== undefined ? next.plannedFor : before?.plannedFor || '') : '';
    const showAnswer = (saved) => setLocal((current) => ({ ...current, [trend.themeId]: next ? saved || { status: next.status, link: next.link || '', note: next.note ?? before?.note ?? '', plannedFor: planned, at: new Date().toISOString(), byName: viewer.name || '', byMe: true } : null }));
    if (!saveFirst) showAnswer();
    const payload = next ? { themeId: trend.themeId, status: next.status, link: next.link || '', ...(next.note !== undefined ? { note: next.note } : {}), ...(next.plannedFor !== undefined ? { plannedFor: next.plannedFor } : {}) } : { themeId: trend.themeId, status: 'clear' };
    let request;
    try { request = Promise.resolve(api.setTrendAdoption(payload)); } catch (failure) { request = Promise.reject(failure); }
    return request.then((result) => { if (saveFirst) showAnswer(result?.adoption); return true; }, (failure) => {
      if (!saveFirst) setLocal((current) => { const copy = { ...current }; if (sameAnswer(trend.adoption || null, before)) delete copy[trend.themeId]; else copy[trend.themeId] = before; return copy; });
      errorRef.current?.(failure?.message || 'That answer couldn’t be saved. Try again.');
      return false;
    });
  }
  return { of, save };
}

// App's runAction(fn, message, throwOnError) refreshes state after a write; errors come back here to show in place.
const runWith = (action, fn) => (action ? action(fn, '', true) : Promise.resolve().then(fn));

function jobsDone(run) {
  const jobs = list(run?.jobs);
  const total = Number(run?.progress?.total) || jobs.length;
  const done = Number.isFinite(Number(run?.progress?.done)) && run?.progress ? Number(run.progress.done) : jobs.filter((job) => job.status === 'succeeded').length;
  return { total, done: Math.min(done, total || done) };
}
const hasFiles = (run) => list(run?.jobs).some((job) => job.assetId || list(job.assetIds).length) || jobsDone(run).done > 0;
const minutesText = (minutes) => { const value = Math.round(Number(minutes) || 0); return value <= 0 ? 'Usually a few minutes' : value === 1 ? 'About a minute' : `About ${value} minutes`; };

function Progress({ run, label }) {
  const { total, done } = jobsDone(run);
  return <div className="channel-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={Math.max(1, total)} aria-valuenow={done} aria-valuetext={`${done} of ${total} ready`}><span style={{ width: `${Math.max(4, Math.round((done / Math.max(1, total)) * 100))}%` }} /></div>;
}

// What the card offers for making drafts, driven by the newest set for this trend.
function MakeSlot({ trend, run, channel, viewer, imagesReady, pending, describedBy, onGenerate, onAgain, onOpenAssets, onStop, onFinish }) {
  const deliverables = list(channel.deliverables);
  const pictures = deliverables.some((item) => item.kind === 'image');
  const files = deliverables.filter((item) => imagesReady || item.kind !== 'image').map((item) => fileLabel(item.label));
  const picturesOff = !imagesReady && pictures ? <p className="channel-note">Pictures are off for your team, so only the written drafts are made.</p> : null;
  const write = (disabled) => writeProps(viewer, disabled || Boolean(pending));
  // What this role may do with drafts (in an admin's preview, the previewed role's): a role without Make channel assets
  // or Manage runs gets no button the server would refuse.
  const mayMake = can(viewer, 'planAssetKit') && can(viewer, 'createAssetKit');
  const mayStop = can(viewer, 'cancelStudioRun');
  const mayFinish = can(viewer, 'retryStudioRun');
  if (!run && !mayMake) {
    return Number(trend.assetCount) > 0 ? <div className="channel-make"><button type="button" className="studio-link" aria-describedby={describedBy} onClick={onOpenAssets}><FolderOpen size={14} aria-hidden="true" />Open my assets</button></div> : null;
  }
  if (!run) {
    const ready = Boolean(trend.primaryReportId);
    return <div className="channel-make">
      <button type="button" className="studio-primary wide" data-spot="trends.generate" data-spot-item={trend.name} aria-describedby={describedBy} {...write(!ready)} title={viewer.preview ? PREVIEW_TITLE : ready ? undefined : 'The brief isn’t ready yet.'} onClick={onGenerate}>Generate for my channel</button>
      {files.length > 0 && <p className="channel-make-files">{files.join(' · ')}</p>}
      {picturesOff}
    </div>;
  }
  const { total, done } = jobsDone(run);
  // Drafts for this trend from any set, not only this one: an earlier set's files are one tap away too.
  const anyFiles = hasFiles(run) || Number(trend.assetCount) > 0;
  if (ACTIVE.has(run.status)) {
    return <div className="channel-make is-live">
      <p className="channel-make-status"><LoaderCircle className="spin" size={15} aria-hidden="true" />{run.status === 'queued' ? 'Starting soon…' : `Writing ${Math.min(done + 1, Math.max(1, total))} of ${Math.max(1, total)}…`}</p>
      <Progress run={run} label={`Drafts for “${trend.name}”`} />
      {!run.shared && mayStop && <button type="button" className="studio-quiet small" aria-describedby={describedBy} {...write(false)} onClick={onStop}><CircleStop size={15} aria-hidden="true" />Stop</button>}
      {anyFiles && <button type="button" className="studio-link" aria-describedby={describedBy} onClick={onOpenAssets}><FolderOpen size={14} aria-hidden="true" />Open my assets</button>}
    </div>;
  }
  if (run.status === 'succeeded') {
    return <div className="channel-make is-done">
      <p className="channel-make-status done"><Check size={15} aria-hidden="true" />{run.createdAt ? `Drafts ready · ${formatDay(run.createdAt)}` : 'Drafts ready'}</p>
      <button type="button" className="studio-primary wide" aria-describedby={describedBy} onClick={onOpenAssets}><FolderOpen size={16} aria-hidden="true" />Open my assets</button>
      {mayMake && <button type="button" className="studio-link" aria-describedby={describedBy} {...write(false)} onClick={onAgain}><RefreshCw size={14} aria-hidden="true" />Generate a new set</button>}
      {mayMake && picturesOff}
    </div>;
  }
  const left = Math.max(0, total - done);
  // Only an admin can fix what stopped it (a key, a sign-in, the account): say so, and offer no retry that would fail again.
  const adminNeeded = Boolean(run.needsAdmin);
  const canFinish = !run.shared && !adminNeeded && mayFinish;
  return <div className="channel-make is-problem">
    <p className="channel-make-status problem"><TriangleAlert size={15} aria-hidden="true" />{run.status === 'cancelled' && !done ? 'Stopped before any drafts were ready.' : `${left} of ${total} ${total === 1 ? 'draft' : 'drafts'} didn’t finish.`}</p>
    {adminNeeded && <p className="channel-note">{run.message || 'Ask an admin: the AI connection needs attention.'}</p>}
    {canFinish && <button type="button" className="studio-primary wide" aria-describedby={describedBy} {...write(false)} onClick={onFinish}><RefreshCw size={15} aria-hidden="true" />Finish the rest</button>}
    {run.shared && !adminNeeded && <p className="channel-note">This set was made with other channels. Ask an editor.</p>}
    {anyFiles && <button type="button" className={canFinish ? 'studio-quiet' : 'studio-primary wide'} aria-describedby={describedBy} onClick={onOpenAssets}><FolderOpen size={15} aria-hidden="true" />Open my assets</button>}
    {run.shared && !adminNeeded && mayMake && <button type="button" className="studio-link" aria-describedby={describedBy} {...write(false)} onClick={onAgain}><RefreshCw size={14} aria-hidden="true" />Generate a new set</button>}
  </div>;
}

function LinkField({ initial = '', using, viewer, describedBy, onSave, onCancel }) {
  const [value, setValue] = useState(initial || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const input = useRef(null);
  const id = useId();
  useEffect(() => { input.current?.focus(); }, []);
  async function save(event) {
    event.preventDefault();
    if (saving || viewer.preview) return;
    const link = normalizeLink(value);
    if (!link) { setError('That doesn’t look like a web link.'); input.current?.focus(); return; }
    setSaving(true);
    try {
      const saved = await onSave(link);
      if (saved === false) setError('The link couldn’t be saved. Try again.');
    } catch {
      setError('The link couldn’t be saved. Try again.');
    } finally { setSaving(false); }
  }
  return <form className="channel-link-form" noValidate onSubmit={save}>
    <label className="studio-field"><span>Published link</span>
      <input ref={input} type="url" inputMode="url" autoComplete="url" placeholder="https://semrush.com/blog/…" value={value} readOnly={saving} aria-invalid={error ? 'true' : undefined} aria-describedby={[`${id}-hint`, error ? `${id}-error` : '', describedBy].filter(Boolean).join(' ')} onChange={(event) => { setValue(event.target.value); setError(''); }} onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (!saving) onCancel(); } }} />
    </label>
    <p id={`${id}-hint`} className="studio-hint">Paste the post, page or email link.{!using && ' Saving also marks the trend as used.'}</p>
    {error && <p id={`${id}-error`} className="studio-error" role="alert">{error}</p>}
    <div className="channel-link-actions"><button type="submit" className="studio-primary small" {...writeProps(viewer, saving || !value.trim())}>{saving ? 'Saving…' : 'Save link'}</button><button type="button" className="studio-quiet small" disabled={saving} onClick={onCancel}>Cancel</button></div>
  </form>;
}

// "Planned for <date>" after "Yes, I'm using this trend": optional, and what My plan and the team's Calendar show.
function PlannedFor({ value = '', viewer, describedBy, onSave }) {
  const [editing, setEditing] = useState(false);
  const [day, setDay] = useState(value || '');
  const input = useRef(null); const opener = useRef(null);
  const id = useId();
  useEffect(() => { if (editing) input.current?.focus(); }, [editing]);
  useEffect(() => { if (!editing) setDay(value || ''); }, [value, editing]);
  const close = () => { setEditing(false); requestAnimationFrame(() => opener.current?.focus()); };
  if (!editing) return <p className="channel-planned">{value
    ? <><CalendarDays size={14} aria-hidden="true" /><span>Planned for {plannedLabel(value)}</span><button ref={opener} type="button" className="studio-link" aria-describedby={describedBy} {...writeProps(viewer)} onClick={() => setEditing(true)}>Change</button></>
    : <button ref={opener} type="button" className="studio-link" data-spot="trends.plan" aria-describedby={describedBy} {...writeProps(viewer)} onClick={() => setEditing(true)}><CalendarDays size={14} aria-hidden="true" />Add the date it goes out <em>(optional)</em></button>}</p>;
  return <form className="channel-planned-form" onSubmit={(event) => { event.preventDefault(); onSave(day); close(); }} onKeyDown={(event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); } }}>
    <label className="studio-field" htmlFor={id}><span>Planned for</span><input ref={input} id={id} type="date" min={value && value < todayKey() ? value : todayKey()} value={day} aria-describedby={describedBy} onChange={(event) => setDay(event.target.value)} /></label>
    <div className="channel-link-actions"><button type="submit" className="studio-primary small" {...writeProps(viewer, !day || day === value)}>Save</button>{value && <button type="button" className="studio-quiet small" {...writeProps(viewer)} onClick={() => { onSave(''); close(); }}>Clear the date</button>}<button type="button" className="studio-quiet small" onClick={close}>Not now</button></div>
  </form>;
}

// "Yes, I'm using this trend" / "Not for us", then the link once it's live and the date it goes out. Shared by Trends
// and My assets. A role without Mark trends used (a custom channel role) sees the answer read-only, with no buttons the
// server would refuse; `can`, not canRun, so an admin's preview shows the previewed role's controls.
export function AnswerRow({ api, trend, answer, channel = {}, viewer = {}, describedBy, onAnswer, publicationAssets = [] }) {
  if (!can(viewer, 'setTrendAdoption')) return <AnswerReadOnly api={api} answer={answer} describedBy={describedBy} />;
  return <AnswerControls api={api} trend={trend} answer={answer} channel={channel} viewer={viewer} describedBy={describedBy} onAnswer={onAnswer} publicationAssets={publicationAssets} />;
}
function AnswerReadOnly({ api, answer, describedBy }) {
  const answeredBy = answer?.byName ? <p className="channel-answered-by">Answered by {answer.byName}{answer.at ? ` · ${formatDay(answer.at)}` : ''}</p> : null;
  if (answer?.status === 'using') return <div className="channel-answer is-using">
    <div className="channel-answer-line"><span className="studio-chip using"><Check size={13} aria-hidden="true" />Using</span>{answer.link && <button type="button" className="channel-link-chip" aria-describedby={describedBy} title={answer.link} onClick={() => api?.openSourceUrl?.(answer.link)}><ExternalLink size={14} aria-hidden="true" /><span>{linkLabel(answer.link)}</span></button>}</div>
    {answer.plannedFor && <p className="channel-planned"><CalendarDays size={14} aria-hidden="true" /><span>Planned for {plannedLabel(answer.plannedFor)}</span></p>}
    {answeredBy}
  </div>;
  if (answer?.status === 'not-using') return <div className="channel-answer"><div className="channel-answer-line"><span className="studio-chip plain">Not for us</span></div>{answeredBy}</div>;
  return answeredBy;
}
function AnswerControls({ api, trend, answer, channel = {}, viewer = {}, describedBy, onAnswer, publicationAssets }) {
  const [editing, setEditing] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const canRecord = typeof api?.recordTrendPublication === 'function' && can(viewer, 'recordTrendPublication');
  const [refocus, setRefocus] = useState(false);
  const after = useRef(null);
  const yes = useRef(null);
  const using = answer?.status === 'using';
  const notUsing = answer?.status === 'not-using';
  const preview = Boolean(viewer.preview);
  // The control that was pressed goes away (the buttons fold into "Using"), so focus moves to what replaced it.
  useEffect(() => { if (refocus) { after.current?.focus(); setRefocus(false); } }, [refocus, using]);
  useEffect(() => { if (editing) yes.current?.focus(); }, [editing]);
  const answeredBy = answer && answer.byMe === false && answer.byName ? <p className="channel-answered-by">Answered by {answer.byName}{answer.at ? ` · ${formatDay(answer.at)}` : ''}</p> : null;
  const closeLink = () => { setLinkOpen(false); setRefocus(true); };
  const addLink = <button ref={after} type="button" className="studio-link" data-spot="trends.link" aria-describedby={describedBy} {...writeProps(viewer)} onClick={() => canRecord ? setRecording(true) : setLinkOpen(true)}><Link2 size={14} aria-hidden="true" />{canRecord ? 'Record publication' : 'Add published link'}</button>;
  if (linkOpen) return <div className="channel-answer"><LinkField initial={answer?.link} using={using} viewer={viewer} describedBy={describedBy} onSave={async (link) => {
    const saved = await onAnswer({ status: 'using', link }, { saveFirst: true });
    if (saved !== false) { setEditing(false); closeLink(); }
    return saved;
  }} onCancel={closeLink} /></div>;
  if (using && !editing) {
    return <div className="channel-answer is-using">
      {recording && <PublicationRecordForm api={api} viewer={viewer} assets={publicationAssets} record={{ plan: { themeId: trend.themeId,
        title: trend.name, channelId: channel.id, channelName: channel.name, link: answer.link } }}
        onClose={() => setRecording(false)} onSaved={() => { setRecording(false); setRefocus(true); }} />}
      <div className="channel-answer-line">
        <span className="studio-chip using"><Check size={13} aria-hidden="true" />Using</span>
        {answer.link ? <button ref={after} type="button" className="channel-link-chip" aria-describedby={describedBy} title={answer.link} onClick={() => api?.openSourceUrl?.(answer.link)}><ExternalLink size={14} aria-hidden="true" /><span>{linkLabel(answer.link)}</span></button> : addLink}
        <MoreMenu label={`More for “${trend.name}”`} describedBy={describedBy} disabled={preview} title={preview ? PREVIEW_TITLE : undefined} items={[
          answer.link && { label: 'Change link', icon: Link2, onSelect: () => setLinkOpen(true) },
          canRecord && answer.link && { label: 'Record publication', icon: Link2, onSelect: () => setRecording(true) },
          { label: 'Change my answer', icon: RotateCcw, onSelect: () => setEditing(true) },
        ]} />
      </div>
      <PlannedFor value={answer.plannedFor || ''} viewer={viewer} describedBy={describedBy} onSave={(day) => onAnswer({ status: 'using', link: answer.link || '', note: answer.note || '', plannedFor: day })} />
      {canRecord && !answer.link && <p className="studio-hint">We’ll remind you in the studio on the planned date, or in three days if you leave it blank.</p>}
      {answeredBy}
    </div>;
  }
  return <div className="channel-answer">
    <span className="channel-answer-label" aria-hidden="true">Your answer</span>
    <div className="channel-answer-buttons" role="group" aria-label={`Using this trend for ${channel.name || 'your channel'}?`} data-spot="trends.use" data-spot-item={trend.name}>
      <button ref={yes} type="button" className="channel-yes" aria-pressed={using} aria-describedby={describedBy} {...writeProps(viewer)} onClick={() => { setEditing(false); setRefocus(true); if (!using) onAnswer({ status: 'using', link: answer?.link || '', note: answer?.note || '' }); }}><Check size={16} aria-hidden="true" />Yes, I’m using this trend</button>
      <button type="button" className="channel-no" aria-pressed={notUsing} aria-describedby={describedBy} {...writeProps(viewer)} onClick={() => { setEditing(false); onAnswer(notUsing ? null : { status: 'not-using', link: '', note: answer?.note || '' }); }}>Not for us</button>
    </div>
    {!canRecord && addLink}
    {editing && <button type="button" className="studio-link" onClick={() => { setEditing(false); setRefocus(true); }}>Keep my answer</button>}
    {answeredBy}
  </div>;
}

function briefMarkdown(payload) {
  if (!payload) return '';
  if (typeof payload.markdown === 'string') return payload.markdown;
  const output = payload.output; if (!output || typeof output !== 'object') return '';
  const text = (value) => (typeof value === 'string' ? value : '');
  return [`# ${text(output.title)}`, text(output.summary), ...list(output.sections).map((section) => `## ${text(section.heading)}\n\n${text(section.body)}`)].filter((part) => part.trim() && part.trim() !== '#').join('\n\n');
}

const webHost = () => typeof navigator === 'undefined' || !/Electron\//.test(navigator.userAgent || '');
function ChannelDocument({ api, trend }) {
  const viewer = useViewer();
  const live = liveDocsOn(api, viewer) && Boolean(trend.primaryReportId);
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!trend.primaryReportId) return undefined;
    Promise.resolve().then(() => api.readStudioAsset({ assetId: trend.primaryReportId })).then((result) => { if (!cancelled) setPayload(result || {}); }, (failure) => { if (!cancelled) setError(failure?.message || 'The brief couldn’t be opened. Try again.'); });
    return () => { cancelled = true; };
  }, [trend.primaryReportId]);
  const markdown = briefMarkdown(payload);
  return <section className="simple-page simple-reader is-embedded">
    <div className="simple-reader-bar">
      <div className="simple-reader-tools embedded-report-tools"><div>
        <button type="button" disabled={!markdown} onClick={async () => setCopied(await copyText(markdown))}>
          {copied ? <Check size={15} aria-hidden="true" /> : <ClipboardCopy size={15} aria-hidden="true" />}{copied ? 'Copied' : 'Copy text'}
        </button>
      </div></div>
    </div>
    <article className="simple-doc">
      {payload?.edited?.at && <p className="simple-doc-metaline">Edited{payload.edited.byName ? ' by '+payload.edited.byName : ''} · {formatDay(payload.edited.at)}</p>}
      {error ? <p className="simple-error" role="alert">{error}</p> : !payload ? <div className="simple-doc-skeleton" role="status" aria-label="Opening document"><span /><span /><span /><span /></div>
        : live ? <ReportDocument api={api} asset={{ id: trend.primaryReportId, title: trend.name }} markdown={markdown} web={webHost()} editable={false} variant="reader" label={trend.name} />
        : <MarkdownContent onOpenSourceUrl={api.openSourceUrl}>{markdown}</MarkdownContent>}
    </article>
  </section>;
}

function channelStage(trend) {
  const needsAttention = ['failed', 'partial', 'cancelled'].includes(trend.reportStatus);
  const writing = ['queued', 'running'].includes(trend.reportStatus);
  return { needsAttention, stage: writing || needsAttention ? 'production' : trend.primaryReportId ? 'ready' : 'approved' };
}

export function ChannelBriefReader({ api, trend, initialTab, onClose, linkOrigin, onAddToBriefing, make, answer, onAssets, reportId, viewer = {} }) {
  const [tab, setTab] = useState(() => reportId ? tabOfDoc(list(trend.reportAssets).find(asset => asset.id === reportId)) : initialTab || 'overview');
  const [message, setMessage] = useState('');
  const card = { ...trend, reportAssets: trend.primaryReportId && !trend.reportAssets?.length ? [{ id:trend.primaryReportId, deliverableId:'editorial-toolkit' }] : trend.reportAssets, key: trend.themeId, runId:trend.researchRunId, discoveredAt: trend.readyAt, editorialFlow: true, ...channelStage(trend),
    judgement: trend.change && { reason: trend.change } };
  useEffect(() => { document.querySelector('.channel-main')?.scrollTo?.({ top: 0 }); }, []);
  // Share the editorial reader's styles while keeping the channel's scroll container and scoped data.
  return <div className="simple-shell channel-brief"><TrendPage card={card} stage={stageOf(card)} viewer={viewer} api={api} tab={tab} onTab={setTab} onBack={onClose}
    onCopyLink={linkOrigin ? async () => setMessage(await copyText(linkFor('trend', trend.themeId, { origin: linkOrigin })) ? LINK_COPIED : 'Copy failed') : undefined}
    onAddToBriefing={trend.primaryReportId && onAddToBriefing}
    requestReport={can(viewer,'updateEditorialDesk') ? () => window.dispatchEvent(new CustomEvent('gt-assign', { detail: { type: 'Report', target: 'trend', id: trend.themeId, runId: trend.researchRunId } })) : undefined}
    channelActions={{ titleId: headingId(trend.themeId), make, answer,
      notice: <>{message && <p role="status">{message}</p>}{trend.suggestion && <Suggestion trend={trend} />}</> }}
    renderDoc={id => <ChannelDocument key={id} api={api} trend={{ ...trend, primaryReportId: id }} />}
    renderAssets={() => <section className="wb-card"><h2>Channel assets</h2>
      {trend.assetCount ? <button type="button" className="simple-primary" onClick={onAssets}>View {plural(trend.assetCount, 'file')}</button>
        : <p>No drafts yet.{make && can(viewer, 'createAssetKit') && can(viewer, 'planAssetKit') ? ' Generate a set for your channel above.' : ''}</p>}
    </section>} />
  </div>;
}

// Only this channel's part of a plan, with no money, route or model on any AI route (Codex plans included).
export function channelPlan(plan, channel = {}, imagesReady = true) {
  const source = plan || {};
  const folders = list(source.folders);
  const folder = source.folder || folders.find((entry) => entry.id === channel.id) || (folders.length === 1 ? folders[0] : null);
  const pictures = imagesReady && source.imagesReady !== false;
  let items = list(folder?.items).filter((item) => item.available !== false && item.selected !== false).map((item) => ({ id: item.id, label: item.label, kind: item.kind || 'text', pictures: Number(item.pictures) || 0 }));
  if (!items.length) items = list(channel.deliverables).map((item) => ({ id: item.id, label: item.label, kind: item.kind || 'text', pictures: 0 }));
  if (!pictures) items = items.filter((item) => item.kind !== 'image');
  return { ...(source.direction ? { direction:source.direction } : {}), title: String(source.title || ''), folderName: folder?.name || channel.name || '', items, minutes: Number(source.minutes) || 0, picturesOff: !pictures && list(channel.deliverables).some((item) => item.kind === 'image'), edited: source.edited && source.edited.at ? { at: source.edited.at, byName: source.edited.byName || '' } : null, earlierSets: list(source.earlierSets) };
}

export function ChannelGenerateSheet({ api, trend, channel = {}, viewer = {}, imagesReady = true, busy = false, action, onClose, onStarted }) {
  const [plan, setPlan] = useState(null);
  const [direction, change] = useState(null);
  const [problem, setProblem] = useState('');
  const [starting, setStarting] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const titleId = useId();
  const source = { kind: 'report', assetId: trend.primaryReportId };
  const deliverableIds = list(channel.deliverables).map((item) => item.id);
  useEffect(() => {
    let cancelled = false; setPlan(null); setProblem('');
    if (!api?.planAssetKit) { setPlan(channelPlan(null, channel, imagesReady)); return undefined; }
    Promise.resolve().then(() => api.planAssetKit({ source, ...(deliverableIds.length ? { deliverableIds } : {}) })).then((result) => { if (!cancelled) setPlan(channelPlan(result, channel, imagesReady)); }, (failure) => { if (!cancelled) setProblem(failure?.message || 'This brief can’t be used right now. Try again in a minute.'); });
    return () => { cancelled = true; };
  }, [attempt]);
  const items = plan?.items || [];
  async function start() {
    if (!plan || !items.length || viewer.preview || starting) return;
    setStarting(true); setProblem('');
    try {
      const run = await runWith(action, () => api.createAssetKit({ source, ...(plan.direction ? { direction:direction ?? [plan.direction.angle,plan.direction.format,plan.direction.hook,plan.direction.source].filter(Boolean).join("\n") } : {}), deliverableIds: items.map((item) => item.id) }));
      setStarting(false);
      if (run === null) { setProblem('The drafts couldn’t be started. Try again.'); return; }
      onStarted?.(run, items.length);
    } catch (failure) { setStarting(false); setProblem(failure?.message || 'The drafts couldn’t be started. Try again.'); }
  }
  const earlier = plan?.earlierSets?.length ? [...plan.earlierSets].sort(byNewest('createdAt'))[0] : null;
  return <Dialog labelledBy={titleId} onClose={onClose} closeDisabled={starting} className="channel-sheet">
    <header className="studio-dialog-head">
      <div><small>{channel.name || 'Your channel'}</small><h2 id={titleId}>Generate drafts for “{trend.name}”</h2></div>
      <DialogClose onClose={onClose} disabled={starting} />
    </header>
    <div className="studio-dialog-body">
      {!plan && !problem && <div className="studio-skeleton" role="status" aria-label="Checking what will be made"><span /><span /><span /></div>}
      {plan && <>
        <Direction plan={plan} value={direction} change={change} />
        <section className="channel-plan" aria-labelledby={`${titleId}-files`}>
          <h3 id={`${titleId}-files`}>What will be made</h3>
          <ul>{items.map((item) => <li key={item.id}><span className="channel-plan-icon">{item.kind === 'image' ? <ImageIcon size={17} aria-hidden="true" /> : item.id === 'landingpage' ? <LayoutTemplate size={17} aria-hidden="true" /> : <FileText size={17} aria-hidden="true" />}</span><span><strong>{fileLabel(item.label)}</strong><small>{item.kind === 'image' ? (item.pictures ? plural(item.pictures, 'picture') : 'Pictures') : 'Written draft'}</small></span></li>)}</ul>
          {!items.length && <p className="studio-hint">Nothing for your channel can be made from this brief yet.</p>}
        </section>
        {plan.picturesOff && <p className="channel-note">Pictures are off for your team, so only the written drafts are made.</p>}
        <ul className="channel-plan-facts">
          <li><Clock size={16} aria-hidden="true" />{minutesText(plan.minutes)}</li>
          <li><FolderDown size={16} aria-hidden="true" />Drafts appear in My assets. You’ll see progress on this card.</li>
          {plan.edited && <li><Pencil size={16} aria-hidden="true" />Uses {plan.edited.byName ? `${plan.edited.byName}’s` : 'the'} edited brief ({formatDay(plan.edited.at)}).</li>}
          {earlier?.createdAt && <li><FolderOpen size={16} aria-hidden="true" />Your earlier set from {formatDay(earlier.createdAt)} stays in My assets.</li>}
        </ul>
      </>}
      {problem && <div className="channel-sheet-problem" role="alert"><p className="studio-error">{problem}</p>{!plan && <button type="button" className="studio-quiet small" onClick={() => setAttempt((value) => value + 1)}><RefreshCw size={14} aria-hidden="true" />Try again</button>}</div>}
    </div>
    <footer className="studio-dialog-foot">
      <button type="button" className="studio-quiet" disabled={starting} onClick={onClose}>Cancel</button>
      <button type="button" className="studio-primary" data-spot="trends.generate-confirm" {...writeProps(viewer, !plan || !items.length || starting || busy)} onClick={start}>{starting ? <LoaderCircle className="spin" size={15} aria-hidden="true" /> : <Sparkles size={15} aria-hidden="true" />}{starting ? 'Starting…' : `Generate ${plural(items.length, 'draft')}`}</button>
    </footer>
  </Dialog>;
}

// "Suggested for Social by Riley: “Lead with the CTR data.”", "Suggested for Blog and PR" (routed elsewhere), or the
// approver's note when the trend went to every channel.
function Suggestion({ trend, channel = {} }) {
  const suggestion = trend.suggestion; if (!suggestion) return null;
  const names = list(suggestion.channels).map((entry) => entry.name);
  const forUs = Boolean(trend.forUs);
  const lead = names.length ? `Suggested for ${forUs ? channel.name || names.join(', ') : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0]}${suggestion.byName ? ` by ${suggestion.byName}` : ''}` : `Note from ${suggestion.byName || 'the team'}`;
  return <p className={`channel-suggestion${forUs ? ' is-for-us' : names.length ? ' is-elsewhere' : ''}`}>{forUs || !names.length ? <MessageSquareQuote size={14} aria-hidden="true" /> : <Send size={14} aria-hidden="true" />}<span><strong>{lead}</strong>{suggestion.note ? <>: “{suggestion.note}”</> : null}</span></p>;
}

function TrendCard({ marketSignal, onOpenResults, row, api, channel, viewer, publicationAssets, imagesReady, run, pending, onRead, onGenerate, onAgain, onOpenAssets, onStop, onFinish, onAnswer }) {
  const { trend, answer, isNew } = row;
  const hid = headingId(trend.themeId);
  const decided = decidedLine(trend.decidedBy, 'approved');
  return <article className={`channel-card${isNew ? ' is-new' : ''}${trend.offered === false ? ' is-elsewhere' : ''}`} aria-labelledby={hid} data-theme-card={trend.themeId} data-spot="trends.channel-card" data-spot-item={trend.name}>
    <div className="channel-card-main">
      <div className="channel-card-meta">
        {PRIORITY[trend.priority] && <span className={`studio-chip priority-${trend.priority}`}>{PRIORITY[trend.priority]}</span>}
        {isNew && <span className="studio-chip new">New</span>}
        {trend.forUs && <span className="studio-chip using">For us</span>}
        {trend.category && <span className="studio-chip plain">{trend.category}</span>}
        {trend.evidenceCount > 0 && <span className="studio-chip plain">{plural(trend.evidenceCount, 'source')}</span>}
      </div>
      <h3 id={hid} tabIndex={-1}>{trend.name}</h3>
      {decided && <p className="channel-decided">{decided}</p>}
      <Suggestion trend={trend} channel={channel} />
      {trend.description && <p className="channel-card-summary">{trendSummary(trend.description)}</p>}
      <button type="button" className="studio-link" data-spot="trends.brief" aria-describedby={hid} disabled={!trend.primaryReportId && !trend.surfaced} onClick={onRead}><FileText size={15} aria-hidden="true" />{trend.primaryReportId ? 'Read the brief' : 'Read trend'}{trend.briefEditedAt ? <span className="channel-edited"> · edited {formatDay(trend.briefEditedAt)}</span> : null}</button>
      <TrendMarketSignal signal={marketSignal} onOpenResults={onOpenResults} />
    </div>
    <div className="channel-card-side">
      <MakeSlot trend={trend} run={run} channel={channel} viewer={viewer} imagesReady={imagesReady} pending={pending} describedBy={hid} onGenerate={onGenerate} onAgain={onAgain} onOpenAssets={onOpenAssets} onStop={onStop} onFinish={onFinish} />
      {(!trend.surfaced || trend.primaryReportId) && <AnswerRow api={api} trend={trend} answer={answer} channel={channel} viewer={viewer} describedBy={hid} onAnswer={onAnswer} publicationAssets={publicationAssets} />}
    </div>
  </article>;
}

function ChannelLoading({ title }) {
  return <div className="studio-screen studio-page channel-page" aria-busy="true">
    <div className="studio-page-head"><div><h1>{title}</h1><p>Opening your channel…</p></div></div>
    <div className="channel-cards" role="status" aria-label="Loading">{[0, 1].map((n) => <div key={n} className="channel-card is-loading"><div className="studio-skeleton"><span /><span /><span /></div><span className="studio-shimmer channel-loading-side" /></div>)}</div>
  </div>;
}

const FILTERS = [['new', 'New'], ['for-us', 'For us'], ['using', 'Using'], ['not-using', 'Not for us'], ['all', 'All']];
const EMPTY = {
  'for-us': 'Nothing has been suggested for your channel yet. Trends sent to every channel are under New and All.',
  using: 'You haven’t marked any trends as used yet.',
  'not-using': 'Trends you pass on show up here, in case you change your mind.',
  new: 'You’ve answered every trend. New ones show up here, and the count next to Trends tells you when.',
  all: 'You’ve answered every trend. New ones show up here, and the count next to Trends tells you when.',
};

// `linkOrigin` (deep-links.js shareOrigin) adds Copy link to the brief; `focusThemeId` opens one trend's brief (a share
// link to #/trend/<themeId>).
export function ChannelTrends({ api, view, viewer = {}, busy = false, action, imagesReady = true, onOpenAssets, onPrefs, onToast, linkOrigin = '', focusThemeId = '', focusReportId, focusTab, onboarding = false, onAddToBriefing, marketBriefing, onOpenVoice, onOpenResults }) {
  const channel = view?.channel || {};
  const mayMake = can(viewer, 'planAssetKit') && can(viewer, 'createAssetKit');
  const mayAnswer = can(viewer, 'setTrendAdoption');
  const confirm = useConfirm();
  const trends = useMemo(() => [...list(view?.trends)].filter((trend) => trend.offered !== false).sort(byNewest('readyAt')), [view?.trends]);
  const [toast, showToast] = useToast();
  const notify = (text) => (onToast ? onToast(text) : showToast(text));
  const answers = useAnswers({ api, viewer, trends, onError: (text) => showToast(text, { tone: 'error' }) });
  const [filter, setFilter] = useState(null);
  const [layoutChoice, setLayout] = useState(marketBriefing?.landing ? 'opportunities' : '');
  const [opportunityTrend, setOpportunityTrend] = useState(marketBriefing?.landing?.trend || '');
  const layout = layoutChoice || (marketBriefing ? 'recommended' : viewer.prefs?.channelTrendView === 'list' ? 'list' : 'board');
  const [earlierOpen, setEarlierOpen] = useState(false);
  const [welcomed, setWelcomed] = useState(false);
  const [reading, setReading] = useState(null);
  const [making, setMaking] = useState(null);
  const [started, setStarted] = useState({}); // themeId → the set just started, until the next state push has it
  const [pending, setPending] = useState({});
  const [focusTarget, setFocusTarget] = useState(null);
  const listRef = useRef(null);
  const titleRef = useRef(null);
  const preview = Boolean(viewer.preview);

  // "Earlier": unanswered, and ready well before this person joined. The server decides for unanswered trends; an
  // answer cleared here falls back to the same date rule.
  // A trend routed to other channels only stays under All, and isn't new here (the server's rule too).
  const rowOf = (trend, answer) => {
    const old = !answer && Boolean(trend.earlier || (trend.adoption && viewer.via !== 'desktop' && beforeJoining(trend.readyAt, viewer.memberSince)));
    // Without Mark trends used this person can't answer, so New means ready in the last two weeks instead of unanswered.
    const recent = Date.now() - (Date.parse(trend.readyAt || '') || 0) < 14 * DAY;
    return { trend, answer, old, isNew: !old && trend.offered !== false && (mayAnswer ? !answer : recent) };
  };
  const rows = trends.map((trend) => rowOf(trend, answers.of(trend)));
  const counts = { new: rows.filter((row) => row.isNew).length, 'for-us': rows.filter((row) => row.trend.forUs).length, using: rows.filter((row) => row.answer?.status === 'using').length, 'not-using': rows.filter((row) => row.answer?.status === 'not-using').length, all: rows.length };
  const shown = filter || (marketBriefing || counts.new === 0 ? 'all' : 'new');
  const inFilter = (row, which = shown) => (which === 'new' ? row.isNew : which === 'for-us' ? Boolean(row.trend.forUs) : which === 'using' ? row.answer?.status === 'using' : which === 'not-using' ? row.answer?.status === 'not-using' : !row.old);
  // A share link to one trend opens its brief once the trend is here.
  const linked = useRef('');
  useEffect(() => {
    if (!focusThemeId) { linked.current = ''; return; }
    const key = JSON.stringify([focusThemeId, focusReportId, focusTab]);
    if (linked.current === key) return;
    const trend = trends.find(row => row.themeId === focusThemeId);
    if (trend) { linked.current = key; setReading({ ...trend, initialTab: focusTab, reportId: focusReportId }); }
  }, [focusThemeId, focusReportId, focusTab, trends]);
  const main = rows.filter((row) => inFilter(row));
  const earlier = ['new', 'all'].includes(shown) ? rows.filter((row) => row.old) : [];
  const groups = groupBy(main, (row) => dayGroup(row.trend.readyAt));

  // A set just started shows on its card at once; it's dropped when the pushed state carries it, or any set other
  // than the one that was newest when it started.
  useEffect(() => {
    setStarted((current) => {
      const keys = Object.keys(current); if (!keys.length) return current;
      const next = { ...current }; let changed = false;
      for (const themeId of keys) { const server = trends.find((trend) => trend.themeId === themeId)?.latestRun; if (server && (server.id === current[themeId].run.id || server.id !== current[themeId].previousId)) { delete next[themeId]; changed = true; } }
      return changed ? next : current;
    });
  }, [trends, started]);
  const runOf = (trend) => started[trend.themeId]?.run || trend.latestRun || null;

  useEffect(() => {
    if (!focusTarget || reading) return;
    const node = focusTarget.id ? document.getElementById(headingId(focusTarget.id)) : null;
    (node && !node.closest('[hidden]') ? node : titleRef.current)?.focus({ preventScroll: false });
    setFocusTarget(null);
  }, [focusTarget, reading]);

  const visibleOrder = () => [...(listRef.current?.querySelectorAll('[data-theme-card]') || [])].filter((node) => !node.closest('[hidden]')).map((node) => node.dataset.themeCard);
  async function answer(row, next, options = {}) {
    const before = row.answer;
    const request = answers.save(row.trend, next, options);
    if (options.saveFirst && !(await request)) return false;
    const message = !next ? 'Answer cleared.' : options.saveFirst ? 'Published link saved.' : next.status === 'using' ? 'Marked as used.' : 'Marked Not for us.';
    if (layout === 'board') {
      if (!options.saveFirst || before?.status !== 'using') setFocusTarget({ id: row.trend.themeId });
      showToast(message, { actionLabel: 'Undo', onAction: () => { answers.save(row.trend, before); setFocusTarget({ id: row.trend.themeId }); } });
      return request;
    }
    const after = rowOf(row.trend, next);
    if (!filter) setFilter(shown); // keep the list where it is while cards move between filters
    const stays = inFilter(after, shown) || (after.old && earlierOpen && ['new', 'all'].includes(shown));
    const leaves = !stays;
    if (leaves) {
      const order = visibleOrder(); const index = order.indexOf(row.trend.themeId);
      setFocusTarget({ id: order[index + 1] || order[index - 1] || '' });
    } else if (row.old !== after.old) setFocusTarget({ id: row.trend.themeId }); // it moved between Earlier and the list: follow it
    if (leaves || options.saveFirst) {
      showToast(message, { actionLabel: 'Undo', onAction: () => { answers.save(row.trend, before); setFocusTarget({ id: row.trend.themeId }); } });
    }
    return request;
  }
  function generate(trend) { if (mayMake) setMaking(trend); }
  async function again(trend) {
    if (!mayMake) return;
    const run = runOf(trend);
    // Ask only when drafts exist; name the set's date when the card's set is the one that has them.
    const when = hasFiles(run) && run?.createdAt ? ` from ${formatDay(run.createdAt)}` : '';
    if ((hasFiles(run) || Number(trend.assetCount) > 0) && !(await confirm({ title: `You already have drafts for this trend${when}. Generate a new set?`, confirmLabel: 'Generate a new set' }))) return;
    setMaking(trend);
  }
  async function stop(trend) {
    const run = runOf(trend); if (!run?.id || !api.cancelStudioRun) return;
    if (!(await confirm({ title: 'Stop making these drafts?', lines: ['Finished ones are kept, and you can finish the rest later.'], confirmLabel: 'Stop', tone: 'danger' }))) return;
    setPending((current) => ({ ...current, [trend.themeId]: 'stop' }));
    try { const result = await runWith(action, () => api.cancelStudioRun({ runId: run.id })); setStarted((current) => { const next = { ...current }; delete next[trend.themeId]; return next; }); if (result !== null) notify('Stopped. Finished drafts are kept.'); }
    catch (failure) { showToast(failure?.message || 'That set couldn’t be stopped. Try again.', { tone: 'error' }); }
    finally { setPending((current) => { const next = { ...current }; delete next[trend.themeId]; return next; }); }
  }
  async function finish(trend) {
    const run = runOf(trend); if (!run?.id || !api.retryStudioRun) return;
    // Finishing makes more drafts, so it asks first, like every other paid step (owners never see money).
    const left = list(run.jobs).filter((job) => job.status !== 'succeeded').length;
    if (!(await confirm({ title: `Finish the ${left ? plural(left, 'draft') : 'drafts'} that didn’t make it?`, lines: ['Finished drafts aren’t made again.'], confirmLabel: 'Finish them' }))) return;
    setPending((current) => ({ ...current, [trend.themeId]: 'finish' }));
    try { const result = await runWith(action, () => api.retryStudioRun({ runId: run.id })); if (result !== null) notify('Finishing the rest. You’ll see progress on this card.'); }
    catch (failure) { showToast(failure?.message || 'The rest couldn’t be started. Try again.', { tone: 'error' }); }
    finally { setPending((current) => { const next = { ...current }; delete next[trend.themeId]; return next; }); }
  }
  function startedSet(trend, run, count) {
    setMaking(null);
    const total = count || list(channel.deliverables).length;
    const set = run && typeof run === 'object' && run.id ? run : { id: `starting-${trend.themeId}`, status: 'queued', jobs: [], progress: { done: 0, total } };
    const previousId = trends.find((row) => row.themeId === trend.themeId)?.latestRun?.id || '';
    // The refreshed state may already carry the new set; only show the local one while it doesn't.
    if (set.id !== previousId) setStarted((current) => ({ ...current, [trend.themeId]: { previousId, run: { ...set, status: ACTIVE.has(set.status) ? set.status : 'queued', createdAt: set.createdAt || new Date().toISOString() } } }));
    setFocusTarget({ id: trend.themeId }); // the Generate button that opened the sheet is now a progress bar
    notify(`Generating ${plural(total, 'draft')} for ${channel.name || 'your channel'}. You’ll see progress on this card.`);
  }

  const marketSignals = trendMarketSignals(marketBriefing);
  const card = (row) => <TrendCard marketSignal={marketSignals.get(row.trend.themeId)} onOpenResults={onOpenResults} key={row.trend.themeId} row={row} api={api} channel={channel} viewer={viewer} publicationAssets={list(view?.assets).filter(asset => asset.themeId === row.trend.themeId)} imagesReady={imagesReady} run={runOf(row.trend)} pending={pending[row.trend.themeId]}
    onRead={() => setReading(row.trend)} onGenerate={() => generate(row.trend)} onAgain={() => again(row.trend)} onOpenAssets={() => onOpenAssets?.(row.trend.themeId)}
    onStop={() => stop(row.trend)} onFinish={() => finish(row.trend)} onAnswer={(next, options) => answer(row, next, options)} />;
  const marketTrend = ({ id, runId }) => trends.find(row => row.themeId === id &&
    (!runId || row.researchRunId === runId || (!row.researchRunId && !marketBriefing?.data?.recommendationHistory)));
  const openMarketTrend = target => { const trend = marketTrend(target); if (trend) setReading({ ...trend, initialTab: target.tab }); };
  const showWelcome = !onboarding && !viewer.prefs?.welcomedAt && !preview && !welcomed;
  const openConversations = id => { setOpportunityTrend(id); setLayout('opportunities'); document.querySelector('.channel-main')?.scrollTo?.({ top: 0 }); };
  const channelCards = rows.filter(row => shown === 'all' || inFilter(row)).map(({ trend, answer }) => ({
    ...trend, key: trend.themeId, rawTrend: trend, editorialFlow: true, ...channelStage(trend),
    channelStatus: answer?.status === 'using' ? 'Using' : answer?.status === 'not-using' ? 'Not for us' : '',
    judgement: { change: trend.change },
  }));
  const readingRow = reading && rows.find(({ trend }) => trend.themeId === reading.themeId);
  const sheet = making && <ChannelGenerateSheet api={api} trend={making} channel={channel} viewer={viewer} imagesReady={imagesReady} busy={busy} action={action} onClose={() => setMaking(null)} onStarted={(run, count) => startedSet(making, run, count)} />;
  if (readingRow) {
    const { trend } = readingRow;
    const describedBy = headingId(trend.themeId);
    const openAssets = () => onOpenAssets?.(trend.themeId);
    const showAnswer = (!trend.surfaced || trend.primaryReportId) && (mayAnswer || readingRow.answer);
    return <>
      <ChannelBriefReader key={JSON.stringify([trend.themeId, reading.initialTab, reading.reportId])} viewer={viewer} initialTab={reading.initialTab} reportId={reading.reportId}
        onAssets={openAssets} api={api} trend={trend} linkOrigin={linkOrigin} onAddToBriefing={onAddToBriefing} onClose={() => setReading(null)}
        make={<MakeSlot trend={trend} run={runOf(trend)} channel={channel} viewer={viewer} imagesReady={imagesReady}
          pending={pending[trend.themeId]} describedBy={describedBy} onGenerate={() => generate(trend)}
          onAgain={() => again(trend)} onOpenAssets={openAssets} onStop={() => stop(trend)} onFinish={() => finish(trend)} />}
        answer={showAnswer && <AnswerRow api={api} trend={trend} answer={readingRow.answer}
          channel={channel} viewer={viewer} describedBy={describedBy} publicationAssets={list(view.assets).filter(asset => asset.themeId === trend.themeId)}
          onAnswer={(next, options) => answer(readingRow, next, options)} />} />
      {sheet}
      {toast}
    </>;
  }
  if (!view) return <ChannelLoading title="Trends" />;
  return <div className={marketBriefing ? 'simple-page shared-trends-page' : 'studio-screen studio-page channel-page'} data-spot="trends.channel">
    {marketBriefing ? <TrendsHeader layout={layout} titleRef={titleRef} onLayout={id => { setOpportunityTrend(''); if (id === 'list') setFilter('all'); setLayout(id); }} />
      : <div className="studio-page-head"><div>
        <h1 ref={titleRef} tabIndex={-1}>Trends for {channel.name || 'your channel'}</h1>
        <p>{mayMake ? `New trends the team approved, each with a brief. Generate drafts for your channel${mayAnswer ? ', then tell us if you used it' : ''}.` : `New trends the team approved, each with a brief. ${mayAnswer ? 'Read it, then tell us if you used it.' : 'Read it to see what fits your channel.'}`}</p>
      </div><div className="studio-filters channel-view-toggle" role="group" aria-label="Trends view">
        {[['board', 'Board', SquareKanban], ['list', 'List', LayoutList]].map(([id, label, Icon]) => <button key={id} type="button" aria-pressed={layout === id} onClick={() => setLayout(id)}><Icon size={15} aria-hidden="true" />{label}</button>)}
      </div></div>}

    {layout === 'recommended' && <RecommendedTrends briefing={marketBriefing} canOpen={marketTrend}
      onOpen={openMarketTrend} onAll={() => { setFilter('all'); setLayout('list'); }} onConversations={openConversations} />}
    {marketBriefing && layout === 'list' && <EditorialTrends cards={channelCards} marketBriefing={marketBriefing} onOpenResults={onOpenResults}
      onOpen={(card, initialTab) => setReading({ ...card.rawTrend, initialTab })} onConversations={openConversations}
      controls={rows.length > 0 && <select aria-label="Channel status" value={shown} onChange={event => setFilter(event.target.value)}>
        {FILTERS.filter(([value]) => value !== 'for-us' || counts['for-us'] > 0 || shown === 'for-us').map(([value, label]) => <option key={value} value={value}>{value === 'all' ? 'All channel statuses' : value === 'new' ? 'New for your channel' : label}</option>)}
      </select>} />}
    {layout === 'opportunities' && <ConversationOpportunities key={opportunityTrend} initialTrendId={opportunityTrend} briefing={marketBriefing} onOpen={openMarketTrend} onOpenVoice={onOpenVoice} onOpenResults={onOpenResults} showRanks />}
    {!marketBriefing && showWelcome && ['board', 'list'].includes(layout) && <section className="channel-welcome" aria-labelledby="channel-welcome-title">
      <div className="channel-welcome-copy">
        <h2 id="channel-welcome-title">Welcome{firstName(viewer.name) ? `, ${firstName(viewer.name)}` : ''}. This is where trends for {channel.name || 'your channel'} land.</h2>
        <ol className="channel-steps">{[['Read the brief.', true], ['Generate drafts for your channel if it fits.', mayMake], ['Tell us if you used it, and add the link when it’s live.', mayAnswer]].filter(([, shown]) => shown).map(([step], index) => <li key={step}><span>{index + 1}</span>{step}</li>)}</ol>
      </div>
      <button type="button" className="studio-primary" onClick={() => { setWelcomed(true); onPrefs?.({ welcomedAt: new Date().toISOString() }); titleRef.current?.focus(); }}>Got it</button>
    </section>}

    {!marketBriefing && layout === 'list' && rows.length > 0 && <div className="studio-filters" role="group" aria-label="Show trends" data-spot="trends.filters">{FILTERS.filter(([value]) => value !== 'for-us' || counts['for-us'] > 0 || shown === 'for-us').map(([value, label]) => <button type="button" key={value} aria-pressed={shown === value} onClick={() => setFilter(value)}>{label}<span>{counts[value]}</span></button>)}</div>}

    {!marketBriefing && <div ref={listRef} className="channel-list">
      {layout === 'board' && <><p className="channel-board-note">Approved trends for {channel.name || 'your channel'}. Everyone in this channel shares these decisions.</p><div className="channel-board" data-spot="trends.channel-board">{[['ready', 'Ready to review'], ['using', 'Using'], ['not-using', 'Not for us']].map(([id, label]) => {
        const items = rows.filter((row) => row.trend.offered !== false && (row.answer?.status || 'ready') === id);
        return <section className="channel-board-column" key={id} aria-label={label}><h2>{label}<span className="studio-count" aria-label={`${items.length} trends`}>{items.length}</span></h2><div className="channel-cards">{items.length ? items.map(card) : <p className="channel-board-empty">{id === 'ready' ? 'New approved trends will appear here.' : id === 'using' ? 'Choose a trend to use for your channel.' : 'Trends you pass on will appear here.'}</p>}</div></section>;
      })}</div></>}
      {layout === 'list' && <>
      {!rows.length && <div className="studio-empty big"><TrendingUp size={28} aria-hidden="true" /><p>No trends for {channel.name || 'your channel'} yet. The team reviews new trends each week; when a brief is ready, it appears here with a count next to Trends.{viewer.askAdmin ? ` Questions? Ask ${viewer.askAdmin}.` : ''}</p></div>}
      {rows.length > 0 && !main.length && <div className="studio-empty"><p>{earlier.length ? 'Nothing new right now. Trends from before you joined are below, if you want to answer them.' : !mayAnswer && shown === 'new' ? 'Nothing new in the last two weeks. Every trend for your channel is under All.' : EMPTY[shown]}</p>{shown !== 'all' && !earlier.length && <button type="button" className="studio-quiet small" onClick={() => setFilter('all')}>Show all trends</button>}</div>}
      {groups.map((group) => <section className="channel-group" key={group.key} aria-labelledby={domId('channel-day', group.key)}>
        <h2 className="studio-group-label" id={domId('channel-day', group.key)}>{group.key}</h2>
        <div className="channel-cards">{group.rows.map(card)}</div>
      </section>)}
      {earlier.length > 0 && <section className="channel-earlier" aria-labelledby="channel-earlier-title">
        <h2 className="channel-earlier-head" id="channel-earlier-title"><button type="button" className="channel-disclosure" aria-expanded={earlierOpen} aria-controls="channel-earlier-list" onClick={() => setEarlierOpen((open) => !open)}><ChevronDown size={16} className={earlierOpen ? 'open' : ''} aria-hidden="true" />Earlier<span className="studio-count">{earlier.length}</span></button></h2>
        <p className="channel-earlier-note">These came in before you joined. Answer them if you like.</p>
        <div id="channel-earlier-list" className="channel-cards" hidden={!earlierOpen}>{earlier.map(card)}</div>
      </section>}
      </>}
    </div>}
    {sheet}
    {toast}
  </div>;
}

function jobLine(job, asset) {
  if (job.status === 'succeeded') return asset?.title || 'Ready';
  if (job.status === 'running') return job.kind === 'image' ? 'Drawing…' : job.kind === 'video' ? 'Making the video (a few minutes)…' : 'Writing…';
  if (job.status === 'queued') return 'Waiting its turn';
  if (job.status === 'cancelled') return 'Stopped before it finished';
  return 'Didn’t finish';
}
function JobDot({ job }) {
  if (job.status === 'succeeded') return <span className="channel-dot done" title="Ready"><Check size={12} aria-hidden="true" /></span>;
  if (job.status === 'running') return <span className="channel-dot" title="Working"><LoaderCircle className="spin" size={13} aria-hidden="true" /></span>;
  if (job.status === 'queued' || job.status === 'cancelled') return <span className="channel-dot waiting" title={job.status === 'cancelled' ? 'Stopped' : 'Waiting'} />;
  return <span className="channel-dot problem" title="Didn’t finish"><TriangleAlert size={12} aria-hidden="true" /></span>;
}
// onCard: this set is the one its trend's card on Trends shows, where Finish the rest is.
function setLine(run, onCard = false) {
  const { total, done } = jobsDone(run);
  if (run.status === 'queued') return 'Starting soon…';
  if (run.status === 'running') return `Writing ${Math.min(done + 1, Math.max(1, total))} of ${Math.max(1, total)}…`;
  if (run.status === 'succeeded') return total ? `All ${plural(total, 'file')} ready` : 'Ready';
  if (run.status === 'cancelled') return done ? `Stopped · ${done} of ${total} ready` : 'Stopped';
  if (run.needsAdmin) return `${done} of ${total} ready · ${run.message || 'Ask an admin: the AI connection needs attention.'}`;
  if (run.shared) return `${done} of ${total} ready · ask an editor to finish it`;
  return onCard ? `${done} of ${total} ready · finish the rest on Trends` : `${done} of ${total} ready`;
}

function ChannelSet({ api, run, assets, web, cache, saving, onCard = false, maySave = true, onSave, onOpenFile, onOpenPicture, onNotice }) {
  const jobs = list(run.jobs);
  const live = ACTIVE.has(run.status);
  const day = formatDay(run.createdAt);
  return <article className="channel-set" aria-label={day ? `Set from ${day}` : 'Set'}>
    <header className="channel-set-head">
      <span className="channel-set-icon">{live ? <LoaderCircle className="spin" size={18} aria-hidden="true" /> : <FolderOpen size={18} aria-hidden="true" />}</span>
      <span className="channel-set-copy"><strong>{day ? `Set from ${day}` : 'Set'}</strong><small>{setLine(run, onCard)}</small></span>
      {maySave && <button type="button" className="studio-quiet small" data-spot="assets.save-folder" disabled={!assets.length || saving} onClick={onSave}>{saving ? <LoaderCircle className="spin" size={15} aria-hidden="true" /> : web ? <Download size={15} aria-hidden="true" /> : <FolderDown size={15} aria-hidden="true" />}{web ? 'Download folder' : 'Save folder'}</button>}
    </header>
    {run.shared && <p className="channel-note quiet">Made with other channels.</p>}
    {live && <Progress run={run} label={day ? `Drafts in the set from ${day}` : 'Drafts in this set'} />}
    <ul className="channel-files">{jobs.map((job) => {
      if (job.kind === 'image') {
        const pictures = assets.filter((asset) => asset.deliverableId === job.id && asset.kind === 'image').sort((a, b) => (a.variantIndex ?? 0) - (b.variantIndex ?? 0));
        return <li key={job.id} className="channel-file is-pictures">
          <span className="channel-file-icon"><ImageIcon size={17} aria-hidden="true" /></span>
          <span className="channel-file-copy"><strong>{fileLabel(job.label)}</strong><small>{pictures.length ? plural(pictures.length, 'picture') : jobLine(job)}</small></span>
          <JobDot job={job} />
          {pictures.length > 0 && <span className="channel-thumbs">{pictures.map((asset) => <button type="button" key={asset.id} className="channel-thumb" aria-label={`Open ${asset.title || fileLabel(job.label)}`} onClick={() => onOpenPicture(asset, pictures)}>{cache[`studio:${asset.id}`] ? <img src={cache[`studio:${asset.id}`]} alt="" /> : <span className="studio-shimmer" />}</button>)}</span>}
        </li>;
      }
      // The short video: a muted preview that plays on hover; opening it plays it with its on-screen lines.
      if (job.kind === 'video') {
        const clip = assets.find((row) => row.deliverableId === job.id && row.kind === 'video');
        return <li key={job.id} className="channel-file is-pictures">
          <span className="channel-file-icon"><Clapperboard size={17} aria-hidden="true" /></span>
          <span className="channel-file-copy"><strong>{fileLabel(job.label)}</strong><small>{clip ? `${clip.durationSeconds || 8}-second video` : jobLine(job)}</small></span>
          <JobDot job={job} />
          {clip && api && <span className="channel-thumbs"><button type="button" className="channel-thumb" aria-label={`Play ${clip.title || fileLabel(job.label)}`} onClick={() => onOpenFile(clip, run)}><VideoTile asset={clip} api={api} title={clip.title} /></button></span>}
        </li>;
      }
      const asset = assets.find((row) => row.deliverableId === job.id && row.kind !== 'image') || assets.find((row) => row.id === job.assetId);
      return <li key={job.id} className={asset ? 'has-status' : undefined}><button type="button" className="channel-file" disabled={!asset} aria-label={asset ? `Open ${fileLabel(job.label)}` : undefined} onClick={() => onOpenFile(asset, run)}>
        <span className="channel-file-icon">{job.id === 'landingpage' ? <LayoutTemplate size={17} aria-hidden="true" /> : <FileText size={17} aria-hidden="true" />}</span>
        <span className="channel-file-copy"><strong>{fileLabel(job.label)}</strong><small>{jobLine(job, asset)}{asset?.edited?.at ? ` · edited ${formatDay(asset.edited.at)}` : ''}</small></span>
        <JobDot job={job} />
      </button>{asset && api && <AssetStatusMenu api={api} asset={asset} align="end" onNotice={onNotice} />}</li>;
    })}</ul>
  </article>;
}

// A written draft, read in place: copy it, download or open the file, and ← → through the set.
// On a studio with the live report editor a written draft opens read-only in it, so the owner can leave notes on its text
// for the editors (and @mention them in the browser studio), as on the brief.
function ChannelFileReader({ api, web, file, label, onClose, onMove, onFile }) {
  const { asset } = file;
  const viewer = useViewer();
  const live = liveDocsOn(api, viewer) && asset.kind !== 'video' && asset.kind !== 'image';
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const titleId = useId();
  useEffect(() => {
    let cancelled = false; setPayload(null); setError(''); setCopied(false);
    if (asset.kind === 'video') return undefined; // the player reads the clip itself
    Promise.resolve().then(() => api.readStudioAsset({ assetId: asset.id })).then((result) => { if (!cancelled) setPayload(result || {}); }, (failure) => { if (!cancelled) setError(failure?.message || 'This file couldn’t be opened.'); });
    return () => { cancelled = true; };
  }, [asset.id]);
  const markdown = typeof payload?.markdown === 'string' ? payload.markdown : '';
  const { body, notes } = draftParts(markdown);
  const edited = payload?.asset?.edited || asset.edited;
  return <Dialog labelledBy={titleId} wide onClose={onClose} className="channel-reader" onKeyDown={(event) => { if (event.target.closest?.('input, textarea, select') || event.metaKey || event.ctrlKey || event.altKey) return; if (event.key === 'ArrowLeft') { event.preventDefault(); onMove(-1); } if (event.key === 'ArrowRight') { event.preventDefault(); onMove(1); } }}>
      <header className="studio-dialog-head">
        <div><small>{label || 'Draft'}</small><h2 id={titleId}>{asset.title || label || 'Draft'}</h2>{edited?.at && <p className="studio-dialog-meta"><Pencil size={13} aria-hidden="true" />Edited{edited.byName ? ` by ${edited.byName}` : ''} · {formatDay(edited.at)}</p>}</div>
        <div className="studio-dialog-tools">
          <button type="button" className="studio-quiet small" disabled={!body} onClick={async () => { setCopied(await copyText(body)); setTimeout(() => setCopied(false), 1800); }}>{copied ? <Check size={15} aria-hidden="true" /> : <ClipboardCopy size={15} aria-hidden="true" />}{copied ? 'Copied' : 'Copy text'}</button>
          <button type="button" className="studio-quiet small" onClick={() => onFile(asset)}>{web ? <Download size={15} aria-hidden="true" /> : <ExternalLink size={15} aria-hidden="true" />}{web ? 'Download' : 'Open'}</button>
          <DialogClose onClose={onClose} />
        </div>
      </header>
      <div className="studio-dialog-body studio-reading">
        {asset.kind === 'video' ? <VideoPlayer asset={asset} api={api} /> : error ? <p className="studio-error" role="alert">{error}</p> : !payload ? <div className="studio-skeleton" role="status" aria-label="Opening the file"><span /><span /><span /><span /></div> : markdown && live ? <ReportDocument key={asset.id} api={api} asset={{ id: asset.id, title: asset.title || label || 'Draft' }} markdown={markdown} web={webHost()} editable={false} variant="brief" label={asset.title || label || 'Draft'} /> : markdown ? <><MarkdownContent onOpenSourceUrl={api.openSourceUrl ? (url) => api.openSourceUrl(url) : undefined}>{body}</MarkdownContent><EditorialNotes key={asset.id} notes={notes} /></> : <p className="studio-hint">This file has no readable text. Try {web ? 'Download' : 'Open'}.</p>}
      </div>
  </Dialog>;
}

function ChannelLightbox({ web, picture, cache, onClose, onMove, onFile }) {
  const { asset, pictures } = picture;
  const index = pictures.findIndex((row) => row.id === asset.id);
  const titleId = useId();
  const url = cache[`studio:${asset.id}`];
  return <Dialog labelledBy={titleId} wide onClose={onClose} className="channel-lightbox" onKeyDown={(event) => { if (event.key === 'ArrowLeft') { event.preventDefault(); onMove(-1); } if (event.key === 'ArrowRight') { event.preventDefault(); onMove(1); } }}>
    <div className="channel-lightbox-grid">
      <div className="channel-lightbox-media">{url ? <img src={url} alt={asset.title || 'Picture'} /> : <span className="studio-shimmer" role="status" aria-label="Loading the picture" />}</div>
      <aside className="channel-lightbox-side">
        <div className="channel-lightbox-head"><small>{[pictures.length > 1 ? `${index + 1} of ${pictures.length}` : '', formatDay(asset.createdAt)].filter(Boolean).join(' · ')}</small><DialogClose onClose={onClose} /></div>
        <h2 id={titleId}>{asset.title || 'Picture'}</h2>
        <div className="channel-lightbox-actions">
          <button type="button" className="studio-primary" onClick={() => onFile(asset)}>{web ? <Download size={15} aria-hidden="true" /> : <ExternalLink size={15} aria-hidden="true" />}{web ? 'Download' : 'Open file'}</button>
          {pictures.length > 1 && <span className="channel-lightbox-pager"><button type="button" className="studio-icon-button" aria-label="Previous picture" disabled={index <= 0} onClick={() => onMove(-1)}><ChevronLeft size={18} aria-hidden="true" /></button><button type="button" className="studio-icon-button" aria-label="Next picture" disabled={index >= pictures.length - 1} onClick={() => onMove(1)}><ChevronRight size={18} aria-hidden="true" /></button></span>}
        </div>
      </aside>
    </div>
  </Dialog>;
}

function AssetTrendPicker({ trends, channel, onClose, onChoose }) {
  const titleId = useId();
  const [selected, setSelected] = useState('');
  const available = trends.filter((trend) => trend.offered !== false && trend.primaryReportId);
  return <Dialog labelledBy={titleId} onClose={onClose} className="channel-sheet">
    <header className="studio-dialog-head"><div><h2 id={titleId}>Generate assets for {channel.name || 'your channel'}</h2></div><DialogClose onClose={onClose} /></header>
    <div className="studio-dialog-body">{available.length ? <><p className="studio-hint">Choose a trend with a brief. You’ll see what will be made before generation starts.</p><label className="studio-field"><span>Trend</span><select value={selected} onChange={(event) => setSelected(event.target.value)}><option value="">Choose a trend…</option>{available.map((trend) => <option key={trend.themeId} value={trend.themeId}>{trend.name}</option>)}</select></label></> : <p className="studio-hint">When a trend brief is ready for your channel, you can generate assets from it here.</p>}</div>
    <footer className="studio-dialog-foot"><button type="button" className="studio-quiet" onClick={onClose}>Cancel</button>{available.length > 0 && <button type="button" className="studio-primary" disabled={!selected} onClick={() => onChoose(available.find((trend) => trend.themeId === selected))}>Review generation</button>}</footer>
  </Dialog>;
}

export function ChannelAssets({ onTrend, api, web = false, view, viewer = {}, busy = false, action, cache, onCache, focusThemeId, imagesReady = true, editorial = false }) {
  const channel = view?.channel || {};
  const trends = useMemo(() => list(view?.trends).filter((trend) => trend.offered !== false), [view?.trends]);
  const runs = list(view?.runs);
  const assets = list(view?.assets);
  const [ownCache, setOwnCache] = useState({});
  const images = cache || ownCache;
  const remember = (key, url) => (onCache ? onCache(key, url) : setOwnCache((current) => ({ ...current, [key]: url })));
  const [toast, showToast] = useToast();
  const answers = useAnswers({ api, viewer, trends, onError: (text) => showToast(text, { tone: 'error' }) });
  const [reading, setReading] = useState(null);
  const [picture, setPicture] = useState(null);
  const [brief, setBrief] = useState(null);
  const [saving, setSaving] = useState('');
  const [choosing, setChoosing] = useState(false);
  const [making, setMaking] = useState(null);
  const [assetView, setAssetView] = useState(focusThemeId ? 'sets' : 'files');
  const [query, setQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sort, setSort] = useState(defaultAssetSort);
  const [previewId, setPreviewId] = useState('');
  const narrow = useNarrow('(max-width: 990px)');
  const showSets = !editorial || assetView === 'sets';
  const mayMake = can(viewer, 'planAssetKit') && can(viewer, 'createAssetKit');

  // One group per trend, newest first; inside it each set (kit run) for this channel, newest first.
  const groups = useMemo(() => {
    const byKey = new Map();
    const add = (key, fields, at) => { const entry = byKey.get(key) || { key, runs: [], latestAt: '', ...fields }; if (String(at || '') > entry.latestAt) entry.latestAt = String(at || ''); byKey.set(key, entry); return entry; };
    // A set someone stopped before it made anything has nothing to open or finish here; the trend's card still offers a new set.
    const shown = runs.filter((run) => run.status !== 'cancelled' || assets.some((asset) => asset.runId === run.id));
    for (const run of [...shown].sort(byNewest('createdAt'))) { const themeId = run.kit?.themeId || ''; add(themeId || `run:${run.id}`, { themeId, title: run.kit?.sourceTitle || run.title || 'Trend' }, run.createdAt).runs.push(run); }
    for (const asset of assets) { if (!runs.some((run) => run.id === asset.runId)) add(asset.themeId || `run:${asset.runId}`, { themeId: asset.themeId || '', title: asset.title || 'Trend' }, asset.createdAt); }
    return [...byKey.values()].map((entry) => { const trend = trends.find((row) => row.themeId && row.themeId === entry.themeId) || null; return { ...entry, trend, title: trend?.name || entry.title, files: assets.filter((asset) => entry.runs.some((run) => run.id === asset.runId)) }; })
      .filter((entry) => entry.runs.length).sort(byNewest('latestAt'));
  }, [view?.runs, view?.assets, trends]);

  // Thumbnails load three at a time and stay cached for the session. Each picture is asked for once: a picture that
  // arrives only shortens the list, and must not restart the loaders on pictures already on their way. A failed one is
  // asked for again the next time the list changes.
  const pictureIds = assets.filter((asset) => asset.kind === 'image' && !images[`studio:${asset.id}`]).map((asset) => asset.id);
  const requested = useRef(new Set());
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    const queue = pictureIds.filter((id) => !requested.current.has(id));
    if (!queue.length || !api.readStudioAsset) return;
    for (const id of queue) requested.current.add(id);
    const worker = async () => {
      while (mounted.current && queue.length) {
        const id = queue.shift(); let loaded = false;
        try { const url = (await api.readStudioAsset({ assetId: id }))?.imageDataUrl; if (mounted.current && typeof url === 'string' && url.startsWith('data:image/')) { remember(`studio:${id}`, url); loaded = true; } } catch { /* the thumbnail keeps its placeholder */ }
        if (!loaded) requested.current.delete(id);
      }
      for (const id of queue) requested.current.delete(id); // left unasked after an unmount
    };
    Promise.all([worker(), worker(), worker()]);
  }, [pictureIds.join('|')]);

  // A trend opened from its card is jumped to once, when its group is there; later changes don't pull focus back.
  const focused = useRef('');
  useEffect(() => {
    if (!focusThemeId || focused.current === focusThemeId) return;
    const node = document.getElementById(domId('channel-group', focusThemeId));
    if (!node) return;
    focused.current = focusThemeId;
    node.scrollIntoView?.({ block: 'start', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    node.focus({ preventScroll: true });
  }, [focusThemeId, groups.length, showSets]);
  useEffect(() => { if (focusThemeId) setAssetView('sets'); }, [focusThemeId]);

  async function save(run) {
    setSaving(run.id);
    try { const result = await runWith(action, () => api.saveAssetKitFolder({ runId: run.id })); if (result !== null && !result?.cancelled) showToast(web ? 'Download started.' : 'Saved to your Downloads folder.'); }
    catch (failure) { showToast(failure?.message || 'The folder couldn’t be saved. Try again.', { tone: 'error' }); }
    finally { setSaving(''); }
  }
  async function openFile(asset) {
    try { await runWith(action, () => api.openStudioAsset({ assetId: asset.id })); if (web) showToast('Download started.'); }
    catch (failure) { showToast(failure?.message || 'That file couldn’t be opened.', { tone: 'error' }); }
  }
  function moveFile(step) {
    if (!reading) return;
    const order = list(reading.run?.jobs).filter((job) => job.kind !== 'image').map((job) => assets.find((asset) => asset.runId === reading.run.id && asset.deliverableId === job.id)).filter(Boolean);
    const next = order[order.findIndex((asset) => asset.id === reading.asset.id) + step];
    if (next) setReading({ asset: next, run: reading.run });
  }
  function movePicture(step) {
    if (!picture) return;
    const next = picture.pictures[picture.pictures.findIndex((asset) => asset.id === picture.asset.id) + step];
    if (next) setPicture({ ...picture, asset: next });
  }
  const labelOf = (asset, run) => fileLabel(list(run?.jobs).find((job) => job.id === asset.deliverableId)?.label || '');
  const runsById = new Map(runs.map(run => [run.id, run]));
  const trendsById = new Map(trends.map(trend => [trend.themeId, trend]));
  const catalog = showSets ? [] : assets.map(asset => {
    const run = runsById.get(asset.runId);
    const source = trendsById.get(asset.themeId);
    const item = { ...asset, key: asset.id, type: 'channel-asset', channelId: channel.id, channelName: channel.name, label: labelOf(asset, run) };
    return { item, asset, title: asset.title || item.label || 'Untitled', trend: source && { title: source.name, source }, format: assetFormat(item),
      channel: channel.name || '', status: statusOf(asset), made: asset.createdAt || '' };
  });
  const formats = [...new Set(catalog.map(row => row.format))].sort();
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const files = catalog.filter(row => (!formatFilter || row.format === formatFilter) && (!statusFilter || row.status === statusFilter)
    && terms.every(term => [row.title, row.trend?.title, row.format].join(' ').toLowerCase().includes(term))).sort((a, b) => compareAssets(a, b, sort));
  const openCatalogAsset = item => {
    const asset = assets.find(row => row.id === item.id);
    const run = runsById.get(item.runId);
    if (asset.kind === 'image') setPicture({ asset, pictures: files.map(row => row.asset).filter(row => row.kind === 'image'), run });
    else setReading({ asset, run });
  };
  const selected = files.find(row => row.item.key === previewId) || (!narrow ? files[0] : null);
  const openTrend = trend => onTrend ? onTrend(trend.themeId) : setBrief(trend);
  const previewProps = selected && {
    api, item: { ...selected.item, asset: selected.asset },
    source: { trend: selected.trend },
    onTrend: selected.trend ? () => { if (narrow) setPreviewId(''); openTrend(selected.trend.source); } : undefined,
    onOpenFile: () => { if (narrow) setPreviewId(''); openCatalogAsset(selected.item); },
  };
  if (!view) return <ChannelLoading title="Assets" />;
  if (brief) return <ChannelBriefReader api={api} viewer={viewer} trend={brief} onClose={() => setBrief(null)} onAssets={() => { setBrief(null); setAssetView('sets'); }} />;

  return <div className={editorial ? 'simple-page asset-catalog channel-assets' : 'studio-screen studio-page channel-page channel-assets'} data-spot="assets.my-channel">
    <div className={editorial ? 'studio-page-head asset-catalog-head' : 'studio-page-head'}><div>
      <h1>{editorial ? 'Assets' : `My assets · ${channel.name || 'your channel'}`}</h1>
      <p>{editorial ? 'Review drafts and find published work.' : `Drafts made for ${channel.name || 'your channel'}, by trend, newest first.`}</p>
    </div>{mayMake && <button type="button" className="studio-primary" data-spot="assets.channel-generate" {...writeProps(viewer, busy)} onClick={() => setChoosing(true)}><Sparkles size={16} aria-hidden="true" />{editorial ? 'Create asset' : 'Generate assets'}</button>}</div>
    {editorial && <div className="asset-catalog-viewbar"><div className="asset-catalog-views" role="group" aria-label="Asset views">
      <button type="button" aria-pressed={!showSets} onClick={() => { setAssetView('files'); setPreviewId(''); }}>Produced assets <span>{assets.length}</span></button>
      <button type="button" aria-pressed={showSets} onClick={() => { setAssetView('sets'); setPreviewId(''); }}>By trend</button>
    </div></div>}
    {!showSets && <section className="asset-catalog-results" aria-label="Asset catalog">
      {assets.length > 0 && <div className="asset-catalog-controls">
        <label className="studio-search simple-search"><Search size={16} aria-hidden="true" /><input type="search" aria-label="Search assets" placeholder="Search assets or source trends" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <div className="asset-catalog-choices">
          <select aria-label="Format" value={formatFilter} onChange={event => setFormatFilter(event.target.value)}><option value="">All formats</option>{formats.map(format => <option key={format}>{format}</option>)}</select>
          <select aria-label="Status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="">Any status</option>{ASSET_STATUSES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
        </div>
      </div>}
      {(query || formatFilter || statusFilter) && <div className="asset-catalog-count"><small role="status">{plural(files.length, 'match', 'matches')}</small>
        <button type="button" className="studio-link" onClick={() => { setQuery(''); setFormatFilter(''); setStatusFilter(''); }}>Clear filters</button></div>}
      {files.length > 0 ? <div className="asset-catalog-split">
        <AssetCatalogTable groups={[{ id: 'channel-files', rows: files }]} label="Produced assets" sort={sort} selected={selected?.item.key}
          onSort={field => setSort(current => ({ field, direction: current.field === field && current.direction === 'asc' ? 'desc' : 'asc' }))}
          onPreview={item => setPreviewId(item.key)} onTrend={trend => openTrend(trend.source)} />
        {previewProps && (narrow ? <AssetPreviewDrawer {...previewProps} onClose={() => setPreviewId('')} /> : <AssetInspector {...previewProps} />)}
      </div> : <div className="studio-empty big"><FolderOpen size={28} aria-hidden="true" /><p>{assets.length ? 'No assets match these filters.' : 'Assets will appear here once they’re made for this channel.'}</p>{!assets.length && groups.length > 0 && <button type="button" className="studio-quiet" onClick={() => setAssetView('sets')}>View sets by trend</button>}</div>}
    </section>}
    {showSets && !groups.length && <div className="studio-empty big"><FolderOpen size={28} aria-hidden="true" /><p>{mayMake
      ? (editorial ? 'No drafts yet. Choose Generate assets to start from a trend. You can download each set as a folder.'
        : 'No drafts yet. Choose Generate assets to start from an approved trend. Your drafts land here, grouped by trend, and you can download each set as a folder.')
      : `No drafts for ${channel.name || 'your channel'} yet. Drafts the team makes for your channel land here, grouped by trend.`}</p></div>}
    {showSets && groups.map((group) => {
      const hid = domId('channel-group', group.themeId || group.key);
      return <section className="channel-asset-group" key={group.key} aria-labelledby={hid}>
        <header className="channel-asset-head">
          <div><h2 id={hid} tabIndex={-1}>{group.title}</h2><p>{[plural(group.runs.length, 'set'), plural(group.files.length, 'file')].join(' · ')}</p></div>
          {group.trend && <button type="button" className="studio-quiet small" aria-describedby={hid} disabled={!group.trend.primaryReportId} onClick={() => openTrend(group.trend)}><FileText size={15} aria-hidden="true" />Read the brief</button>}
        </header>
        {group.trend && <AnswerRow api={api} trend={group.trend} answer={answers.of(group.trend)} channel={channel} viewer={viewer} describedBy={hid} publicationAssets={group.files} onAnswer={(next, options) => answers.save(group.trend, next, options)} />}
        <div className="channel-sets">{group.runs.map((run) => <ChannelSet key={run.id} api={api} onNotice={(text) => showToast(text)} run={run} assets={assets.filter((asset) => asset.runId === run.id)} web={web} cache={images} saving={saving === run.id || busy} onCard={can(viewer, 'retryStudioRun') && group.trend?.latestRun?.id === run.id} maySave={can(viewer, 'saveAssetKitFolder')} onSave={() => save(run)} onOpenFile={(asset) => setReading({ asset, run })} onOpenPicture={(asset, pictures) => setPicture({ asset, pictures, run })} />)}</div>
      </section>;
    })}
    {reading && <ChannelFileReader api={api} web={web} file={reading} label={labelOf(reading.asset, reading.run)} onClose={() => setReading(null)} onMove={moveFile} onFile={openFile} />}
    {picture && <ChannelLightbox web={web} picture={picture} cache={images} onClose={() => setPicture(null)} onMove={movePicture} onFile={openFile} />}
    {choosing && <AssetTrendPicker trends={trends} channel={channel} onClose={() => setChoosing(false)} onChoose={(trend) => { setChoosing(false); setMaking(trend); }} />}
    {making && <ChannelGenerateSheet api={api} trend={making} channel={channel} viewer={viewer} imagesReady={imagesReady} busy={busy} action={action} onClose={() => setMaking(null)} onStarted={(_, count) => { setMaking(null); showToast(`Generating ${plural(count, 'draft')} for ${channel.name || 'your channel'}. Progress appears here as the set starts.`); }} />}
    {toast}
  </div>;
}

// My plan, for channel owners: the dates this channel set with "Planned for", as the team's Calendar shows them, plus
// the trends in use that don't have a date yet. `state` is the channel owner's projected state.
export function ChannelPlan({ state, api, viewer }) {
  if (!state?.contentStudio?.channelView) return <ChannelLoading title="My plan" />;
  return <CalendarView state={state} api={api} viewer={viewer} mode="channel" />;
}

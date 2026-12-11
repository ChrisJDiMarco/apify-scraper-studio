import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, ArrowUp, Check, CircleCheck, ClipboardCopy, ExternalLink, FileText, History, ListChecks, LoaderCircle, Megaphone, Radar, Rocket, Sparkles, TrendingUp, TriangleAlert, X } from 'lucide-react';
import { WhatChanged, DecidedBy, WhyItMatters, decisionOf, decidedLine } from './trend-pulse.jsx';
import { TrendYesButton, channelLabel, routingChannels } from './trend-decision-sheet.jsx';
import { copyText } from './role-screens.jsx';
import { adminNames, can as canCall, canRun as canRunCall, useViewer, writeProps } from './viewer.js';
import { number } from './ui.jsx';
import { buildTrendBoard } from '../../shared/trend-board.js';
import { linkFor } from './deep-links.js';
import { nextSteps, setupChecklist } from './next-steps.js';
import { ProgramsPanel } from './home-programs.jsx';
import { InboxRecent } from './inbox-view.jsx';
import { AutomationsCard } from './workflows-view.jsx';
import { defaultProgram, lastProgramId, readChoice, rememberProgram, saveChoice } from './choices.js';
import { ConversationOpportunities, MarketAttention } from './market-briefing.jsx';
import './weekly-briefing.css';

// Home in both layouts: what this week brought and what needs this person. At a glance (four tiles: Needs your OK, Ready
// for channels, Shipped, Research) over two columns of cards, each from state the studio already pushes (plus
// readTrendHistory for What changed): Needs your OK, Ready for channels (with each channel's answer; Latest briefs when
// none are new), What changed, Working now, Research programs, Automations and Shipped (channels that used a trend, with
// links). A card with nothing in it isn't shown: its tile carries the zero. Copy briefing for Slack puts the
// same in Markdown on the clipboard. Nothing here spends: Yes and Skip only record a decision.
//
// onOpenTarget({ kind: 'trend'|'report'|'run'|'folder'|'page', id, page }) takes the person there; onDecide(card,
// decision) is the layout's Yes/Skip (optimistic in Simple); onAsk(text, context) opens Ask AI; onStartResearch(program)
// starts a research run behind the layout's cost confirmation. Next up (next-steps.js) uses the layout's onWriteReports(),
// onRetryRun(runId), onMakeAssets({ kind: 'report', assetId }) and onCreate(kind) (the New menu), each behind its own
// confirmation; a step whose way is missing isn't offered. `linkOrigin` puts links in the Slack copy; `postsApi` (an api
// with readTrendPosts) shows two real posts on a trend that needs an OK.
const ACTIVE = new Set(['queued', 'running']);
const list = (value) => (Array.isArray(value) ? value : []);
const time = (value) => { const ms = Date.parse(value || ''); return Number.isFinite(ms) ? ms : NaN; };
const plural = (count, word, many = `${word}s`) => `${number(count)} ${count === 1 ? word : many}`;
const quote = (value) => `“${String(value || '').trim()}”`;
const readable = (value) => String(value || '').replaceAll('-', ' ').replace(/^./, (letter) => letter.toUpperCase());
const dayLabel = (date) => date.toLocaleDateString([], { month: 'short', day: 'numeric' });
const weekday = (value) => { const ms = time(value); return Number.isFinite(ms) ? new Date(ms).toLocaleDateString([], { weekday: 'short' }) : ''; };
const webLink = (value) => (/^https?:\/\/\S+$/i.test(String(value || '').trim()) ? String(value).trim() : '');
const linkText = (link) => { try { const url = new URL(link); const text = `${url.hostname.replace(/^www\./, '')}${url.pathname === '/' ? '' : url.pathname}`; return text.length > 40 ? `${text.slice(0, 39)}…` : text; } catch { return link; } };

// The week the briefing covers: since Monday. On a Monday it covers the week just gone, so a Monday meeting has
// something to talk about.
export function briefingWeek(now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monday = new Date(today); monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const lastWeek = monday.getTime() === today.getTime();
  const start = lastWeek ? new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7) : monday;
  return { start, startMs: start.getTime(), label: dayLabel(start), lastWeek };
}

// Everything the cards show, from the pushed state. Exported for the Slack copy and tests.
// `board` (optional) is the layout's own buildTrendBoard result, so a Yes it shows at once (optimistic) moves here too.
export function briefingData({ state = {}, viewer = {}, now = new Date(), board: given = null } = {}) {
  const studio = state.contentStudio || {};
  const workspace = list(studio.workspaces).find((row) => row.id === studio.activeWorkspaceId) || null;
  const mine = (row) => !workspace || !row?.workspaceId || row.workspaceId === workspace.id;
  const editionId = workspace?.editionId || 'general';
  const researchRuns = list(studio.researchRuns).filter(mine); const contentRuns = list(studio.contentRuns).filter(mine);
  const assets = list(studio.assets).filter(mine); const programs = list(studio.programs).filter(mine);
  const board = given || buildTrendBoard({ researchRuns, contentRuns, assets, programs });
  const week = briefingWeek(now); const inWeek = (value) => time(value) >= week.startMs && time(value) <= now.getTime() + 60000;
  const channels = routingChannels(editionId);
  const focus = list(viewer?.prefs?.focusChannels).filter((id) => channels.some((channel) => channel.id === id));
  const adoptions = studio.adoptionsByTheme || {};
  const assetById = new Map(assets.map((asset) => [asset.id, asset]));
  const waiting = board.cards.filter((card) => card.stage === 'potential' && card.canDecide);
  // Briefs that became ready this week: one per trend, the newest.
  const readyByTheme = new Map();
  for (const card of board.cards) {
    if (!list(card.reportAssets).length) continue;
    const readyAt = list(card.reportAssets).map((row) => assetById.get(row.id)?.createdAt).filter(Boolean).sort().at(-1) || card.discoveredAt;
    const previous = readyByTheme.get(card.themeId);
    if (!previous || time(readyAt) > time(previous.readyAt)) readyByTheme.set(card.themeId, { card, readyAt, by: decisionOf(researchRuns, card), report: list(card.reportAssets).find((row) => row.deliverableId === 'evidence-report') || card.reportAssets[0] });
  }
  const allReady = [...readyByTheme.values()].sort((a, b) => time(b.readyAt) - time(a.readyAt));
  const ready = allReady.filter((row) => inWeek(row.readyAt)).map((row) => {
    const routed = list(row.by?.channels); const answers = adoptions[row.card.themeId] || {};
    const offered = channels.filter((channel) => !routed.length || routed.includes(channel.id));
    const rows = channels.map((channel) => ({ ...channel, answer: answers[channel.id]?.status || '', link: webLink(answers[channel.id]?.link), offered: offered.includes(channel) }));
    return { ...row, routed, channels: rows, using: rows.filter((channel) => channel.answer === 'using'), quiet: rows.filter((channel) => channel.offered && !channel.answer) };
  });
  // "Ready for your channels": briefs open to the person's own channels, with those channels' answers.
  const forYou = focus.length ? allReady.filter((row) => { const routed = list(row.by?.channels); return focus.some((id) => !routed.length || routed.includes(id)); }).slice(0, 5).map((row) => ({ ...row, focus: focus.map((id) => ({ id, name: channelLabel(channels, id), answer: adoptions[row.card.themeId]?.[id]?.status || '' })) })) : [];
  // Shipped: channels that said they used a trend this week (with the link), and assets marked Published.
  const nameOf = (themeId) => readyByTheme.get(themeId)?.card.name || list(studio.themes).find((row) => row.id === themeId)?.name || 'a trend';
  const shipped = [];
  for (const [themeId, byChannel] of Object.entries(adoptions)) for (const [channelId, row] of Object.entries(byChannel || {})) if (row?.status === 'using' && inWeek(row.at)) shipped.push({ key: `${themeId}:${channelId}`, at: row.at, channel: row.channelName || channelLabel(channels, channelId), title: nameOf(themeId), link: webLink(row.link), themeId });
  for (const asset of assets) if (asset.review?.status === 'published' && inWeek(asset.review.at) && !shipped.some((row) => row.link && row.link === asset.review.link)) shipped.push({ key: `asset:${asset.id}`, at: asset.review.at, channel: asset.review.by?.name || 'Someone', verb: 'published', title: asset.title, link: webLink(asset.review.link), assetId: asset.id });
  shipped.sort((a, b) => time(b.at) - time(a.at));
  const live = [...researchRuns.map((run) => ({ ...run, runKind: 'research' })), ...contentRuns.map((run) => ({ ...run, runKind: 'content' }))].filter((run) => ACTIVE.has(run.status)).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  // Research that stopped before finding trends: never a quiet week (the board keeps it until a newer run of the program finds trends).
  const stopped = list(board.scouting).filter((scout) => scout.status === 'failed');
  const latestRun = researchRuns.filter((run) => !['quick-scan', 'official-search'].includes(run.origin) && list(run.discoveredThemes).length && inWeek(run.createdAt)).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0] || null;
  // The At a glance Research tile: a program's run going now, else its newest run (quick scans aren't research runs).
  const programRuns = researchRuns.filter((run) => !['quick-scan', 'official-search'].includes(run.origin)).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const researching = programRuns.find((run) => ACTIVE.has(run.status)) || null;
  const lastResearch = programRuns[0] || null;
  return { workspace, editionId, board, week, channels, focus, waiting, ready, allReady, forYou, shipped, live, stopped, latestRun, researching, lastResearch, programs, reportsEver: allReady.length };
}

// The briefing as Slack-flavored Markdown (*bold*, • bullets), for "Copy briefing for Slack". With `origin` (the share
// links' address, deep-links.js) each row links to what it names in Slack's <url|text> form, and a footer opens the
// studio; without one (the Mac with no Studio web address) it stays plain text.
export function briefingMarkdown(data, { changes = null, origin = '' } = {}) {
  const title = `*This week in ${data.workspace?.name || 'the studio'}* · week of ${data.week.label}`;
  const section = (heading, rows) => (rows.length ? [`*${heading}*`, ...rows.map((row) => `• ${row}`)].join('\n') : '');
  const slack = (kind, id, text) => { const url = origin ? linkFor(kind, id, { origin }) : ''; return url ? ` <${url}|${text}>` : ''; };
  const changeRows = changes?.comparable ? [['New', changes.newTrends], ['Rising', changes.rising], ['Fading', changes.fading]].filter(([, rows]) => list(rows).length).map(([label, rows]) => `${label}: ${list(rows).slice(0, 5).map((row) => row.name).join(', ')}`) : [];
  const parts = [
    title,
    section('Needs attention', list(data.stopped).map((scout) => `Research stopped: ${scout.title}${scout.message || scout.error ? ` (${scout.message || scout.error})` : ''}`)),
    section(`${data.board.editorialFlow ? 'Needs editor review' : 'Needs your OK'} (${data.waiting.length})`, data.waiting.slice(0, 8).map((card) => `${card.name}${slack('trend', card.themeId, 'Review')}`)),
    section('What changed since the last research run', changeRows),
    section('Ready for channels', data.ready.map((row) => `${row.card.name}${row.report ? slack('report', row.report.id, 'Read') : ''}${row.using.length ? ` · Using: ${row.using.map((channel) => channel.short).join(', ')}` : ''}${row.quiet.length ? ` · No answer: ${row.quiet.length > 3 ? plural(row.quiet.length, 'channel') : row.quiet.map((channel) => channel.short).join(', ')}` : ''}${row.by?.note ? ` · Note: “${row.by.note}”` : ''}`)),
    section('Shipped', data.shipped.map((row) => `${row.channel} ${row.verb || 'used'} ${quote(row.title)}${row.link ? ` ${row.link}` : ''}`)),
    section('Working now', data.live.slice(0, 5).map((run) => `${run.kit ? 'Channel assets' : run.runKind === 'research' ? (run.origin === 'quick-scan' ? 'Quick scan' : 'Research run') : 'Writing'}: ${run.kit?.sourceTitle || run.title || 'Untitled'}`)),
  ].filter(Boolean);
  const studio = origin ? `Open the studio: ${origin}` : '';
  return parts.length > 1 ? [...parts, studio].filter(Boolean).join('\n\n') : [`${title}\n\nQuiet week so far. New trends show up here after the next research run.`, studio].filter(Boolean).join('\n\n');
}

export function WeeklyBriefing({ state = {}, viewer: viewerIn, api = {}, layout = 'simple', busy = false, board = null, now = null, onInboxRead, onOpenTarget, onDecide, onDecideWithNote, onAsk, onOpenTracker, onStartResearch, linkOrigin = '', postsApi = null, onWriteReports, onRetryRun, onMakeAssets, onCreate, web: webIn, onNotice, onOpenProgramPage, onOpenResearchData, onOpenActivity, voiceSummary, onOpenBriefing, onBackToHome, marketBriefing, onOpenVoice }) {
  const contextViewer = useViewer(); const viewer = viewerIn || contextViewer;
  const can = (method) => canCall(viewer, method); const canRun = (method) => canRunCall(viewer, method);
  const data = useMemo(() => briefingData({ state, viewer, now: now || new Date(), board }), [state.contentStudio, viewer, board, now]); // eslint-disable-line react-hooks/exhaustive-deps
  const { workspace, week, channels, waiting, ready, forYou, shipped, live, stopped, latestRun, researching, lastResearch, programs } = data;
  const reviewTitle = data.board.editorialFlow ? 'Needs editor review' : 'Needs your OK';
  const askAdmin = adminNames(state, 'an admin');
  const needsSetup = state.keys && !state.keys.APIFY_API_TOKEN;
  const open = (target) => onOpenTarget?.(target);
  // One rule for every Find new trends: the program picked here, else the one this person chose last, else the newest.
  const [programId, setProgramIdState] = useState('');
  const setProgramId = (id) => { setProgramIdState(id); rememberProgram(viewer, id); };
  const program = defaultProgram(programs, { id: programId, lastId: lastProgramId(viewer) });
  const [copied, setCopied] = useState('');
  const [draft, setDraft] = useState('');
  const [problem, setProblem] = useState('');

  // What changed across research runs: read again when one of this workspace's research runs moves on.
  const historyOn = typeof api.readTrendHistory === 'function' && can('readTrendHistory');
  const [history, setHistory] = useState(undefined); const [historyError, setHistoryError] = useState('');
  const runsKey = list(state.contentStudio?.researchRuns).filter((run) => !workspace || run.workspaceId === workspace.id).map((run) => `${run.id}:${run.status || ''}:${run.stage || ''}:${list(run.reportRunIds).length}`).join('|');
  useEffect(() => {
    if (!historyOn) { setHistory(null); return undefined; }
    let cancelled = false;
    Promise.resolve().then(() => api.readTrendHistory({})).then((result) => { if (!cancelled) { setHistory(result || null); setHistoryError(''); } }, (failure) => { if (!cancelled) { setHistory(null); setHistoryError(failure?.message || 'Trend history couldn’t be read. It comes back after the next refresh.'); } });
    return () => { cancelled = true; };
  }, [historyOn, runsKey, workspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const changes = history?.changes || null;
  const trendOf = useMemo(() => { const byTheme = new Map(); for (const trend of list(history?.trends)) for (const id of list(trend.themeIds)) if (!byTheme.has(id)) byTheme.set(id, trend); return (card) => byTheme.get(card.themeId) || null; }, [history]);

  const canDecide = can('decideResearchTheme');
  // Next up: what this person should do now that the cards below don't already show (Needs your OK has its own card).
  const steps = useMemo(() => nextSteps({ state, viewer, can, board: data.board, now: (now || new Date()).getTime(), askAdmin, origin: linkOrigin, exclude: canDecide && !voiceSummary ? ['decide'] : [] }), [state.contentStudio, state.keys, viewer, data.board, now, linkOrigin, canDecide, Boolean(voiceSummary)]); // eslint-disable-line react-hooks/exhaustive-deps
  const handlers = { 'write-reports': onWriteReports, retry: onRetryRun, 'make-assets': onMakeAssets, create: onCreate, open: onOpenTarget, copy: true };
  // A stopped run stays visible even where Try again isn't wired: it opens the run instead.
  const shownSteps = steps.map((step) => (step.action?.kind === 'retry' && !onRetryRun ? { ...step, action: { kind: 'open', target: { kind: 'run', id: step.action.runId, page: 'research' }, label: 'See why' } } : step)).filter((step) => handlers[step.action?.kind]).slice(0, 3);
  async function runStep(step) {
    const act = step.action || {};
    if (act.kind === 'open') open(act.target);
    else if (act.kind === 'write-reports') Promise.resolve(onWriteReports?.()).catch((failure) => setProblem(failure?.message || 'The reports couldn’t be started. Try again.'));
    else if (act.kind === 'retry') onRetryRun?.(act.runId);
    else if (act.kind === 'make-assets') onMakeAssets?.({ kind: 'report', assetId: act.assetId });
    else if (act.kind === 'create') onCreate?.(act.create);
    else if (act.kind === 'copy') { const done = await copyText(act.text); setCopied(done ? act.done || 'Copied.' : 'That couldn’t be copied. Try again.'); setTimeout(() => setCopied(''), 2400); }
  }
  // Get the studio ready (admins): until every required step is done, or the person hides it. People and channel owners
  // come from getTeam on the browser studio, read only while the card shows.
  const admin = can('saveSettings');
  const web = webIn ?? (Boolean(viewer.web) || viewer.via === 'web');
  const [team, setTeam] = useState(null);
  const setupKey = `setup.hidden.${state.contentStudio?.activeWorkspaceId || ''}`; // each workspace keeps its own list
  const [setupHidden, setSetupHidden] = useState(() => readChoice(viewer, setupKey, '') === '1');
  useEffect(() => { setSetupHidden(readChoice(viewer, setupKey, '') === '1'); }, [setupKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const setup = useMemo(() => setupChecklist({ state, web, team, channels }), [state, web, team, channels]);
  const showSetup = admin && !setupHidden && !setup.complete;
  useEffect(() => {
    if (!showSetup || !web || team || typeof api.getTeam !== 'function' || !can('getTeam')) return undefined;
    let live = true;
    Promise.resolve().then(() => api.getTeam()).then((result) => { if (live) setTeam(result || null); }, () => {});
    return () => { live = false; };
  }, [showSetup, web]); // eslint-disable-line react-hooks/exhaustive-deps
  // Once setup is under way the checklist is one line (what's done and what's next); Show all opens the whole list.
  const [setupOpen, setSetupOpen] = useState(false);
  const setupNext = setup.items.find((item) => !item.done && !item.optional) || setup.items.find((item) => !item.done) || null;
  const setupLine = showSetup && setup.done >= 2 && !setupOpen;
  const hideSetup = () => { setSetupHidden(true); saveChoice(viewer, setupKey, '1'); };
  // While the setup list shows, it is the one place that asks to connect Apify.
  const nextShown = showSetup ? shownSteps.filter((step) => step.id !== 'setup:apify') : shownSteps;
  const decide = (card, decision) => {
    setProblem('');
    if (onDecide) { onDecide(card, decision); return; }
    if (!canRun('decideResearchTheme') || !api.decideResearchTheme) return;
    Promise.resolve(api.decideResearchTheme({ runId: card.runId, themeId: card.themeId, decision })).catch((failure) => setProblem(failure?.message || 'That choice could not be saved. Try again.'));
  };
  const decideWithNote = onDecideWithNote || (api.decideResearchTheme && canRun('decideResearchTheme') ? (card, choice) => api.decideResearchTheme({ runId: card.runId, themeId: card.themeId, decision: 'approved', note: choice.note, channels: choice.channels }) : undefined);
  const startResearch = can('startResearchRun') && onStartResearch && !needsSetup ? () => onStartResearch(program) : undefined;
  const quiet = !waiting.length && !ready.length && !shipped.length && !live.length && !forYou.length && !stopped.length && !shownSteps.length && !(changes?.comparable && (changes.counts?.new || changes.counts?.rising || changes.counts?.fading));
  // Links go in when there is an address to build them on; without one, the copy says where to add it (once a session).
  async function copyBriefing() { const done = await copyText(briefingMarkdown(data, { changes, origin: linkOrigin })); setCopied(done ? `Copied. Paste it into Slack.${linkOrigin ? '' : admin ? ' Add a Studio web address in Settings to include links.' : ''}` : 'The briefing couldn’t be copied. Try again.'); setTimeout(() => setCopied(''), linkOrigin ? 2400 : 4800); }
  function submit(event) { event.preventDefault(); const text = draft.trim(); if (!text || !onAsk || viewer.preview) return; onAsk(text, ''); setDraft(''); }
  // A trend opens on its newest appearance (this run's card), not the first theme id it was seen under.
  const openTrend = (entry) => (entry?.reportAssetId ? open({ kind: 'report', id: entry.reportAssetId, page: 'reports' }) : open({ kind: 'trend', id: entry?.latestThemeId || list(entry?.themeIds).at(-1) || entry?.trendId || '', ...(entry?.latestRunId ? { runId: entry.latestRunId } : {}), page: 'trends' }));
  const linkButton = (link) => (api.openSourceUrl ? <button type="button" className="wb-link-chip" title={link} onClick={() => api.openSourceUrl(link)}><ExternalLink size={13} aria-hidden="true" /><span>{linkText(link)}</span></button> : <a className="wb-link-chip" href={link} target="_blank" rel="noreferrer" title={link}><ExternalLink size={13} aria-hidden="true" /><span>{linkText(link)}</span></a>);
  const subtitle = [`Week of ${week.label}${week.lastWeek ? ' (last week)' : ''}`, latestRun ? `since ${weekday(latestRun.createdAt)}’s research run` : ''].filter(Boolean).join(' · ');
  const openReady = (row) => (row.report ? open({ kind: 'report', id: row.report.id, page: 'reports' }) : open({ kind: 'trend', id: row.card.themeId, page: 'trends' }));
  const latestReady = data.allReady[0] && Number.isFinite(time(data.allReady[0].readyAt)) ? dayLabel(new Date(time(data.allReady[0].readyAt))) : '';
  const page = (id) => ({ kind: 'page', id, page: id });
  // At a glance: the week in four numbers, each opening the page that holds them. The cards below show only what has
  // something in it, so a zero lives here as one quiet tile instead of an empty card.
  const tiles = [
    canDecide && { id: 'needs', label: reviewTitle, value: number(waiting.length), hint: waiting.length ? (data.board.editorialFlow
      ? 'Trends flagged for review' : `${waiting.length === 1 ? 'Trend' : 'Trends'} waiting for a yes`) : 'All caught up', icon: TrendingUp, tone: 'purple', hot: waiting.length > 0, target: { ...page('trends'), ...(data.board.editorialFlow ? { section: 'review' } : {}) } },
    { id: 'ready', label: 'Ready for channels', value: number(ready.length), hint: ready.length ? 'Briefs ready this week' : latestReady ? `None new · latest ${latestReady}` : 'No briefs yet', icon: FileText, tone: 'mint', target: page('trends') },
    { id: 'shipped', label: 'Shipped', value: number(shipped.length), hint: shipped.length ? 'Used by channels this week' : 'Nothing yet this week', icon: Rocket, tone: 'mint', target: page('assets') },
    { id: 'research', label: 'Research', value: researching ? 'Running' : lastResearch ? (Number.isFinite(time(lastResearch.createdAt)) ? dayLabel(new Date(time(lastResearch.createdAt))) : 'Earlier') : 'None yet', hint: researching ? (researching.message || (researching.stage ? `${readable(researching.stage)}…` : 'Working…')) : lastResearch ? `Last run · ${readable(lastResearch.status)}` : 'No research runs yet', icon: Radar, tone: 'ink', target: can('saveResearchProgram') ? page('programs') : page('trends') },
  ].filter(Boolean);

  const nextSection = nextShown.length > 0 && <section className="wb-next" aria-labelledby="wb-next-title" data-spot="home.next">
      <h2 id="wb-next-title" className="wb-next-title">Next up</h2>
      <ul className={`wb-next-list${nextShown.length === 1 ? ' is-single' : ''}`}>{nextShown.map((step) => <li key={step.id} className={`wb-next-card tone-${step.tone}`}>
        <span className="wb-next-icon" aria-hidden="true">{step.tone === 'attention' ? <TriangleAlert size={16} /> : <ArrowRight size={16} />}</span>
        <span className="wb-next-copy"><strong>{step.title}</strong>{step.detail && <small>{step.detail}</small>}</span>
        <button type="button" className={step.tone === 'attention' ? 'wb-quiet' : 'wb-primary'} {...(['write-reports', 'retry', 'make-assets'].includes(step.action.kind) ? writeProps(viewer, busy) : {})} onClick={() => runStep(step)}>{step.action.label}</button>
      </li>)}</ul>
    </section>;
  if (voiceSummary || marketBriefing) return <div className="wb-page simple-page" data-layout={layout}>
    <header className="wb-head"><div><h1>Home</h1><p>{workspace?.name || 'Your studio'}</p></div></header>
    <MarketAttention briefing={marketBriefing} lead onOpen={onOpenTarget} />
    <ConversationOpportunities briefing={marketBriefing} compact onOpen={onOpenTarget} onOpenVoice={onOpenVoice} />
    {!marketBriefing && voiceSummary}
    <section className="wb-card voice-roll-card" aria-labelledby="home-briefing-preview">
      <header className="voice-roll-header"><div><h2 id="home-briefing-preview">Your briefing</h2><p>{subtitle}</p></div><button type="button" className="simple-quiet" onClick={onOpenBriefing}>View full briefing <ArrowRight size={16} aria-hidden="true" /></button></header>
      {problem && <p className="wb-problem" role="alert">{problem}</p>}
      {nextSection || <p className="wb-muted">You’re caught up on the next steps.</p>}
      {onOpenTarget && <InboxRecent state={state} viewer={viewer} api={api} limit={3} onOpenTarget={onOpenTarget} onOpenInbox={() => open({ kind: 'page', page: 'inbox' })} onMarkRead={onInboxRead} />}
    </section>
  </div>;

  return <div className={`wb-page ${layout === 'simple' ? 'simple-page' : ''}`} data-layout={layout}>
    <header className="wb-head">
      <div>{onBackToHome && <button type="button" className="simple-back" onClick={onBackToHome}>Back to Home</button>}<h1 id={layout === 'classic' ? 'content-studio-title' : undefined}>This week in {workspace?.name || 'your studio'}</h1><p>{subtitle}</p></div>
      <div className="wb-head-actions">
        <button type="button" className="wb-quiet" onClick={copyBriefing}>{copied && copied.startsWith('Copied') ? <Check size={15} aria-hidden="true" /> : <ClipboardCopy size={15} aria-hidden="true" />}Copy briefing for Slack</button>
        {can('startResearchRun') && onStartResearch && <span className="wb-research" data-spot="home.research">
          {programs.length > 1 && <select aria-label="Research program" title="Research program to run" value={program?.id || ''} onChange={(event) => setProgramId(event.target.value)}>{programs.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select>}
          <button type="button" data-spot="home.start-research" className="wb-primary" aria-describedby={needsSetup ? 'wb-research-why' : undefined} {...writeProps(viewer, busy || needsSetup)} onClick={() => onStartResearch(program)}><Radar size={15} aria-hidden="true" />{program || !can('saveResearchProgram') ? 'Find new trends' : 'Set up research'}</button>
          {needsSetup && !showSetup && <small className="wb-research-why" id="wb-research-why">{can('saveSettings') ? <button type="button" onClick={() => open({ kind: 'page', id: 'settings', page: 'settings', section: 'sources' })}>Connect Apify to run research</button> : `Research is off until ${askAdmin} connects Apify`}</small>}
        </span>}
      </div>
    </header>
    <p className="wb-live-note" role="status" aria-live="polite">{copied}</p>
    {problem && <p className="wb-problem" role="alert">{problem}</p>}

    {needsSetup && (can('saveSettings')
      ? !showSetup && <button type="button" className="wb-setup" onClick={() => open({ kind: 'page', id: 'settings', page: 'settings', section: 'sources' })}><span className="wb-setup-dot" aria-hidden="true" /><span><strong>Finish setup to start collecting</strong><small>Connect your Apify account in Settings. It takes about a minute.</small></span><ArrowRight size={16} aria-hidden="true" /></button>
      : <div className="wb-setup is-note" role="note"><span className="wb-setup-dot" aria-hidden="true" /><span><strong>Setup isn’t finished</strong><small>Ask {askAdmin} to connect Apify. Then research can start collecting.</small></span></div>)}

    {onAsk && <form className="wb-ask" data-spot="home.ask" onSubmit={submit}>
      <Sparkles size={18} aria-hidden="true" />
      <input aria-label="Ask AI" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Ask about this week, or tell me what to do…" />
      <button type="submit" aria-label="Ask" {...writeProps(viewer, !draft.trim())}><ArrowUp size={17} aria-hidden="true" /></button>
    </form>}

    {setupLine && <div className="wb-setup-line" data-spot="home.setup"><ListChecks size={15} aria-hidden="true" /><span><strong>Setup: {number(setup.done)} of {number(setup.total)} done</strong>{setupNext && <> · Next: {setupNext.label}</>}</span>
      {setupNext && (setupNext.action.kind === 'create' ? Boolean(onCreate) : Boolean(onOpenTarget)) && <button type="button" className="wb-link" onClick={() => (setupNext.action.kind === 'create' ? onCreate(setupNext.action.create) : open(setupNext.action.target))}>{setupNext.action.label}</button>}
      <button type="button" className="wb-link" aria-expanded="false" onClick={() => setSetupOpen(true)}>Show all</button></div>}
    {showSetup && !setupLine && <section className="wb-card wb-setup-card" aria-labelledby="wb-setup-title" data-spot="home.setup">
      <header className="wb-card-head"><span className="wb-icon tone-purple" aria-hidden="true"><ListChecks size={17} /></span><h2 id="wb-setup-title"><span className="wb-title-text">Get the studio ready</span> <span className="wb-count">{number(setup.done)} of {number(setup.total)}</span></h2><span className="wb-setup-head-actions">{setup.done >= 2 && <button type="button" className="wb-link" onClick={() => setSetupOpen(false)}>Show less</button>}<button type="button" className="wb-link" onClick={hideSetup}>Hide</button></span></header>
      <span className="wb-progress" role="progressbar" aria-label="Setup done" aria-valuemin={0} aria-valuemax={setup.total} aria-valuenow={setup.done}><span style={{ width: `${Math.round((setup.done / Math.max(1, setup.total)) * 100)}%` }} /></span>
      <ul className="wb-setup-list">{setup.items.map((item) => { const doable = item.action.kind === 'create' ? Boolean(onCreate) : Boolean(onOpenTarget); return <li key={item.id} className={item.done ? 'is-done' : ''}>
        <span className="wb-setup-mark" aria-hidden="true">{item.done ? <Check size={13} /> : null}</span>
        <span className="wb-setup-copy"><strong>{item.label}{item.optional && !item.done ? <em> (optional)</em> : null}</strong><small>{item.done ? 'Done.' : item.detail}</small><span className="sr-only">{item.done ? ', done' : ', to do'}</span></span>
        {!item.done && doable && <button type="button" className="wb-quiet" onClick={() => (item.action.kind === 'create' ? onCreate(item.action.create) : open(item.action.target))}>{item.action.label}</button>}
      </li>; })}</ul>
    </section>}

    {nextSection}

    {quiet && <section className="wb-quiet-week" aria-labelledby="wb-quiet-title">
      <CircleCheck size={26} aria-hidden="true" />
      <div><h2 id="wb-quiet-title">Quiet week so far.</h2><p>New trends show up here after the next research run. {can('decideResearchTheme') ? 'Say yes to the ones worth a report, then press Write reports: the trends report and editorial toolkit land in Reports.' : 'Editors approve them, and their reports land in Reports.'}</p></div>
      {startResearch && <button type="button" className="wb-primary" {...writeProps(viewer, busy)} onClick={startResearch}><Radar size={15} aria-hidden="true" />Start research</button>}
    </section>}

    {/* Two columns: the trends and briefs on the left, research and what went out on the right. Each column stacks, so
        cards of different heights never leave gaps; a card with nothing in it isn't shown (At a glance has its zero). */}
    <div className="wb-layout">
      <div className="wb-col wb-col-main">
        {canDecide && waiting.length > 0 && <section className="wb-card wb-needs" aria-labelledby="wb-needs-title" data-spot="home.trends">
          <header className="wb-card-head"><span className="wb-icon tone-purple" aria-hidden="true"><TrendingUp size={17} /></span><h2 id="wb-needs-title"><span className="wb-title-text">{reviewTitle}</span> <span className="wb-count">{number(waiting.length)}</span></h2>{waiting.length > 3 && <button type="button" className="wb-link" onClick={() => open({ kind: 'page', id: 'trends', page: 'trends', ...(data.board.editorialFlow ? { section: 'review' } : {}) })}>See all<ArrowRight size={14} aria-hidden="true" /></button>}</header>
          <ul className="wb-list">{waiting.slice(0, 3).map((card) => <li key={card.key} className="wb-trend">
            <div className="wb-trend-copy"><button type="button" className="wb-title-link" onClick={() => open({ kind: 'trend', id: card.themeId, page: 'trends' })}>{card.name}</button><WhyItMatters card={card} trend={trendOf(card)} api={postsApi} onAsk={onAsk && can('askHelp') ? (text) => onAsk(text, '') : undefined} /></div>
            <div className="wb-trend-actions"><TrendYesButton card={card} channels={channels} className="wb-yes" size={14} disabled={busy} onDecide={decide} onDecideWithNote={decideWithNote} /><button type="button" className="wb-skip" aria-label={`Skip ${card.name}`} {...writeProps(viewer, busy)} onClick={() => decide(card, 'passed')}>Skip</button></div>
          </li>)}</ul>
        </section>}

        <section className={`wb-card wb-ready${ready.length || data.allReady.length ? '' : ' is-empty'}`} aria-labelledby="wb-ready-title" data-spot="home.latest">
          {/* No new briefs this week: the latest earlier ones, so the card is still a way into the work. */}
          <header className="wb-card-head"><span className="wb-icon tone-mint" aria-hidden="true"><FileText size={17} /></span><h2 id="wb-ready-title"><span className="wb-title-text">{ready.length || !data.allReady.length ? 'Ready for channels' : 'Latest briefs'}</span>{ready.length > 0 && <span className="wb-count">{number(ready.length)}</span>}</h2><button type="button" className="wb-link" data-spot="home.reports" onClick={() => open({ kind: 'page', id: 'trends', page: 'trends' })}>All on Trends<ArrowRight size={14} aria-hidden="true" /></button></header>
          {ready.length ? <ul className="wb-list">{ready.map((row) => <li key={row.card.themeId} className="wb-ready-row">
            <button type="button" className="wb-title-link" onClick={() => openReady(row)}>{row.card.name}</button>
            <DecidedBy by={row.by} decision="approved" channelName={(id) => channelLabel(channels, id)} />
            <ul className="wb-chips" aria-label={`Channel answers for ${row.card.name}`}>
              {row.channels.filter((channel) => channel.answer || (row.routed.length && channel.offered)).map((channel) => <li key={channel.id} className={`wb-chip ${channel.answer || 'none'}`} title={channel.name}>{channel.answer === 'using' ? <Check size={12} aria-hidden="true" /> : channel.answer === 'not-using' ? <X size={12} aria-hidden="true" /> : null}{channel.short}<span className="sr-only">: {channel.answer === 'using' ? 'using' : channel.answer === 'not-using' ? 'not for us' : 'no answer'}</span></li>)}
              {!row.routed.length && row.quiet.length > 0 && <li className="wb-chip none">{row.using.length || row.channels.some((channel) => channel.answer) ? `No answer from ${plural(row.quiet.length, 'channel')}` : `No answer yet from ${plural(row.quiet.length, 'channel')}`}</li>}
            </ul>
          </li>)}</ul>
            : data.allReady.length ? <ul className="wb-list wb-earlier">{data.allReady.slice(0, 3).map((row) => <li key={row.card.themeId} className="wb-earlier-row">
              <button type="button" className="wb-title-link" onClick={() => openReady(row)}>{row.card.name}</button>
              <small className="wb-muted">Trends report + editorial toolkit{Number.isFinite(time(row.readyAt)) ? ` · ${dayLabel(new Date(time(row.readyAt)))}` : ''}</small>
            </li>)}</ul>
            : <p className="wb-empty">No reports yet. Say yes to a trend on Trends, then press Write reports. Its trends report and editorial toolkit land here.</p>}
        </section>

        {forYou.length > 0 && <section className="wb-card wb-for-you" aria-labelledby="wb-for-you-title">
          <header className="wb-card-head"><span className="wb-icon tone-ink" aria-hidden="true"><Megaphone size={17} /></span><h2 id="wb-for-you-title"><span className="wb-title-text">Ready for your channels</span></h2></header>
          <ul className="wb-list">{forYou.map((row) => <li key={row.card.themeId} className="wb-ready-row">
            <button type="button" className="wb-title-link" onClick={() => openReady(row)}>{row.card.name}</button>
            <ul className="wb-chips" aria-label={`Your channels for ${row.card.name}`}>{row.focus.map((channel) => <li key={channel.id} className={`wb-chip ${channel.answer || 'none'}`}>{channel.answer === 'using' ? <Check size={12} aria-hidden="true" /> : null}{channel.name}<span className="sr-only">: {channel.answer === 'using' ? 'using' : channel.answer === 'not-using' ? 'not for us' : 'no answer'}</span></li>)}</ul>
          </li>)}</ul>
        </section>}

        {onOpenTarget && <InboxRecent state={state} viewer={viewer} api={api} onOpenTarget={onOpenTarget} onOpenInbox={() => open({ kind: 'page', page: 'inbox' })} onMarkRead={onInboxRead} />}
        {historyOn && <div className="wb-changes" data-spot="home.changes"><WhatChanged changes={history === undefined ? undefined : changes} error={historyError} onOpenTrend={openTrend} onOpenTracker={onOpenTracker} onStartResearch={startResearch} limit={3} /></div>}
      </div>

      <div className="wb-col wb-col-side">
        {(live.length > 0 || onOpenActivity) && <section className="wb-card wb-working" aria-labelledby="wb-working-title" data-spot="home.working">
          <header className="wb-card-head"><span className="wb-icon tone-ink" aria-hidden="true">{live.length ? <LoaderCircle className="spin" size={17} /> : <History size={17} />}</span><h2 id="wb-working-title"><span className="wb-title-text">Working now</span> {live.length > 0 && <span className="wb-count">{number(live.length)}</span>}</h2>{onOpenActivity && <button type="button" className="studio-link" data-spot="home.run-history" onClick={onOpenActivity}>Run history</button>}</header>{!live.length && <p className="wb-empty">No jobs running.</p>}
          <ul className="wb-list">{live.slice(0, 5).map((run) => { const progress = run.progress?.total > 0 ? Math.min(100, Math.round(((run.progress.completed ?? run.progress.done ?? 0) / run.progress.total) * 100)) : null; return <li key={run.id} className="wb-run">
            <button type="button" className="wb-title-link" onClick={() => open(run.kit ? { kind: 'folder', id: run.kit.sourceKey || '', page: 'assets' } : { kind: 'run', id: run.id, page: run.runKind === 'research' ? 'research' : 'create' })}>{run.kit ? `Channel assets · ${run.kit.sourceTitle || run.title}` : run.title || 'Research run'}</button>
            <small className="wb-muted">{run.status === 'queued' ? 'Starting soon' : run.message || (run.stage ? `${readable(run.stage)}…` : 'Working…')}</small>
            {progress !== null && <span className="wb-progress" role="progressbar" aria-label={`${run.title || 'Run'} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}><span style={{ width: `${Math.max(4, progress)}%` }} /></span>}
          </li>; })}</ul>
        </section>}

        {onOpenResearchData && <section className="wb-card"><header className="wb-card-head"><span className="wb-icon tone-ink" aria-hidden="true"><ListChecks size={17} /></span><h2 className="wb-title-text">Evidence library</h2><button type="button" className="studio-link" data-spot="home.research-data" onClick={onOpenResearchData}>Open evidence library <ArrowRight size={14} /></button></header><p className="wb-muted">Browse program evidence and standalone collections.</p></section>}

        {/* Research programs (admins who manage them): schedule, runs, sources and budgets, with Run now and a quick editor. */}
        {can('saveResearchProgram') && typeof api.saveResearchProgram === 'function' && <ProgramsPanel onAddProgram={onCreate ? () => onCreate('program') : undefined} state={state} viewer={viewer} api={api} busy={busy} needsSetup={Boolean(needsSetup)} onStartResearch={onStartResearch} onOpenTarget={onOpenTarget} onNotice={onNotice || ((message) => { setCopied(message); setTimeout(() => setCopied(''), 4800); })} onOpenProgramPage={onOpenProgramPage} />}
        {/* Automations (readWorkflows): workflows with status, next run, what waits, Pause / Resume and Manage. */}
        <AutomationsCard state={state} api={api} viewer={viewer} can={can} onOpenTarget={onOpenTarget} onNotice={onNotice} desktop={!web} />

        {shipped.length > 0 && <section className="wb-card wb-shipped" aria-labelledby="wb-shipped-title">
          <header className="wb-card-head"><span className="wb-icon tone-mint" aria-hidden="true"><Rocket size={17} /></span><h2 id="wb-shipped-title"><span className="wb-title-text">Shipped</span> <span className="wb-count">{number(shipped.length)}</span></h2></header>
          <ul className="wb-list">{shipped.slice(0, 8).map((row) => <li key={row.key} className="wb-shipped-row"><span><strong>{row.channel}</strong> {row.verb || 'used'} {quote(row.title)}</span>{row.link ? linkButton(row.link) : <small className="wb-muted">No link yet</small>}</li>)}</ul>
        </section>}
      </div>
    </div>

    {/* The week in numbers, after the work it counts. */}
    {!quiet && <section className="wb-glance" aria-label="This week at a glance" data-spot="home.glance">
      <ul className="wb-glance-list">{tiles.map((tile) => { const Icon = tile.icon; return <li key={tile.id}>
        <button type="button" className={`wb-tile${tile.hot ? ' is-hot' : ''}`} data-tile={tile.id} onClick={() => open(tile.target)}>
          <span className="wb-tile-label">{tile.label}</span>
          <span className={`wb-tile-icon tone-${tile.tone}`} aria-hidden="true"><Icon size={15} /></span>
          <strong className="wb-tile-value">{tile.value}</strong>
          <small className="wb-tile-hint">{tile.hint}</small>
        </button>
      </li>; })}</ul>
    </section>}
  </div>;
}

// Used by tests and the Slack copy: "Approved by Riley · Oct 14" for a briefing row.
export const readyLine = (row) => decidedLine(row?.by, 'approved');

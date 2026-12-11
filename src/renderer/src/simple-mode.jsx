import React, { useEffect, useMemo, useRef, useState } from 'react';
import { OpportunityScore, TrendOpportunities, useTrendOpportunities } from './trend-opportunities.jsx';
import { createPortal } from 'react-dom';
import { Archive, ArchiveRestore, ArrowRight, Check, CircleCheck, LayoutList, LoaderCircle, Radar, RotateCcw, Sparkles, SquareKanban, TrendingUp, TriangleAlert, Undo2, X } from 'lucide-react';
import { HelpAssistant, attentionStarters } from './help-assistant.jsx';
import { SimpleAssets } from './simple-assets.jsx';
import { kitSourcesFrom } from './kit-creator.jsx';
import { SimpleReports } from './simple-reports.jsx';
import { Spotlight, spotFor } from './spotlight.jsx';
import { DecidedBy, MOMENTUM_COPY, MomentumBadge, WhyItMatters, decisionOf } from './trend-pulse.jsx';
import { TrendYesButton, channelLabel, fitsFor, routingChannels } from './trend-decision-sheet.jsx';
import { WeeklyBriefing } from './weekly-briefing.jsx';
import { ChannelPrograms, ProgramsPage } from './programs-page.jsx';
import { TrendPage, editorialStatus, tabOfDoc } from './trend-page.jsx';
import { ProgramPage, programTab } from './program-page.jsx';
import { ProgramRunReceipt } from './program-run-receipt.jsx';
import { rememberThumb, thumbSnapshot } from './thumb-cache.js';
import { cardForTheme, stageOf } from './trend-stage.js';
import { MondayChip, MondayStatusLine } from './monday-ui.jsx';
import { LINK_COPIED, linkFor, shareOrigin } from './deep-links.js';
import { copyText, useToast } from './role-screens.jsx';
import { useAnnouncingApi } from './help-images.js';
import { defaultProgram, lastProgramId, readChoice, readJsonChoice, rememberProgram, saveChoice, saveJsonChoice } from './choices.js';
import { ShowMore, TrendKanban, TrendsToolbar, useTrendMove } from './trend-kanban.jsx';
import { EditorialTrends, RecommendedTrends } from './editorial-trends.jsx';
import { ConversationOpportunities, MarketAttention } from './market-briefing.jsx';
import { PAGE, activeCount, cleanFilters, filterBoard, filterChoices } from './trend-filters.js';
import { canWriteReports, useStudioActions } from './studio-actions.js';
import { adminNames, useCan, useViewer, writeProps } from './viewer.js';
import { number, withViewTransition } from './ui.jsx';
import { requestNoteFocus } from './report-editor/events.js';
import { buildLibraryTree } from '../../shared/library-tree.js';
import './simple-mode.css';

// Simple mode: the whole studio as a few plain pages, listed in the left sidebar (App renders it, owns which tab is open
// and the ⌘1–9 shortcuts). Home is the weekly briefing (what needs you and what changed), Research programs (admins) is
// every program with Run now and Edit, Trends asks yes or no and reads (and edits) each trend's reports, Assets holds
// every other report, channel assets and pictures, Inbox and Calendar follow the team's work, and Ask AI answers
// anything, does the work after you confirm, and can take you to any control and spotlight it.
// The Studio pages (Prompts, Analytics, People & access, Brand knowledge, Settings) and Inbox and Calendar render through `renderPage`.
// Everything else is in the Advanced layout.
// The Simple pages in sidebar order (nav-model.js SIMPLE_PAGES, which also holds their labels and icons), then Ask AI:
// the tabs SimpleMode allows when it's drawn without App.
export const SIMPLE_TABS = Object.freeze(['home', 'programs', 'trends', 'assets', 'inbox', 'calendar', 'ask']);
const ASK_COPY = {
  subtitle: 'Answers, the work done for you, and “show me” tours of the app.',
  title: 'What can I help with?',
  placeholder: 'Ask anything, tell me what to do, or say “show me”…',
};
// Ask AI's starters and intro follow what this role can do (useCan, so a preview shows the previewed role's), and what
// is true right now: trends waiting, approved trends, a stopped run, pictures on. Four to six, the most useful first.
export function startersFor(can, { admin = false, imagesReady = false, waiting = 0, approved = 0, reports = 0, stopped = 0, latestTrend = '', editorial = false } = {}) {
  if (editorial) return [
    can('readTrendHistory') && 'Which trends are worth my attention?',
    can('readTrendHistory') && 'What changed since the last research run?',
    can('searchEvidence') && 'Find recent conversations we could join',
    can('planAssetKit') && reports > 0 && 'Help me turn a trend into channel assets',
    can('readStudioRun') && stopped > 0 && 'Why did my last run stop?',
    'What should I do next?',
  ].filter(Boolean).slice(0, 4);
  const trend = String(latestTrend || '').trim();
  const rows = [
    can('decideResearchTheme') && waiting > 0 && 'Which trends still need my OK?',
    canWriteReports(can) && approved > 0 && 'Write the reports for my approved trends',
    can('readStudioRun') && stopped > 0 && 'Why did my last run stop?',
    (can('readTrendHistory') || can('readStudioRun')) && 'What are the biggest trends right now?',
    can('readTrendHistory') && 'What changed since my last research run?',
    can('planAssetKit') && can('createAssetKit') && reports > 0 && 'Make every channel asset for my latest trend',
    can('startQuickScan') && trend && `Quick scan: what’s new on “${trend.length > 60 ? `${trend.slice(0, 59)}…` : trend}” in the last 6 hours?`,
    can('createHelpImage') && imagesReady && trend && 'Create a hero image for my latest trend',
    admin && !imagesReady && 'Show me where to turn on pictures',
    'What should I do next?',
  ].filter(Boolean);
  return [...new Set(rows)].slice(0, 6);
}
export function askIntro(can, { admin = false } = {}) {
  const sees = [(can('readTrendHistory') || can('readStudioRun')) && 'your trends and how they move across runs', can('readStudioAsset') && 'your reports and asset folders', admin && 'settings'].filter(Boolean);
  const reads = [can('readStudioAsset') && 'read any report', can('searchEvidence') && 'search the posts research collected'].filter(Boolean);
  const does = ['decideResearchTheme', 'approveResearchThemes', 'startResearchRun', 'createAssetKit', 'savePromptVersion'].some((method) => can(method));
  return [
    sees.length ? `I can see ${sees.length > 1 ? `${sees.slice(0, -1).join(', ')} and ${sees.at(-1)}` : sees[0]}${reads.length ? `, and I can ${reads.join(' and ')}` : ''}.` : 'I can answer questions about how the studio works.',
    `Ask a question${does ? ', tell me what to do (I’ll offer a button, so nothing happens until you click)' : ''}${can('startQuickScan') ? ', ask for a quick scan of the last few hours' : ''}, or say “show me” and I’ll take you to the right place and point at it.`,
    'Our conversations are saved for you, and you can see what I remember under Memory.',
  ].join(' ');
}
// Ask AI page links (main/help-assistant.js HELP_PAGES ids) that have a home in Simple mode; anything else opens in the
// Advanced layout. `reports` there is Dataset reports and `dashboard` the Collection overview, so neither maps to a tab.
// The Library and the Trend board are Assets and Trends now.
const SIMPLE_PAGE = { overview: 'home', programs: 'programs', library: 'assets', board: 'trends', settings: 'settings', assets: 'assets', inbox: 'inbox', calendar: 'calendar', prompts: 'prompts', analytics: 'analytics', people: 'people', knowledge: 'knowledge' };
// A trend's two documents open inside Trends; every other report (a quick scan's, a Create content draft) inside Assets.
const TREND_DOCS = new Set(['evidence-report', 'editorial-toolkit']);
// Pages App draws (renderPage) inside the Simple column.
const SHELL_PAGES = new Set(['analytics', 'people', 'prompts', 'channels', 'knowledge', 'inbox', 'calendar']);
const ACTIVE = new Set(['queued', 'running']);
const list = (value) => (Array.isArray(value) ? value : []);
const plural = (count, word) => `${number(count)} ${word}${count === 1 ? '' : 's'}`;
const readable = (value) => String(value || '').replaceAll('-', ' ').replace(/^./, (letter) => letter.toUpperCase());
const webLink = (value) => (/^https?:\/\/\S+$/i.test(String(value || '').trim()) ? String(value).trim() : '');
const nameKey = (value) => String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
// The trend history's record for a board card (readTrendHistory().trends): any theme id the trend has used first, then
// the same name, since a recurring trend can carry a new theme id in each run.
function trendIndex(history) {
  const byTheme = new Map(); const byName = new Map();
  for (const trend of list(history?.trends)) {
    for (const id of list(trend.themeIds)) if (!byTheme.has(id)) byTheme.set(id, trend);
    const key = nameKey(trend.name); if (key && !byName.has(key)) byName.set(key, trend);
  }
  return (card) => byTheme.get(card.themeId) || byName.get(nameKey(card.name)) || null;
}

// Controlled by App: `tab` and `onTab` (App asks about unsaved edits before switching, and keeps the tab across a
// trip to the Advanced layout). `tabs` are the tabs this role has, in nav order. Settings, the Studio pages, Inbox and
// Calendar render through `renderPage` when App opens them from the sidebar. `shellRequest` ({ key, kind: 'report' |
// 'ask' | 'assets', … }) is the shell asking for something once (the ⌘K palette, the New menu, a share link, or the
// Advanced layout handing over to Assets); `onOpenSheets(workbookId)` opens one Sheets workbook as an Advanced page (the
// Trend tracker). `onOpenTarget(target)` is App's router for the briefing's links ({ kind, id, page }, as the Inbox
// uses), `onOpenPrompt(promptId)` opens Prompts, and `linkOrigin` is the address share links are built on. `shellNav`
// carries the shell's own ways (App): copyLink(kind, id), openInvite(preset), viewAs(payload), openProgramDraft(draft),
// create(kind) (the New menu) and makeAssets(request) (the asset dialog over the current page), which Ask AI's nav, the
// report reader and Home's Next up use.
export function SimpleMode({ api: apiIn, state, meta, busy, loading, notice, error, onDismiss, action, background = [], creatingWorkspace = false, renderPage, renderSettings, onOpenClassic, onOpenSheets, onOpenTarget, onOpenPrompt, linkOrigin: linkOriginIn, tab: shownTab, onTab, tabs = SIMPLE_TABS, settingsAllowed = true, onNotice, onNavSpot, spotRoot, shellRequest = null, shellNav = {}, reopenKey = 0, onRouteDetail, setupPages = [], onOpenSetup, voiceHome, voiceDashboard, onAddToBriefing, marketBriefing }) {
  // Ask AI announces each picture it makes, so Assets lists it even when it was drawn behind another tab.
  const api = useAnnouncingApi(apiIn);
  const viewer = useViewer();
  const can = useCan(); // what this role has (in a preview, the previewed role's controls, shown disabled)
  const [ownTab, setOwnTab] = useState('home');
  const tab = shownTab ?? ownTab;
  const [seed, setSeed] = useState(null);
  const [reviewRequested, setReviewRequested] = useState(false);
  const [reportId, setReportId] = useState('');
  const [reportTab, setReportTab] = useState('trends'); // the page the open report is read on: 'trends' or 'assets'
  const [trendOpen, setTrendOpen] = useState(null); // the trend page open on Trends: { themeId, runId, tab }
  const [programOpen, setProgramOpen] = useState(null); // the program page open on Research programs: { id, tab }
  const [tour, setTour] = useState(null); // an Ask AI "Show me" in progress
  const [lastTab, setLastTab] = useState('home'); // where the person was before Ask AI, for its context
  const [assetFolder, setAssetFolder] = useState(''); // the Assets folder open, for Ask AI's context
  const [assetFolderKey, setAssetFolderKey] = useState(''); // and its id, for the page's address
  const [programId, setProgramIdState] = useState(''); // the research program Trends starts (Home's briefing keeps its own pick)
  const setProgramId = (id) => { setProgramIdState(id); rememberProgram(viewer, id); };
  const [history, setHistory] = useState(undefined); // readTrendHistory(): undefined while it loads, null when unavailable
  const web = meta?.runtime === 'web';
  const studio = state.contentStudio || {};
  const workspaces = list(studio.workspaces);
  const workspace = workspaces.find((item) => item.id === studio.activeWorkspaceId) || null;
  const semrush = workspace?.editionId === 'semrush';
  const askAdmin = adminNames(state, 'an admin');
  const mine = (row) => !workspace || !row.workspaceId || row.workspaceId === workspace.id;
  const needsSetup = !state.keys?.APIFY_API_TOKEN;
  const page = renderPage || ((id) => (id === 'settings' ? renderSettings?.() : null));

  const go = (next) => (onTab ? onTab(next) : withViewTransition(() => setOwnTab(next)));
  useEffect(() => { if (tab === 'trends') setReviewRequested(false); }, [tab]);
  const linkOrigin = linkOriginIn ?? shareOrigin({ web, settings: state.settings });
  const channels = useMemo(() => routingChannels(workspace?.editionId || 'general'), [workspace?.editionId]);

  useEffect(() => { if (tab !== 'ask') setLastTab(tab); }, [tab]);
  // Leaving the page a report is read on (other than for Ask AI, which keeps the report as its context) closes the reader,
  // so every way back (the sidebar, an Inbox or Next up page link) opens the page itself. Opening a report sets it again.
  useEffect(() => { if (tab !== reportTab && tab !== 'ask') setReportId(''); if (tab !== 'trends' && tab !== 'ask') setTrendOpen(null); if (tab !== 'programs' && tab !== 'ask') setProgramOpen(null); }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps
  // The sidebar pressed for the page already open (`reopenKey`, from App): back to the page itself, out of a report or a
  // folder, as pressing a page in any app does.
  useEffect(() => { if (!reopenKey) return; setReportId(''); setTrendOpen(null); setProgramOpen(null); if (tab === 'assets') setAssetRequest({ key: Date.now(), open: 'home' }); }, [reopenKey]); // eslint-disable-line react-hooks/exhaustive-deps
  function ask(text, context = '', extra = {}) { setSeed({ text, context, ...(Array.isArray(extra?.attachments) ? { attachments: extra.attachments } : {}), key: Date.now() }); go('ask'); }
  function draftAsk(text) { setSeed({ draft: text, key: Date.now() }); go('ask'); }
  // Images load once and stay cached for the session, so returning to Assets is instant.
  // Thumbnails are kept for the session outside this component (thumb-cache.js), so they survive a visit to a Workbench
  // page; arrivals within a moment of each other are added in one render instead of one each.
  const [imageCache, setImageCache] = useState(thumbSnapshot);
  const thumbBatch = useRef({ pending: {}, timer: null });
  const cacheThumb = (id, url) => {
    rememberThumb(id, url);
    const batch = thumbBatch.current; batch.pending[id] = url;
    if (batch.timer) return;
    batch.timer = setTimeout(() => { const pending = batch.pending; batch.pending = {}; batch.timer = null; setImageCache((current) => ({ ...current, ...pending })); }, 120);
  };
  useEffect(() => () => clearTimeout(thumbBatch.current.timer), []);
  const [assetRequest, setAssetRequest] = useState(null); // open the asset dialog, a folder, or Assets itself
  // Make channel assets ({ kind: 'report', assetId, channels? }) inside Assets: the dialog on that report, its `channels`
  // pre-ticked (else the person's own); without a source it opens on its source step. After Make, Assets opens the folder.
  function makeAssetsInAssets(request) { setReportId(''); const { channels, ...source } = request || {}; setAssetRequest({ key: Date.now(), open: 'creator', ...(source.kind ? { source } : {}), ...(list(channels).length ? { channels: list(channels).map(String) } : {}) }); go('assets'); }
  // From anywhere else (a report, Home, Ask AI) the dialog opens over the page you're on (App's KitCreatorHost), so
  // Cancel leaves you there; after Make, a note offers Open folder.
  // With a report open in the reader (on Assets too), the dialog opens over the report, so Cancel leaves you reading it.
  function makeAssets(request) { if (shellNav.makeAssets && (tab !== 'assets' || reportId)) shellNav.makeAssets(request); else makeAssetsInAssets(request); }
  // A folder in Assets by its kit sourceKey or Library node id (SimpleAssets resolves either); `runId` opens that set.
  function openFolderKey(folderKey, runId = '') { setReportId(''); setAssetRequest({ key: Date.now(), open: 'folder', folderKey, ...(runId ? { runId } : {}) }); go('assets'); }
  function openFolder(folder) { openFolderKey(folder.key); }
  // `home` is where to read it; without one, a trend's documents open on Trends and everything else on Assets.
  // A trend's page (trend-page.jsx), on Trends: its overview, or the tab asked for.
  function openTrend(card, trendTab = 'overview', kitRunId = '') { if (!card?.themeId) return; setReportId(''); withViewTransition(() => setTrendOpen({ themeId: card.themeId, runId: card.runId || '', tab: trendTab, kitRunId })); go('trends'); }
  function openReport(id, home = '') {
    const asset = list(studio.assets).find((row) => row.id === id);
    // A trend's report and toolkit are tabs of that trend's page.
    const owner = TREND_DOCS.has(asset?.deliverableId) && tabs.includes('trends') ? (board.historyCards || board.cards).find((card) => list(card.reportAssets).some((row) => row.id === id)) : null;
    if (owner) { openTrend(owner, tabOfDoc(asset)); return; }
    const where = home || (TREND_DOCS.has(asset?.deliverableId) && tabs.includes('trends') ? 'trends' : 'assets');
    setReportTab(where); setReportId(id); go(where);
  }
  function openPage(target) {
    const home = SIMPLE_PAGE[target];
    if (home === 'settings' && !settingsAllowed) { onNotice?.(`Settings are for admins. Ask ${askAdmin} if something needs changing.`); return; }
    if (home && (tabs.includes(home) || home === 'settings' || SHELL_PAGES.has(home))) go(home);
    else onOpenClassic?.(target);
  }
  const openSettings = settingsAllowed ? () => go('settings') : undefined;
  // Save to Drive before Drive is connected: Settings → Google Drive, through App's router (which opens that section).
  const openDriveSettings = settingsAllowed ? () => (onOpenTarget ? onOpenTarget({ kind: 'page', page: 'settings', section: 'google-drive' }) : go('settings')) : undefined;
  // The briefing's links ({ kind, id, page }): reports and Assets folders open here; everything else (a trend's card,
  // a run, a prompt, a page) goes through App's router, which the Inbox and share links use too.
  function openTarget(target = {}) {
    if (target.noteId) requestNoteFocus(target.id, target.noteId); // a note's Inbox row opens the report at that note
    if (target.kind === 'page' && target.page === 'trends' && target.section === 'review') { openTrendReview(); return; }
    if (target.kind === 'report' && target.id && reports.some((row) => row.id === target.id)) openReport(target.id);
    else if (target.kind === 'folder' && target.id) openFolderKey(target.id, target.runId || '');
    else if (onOpenTarget) onOpenTarget(target);
    else if (target.page && tabs.includes(target.page)) go(target.page);
  }
  // How Simple takes someone somewhere, for Ask AI's buttons and cards (studio-actions.js StudioNav). Sheets is an
  // Advanced page: it opens as a peek, with the Back to Simple bar.
  function openTrendReview() {
    setReportId('');
    setTrendOpen(null);
    setTrendProgramState('');
    setReviewRequested(true);
    go('trends');
  }
  const nav = { openReport, openTrendReview, openFolder: openFolderKey, makeAssets, openTab: (next) => go(next), openPage, openSheets: (workbookId) => (onOpenSheets ? onOpenSheets(workbookId) : onOpenClassic?.('sheets')), openPrompt: onOpenPrompt,
    openTarget, copyLink: shellNav.copyLink || ((kind, id) => { const link = linkFor(kind === 'folder' ? 'assets' : kind, id, { origin: linkOrigin }); if (link) copyText(link); return link; }),
    ...(shellNav.openInvite ? { openInvite: shellNav.openInvite } : {}), ...(shellNav.viewAs ? { viewAs: shellNav.viewAs } : {}), ...(shellNav.openProgramDraft ? { openProgramDraft: shellNav.openProgramDraft } : {}) };
  // Ask AI's buttons and the studio work behind them, shared with the Advanced drawer (studio-actions.js): every paid
  // step shows its estimate in the in-app confirmation before it runs.
  const { runAiAction, startResearch, decide, writeReports, waiting, approved, reports, kitRuns, kitFolders, findReport, findFolder, board, programs } = useStudioActions({ api, state, action, nav, settingsAllowed, tabs, web, onNotice });
  // One rule for every Find new trends: the program picked here, else the one this person chose last, else the newest.
  const program = defaultProgram(programs, { id: programId, lastId: lastProgramId(viewer) });
  // A start that went through is the person's choice too, so the next Find new trends (here or on Home) starts it again.
  const startAndRemember = async (chosen) => { const started = await startResearch(chosen); if (typeof started === 'string' && chosen?.id) rememberProgram(viewer, chosen.id); return started; };
  // A Yes or Skip from Home or Trends can be taken back for a few seconds (decision 'pending' undoes it while the run
  // still waits for review; the server refuses once reports have started, and decide() says so).
  const [undoToast, showUndo] = useToast(8000);
  const decideUndoable = (card, decision, extra) => {
    const sent = decide(card, decision, extra);
    if (decision !== 'pending') Promise.resolve(sent).then((ok) => { if (ok) showUndo(decision === 'passed' ? `Skipped “${card.name}”.` : `Approved “${card.name}”.`, { actionLabel: 'Undo', onAction: () => decide(card, 'pending') }); }, () => {});
    return sent;
  };
  // File a finished trend away, or bring it back, with a few seconds to take it back.
  const sendArchive = (card, archived) => action(() => api.setTrendArchived({ runId: card.runId, themeId: card.themeId, archived }), '');
  const archiveTrend = async (card, archived) => {
    if (typeof api.setTrendArchived !== 'function') return false;
    const done = await sendArchive(card, archived);
    if (done) showUndo(archived ? `Archived “${card.name}”.` : `Brought back “${card.name}”.`, { actionLabel: 'Undo', onAction: () => sendArchive(card, !archived) });
    return done;
  };
  const stopped = board.scouting.filter((scout) => scout.status === 'failed');
  // Trends shows one research program's trends, or all of them (remembered for this person on this device). Picking one
  // also makes it the program Find new trends runs.
  const [trendProgram, setTrendProgramState] = useState(() => readChoice(viewer, 'trends.program', ''));
  const shownProgram = programs.some((row) => row.id === trendProgram) ? trendProgram : '';
  const setTrendProgram = (id) => { setTrendProgramState(id); saveChoice(viewer, 'trends.program', id); if (id) setProgramId(id); };
  const inProgram = (row) => !shownProgram || row.programId === shownProgram;
  // What this page has open, for its address (App's useRoutes): the report being read, the Assets folder, Trends' program.
  const readingId = reportId && tab === reportTab ? reportId : '';
  // The program page open on Research programs (program-page.jsx).
  const openProgramRow = programOpen && tab === 'programs' ? programs.find((row) => row.id === programOpen.id) || null : null;
  const openProgramRuns = openProgramRow ? list(studio.researchRuns).filter(mine).filter((run) => run.programId === openProgramRow.id && run.origin !== 'quick-scan').sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))) : [];
  const programRunId = openProgramRow && can('readStudioRun') ? programOpen.runId || '' : '';
  const selectedProgramRun = programRunId ? openProgramRuns.find((run) => run.id === programRunId) : null;
  // The trend page open. A trend that leaves the board while its page is open (the workspace was switched) stays on
  // screen as it was, as an open report always has, so an edit in progress is never thrown away; Back closes it.
  const lastTrendCard = useRef(null);
  const historicalCards = board.historyCards || board.cards;
  const liveTrendCard = trendOpen && tab === 'trends' ? cardForTheme(trendOpen.runId ? historicalCards : board.cards, trendOpen.themeId, trendOpen.runId) : null;
  if (liveTrendCard) lastTrendCard.current = liveTrendCard;
  const trendCard = liveTrendCard || (trendOpen && tab === 'trends' && lastTrendCard.current?.themeId === trendOpen.themeId ? lastTrendCard.current : null);
  const trendTab = trendCard ? trendOpen.tab || 'overview' : '';
  const programBoard = useMemo(() => (shownProgram ? { ...board, cards: board.cards.filter(inProgram), scouting: board.scouting.filter(inProgram), columns: Object.fromEntries(Object.entries(board.columns).map(([stage, cards]) => [stage, list(cards).filter(inProgram)])) } : board), [board, shownProgram]); // eslint-disable-line react-hooks/exhaustive-deps
  const retryRun = can('retryStudioRun') ? (runId) => Promise.resolve().then(() => runAiAction({ kind: 'retry-run', runId })).then((result) => { if (typeof result === 'string') onNotice?.(result); }, (failure) => onNotice?.(failure?.message || 'That run couldn’t be tried again.')) : undefined;
  // "Yes, with a note…": the sheet waits for the save and shows a refusal itself.
  const decideWithNote = (card, choice) => decideUndoable(card, 'approved', choice);

  // The Library's folders (shared/library-tree.js): Reports shows a trend's report and toolkit as one row, and Assets
  // files each set under the research run and trend it came from. Rebuilt only when the studio records change.
  const libraryTree = useMemo(() => buildLibraryTree({
    researchRuns: list(studio.researchRuns).filter(mine), contentRuns: list(studio.contentRuns).filter(mine), assets: list(studio.assets).filter(mine),
    themes: list(studio.themes).filter(mine), programs: list(studio.programs).filter(mine), editionId: workspace?.editionId || 'general', adoptionsByTheme: studio.adoptionsByTheme || {},
  }), [studio.researchRuns, studio.contentRuns, studio.assets, studio.themes, studio.programs, studio.adoptionsByTheme, workspace?.id, workspace?.editionId]); // eslint-disable-line react-hooks/exhaustive-deps
  // Momentum across research runs (readTrendHistory, from shared/trend-history.js) for the badges and "Why it matters" on
  // Trends; the Home briefing reads its own What changed. Read once Trends has been opened, then again whenever one of
  // this workspace's research runs moves on; the last answer stays on screen meanwhile. Editors see it too.
  const historyOn = typeof api.readTrendHistory === 'function' && can('readTrendHistory');
  const [historyWanted, setHistoryWanted] = useState(tab === 'trends');
  useEffect(() => { if (tab === 'trends') setHistoryWanted(true); }, [tab]);
  // Keyed on what changes trends (a stage or status, a decision, a report run), not on every progress push.
  const runsKey = list(studio.researchRuns).filter(mine).map((run) => `${run.id}:${run.status || ''}:${run.stage || ''}:${Object.keys(run.decisions || {}).length}:${list(run.reportRunIds).length}`).join('|');
  useEffect(() => { setHistory(undefined); }, [workspace?.id]);
  useEffect(() => {
    if (!historyOn) { setHistory(null); return undefined; }
    if (!historyWanted) return undefined;
    let cancelled = false;
    Promise.resolve().then(() => api.readTrendHistory({})).then((result) => { if (!cancelled) setHistory(result || null); })
      .catch(() => { if (!cancelled) setHistory(null); }); // the badges are a nicety: Trends works without them
    return () => { cancelled = true; };
  }, [historyOn, historyWanted, runsKey, workspace?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const trendOf = useMemo(() => trendIndex(history), [history]);
  const aliases = trendCard ? new Set([trendCard.themeId, ...list(trendOf(trendCard)?.themeIds)]) : null;
  const trendRuns = trendCard ? [...new Map([...historicalCards.filter(card => card.programId === trendCard.programId && aliases.has(card.themeId)), trendCard]
    .map(card => [card.runId, card])).values()] : [];
  useEffect(() => { onRouteDetail?.({ report: readingId, folder: tab === 'assets' && !readingId ? assetFolderKey : '', program: shownProgram, trend: trendCard?.themeId || '', trendTab, trendRun: trendCard && trendRuns.length > 1 ? trendCard.runId : '', programPage: openProgramRow?.id || '', programTab: openProgramRow ? programTab(programOpen.tab) : '', programRun: programRunId }); }, [readingId, tab, assetFolderKey, shownProgram, trendCard?.themeId, trendCard?.runId, trendTab, trendRuns.length, openProgramRow?.id, programOpen?.tab, programRunId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ask AI "Show me": each step first moves to the place its control lives (a tab, a report, a folder, the dialog).
  // Sidebar controls (nav.*) sit in a drawer below 860px, so App opens it for those steps and closes it after.
  async function prepareSpot(step) {
    const spot = spotFor(step.target); if (!spot) return;
    // A Studio setup section is pointed at in the section menu above it, so its page opens first; the Inbox's way in is
    // Home's Recent. Neither is a sidebar row any more (someone with one section still has it as a row, handled below).
    const section = list(setupPages).find((row) => row.spot === spot.id);
    if (section) { onNavSpot?.(false, spot.id); if (tab !== section.id) onOpenSetup?.(section); return; }
    if (spot.id === 'nav.inbox' && tabs.includes('home')) { onNavSpot?.(false, spot.id); go('home'); return; }
    const inSidebar = spot.id.startsWith('nav.') || String(spot.selector || '').includes('"nav.');
    onNavSpot?.(inSidebar, spot.id);
    if (inSidebar) return;
    if (spot.item === 'report') { const report = findReport(step.item) || reports.find((row) => row.id === reportId) || reports[0]; if (report) openReport(report.id); }
    else if (spot.item === 'folder') { const folder = findFolder(step.item) || kitFolders[0]; if (folder) openFolder(folder); else go('assets'); }
    else if (spot.item === 'kit-source') { setAssetRequest({ key: Date.now(), open: 'creator', mode: { 'kit-dialog.link': 'link', 'kit-dialog.paste': 'paste' }[spot.id] || 'report' }); go('assets'); }
    else if (spot.item === 'kit-review') { const report = findReport(step.item) || reports[0]; if (report) makeAssetsInAssets({ kind: 'report', assetId: report.id }); else go('assets'); }
    // A trend's folder sits inside its research run, so Assets opens that run for the step's trend.
    else if (spot.tab === 'assets') { setAssetRequest({ key: Date.now(), open: 'home', ...(spot.id === 'assets.folder' && step.item ? { item: step.item } : {}) }); go('assets'); }
    else if (spot.tab === 'settings' && !settingsAllowed) return;
    else if (spot.tab) go(spot.tab);
  }
  // Show me here covers Simple's tabs, the sidebar (the same in every layout), Settings and Ask AI; steps on Advanced
  // pages are left out.
  function showTour(steps) {
    const shown = list(steps).filter((step) => { const spot = spotFor(step?.target); return spot && (spot.layout !== 'classic' || spot.id.startsWith('nav.')); });
    if (shown.length) setTour({ steps: shown, key: Date.now() });
    else onNotice?.('Use the page button under the answer to open that tool.');
  }
  // A request from the shell, acted on once: open a report, ask Ask AI (a question with its background, or words left in
  // the box to finish: New › Quick scan, New › Picture), or open Assets (a folder, or the asset dialog: New › Channel
  // assets sends `creator` with no source, so the dialog opens on its source step).
  const handledRequest = useRef(null);
  useEffect(() => {
    if (!shellRequest?.key || handledRequest.current === shellRequest.key) return;
    handledRequest.current = shellRequest.key;
    if (shellRequest.kind === 'report' && shellRequest.assetId) openReport(shellRequest.assetId, shellRequest.tab || '');
    else if (shellRequest.kind === 'ask' && shellRequest.text) ask(shellRequest.text, shellRequest.context || '', { attachments: shellRequest.attachments });
    else if (shellRequest.kind === 'ask' && shellRequest.draft) draftAsk(shellRequest.draft);
    else if (shellRequest.kind === 'trends') setTrendProgram(shellRequest.program || '');
    else if (shellRequest.kind === 'program' && shellRequest.programId) { setProgramOpen({ id: shellRequest.programId, tab: programTab(shellRequest.tab), ...(shellRequest.runId ? { runId: shellRequest.runId } : {}) }); go('programs'); }
    else if (shellRequest.kind === 'trend') { const card = cardForTheme(shellRequest.runId ? historicalCards : board.cards, shellRequest.themeId, shellRequest.runId || ''); if (card) openTrend(card, shellRequest.tab || 'overview'); else go('trends'); }
    else if (shellRequest.kind === 'assets') { if (shellRequest.source || shellRequest.creator) makeAssetsInAssets(shellRequest.source); else if (shellRequest.folderKey) openFolderKey(shellRequest.folderKey, shellRequest.runId || ''); else go('assets'); }
  }, [shellRequest?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const studioImages = list(studio.assets).filter(mine).filter((asset) => asset.kind === 'image' || asset.kind === 'video');

  // Who used a report's trend, from the channel owners' answers (Used by, and Where it's used in the reader).
  const runTheme = useMemo(() => new Map(list(studio.contentRuns).map((run) => [run.id, run.themeId || ''])), [studio.contentRuns]);
  const channelName = (id, row) => row?.channelName || list(viewer.channels).find((channel) => channel.id === id)?.name || readable(id);
  function usesOf(report) {
    const themeId = report?.themeId || runTheme.get(report?.runId) || '';
    const byChannel = (themeId && studio.adoptionsByTheme?.[themeId]) || {};
    return Object.entries(byChannel).filter(([, row]) => row?.status === 'using').map(([channelId, row]) => ({ channelId, name: channelName(channelId, row), link: webLink(row.link), byName: row.byName || '', at: row.at || '' })).sort((a, b) => a.name.localeCompare(b.name));
  }

  const admin = settingsAllowed;
  const imagesReady = Boolean(studio.capabilities?.askImagesConfigured ?? studio.capabilities?.imagesConfigured);
  const latestTrend = (board.cards.find((card) => list(card.reportAssets).length) || waiting[0] || null)?.name || '';
  const starters = startersFor(can, { admin, imagesReady, editorial: board.editorialFlow, waiting: waiting.length, approved: approved.length, reports: reports.length, stopped: stopped.length + list(studio.contentRuns).filter(mine).filter((run) => ['failed', 'partial'].includes(run.status)).length, latestTrend });
  const askCopy = { ...ASK_COPY,
    ...(board.editorialFlow ? {
      compact: true,
      intro: can('readTrendHistory')
        ? 'Explore your research, see what changed, and find conversations your team could join.'
        : 'Ask about your workspace or get help finding your way around.',
      placeholder: 'Ask a question or type / for commands',
    } : { intro: askIntro(can, { admin }) }), ...(admin ? {} : { noPictures: `Pictures are off for your team. ${askAdmin} can turn them on.` }) };
  // Real posts on a trend card are free (readTrendPosts reads saved research), for roles that read research.
  const postsApi = typeof api.readTrendPosts === 'function' && can('readTrendPosts') ? api : null;
  const onAsk = can('askHelp') && api.askHelp ? ask : null;
  // Assets, as its own page and (`extra.embedded`) as a trend's Channel assets tab.
  const openTrendFolder = (assetId, kitRunId = '') => { const card = assetId ? historicalCards.find((row) => list(row.reportAssets).some((asset) => asset.id === assetId)) : null; if (!card || !tabs.includes('trends')) return false; openTrend(card, 'assets', kitRunId); return true; };
  // The asset dialog's brand-image link opens Brand knowledge at its reference images (they moved there from Settings).
  const openBrandImages = can('addBrandImage') && onOpenTarget ? () => { onOpenTarget({ kind: 'page', page: 'knowledge' }); setTimeout(() => document.querySelector('.cs-brand-images')?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 350); } : undefined;
  const assetsView = ({ key, ...extra } = {}) => <SimpleAssets key={key} onCreateContent={shellNav.createFrom ? () => shellNav.createFrom() : undefined} onBrandImages={openBrandImages} onOpenTrendPage={openTrendFolder} onOpenTarget={openTarget} api={api} web={web} tree={libraryTree} programs={programs} editionId={workspace?.editionId || 'general'} contentRuns={list(studio.contentRuns).filter(mine)} kitRuns={kitRuns} assets={list(studio.assets).filter(mine)} studioImages={studioImages} sources={kitSourcesFrom(reports, list(studio.contentRuns).filter(mine))} request={assetRequest} onRequestDone={() => setAssetRequest(null)} cache={imageCache} onCache={cacheThumb} action={action} busy={busy} imagesReady={imagesReady} googleReady={Boolean(studio.capabilities?.googlePublishConfigured)} askAdmin={askAdmin} onDraft={draftAsk} onAsk={ask} onSettings={openSettings} onOpenReport={(id) => openReport(id, 'assets')} onOpenTrends={() => go('trends')} onViewChange={(title, key = '') => { setAssetFolder(title); setAssetFolderKey(key); }} workspace={workspace} promptChanges={list(studio.promptChanges)} {...extra} />;
  // A trend's page: the header's next step does what the same button does on Trends, Home and Assets.
  function trendNext(card, next) {
    if (next.id === 'write-reports') return card.editorialFlow ? writeReports({ picks: [card] }) : writeReports({ runId: next.runId || card.runId });
    if (next.id === 'retry') return retryRun?.(next.runId);
    if (next.id === 'make-assets') return makeAssets({ kind: 'report', assetId: next.assetId });
    if (next.id === 'decide') return decideUndoable(card, 'approved');
    if (next.id === 'restore') return decideUndoable(card, 'pending');
    if (next.id === 'unarchive') return archiveTrend(card, false);
    return undefined;
  }
  const earlierCoverage = list(trendCard?.editorial?.prior).map((prior) => {
    const card = historicalCards.find((row) => row.runId === prior.runId && row.themeId === prior.themeId && row.programId === trendCard.programId);
    const asset = list(card?.reportAssets).find((report) => report.id === prior.assetId);
    const destination = card && (!prior.assetId || asset) ? { card, tab: asset ? tabOfDoc(asset) : 'overview' } : null;
    return { prior, destination };
  });
  const trendPage = trendCard ? <TrendPage shareTrend={can('decideResearchTheme') ? decideWithNote : undefined} channels={channels} onAddToBriefing={list(trendCard.reportAssets).length ? onAddToBriefing : undefined} earlierCoverage={earlierCoverage} onOpenPrior={({ card, tab }) => openTrend(card, tab)} card={trendCard} runs={trendRuns} stage={stageOf(trendCard, { can })} tab={trendTab} busy={busy} viewer={viewer} api={api} postsApi={postsApi}
    onTab={(next) => withViewTransition(() => setTrendOpen((current) => (current ? { ...current, tab: next } : current)))}
    onRun={(runId) => { const appearance = trendRuns.find(card => card.runId === runId); if (appearance) openTrend(appearance, 'overview'); }}
    onBack={() => withViewTransition(() => setTrendOpen(null))}
    momentum={trendOf(trendCard)?.momentum ? <MomentumBadge momentum={trendOf(trendCard).momentum} /> : null}
    yes={!trendCard.editorialFlow && <TrendYesButton card={trendCard} channels={channels} className="simple-yes" size={16} spot="trends.yes" disabled={busy} onDecide={decideUndoable} onDecideWithNote={typeof api.decideResearchTheme === 'function' ? decideWithNote : undefined} />}
    onNext={(next) => trendNext(trendCard, next)} onSkip={() => decideUndoable(trendCard, 'passed')}
    why={<WhyItMatters card={trendCard} trend={trendOf(trendCard)} fits={[]} api={postsApi} onAsk={onAsk} className="simple-why" />}
    decided={trendCard.decision && trendCard.decision !== 'pending' ? <DecidedBy by={decisionOf(list(studio.researchRuns).filter(mine), trendCard)} decision={trendCard.decision} channelName={(id) => channelLabel(channels, id)} className="simple-decided" /> : null}
    uses={usesOf({ themeId: trendCard.themeId })}
    onCopyLink={linkOrigin ? () => { if (nav.copyLink('trend', trendCard.themeId)) onNotice?.(LINK_COPIED); } : undefined}
    renderDoc={(id) => <SimpleReports key={id} embedded trendTitle={trendCard.name} api={api} web={web} reports={reports} selectedId={id} onSelect={(next) => { if (!next) setTrendOpen((current) => (current ? { ...current, tab: 'overview' } : current)); else openReport(next); }} onCreateContent={shellNav.createFrom} action={action} busy={busy} onAsk={onAsk} onFindTrends={() => setTrendOpen(null)} onMakeAssets={(report) => makeAssets({ kind: 'report', assetId: report.id })} usesOf={usesOf} tree={libraryTree} onOpenAssets={() => setTrendOpen((current) => (current ? { ...current, tab: 'assets' } : current))} studio={studio} linkOrigin={linkOrigin} onOpenPrompt={onOpenPrompt} drive={state.driveSync} onOpenDriveSettings={openDriveSettings} />}
    renderAssets={(reportAssetId) => assetsView({ key: `trend-assets-${reportAssetId}-${trendOpen?.kitRunId || ''}`, embedded: { reportAssetId, runId: trendOpen?.kitRunId || '' }, request: null, onRequestDone: undefined, onViewChange: undefined, onOpenReport: (id) => openReport(id) })} /> : null;
  // A report, read (and edited) on the page it belongs to: Back returns to that page.
  const reader = (backLabel) => <SimpleReports api={api} web={web} reports={reports} selectedId={reportId} onSelect={setReportId} backLabel={backLabel} onCreateContent={shellNav.createFrom} action={action} busy={busy} onAsk={onAsk} onFindTrends={() => go('trends')} onMakeAssets={(report) => makeAssets({ kind: 'report', assetId: report.id })} usesOf={usesOf} tree={libraryTree} onOpenAssets={openFolderKey} studio={studio} linkOrigin={linkOrigin} onOpenPrompt={onOpenPrompt} drive={state.driveSync} onOpenDriveSettings={openDriveSettings} />;
  // Studio setup: Brand knowledge, Channels, Prompts, People, Analytics and Settings are sections of one page. Each
  // keeps its own address and content; this puts the same section menu above all of them (the ones this role has).
  const inSetup = list(setupPages).length > 1 && list(setupPages).some((row) => row.id === tab);
  // The save bar slot comes first (studio-kit.jsx SaveBar draws into it, over the menu). The section menu has no title of
  // its own (the sidebar's Studio setup row already says where you are) and steps aside while a workspace is created.
  const setup = (content) => (inSetup ? <div className="setup-frame"><div className="setup-savebar-slot" id="setup-savebar-slot" />{!creatingWorkspace && <nav className="setup-nav" aria-label="Studio setup" data-spot="setup.nav">
    <div className="setup-nav-items">{list(setupPages).map((row) => <button type="button" key={row.id} data-spot={row.spot} aria-current={row.id === tab ? 'page' : undefined} onClick={() => { if (row.id !== tab) onOpenSetup?.(row); }}>{row.label}{row.warn && <span className="setup-nav-warn" role="img" aria-label={row.warnLabel || 'Needs attention'} />}</button>)}</div></nav>}{content}</div> : content);
  const spotlight = tour && !loading ? <Spotlight key={tour.key} steps={tour.steps} onPrepare={prepareSpot} onClose={() => { setTour(null); onNavSpot?.(false); }} onBackToChat={() => { setTour(null); onNavSpot?.(false); go('ask'); }} /> : null;
  // The spotlight sits on the frame, not in this column, so it stays usable while the sidebar drawer is open.
  const spotHost = spotlight && typeof spotRoot === 'function' ? spotRoot() : null;
  return <div className="simple-shell" data-edition={semrush ? 'semrush' : 'general'}>
    {(error || notice) && <div className={`simple-toast ${error ? 'error' : ''}`} role={error ? 'alert' : 'status'}><span>{error || notice}</span><button type="button" aria-label="Dismiss" onClick={onDismiss}><X size={15} /></button></div>}
    <main className="simple-main" data-tab={tab}>
      {loading ? <div className="simple-loading" role="status"><LoaderCircle className="spin" size={26} aria-hidden="true" /><p>Opening your studio…</p></div>
        : tab === 'share-of-voice' ? voiceDashboard
        : tab === 'home' || tab === 'briefing' ? <WeeklyBriefing marketBriefing={tab === 'home' ? marketBriefing : null} onOpenVoice={voiceHome ? () => go('share-of-voice') : undefined} voiceSummary={tab === 'home' ? voiceHome : null} onOpenBriefing={() => go('briefing')} onBackToHome={tab === 'briefing' ? () => go('home') : undefined} onOpenResearchData={shellNav.openResearchData} onOpenActivity={shellNav.openActivity} onInboxRead={shellNav.inboxRead} state={state} viewer={viewer} api={api} layout="simple" busy={busy} board={board} onNotice={onNotice} onOpenProgramPage={onOpenClassic ? (programId) => onOpenClassic('research', { programId }) : undefined} onOpenTarget={openTarget} onDecide={decideUndoable} onDecideWithNote={decideWithNote} onAsk={onAsk || undefined} onOpenTracker={can('readWorkbook') ? () => nav.openSheets('trend-tracker') : undefined} onStartResearch={startAndRemember} linkOrigin={linkOrigin} postsApi={postsApi} onWriteReports={canWriteReports(can) ? writeReports : undefined} onRetryRun={retryRun} onMakeAssets={can('planAssetKit') && can('createAssetKit') ? makeAssets : undefined} onCreate={shellNav.create} web={web} />
        : tab === 'programs' ? (programRunId
          ? <ProgramRunReceipt key={programRunId} program={openProgramRow} run={selectedProgramRun} api={api} canCheckStory={typeof api.readStudioRun === 'function'} trends={historicalCards.filter((card) => card.runId === programRunId)} onOpenTrend={tabs.includes('trends') ? openTrend : undefined}
            onOpenSheets={can('readWorkbook') && onOpenSheets ? onOpenSheets : undefined} onBack={() => withViewTransition(() => setProgramOpen({ id: openProgramRow.id, tab: 'runs' }))} />
          : !can('saveResearchProgram') ? <ChannelPrograms api={api} programs={programs} viewer={viewer} workspaceName={workspace?.name} initialProgramId={programOpen?.id || ''} initialTab={programOpen?.tab || ''} onProgramChange={(id, next) => setProgramOpen(id ? { id, tab: next || 'runs' } : null)} /> : openProgramRow
          ? <ProgramPage key={openProgramRow.id} program={openProgramRow} workspace={workspace} state={state} api={api} viewer={viewer} busy={busy} tab={programOpen.tab} onTab={(next) => withViewTransition(() => setProgramOpen((current) => (current ? { ...current, tab: next } : current)))}
            runs={openProgramRuns}
            onOpenRun={can('readStudioRun') ? (runId) => openTarget({ kind: 'run', id: runId, page: 'research', runReceipt: true }) : undefined} onStartResearch={startAndRemember} onBack={() => withViewTransition(() => setProgramOpen(null))} onNotice={onNotice} />
          : <ProgramsPage state={state} api={api} busy={busy} needsSetup={needsSetup} onStartResearch={startAndRemember} onOpenTarget={openTarget} onNotice={onNotice} onEditProgram={shellNav.editProgram} onAddProgram={shellNav.newProgram} />)
        : trendPage ? trendPage
        : reportId && tab === reportTab ? reader(tab === 'trends' ? 'Trends' : 'Assets')
        : tab === 'trends' ? <SimpleTrends reviewRequested={reviewRequested} onOpenResults={can('readPublicationResults') ? id => openTarget({ kind: 'publication', id }) : undefined} marketBriefing={marketBriefing} onOpenVoice={voiceHome ? () => go('share-of-voice') : undefined} onOpenTracker={can('readWorkbook') && onOpenSheets ? () => onOpenSheets('trend-tracker') : undefined} board={programBoard} waiting={waiting.filter(inProgram)} approved={approved.filter(inProgram)} programs={programs} program={shownProgram ? programs.find((row) => row.id === shownProgram) : program} programFilter={shownProgram} onProgramFilter={setTrendProgram} trendOf={trendOf} researchRuns={list(studio.researchRuns).filter(mine)} channels={channels} focusChannels={list(viewer.prefs?.focusChannels)} busy={busy} needsSetup={needsSetup} askAdmin={askAdmin} onDecide={decideUndoable} onDecideWithNote={typeof api.decideResearchTheme === 'function' ? decideWithNote : undefined} onAsk={onAsk || undefined} onWriteReports={writeReports} onArchive={typeof api.setTrendArchived === 'function' ? archiveTrend : undefined} onStartResearch={startAndRemember} onOpenReport={openReport} onOpenTrend={openTrend} onOpenClassic={onOpenClassic} onSettings={openSettings} stopped={stopped.filter(inProgram)} onRetry={retryRun} postsApi={postsApi} monday={state.monday} mondayApi={api} workspaceKey={studio.activeWorkspaceId} />
        : tab === 'assets' ? assetsView()
        : tab === 'settings' ? setup(<div className="simple-page simple-settings"><div className="simple-page-head"><div><h1>Settings</h1><p>{settingsAllowed ? 'Connections, AI and integrations for the whole studio.' : 'Brand knowledge for the whole studio.'}</p></div></div>{page('settings')}</div>)
        : SHELL_PAGES.has(tab) ? setup(page(tab))
        : null}
      {tab === 'ask' && !loading && shellNav.datasetAsk && <div className="simple-segment dataset-ask-tabs" role="group" aria-label="Ask AI scope">
        <button type="button" aria-pressed={!shellNav.datasetAsk.selected} onClick={shellNav.datasetAsk.close}>Studio</button>
        <button type="button" aria-pressed={shellNav.datasetAsk.selected} onClick={() => shellNav.datasetAsk.open()}>Datasets</button>
      </div>}
      {tab === 'ask' && !loading && shellNav.datasetAsk?.selected && <div className="dataset-ask-scope">{shellNav.datasetAsk.render(shellNav.datasetAsk.close)}</div>}
      <div className="simple-ask-wrap" hidden={tab !== 'ask' || loading || shellNav.datasetAsk?.selected}>
        <HelpAssistant api={api} variant="page" open={tab === 'ask' && !shellNav.datasetAsk?.selected} seed={seed} starters={starters} copy={askCopy} imagesReady={imagesReady} page={{ id: 'simple-mode', label: 'Simple mode', layout: 'simple', tab: lastTab, ...(lastTab === reportTab && reportId ? { report: reports.find((row) => row.id === reportId)?.title || '' } : {}), ...(lastTab === 'assets' && assetFolder ? { folder: assetFolder } : {}) }} onOpenPage={openPage} onOpenSettings={openSettings} onAction={runAiAction} onShow={showTour} state={state} nav={nav} needs={(current, allowed) => attentionStarters(current, allowed, board)} onOpenAssets={() => go('assets')} onClose={() => go('home')} />
      </div>
    </main>
    {spotHost ? createPortal(spotlight, spotHost) : spotlight}
    {undoToast}
  </div>;
}

// `program` is the research program Find new trends starts; `programFilter` ('' for all) and `onProgramFilter(id)` are the
// program whose trends the page shows (picking one also makes Find new trends run it). `trendOf(card)` is the trend history's
// record for a card (momentum across runs), or null. `researchRuns` say who decided each trend (run.decisionsBy), with
// their note and the channels they routed it to; `channels` are this edition's channels (routing and "Fits Social"
// against the person's `focusChannels`). `onDecideWithNote(card, { note, channels })` is Yes, with a note… (its sheet
// waits for the save); `onAsk(text)` adds "What people are saying" to a card that needs an OK, and `postsApi` (an api with
// readTrendPosts) shows two real posts in place. `stopped` are research runs that failed before finding trends, each
// with Try again (`onRetry(runId)`, behind its cost confirmation) and See why.
function SimpleTrends({ reviewRequested = false, onOpenTracker, board, waiting, approved, programs, program, programFilter = '', onProgramFilter, trendOf = () => null, researchRuns = [], channels = [], focusChannels = [], busy, needsSetup, askAdmin, onDecide, onDecideWithNote, onAsk, onWriteReports, onArchive, onStartResearch, onOpenReport, onOpenTrend, onOpenClassic, onSettings, stopped = [], onRetry, postsApi = null, monday = null, mondayApi = null, workspaceKey = '', marketBriefing, onOpenVoice, onOpenResults }) {
  const can = useCan();
  const viewer = useViewer();
  // The filter bar narrows both layouts, and is remembered for this person on this device (trend-filters.js).
  const [filters, setFilterState] = useState(() => cleanFilters(reviewRequested ? null : readJsonChoice(viewer, 'trends.filters', null)));
  const setFilters = (next) => { const clean = cleanFilters(next); setFilterState(clean); saveJsonChoice(viewer, 'trends.filters', clean); };
  const view = useMemo(() => filterBoard(board, filters), [board, filters]);
  const choices = useMemo(() => filterChoices(board.cards), [board.cards]);
  const narrowed = activeCount(filters) > 0;
  const allWaiting = waiting; const allApproved = approved;
  const shownWaiting = view.columns.potential || [];
  const shownApproved = (view.columns.approved || []).filter(card => !card.editorialFlow);
  const legacyApproved = allApproved.filter(card => !card.editorialFlow);
  const lastOutcome = researchRuns.filter(run => run.editorialOutcome && (!programFilter || run.programId === programFilter))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
  const production = (view.columns.production || []).filter((card) => !card.needsAttention);
  const stoppedReports = new Map();
  for (const card of board.columns.production || []) {
    if (!card.needsAttention) continue;
    const failedRunId = card.editorialFlow ? card.reportRunId || card.runId : card.runId;
    if (!stoppedReports.has(failedRunId)) stoppedReports.set(failedRunId, []);
    stoppedReports.get(failedRunId).push(card);
  }
  const ready = view.columns.ready || [];
  const archived = view.columns.archived || [];
  // A long section shows its first trends, then "Show more".
  const [limits, setLimits] = useState({});
  const cut = (id, rows, size = PAGE) => rows.slice(0, limits[id] || size);
  const more = (id, rows, size = PAGE) => <ShowMore left={rows.length - cut(id, rows, size).length} onMore={() => setLimits((current) => ({ ...current, [id]: (current[id] || size) + PAGE * 2 }))} />;
  const [moveNote, setMoveNote] = useState('');
  const empty = !board.cards.length && !board.scouting.length;
  const canDecide = can('decideResearchTheme');
  const canWrite = canWriteReports(can);
  const canResearch = can('startResearchRun');
  const canSetUp = can('saveResearchProgram');
  // The editorial feed opens to Recommended the first time, then honors an explicit view choice.
  const layoutPreference = board.editorialFlow ? 'trends.editorial-layout' : 'trends.layout';
  const [layout, setLayout] = useState(() => {
    const saved = readChoice(viewer, layoutPreference, '');
    if (board.editorialFlow) return reviewRequested || saved === 'list' ? 'list' : 'recommended';
    if (saved) return saved === 'board' ? 'board' : 'list';
    try { return localStorage.getItem('simple.trends.layout') === 'board' ? 'board' : 'list'; } catch { return 'list'; }
  });
  const [opportunityTrend, setOpportunityTrend] = useState('');
  const [editorialReviewOnly, setEditorialReviewOnly] = useState(reviewRequested);
  const recommended = layout === 'recommended';
  const editorialList = Boolean(board.editorialFlow && layout === 'list');
  const chooseLayout = (next) => { setLayout(next); if (next !== 'opportunities') saveChoice(viewer, layoutPreference, next); };
  const supportsOpportunities = typeof mondayApi?.readTrendOpportunities === 'function' && can('readTrendOpportunities');
  const sampleBriefing = marketBriefing?.data?.sample === true;
  const opportunityProgram = programFilter ? programs.find(row => row.id === programFilter) : programs.length === 1 ? programs[0] : null;
  const opportunityKey = [opportunityProgram?.shareOfVoiceRevision, opportunityProgram?.shareOfVoiceDataAt, researchRuns.map(run => run.id + ':' + run.updatedAt).join(',')].join('|');
  const opportunitiesRead = useTrendOpportunities({ api: supportsOpportunities && !sampleBriefing && (layout === 'opportunities' || (layout === 'list' && !editorialList)) ? mondayApi : null,
    program: opportunityProgram, workspaceKey, cardsKey: opportunityKey });
  const opportunityEntries = new Map((opportunitiesRead.result?.entries || []).map(row => [row.runId + ':' + row.themeId, row]));
  const skipped = (view.columns.passed || []).filter((card) => card.canDecide);
  // The List's Archive and Bring back go through the same rules (and the same questions) as a drag on the Board.
  const move = useTrendMove({ viewer, can, handlers: { onDecide, onWriteReports, onArchive }, onRefuse: setMoveNote });
  const canArchive = can('setTrendArchived') && Boolean(onArchive);
  // Which research program a trend came from, on every card, unless the page shows one program only.
  const showProgram = !programFilter;
  const programLabel = (card) => showProgram && card.programName ? <span className="simple-trend-program" title={`From the research program “${card.programName}”`}>{card.programName}</span> : null;
  // Why research can't start yet, in words (the same reasons as Home's Find new trends).
  const blocked = Boolean(program) && needsSetup;
  const setupHint = onSettings ? 'Connect Apify in Settings first' : `Ask ${askAdmin} to connect Apify first`;
  // The empty page's next step: start research, set a program up, or the person to ask.
  const emptyAction = !canResearch ? <p className="simple-empty-note">Ask {askAdmin} to start a research run.</p>
    : !program ? (canSetUp ? <button type="button" className="simple-primary" {...writeProps(viewer, busy)} onClick={() => onStartResearch(null)}>Set up research<ArrowRight size={15} aria-hidden="true" /></button> : <p className="simple-empty-note">Ask {askAdmin} to set up a research program.</p>)
    : blocked ? (onSettings ? <button type="button" className="simple-primary" onClick={onSettings}>Connect Apify in Settings<ArrowRight size={15} aria-hidden="true" /></button> : <p className="simple-empty-note">{setupHint}.</p>)
    : <button type="button" className="simple-primary" {...writeProps(viewer, busy)} onClick={() => onStartResearch(program)}><Radar size={15} aria-hidden="true" />Start research with “{program.name}”</button>;
  // A card waiting for an OK says why it matters (novelty, momentum, runs seen, and which of the person's channels it
  // fits), so its momentum badge lives there; every other card keeps the badge here and says who decided it.
  const meta = (card) => { const trend = trendOf(card); return <div className="simple-trend-meta">{programLabel(card)}{card.breakingNews?.officialUpdateId && <span className="simple-trend-program">Confirmed Google update</span>}{card.priorityTier && <span className={`simple-tier tier-${card.priorityTier.toLowerCase().replace(/[^a-z]+/g, '-')}`}>{readable(card.priorityTier.toLowerCase())}</span>}{trend?.momentum && card.stage !== 'potential' && <MomentumBadge momentum={trend.momentum} />}<span>{plural(card.evidenceCount, 'source')}</span>{card.platforms.some(platform => platform !== 'google') && <span>{card.platforms.filter(platform => platform !== 'google').map((platform) => ({ x: 'X', linkedin: 'LinkedIn', reddit: 'Reddit' }[platform] || platform)).join(' · ')}</span>}{mondayChip(card)}</div>; };
  // Monday.com (monday-ui.jsx): where the trend is on the team's board, compact. interactive false inside a button.
  function mondayChip(card, interactive = true) { return monday?.items?.[card.key] ? <MondayChip monday={monday} card={card} compact api={mondayApi} disabled={busy} interactive={interactive} /> : null; }
  const byOf = (card) => decisionOf(researchRuns, card);
  // "Fits Social": only for a trend routed to some channels (open to all, it fits everyone, so it says nothing).
  const fitsOf = (by) => (list(by?.channels).length ? fitsFor(by, focusChannels, channels) : []);
  const why = (card) => <WhyItMatters card={card} trend={trendOf(card)} fits={fitsOf(byOf(card))} api={postsApi} onAsk={onAsk} className="simple-why" />;
  const decided = (card) => <DecidedBy by={byOf(card)} decision={card.decision} channelName={(id) => channelLabel(channels, id)} className="simple-decided" />;
  const yes = (card, size) => card.editorialFlow ? <button type="button" className="simple-primary" {...writeProps(viewer, busy)} onClick={() => onDecide(card, 'approved')}>Surface trend</button> : <TrendYesButton card={card} channels={channels} className="simple-yes" size={size} spot="trends.yes" disabled={busy} onDecide={onDecide} onDecideWithNote={onDecideWithNote} />;
  const marketCard = ({ id, runId }) => (board.historyCards || board.cards).find(row => row.themeId === id && row.runId === runId);
  const openMarketTrend = (target) => { const card = marketCard(target); if (card) onOpenTrend(card); };
  const editorialDescription = {
    recommended: 'The stories most worth your attention from the latest research.',
    list: 'See the latest stories and meaningful updates found by research.',
    board: 'Track trends from editorial review through reports and assets.',
    opportunities: 'See where your brand has room to grow its Share of Conversation.',
  };
  return <div className={`simple-page${layout === 'board' ? ' simple-page-wide' : ''}${editorialList || recommended ? ' editorial-page' : ''}`}>
    <div className="simple-page-head"><div><h1>Trends</h1><p>{board.editorialFlow ? editorialDescription[layout] : canDecide ? 'Research finds them. You decide which ones become reports.' : 'Research finds them. Editors decide which ones become reports.'}</p></div>
      <div className="simple-head-actions"><div className="simple-segment simple-layout-switch" role="tablist" aria-label="Show trends as">{[...(board.editorialFlow ? [['recommended', 'Recommended', Sparkles]] : []), ['list', board.editorialFlow ? 'All Trends' : 'List', LayoutList], ...(!board.editorialFlow ? [['board', 'Board', SquareKanban]] : []), ...(supportsOpportunities || (board.editorialFlow && marketBriefing) ? [['opportunities', board.editorialFlow ? 'All Opportunities' : 'Opportunities', TrendingUp]] : [])].map(([id, label, Icon]) => <button type="button" role="tab" key={id} data-spot={`trends.layout-${id}`} aria-selected={layout === id} onClick={() => { setOpportunityTrend(''); setEditorialReviewOnly(false); chooseLayout(id); }}><Icon size={15} aria-hidden="true" />{label}</button>)}</div>
        {programs.length > 1 && <select className="simple-program-pick" data-spot="trends.program" aria-label="Research program" title={canResearch && !programFilter && program ? `Find new trends runs “${program.name}”` : undefined} value={programFilter} onChange={(event) => onProgramFilter(event.target.value)}><option value="">All programs</option>{programs.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select>}
        {onOpenTracker && <button type="button" className="simple-quiet" onClick={onOpenTracker}><TrendingUp size={15} aria-hidden="true" />Trend tracker</button>}
        <MondayStatusLine monday={monday} api={mondayApi} compact canSetup={Boolean(onSettings)} disabled={busy} />
        {canResearch && <button type="button" data-spot="trends.find" className="simple-primary" title={blocked ? setupHint : undefined} {...writeProps(viewer, busy || blocked)} onClick={() => onStartResearch(program)}><Radar size={15} aria-hidden="true" />Find new trends</button>}</div></div>

    {!recommended && <MarketAttention briefing={marketBriefing} programId={programFilter} onOpen={openMarketTrend} />}
    {!recommended && lastOutcome && (lastOutcome.editorialOutcome.incomplete || (!lastOutcome.editorialOutcome.surfaced && !lastOutcome.editorialOutcome.review)) && !stopped.length && <p className="simple-scouting" role="status">{lastOutcome.message}</p>}
    {board.scouting.filter((scout) => ACTIVE.has(scout.status)).map((scout) => <div className="simple-scouting" key={scout.runId} role="status"><LoaderCircle className="spin" size={16} aria-hidden="true" /><span><strong>Looking for trends · {scout.title}</strong><small>{scout.stage === 'discovery' && scout.progress ? `Batch ${number(scout.progress.completed)} of ${number(scout.progress.total)}` : 'Collecting posts and conversations'}</small></span></div>)}
    {/* A run that stopped before finding trends says so here, in both layouts, instead of "all caught up". It stays until a
        newer run finds trends, so it's a status, not an alert read out on every visit. */}
    {stopped.map((scout) => <div className="simple-scouting attention" key={scout.runId} role="status"><TriangleAlert size={16} aria-hidden="true" /><span><strong>Research stopped · {scout.title}</strong><small>{scout.message || scout.error || 'It stopped before any trends were found.'}</small></span>{onRetry ? <button type="button" className="simple-skip" {...writeProps(viewer, busy)} onClick={() => onRetry(scout.runId)}>Try again</button> : <small className="simple-scouting-ask">Ask {askAdmin} to try it again.</small>}{onOpenClassic && <button type="button" className="simple-link" onClick={() => onOpenClassic('research', scout.runId ? { runId: scout.runId } : {})}>See why<ArrowRight size={14} aria-hidden="true" /></button>}</div>)}

    {Array.from(stoppedReports, ([runId, cards]) => {
      const run = researchRuns.find((entry) => entry.id === runId);
      const running = ACTIVE.has(run?.status);
      const restarted = run?.stopReason === 'restart' || /app stopped during this run/i.test(run?.message || '');
      const reason = restarted && !running ? 'The app restarted while writing. Retrying resumes from saved work.'
        : (run?.message || (typeof run?.error === 'string' ? run.error : run?.error?.message) || 'Some reports could not be finished.');
      return <section className="simple-scouting simple-stopped-reports attention" key={runId} aria-label="Unfinished reports">
        <TriangleAlert size={16} aria-hidden="true" />
        <div><strong>{plural(cards.length, 'trend')} with unfinished reports{cards[0].programName ? ` · ${cards[0].programName}` : ''}</strong><p>{reason}</p>
          <ul>{cards.map((card) => {
            const report = card.reportAssets?.find((asset) => asset.deliverableId === 'evidence-report');
            return <li key={card.key}>{onOpenTrend ? <button type="button" className="simple-trend-open" onClick={() => onOpenTrend(card)}>{card.name}</button> : card.name}
              {report && <button type="button" className="simple-link" onClick={() => onOpenReport(report.id)}>Read saved report</button>}
            </li>;
          })}</ul>
        </div>
        <div className="simple-stopped-actions">
          {onRetry && run && !running && <button type="button" className="simple-skip" {...writeProps(viewer, busy)} onClick={() => onRetry(runId)}>Retry unfinished outputs</button>}
          {onOpenClassic && <button type="button" className="simple-link" onClick={() => onOpenClassic('research', { runId })}>Run details<ArrowRight size={14} aria-hidden="true" /></button>}
        </div>
      </section>;
    })}

    {recommended && <RecommendedTrends key={programFilter} briefing={marketBriefing} programId={programFilter}
      canOpen={target => Boolean(marketCard(target))} onOpen={openMarketTrend} onAll={() => chooseLayout('list')}
      onConversations={id => { setOpportunityTrend(id); chooseLayout('opportunities'); document.querySelector('.simple-main')?.scrollTo?.({ top: 0 }); }}
      onReview={canDecide ? () => { setEditorialReviewOnly(true); setFilters({ query: '' }); chooseLayout('list'); } : undefined} reviewCount={allWaiting.filter(card => card.canDecide).length} />}
    {editorialList && !empty && <EditorialTrends cards={filterBoard(board, { query: filters.query }).cards} trendOf={trendOf} marketBriefing={marketBriefing} onOpenResults={onOpenResults}
      filters={filters} onFilters={setFilters} onOpen={onOpenTrend} onWrite={card => onWriteReports({ picks: [card] })}
      onReview={onOpenTrend} viewer={viewer} busy={busy} reviewOnly={editorialReviewOnly} onReviewFilter={setEditorialReviewOnly} />}
    {layout !== 'opportunities' && !recommended && !editorialList && board.cards.length > 0 && <TrendsToolbar filters={filters} onChange={setFilters} choices={choices} shown={view.cards.length} total={board.cards.length} />}
    {layout !== 'opportunities' && !recommended && !editorialList && narrowed && board.cards.length > 0 && !view.cards.length && <div className="simple-empty"><p>No trends match these filters.</p><button type="button" className="simple-quiet" onClick={() => setFilters({ sort: filters.sort })}>Clear filters</button></div>}
    {layout === 'list' && moveNote && <p className="trend-move-note" role="status"><span>{moveNote}</span><button type="button" aria-label="Dismiss" onClick={() => setMoveNote('')}><X size={14} aria-hidden="true" /></button></p>}
    {layout === 'board' && !empty && <TrendKanban board={{ ...view, columns: { ...view.columns, production } }} approved={allApproved} busy={busy} canDecide={canDecide} canWrite={canWrite} viewer={viewer} can={can} meta={meta} why={why} decided={decided} yes={yes} onDecide={onDecide} onWriteReports={onWriteReports} onArchive={onArchive} onOpenReport={onOpenReport} onOpenTrend={onOpenTrend} onOpenClassic={onOpenClassic} />}
    {layout === 'list' && !empty && !narrowed && !allWaiting.length && !allApproved.length && !stopped.length && !board.editorialFlow && !stoppedReports.size && !(board.columns.production || []).length && !board.scouting.some((scout) => ACTIVE.has(scout.status)) && <div className="simple-caught-up"><CircleCheck size={20} aria-hidden="true" /><span><strong>You’re all caught up</strong><small>Every trend has been decided. Find new ones whenever you like.</small></span></div>}
    {empty && !recommended && layout !== 'opportunities' && <div className="simple-empty big"><TrendingUp size={30} aria-hidden="true" /><h2>No trends yet</h2><p>{board.editorialFlow ? 'New stories and meaningful updates appear here when research finds them.' : 'A research run reads the posts your program follows and brings every trend it finds here for a simple yes or skip. Nothing is written or spent on reports until you say yes.'}</p>{emptyAction}</div>}

    {layout === 'opportunities' && <ConversationOpportunities key={programFilter + opportunityTrend} initialTrendId={opportunityTrend} briefing={marketBriefing} programId={programFilter} onOpen={openMarketTrend} onOpenVoice={onOpenVoice} onOpenResults={onOpenResults} showRanks={sampleBriefing} />}
    {layout === 'opportunities' && supportsOpportunities && !opportunityTrend && !sampleBriefing && <TrendOpportunities showConversations={!marketBriefing} program={opportunityProgram} {...opportunitiesRead}
      cards={board.editorialFlow ? view.cards.filter(card => ['approved', 'production', 'ready'].includes(card.stage)) : view.cards} onOpen={onOpenTrend} />}
    {layout === 'list' && !editorialList && shownWaiting.length > 0 && <section className="simple-section" aria-labelledby="simple-waiting" data-spot="trends.waiting">
      <h2 id="simple-waiting">{board.editorialFlow ? 'Needs editor review' : 'Needs your OK'} <span className="simple-pill">{shownWaiting.length}</span></h2>
      <div className="simple-trend-grid">{cut('waiting', shownWaiting, 12).map((card) => <article className="simple-trend" key={card.key} data-spot="trends.card" data-spot-item={card.name} style={{ viewTransitionName: `simple-${card.key.replace(/[^a-zA-Z0-9_-]/g, '-')}` }}>
        {meta(card)}
        <h3>{onOpenTrend ? <button type="button" className="simple-trend-open" onClick={() => onOpenTrend(card)}>{card.name}</button> : card.name}</h3>
        {card.description && <p>{card.description}</p>}
        <OpportunityScore entry={opportunityEntries.get(card.key)} />
        {why(card)}
        {canDecide && <div className="simple-trend-actions">{yes(card, 16)}<button type="button" data-spot="trends.skip" data-spot-item={card.name} className="simple-skip" aria-label={`Skip ${card.name}`} {...writeProps(viewer, busy)} onClick={() => onDecide(card, 'passed')}>Skip</button></div>}
      </article>)}</div>
      {more('waiting', shownWaiting, 12)}
    </section>}

    {layout === 'list' && !editorialList && canDecide && shownApproved.length > 0 && <ul className="simple-decided-list" aria-label="Approved trends" data-spot="trends.approved">{shownApproved.map((card) => <li key={card.key} data-spot="trends.ready-card" data-spot-item={card.name}><span>{card.name}</span>{programLabel(card)}{mondayChip(card)}<button type="button" className="simple-link" aria-label={`Undo the yes for ${card.name}`} {...writeProps(viewer, busy)} onClick={() => onDecide(card, 'pending')}><Undo2 size={14} aria-hidden="true" />Undo</button></li>)}</ul>}
    {layout === 'list' && !editorialList && legacyApproved.length > 0 && <div className="simple-ready-bar"><span><strong>{plural(legacyApproved.length, 'trend')} approved</strong>{!canDecide && <small>{legacyApproved.map((card) => card.name).slice(0, 3).join(' · ')}{legacyApproved.length > 3 ? ' …' : ''}</small>}{canDecide && <small>Take one back with Undo until the reports are written.</small>}</span>{canWrite && <button type="button" data-spot="trends.write" className="simple-primary" {...writeProps(viewer, busy)} onClick={() => onWriteReports({ picks: legacyApproved })}>Write reports<ArrowRight size={15} aria-hidden="true" /></button>}</div>}

    {/* Skipped trends stay reachable while their run still takes decisions, "in case you change your mind". */}
    {layout === 'list' && !editorialList && canDecide && skipped.length > 0 && <details className="simple-skipped" data-spot="trends.skipped"><summary>Skipped <span className="simple-pill">{skipped.length}</span></summary>
      <ul className="simple-decided-list">{cut('skipped', skipped).map((card) => <li key={card.key} data-spot="trends.ready-card" data-spot-item={card.name}><span>{card.name}</span>{programLabel(card)}{decided(card)}{mondayChip(card)}<button type="button" className="simple-link" aria-label={`Reconsider ${card.name}`} {...writeProps(viewer, busy)} onClick={() => onDecide(card, 'pending')}><RotateCcw size={14} aria-hidden="true" />Reconsider</button></li>)}</ul>
      {more('skipped', skipped)}
    </details>}

    {layout === 'list' && !editorialList && production.length > 0 && <section className="simple-section" aria-labelledby="simple-writing" data-spot="trends.writing">
      <h2 id="simple-writing">Being written</h2>
      <ul className="simple-live">{cut('production', production, 12).map((card) => { const report = card.reportAssets?.find((asset) => asset.deliverableId === 'evidence-report') || card.reportAssets?.[0]; return <li key={card.key} data-spot="trends.ready-card" data-spot-item={card.name}><LoaderCircle className="spin" size={16} aria-hidden="true" /><span><strong>{onOpenTrend ? <button type="button" className="simple-trend-open" onClick={() => onOpenTrend(card)}>{card.name}</button> : card.name}</strong><small>{[showProgram ? card.programName : '', card.activity || 'Writing'].filter(Boolean).join(' · ')}</small></span>
        {/* Reports already written (channel assets are what's being made) open here, as Ready's do. */}
        {report && <button type="button" className="simple-link" aria-label={`${card.name}: read the report`} onClick={() => onOpenReport(report.id)}>Read<ArrowRight size={14} aria-hidden="true" /></button>}
      </li>; })}</ul>
      {more('production', production, 12)}
    </section>}

    {layout === 'list' && !editorialList && ready.length > 0 && <section className="simple-section" aria-labelledby="simple-done" data-spot="trends.ready">
      <h2 id="simple-done">Ready <span className="simple-pill">{ready.length}</span></h2>
      <div className="simple-report-cards">{cut('ready', ready, 9).map((card) => { const report = card.reportAssets?.find((asset) => asset.deliverableId === 'evidence-report') || card.reportAssets?.[0]; const trend = trendOf(card); return <div className="simple-report-card" key={card.key}><button type="button" data-spot="trends.ready-card" data-spot-item={card.name} disabled={!report} onClick={() => report && onOpenReport(report.id)}><span className="simple-doc-icon done"><Check size={18} aria-hidden="true" /></span><strong>{card.name}</strong><small>{[showProgram ? card.programName : '', editorialStatus(card) || MOMENTUM_COPY[trend?.momentum]?.label, card.reportAssets?.length === 2 ? 'Trends report + editorial toolkit' : plural(card.reportAssets?.length || 0, 'report')].filter(Boolean).join(' · ')}</small>{mondayChip(card, false)}<span className="simple-read">Read<ArrowRight size={14} aria-hidden="true" /></span></button>
        {canArchive && <button type="button" className="trend-file" aria-label={`Archive ${card.name}`} title="Archive: done with this trend" {...writeProps(viewer, busy)} onClick={() => move(card, 'archived')}><Archive size={15} aria-hidden="true" /></button>}</div>; })}</div>
      {more('ready', ready, 9)}
    </section>}

    {/* Filed away: out of Ready and Skipped, still one click from coming back. */}
    {layout === 'list' && !editorialList && archived.length > 0 && <details className="simple-skipped" data-spot="trends.archived"><summary>Archived <span className="simple-pill">{archived.length}</span></summary>
      <ul className="simple-decided-list">{cut('archived', archived).map((card) => { const report = card.reportAssets?.find((asset) => asset.deliverableId === 'evidence-report') || card.reportAssets?.[0]; return <li key={card.key} data-spot="trends.ready-card" data-spot-item={card.name}><span>{onOpenTrend ? <button type="button" className="simple-trend-open" onClick={() => onOpenTrend(card)}>{card.name}</button> : card.name}</span>
        {report && <button type="button" className="simple-link" aria-label={`${card.name}: read the report`} onClick={() => onOpenReport(report.id)}>Read<ArrowRight size={14} aria-hidden="true" /></button>}
        {canArchive && <button type="button" className="simple-link" aria-label={`Bring back ${card.name}`} {...writeProps(viewer, busy)} onClick={() => move(card, card.homeStage)}><ArchiveRestore size={14} aria-hidden="true" />Bring back</button>}</li>; })}</ul>
      {more('archived', archived)}
    </details>}
  </div>;
}


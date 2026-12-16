import { researchRunCost } from './run-cost.js';
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowRight, ArrowLeft, BookOpen, CalendarClock, Check, ChevronDown, ChevronRight, Download, FileText, Folder, FolderOpen, Image as ImageIcon, Images, Layers3, Link2, LoaderCircle, Megaphone, PenLine, Plus, Radar, RefreshCw, Search, Sheet, Sparkles, Square, Upload, Users, X, Zap, Clapperboard } from 'lucide-react';
import { Button, Badge, formatDate, friendlyMessage, modelLabel, number } from './ui.jsx';
import { VideoPlayer } from './video-preview.jsx';
import { LIBRARY_TYPES, TYPE_LABEL, buildLibraryTree, filterLibrary, folderSummary, isQuickScan, libraryChannels, pathTo } from '../../shared/library-tree.js';
import { MarkdownContent, safeMarkdownUrl } from './markdown-content.jsx';
import { studioRefDragProps } from './ask-slash.js';
import { adminNames, can as canCall, hasCapability, useViewer, writeProps } from './viewer.js';
import { TrendBoardView } from './trend-board-view.jsx';
import { buildTrendBoard } from '../../shared/trend-board.js';
import { WeeklyBriefing } from './weekly-briefing.jsx';
import { CODEX_UNCAPPED, newerPromptsFor, researchCostLinesFrom } from './studio-actions.js';
import { newestPromptsQuestion, reportCostLine, researchCostLines } from './cost-lines.js';
import { useConfirm } from './confirm-dialog.jsx';
import { AssetEditor, AssetStatusMenu, canEditAsset, statusLabel, statusOf, useUnsavedGuard } from './asset-editor.jsx';
import { ReportDocument } from './report-editor/ReportDocument.jsx';
import { NoteCount, liveDocsOn } from './report-editor/NoteCount.jsx';
import { DriveSaveButton, HowItWasMade, MARKETER_ASKS, ReportShareMenu, reportAskContext } from './simple-reports.jsx';
import { LINK_COPIED, linkFor } from './deep-links.js';
import { MoreMenu, copyText } from './role-screens.jsx';
import { brandFrom } from './brand-check.js';
import { useHelpImages } from './help-images.js';
import { defaultProgram, lastProgramId, rememberProgram } from './choices.js';
import { ResearchKnowledge } from './research-knowledge.jsx';
import { SetupShare } from './setup-share.jsx';
import { ProgramEstimate, ThemeScore } from './research-program-fields.jsx';
import { emptySchedule, programWindowLabel, scheduleSummary, scheduledDate } from './program-summary.js';
import { ProgramEditorFields, emptyProgram, programDraft, programPayload } from './program-editor.jsx';
import { WebsiteSetup, fillEmptyFields } from './website-setup.jsx';
import { SaveBar } from './studio-kit.jsx';
import { revealSection } from './section-spy.js';
import { ProgramInfluencers } from './program-influencers.jsx';
import './content-studio.css';
import semrushWordmark from './assets/semrush-2026-logo.svg';

const VIEWS = [['overview', 'Overview'], ['research', 'Research programs'], ['board', 'Trend board'], ['create', 'Create content'], ['library', 'Library'], ['knowledge', 'Brand knowledge']];
const STEPS = ['Source brief', 'Choose deliverables', 'Review & generate'];
const TERMINAL = new Set(['succeeded', 'partial', 'failed', 'cancelled']);
const text = (value) => typeof value === 'string' ? value : '';
const list = (value) => Array.isArray(value) ? value : [];
const money = (value) => Number.isFinite(Number(value)) ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(Number(value)) : '—';
const split = (value) => [...new Set(String(value || '').split(/[\n,]+/).map((entry) => entry.trim()).filter(Boolean))];
const assetsForRun = (assets, run) => { const ids = new Set([run.id, ...list(run.reportRunIds).map((entry) => typeof entry === 'string' ? entry : entry.runId)]); return assets.filter((asset) => ids.has(asset.runId)); };
const plural = (count, word, many = `${word}s`) => `${number(count)} ${count === 1 ? word : many}`;
const readable = (value) => String(value || 'draft').replaceAll('-', ' ').replace(/^./, (letter) => letter.toUpperCase());
const KNOWLEDGE_FIELDS = [['audience', 'Audience', 'Who are you helping?'], ['positioning', 'Positioning', 'What makes your brand useful and different?'], ['icp', 'Ideal customer profile', 'Company sizes, roles, industries, and buying situations.'], ['voice', 'Brand voice', 'Tone, language, and examples writers should follow.'], ['editorialRules', 'Editorial rules', 'Sourcing, structure, style, and publishing standards.'], ['forbiddenClaims', 'Claims to avoid', 'Promises or product claims that must never be made.'], ['productContext', 'Product context', 'How products fit the audience and the problems you solve.']];
const emptyWorkspace = () => ({ name: '', editionId: 'general', knowledge: Object.fromEntries(KNOWLEDGE_FIELDS.map(([key]) => [key, ''])), products: [] });
const clone = (value) => JSON.parse(JSON.stringify(value));
// Ask AI's program draft ({ name, query, lookbackDays, sources: { x, linkedin, reddit } }) as the editor's form: each
// platform's accounts in its source group, turned on when it has any. LinkedIn URLs go to accounts (profile or company).
const DRAFT_SOURCES = { x: 'x', linkedin: 'linkedin-profile', reddit: 'reddit' };
function programFromDraft(workspaceId, draft = {}) {
  const base = emptyProgram(workspaceId);
  const sources = draft && typeof draft.sources === 'object' && draft.sources ? draft.sources : {};
  const days = Math.round(Number(draft?.lookbackDays));
  const targetsOf = (key) => [...new Set(list(sources[key]).map((entry) => String(entry || '').trim()).filter(Boolean))].slice(0, 500);
  return { ...base, name: String(draft?.name || '').slice(0, 160), query: String(draft?.query || '').slice(0, 500), lookbackDays: Number.isFinite(days) && days >= 1 && days <= 365 ? days : base.lookbackDays,
    sourceGroups: base.sourceGroups.map((group) => { const key = Object.keys(DRAFT_SOURCES).find((name) => DRAFT_SOURCES[name] === group.sourceId); const targets = key ? targetsOf(key) : []; return targets.length ? { ...group, targets, enabled: true } : group; }) };
}
const statusClass = (status) => ['succeeded', 'approved'].includes(status) ? 'success' : ['failed', 'partial', 'cancelled'].includes(status) ? 'attention' : ['queued', 'running', 'awaiting-review'].includes(status) ? 'active' : '';
function Status({ value }) { return <span className={`cs-status ${statusClass(value)}`}>{readable(value)}</span>; }
function Field({ label, id, hint, children, className = '' }) { return <div className={`cs-field ${className}`}><label htmlFor={id}>{label}</label>{children}{hint && <small>{hint}</small>}</div>; }
function EmptyState({ icon: Icon = FolderOpen, title, detail, action, onAction }) { return <div className="cs-empty"><span><Icon size={24} aria-hidden="true" /></span><h3>{title}</h3><p>{detail}</p>{action && <Button type="button" onClick={onAction}>{action}<ArrowRight size={14} aria-hidden="true" /></Button>}</div>; }
function SectionHeading({ eyebrow, title, detail, action, page = false }) { const Heading = page ? 'h1' : 'h2'; return <div className={`cs-section-heading ${page ? 'cs-page-heading' : ''}`}><div>{eyebrow && <span className="cs-eyebrow">{eyebrow}</span>}<Heading id={page ? 'content-studio-title' : undefined}>{title}</Heading>{detail && <p>{detail}</p>}</div>{action}</div>; }
function assetMarkdown(payload = {}) {
  if (typeof payload.markdown === 'string') return payload.markdown;
  const output = payload.output;
  if (!output || typeof output !== 'object') return '';
  return [`# ${text(output.title)}`, text(output.summary), ...list(output.sections).map((section) => `## ${text(section.heading)}\n\n${text(section.body)}\n\n${list(section.items).map((item) => `- ${item.label ? `**${item.label}** — ` : ''}${text(item.text)}`).join('\n')}`), list(output.caveats).length ? `## Limitations\n\n${output.caveats.map((entry) => `- ${text(entry)}`).join('\n')}` : ''].filter(Boolean).join('\n\n');
}
function safeImage(value) { return typeof value === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=\r\n]+$/.test(value) ? value : ''; }
function SourcePill({ children }) { return <span className="cs-source-pill">{children}</span>; }
// A quick scan in one line: its topic, its hour-level window and the platforms it read.
const PLATFORM_NAMES = { x: 'X', linkedin: 'LinkedIn', reddit: 'Reddit' };
function quickScanLine(run) {
  const scan = run.quickScan || {}; const hours = Number(scan.lookbackHours);
  return [text(scan.topic) || text(run.title).replace(/^Quick scan · /, ''), Number.isFinite(hours) && hours > 0 ? `last ${plural(hours, 'hour')}` : run.window?.startDate ? `${run.window.startDate} → ${run.window.endDate || 'now'}` : '', list(scan.platforms).map((platform) => PLATFORM_NAMES[platform] || platform).join(', ')].filter(Boolean).join(' · ');
}

// `onAsk(text, context)` opens Ask AI (the Advanced drawer); `linkOrigin` is the address share links use (deep-links.js
// shareOrigin), and Copy link shows only with one; `onOpenPrompt(promptId)` opens a prompt on the Prompts page.
// `onMakeAssets({ kind: 'report', assetId })` opens Make channel assets over this page (App's KitCreatorHost);
// `onContextChange({ report, folder, run, trend })` tells the shell what is open, for the Ask AI drawer's context.
// Create content: which brand reference images a picture sends (Settings → Brand reference images), or that its set is empty.
function ReferenceNote({ set }) {
  if (!set) return null;
  const images = list(set.images); const style = images.filter((image) => image.role === 'style').length; const logo = images.some((image) => image.role === 'logo');
  if (!images.length) return <small className="cs-reference-note is-empty">No reference images in {set.label} yet, so these pictures follow the brand colors only.</small>;
  return <small className="cs-reference-note">Sends {[style ? `${style} style example${style === 1 ? '' : 's'}` : '', logo ? 'the approved logo' : ''].filter(Boolean).join(' and ')} from {set.label}.</small>;
}
export function ContentStudioView({ state = {}, api = {}, busy = false, onNotice, onNavigate, initialView = 'overview', initialSource, activeView, onViewChange, shellNavigation = false, workspaceControlsInShell = false, createWorkspaceKey = 0, onWorkspaceCreationHandled, knowledgeTab = 'workspace', onKnowledgeTabChange, renderResearchProfiles, renderBrandImages, onWorkspaceCreated, onCreatingChange, renderLegacyLibrary, libraryRequest = null, programRequest = null, runRequest = null, createRequest = null, onProgramRequestHandled, onAsk, linkOrigin = '', onOpenPrompt, onMakeAssets, onContextChange, briefingActions = {}, web = false, onOpenTarget }) {
  const studio = state.contentStudio || {};
  const workspaces = list(studio.workspaces);
  const workspace = workspaces.find((item) => item.id === studio.activeWorkspaceId) || null;
  const workspaceId = workspace?.id || '';
  const semrush = workspace?.editionId === 'semrush';
  const singleWorkspace = studio.workspacePolicy?.mode === 'single'; // one workspace, Main: no picker, no New workspace
  // Pages and buttons follow the person's role: an editor has no Brand knowledge, workspace switching or program setup.
  const viewer = useViewer();
  const can = (method) => canCall(viewer, method);
  const hidden = new Set(Array.isArray(viewer.hiddenPages) ? viewer.hiddenPages : []);
  const views = VIEWS.filter(([id]) => !hidden.has(id));
  const askAdmin = adminNames(state, 'an admin');
  const openSettings = can('saveSettings') && !hidden.has('settings') && onNavigate ? () => onNavigate('settings') : undefined;
  // Save to Drive before Drive is connected: Settings → Google Drive (App's router opens the section), else Settings.
  const openDriveSettings = openSettings && onOpenTarget ? () => onOpenTarget({ kind: 'page', page: 'settings', section: 'google-drive' }) : openSettings;
  // Run controls follow the role too (in an admin's preview, the previewed role's), so no button offers a call the
  // server refuses. Write reports needs Approve trends and Start research (approve, then continue the run).
  const seeCosts = hasCapability(viewer, 'seeCosts');
  const runGates = { seeCosts, canStart: can('startResearchRun'), canApprove: can('approveResearchThemes') && can('continueResearchRun'), canCancel: can('cancelStudioRun'), canRetry: can('retryStudioRun'), canExport: can('exportStudioRun'), canPublish: can('publishStudioRun') };
  const canCreate = can('createContentRun') && !hidden.has('create');
  // Make channel assets opens over this page (no layout change); Find new trends goes where a run can be started or set up.
  const makeAssets = onMakeAssets && can('planAssetKit') && can('createAssetKit') ? (report) => onMakeAssets({ kind: 'report', assetId: report.id }) : undefined;
  const confirm = useConfirm();
  const guard = useUnsavedGuard(); // unsaved edits (a report, a research program) are asked about before the tabs move on
  const [localView, setLocalView] = useState(views.some(([id]) => id === initialView) ? initialView : 'overview');
  const view = views.some(([id]) => id === activeView) ? activeView : views.some(([id]) => id === localView) ? localView : 'overview';
  function setView(next) { setLocalView(next); onViewChange?.(next); }
  const [catalog, setCatalog] = useState({ editions: [], deliverables: [] });
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [error, setError] = useState('');
  // The shell's sidebar, palette and Ask AI change `activeView` without remounting this view, so a failed action on one
  // page is cleared when another page shows (during render, so the old alert never flashes on the new page).
  const [errorView, setErrorView] = useState(view);
  if (errorView !== view) { setErrorView(view); setError(''); }
  const [pending, setPending] = useState('');
  const [selectedRunId, setSelectedRunId] = useState('');
  // A run that was just opened, started or picked scrolls into view once; returning to the page later doesn't jump.
  const [focusRunId, setFocusRunId] = useState('');
  function selectRun(id) { setSelectedRunId(id || ''); setFocusRunId(id || ''); }
  const [selectedAssetId, setSelectedAssetId] = useState('');
  const [sourceDraft, setSourceDraft] = useState(null);
  const [newWorkspace, setNewWorkspace] = useState(false);
  const [trendFocus, setTrendFocus] = useState(null); // { key, themeId }: a trend card to bring into view on the board
  const pendingRef = useRef(false);
  const liveWorkspace = useRef(workspaceId);
  liveWorkspace.current = workspaceId;
  const runs = [...list(studio.researchRuns).map((run) => ({ ...run, runKind: 'research' })), ...list(studio.contentRuns).map((run) => ({ ...run, runKind: 'content' }))].filter((run) => run.workspaceId === workspaceId).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const programs = list(studio.programs).filter((program) => program.workspaceId === workspaceId);
  const assets = list(studio.assets).filter((asset) => asset.workspaceId === workspaceId);
  // What the Library files into folders, rebuilt only when the studio state changes (not on every keystroke).
  const libraryInputs = useMemo(() => {
    const own = (row) => row && row.workspaceId === workspaceId;
    return {
      researchRuns: list(studio.researchRuns).filter(own), contentRuns: list(studio.contentRuns).filter(own), assets: list(studio.assets).filter(own), themes: list(studio.themes).filter((row) => !row?.workspaceId || row.workspaceId === workspaceId),
      programs: list(studio.programs).filter(own), adoptionsByTheme: studio.adoptionsByTheme || {},
      // The earlier content board's items (top-level state, not the studio's) stay reachable as one collapsed folder.
      legacyAssets: renderLegacyLibrary ? [...list(state.assets), ...list(state.cards).filter((card) => card?.id && !String(card.id).startsWith('dataset-'))] : [],
    };
  }, [studio.researchRuns, studio.contentRuns, studio.assets, studio.themes, studio.programs, studio.adoptionsByTheme, state.assets, state.cards, workspaceId, Boolean(renderLegacyLibrary)]); // eslint-disable-line react-hooks/exhaustive-deps
  // These inputs are scoped by the service. Never fall back to global collections/reports.
  const datasets = list(studio.availableDatasets).filter((item) => !item.workspaceId || item.workspaceId === workspaceId);
  const reports = list(studio.availableReports).filter((item) => !item.workspaceId || item.workspaceId === workspaceId);
  const selectedRun = runs.find((run) => run.id === selectedRunId);
  const disabled = Boolean(busy || pending);
  const capabilities = studio.capabilities || {};
  const assetTypesKey = JSON.stringify([studio.channelAssetTypes || [], studio.customChannels || []]);

  useEffect(() => {
    let cancelled = false;
    setCatalogLoading(true); setCatalogError('');
    Promise.resolve().then(() => { if (typeof api.contentCatalog !== 'function') throw new Error('The content catalog is unavailable. Reopen the updated app.'); return api.contentCatalog(); }).then((value) => {
      if (!cancelled) { setCatalog({ editions: list(value?.editions), deliverables: list(value?.deliverables) }); setCatalogLoading(false); }
    }).catch((failure) => { if (!cancelled) { setCatalogError(failure?.message || 'Could not load available deliverables.'); setCatalogLoading(false); } });
    return () => { cancelled = true; };
  }, [api.contentCatalog, workspaceId, assetTypesKey]);
  useEffect(() => { setSelectedRunId(''); setSelectedAssetId(''); setSourceDraft(null); setError(''); setNewWorkspace(false); }, [workspaceId]);
  // The shell's request to show one report ({ key, assetId }) or channel-asset folder ({ key, folderKey }) in the Library
  // (Ask AI's Open buttons, the ⌘K palette). After the reset above, so it survives this view mounting.
  const [folderRequest, setFolderRequest] = useState(null);
  useEffect(() => { if (!libraryRequest?.key) return; if (libraryRequest.assetId) setSelectedAssetId(libraryRequest.assetId); if (libraryRequest.folderKey) setFolderRequest(libraryRequest); }, [libraryRequest?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  // This view stays mounted while the shell moves between its pages, so what one page hands the next is spent once the
  // person leaves the page it was for, as the shell does for libraryRequest: a folder asked for in the Library, the blank
  // New workspace form, the report attached to Create content, the trend card to show on the board. A hand-off sets its
  // page in the same step, so it is never cleared on the way in. Declared before the effects that set them, so a request
  // made while mounting still wins.
  useEffect(() => {
    if (view !== 'library') setFolderRequest(null);
    if (view !== 'knowledge') setNewWorkspace(false);
    if (view !== 'create') setSourceDraft(null);
    if (view !== 'board') setTrendFocus(null);
  }, [view]);
  useEffect(() => { if (createWorkspaceKey) { setNewWorkspace(true); setView('knowledge'); onWorkspaceCreationHandled?.(); } }, [createWorkspaceKey]);
  useEffect(() => { onCreatingChange?.(Boolean(newWorkspace && view === 'knowledge')); }, [newWorkspace, view]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onCreatingChange?.(false), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (initialSource?.text) { setSourceDraft({ workspaceId, value: { ...initialSource } }); setView('create'); } }, [initialSource]);
  // The shell's request to show one run ({ key, runId }: the Inbox, Next up, Ask AI, the Working popover, Sheets,
  // Activity): Research programs or Create content opens with it selected. After the resets above, so it survives mounting.
  useEffect(() => { if (runRequest?.key && runRequest.runId) selectRun(runRequest.runId); }, [runRequest?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  async function action(label, fn, notice) {
    if (pendingRef.current) return null;
    pendingRef.current = true; setPending(label); setError('');
    try { const result = await fn(); if (notice) onNotice?.(notice); return result; }
    catch (failure) { setError(failure?.message || 'The action could not be completed. Please try again.'); return null; }
    finally { pendingRef.current = false; setPending(''); }
  }
  function navigate(next) { setView(next); setError(''); }
  // A trend opened from Home (Needs your OK, What changed): its trends report when it has one, as the shell's own router
  // does, else the board scrolled to its card (TrendBoardView's `focus`).
  function openTrend(themeId) {
    const cards = themeId ? buildTrendBoard({ researchRuns: studio.researchRuns, contentRuns: studio.contentRuns, assets: studio.assets, programs: studio.programs }).cards.filter((row) => row.themeId === themeId) : [];
    const card = cards.find((row) => list(row.reportAssets).length) || cards[0] || null;
    const report = list(card?.reportAssets).find((asset) => asset.deliverableId === 'evidence-report') || list(card?.reportAssets)[0];
    if (report && assets.some((asset) => asset.id === report.id) && !hidden.has('library')) { setSelectedAssetId(report.id); navigate('library'); return; }
    setTrendFocus(card ? { key: Date.now(), themeId } : null);
    navigate('board');
  }
  // Where a briefing card, share link or Inbox row leads in this layout.
  function openTarget(target = {}) {
    const page = { trends: 'board', reports: 'library', assets: 'library', research: 'research', create: 'create' }[target.page] || '';
    if (target.kind === 'report' && target.id) { setSelectedAssetId(target.id); navigate('library'); }
    else if (target.kind === 'folder' && target.id) { setFolderRequest({ key: Date.now(), folderKey: target.id }); navigate('library'); }
    else if (target.kind === 'run' && target.id) { const run = runs.find((row) => row.id === target.id); selectRun(target.id); navigate(run?.runKind === 'content' ? 'create' : 'research'); }
    else if (target.kind === 'trend') openTrend(target.id);
    else if (target.kind === 'prompt' && target.id) onOpenPrompt?.(target.id);
    else if (page) navigate(page);
    else if (target.page) onNavigate?.(target.page);
  }
  async function useReport(report) {
    const requestedWorkspace = workspaceId;
    const result = await action('Loading source', async () => {
      if (typeof report.text === 'string' && report.text.trim()) return { kind: 'report', id: report.id, title: report.title || report.name || 'Research report', text: report.text, evidence: list(report.evidence) };
      if (!report.assetId) throw new Error('This report has no readable source yet. Open a completed report or import its text.');
      const payload = await api.readStudioAsset({ assetId: report.assetId });
      const body = assetMarkdown(payload);
      if (!body.trim()) throw new Error('This report does not contain readable text.');
      return { kind: 'report', id: report.id || report.assetId, title: payload.asset?.title || report.title || 'Research report', text: body, evidence: list(payload.evidence || payload.output?.evidence) };
    });
    if (result && requestedWorkspace === liveWorkspace.current) { setSourceDraft({ workspaceId, value: result }); navigate('create'); }
  }
  // A report handed over from elsewhere (a trend's report on Trends or Assets: "Create content from this"): Create content
  // opens with it attached, once per request ({ key, assetId }).
  const handedReport = useRef(null);
  useEffect(() => {
    if (!createRequest?.key || !createRequest.assetId || handedReport.current === createRequest.key) return;
    handedReport.current = createRequest.key;
    const asset = assets.find((row) => row.id === createRequest.assetId);
    if (asset) fromAsset(asset); else onNotice?.('That report isn’t in this workspace. It may be in another workspace, or it was removed.');
  }, [createRequest?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  async function fromAsset(asset) {
    if (asset.kind === 'image') { setSelectedAssetId(asset.id); navigate('library'); return; }
    await useReport({ ...asset, assetId: asset.id });
  }
  async function startResearch(program, datasetIds = []) {
    // The server refuses a second search while any run of this program is still going (or waiting for review), so say
    // who started the newest one and ask before sending again: true, as Simple's Find new trends does. Quick scans
    // don't count; the server keeps them apart from the program's own runs.
    const pending = runs.find((run) => run.runKind === 'research' && !isQuickScan(run) && run.programId === program.id && ['queued', 'running', 'awaiting-review'].includes(run.status));
    const again = Boolean(pending);
    const againLine = again ? `${pending.createdBy?.name || 'Someone'} started a search with this program at ${pending.createdAt ? formatDate(pending.createdAt) : 'an earlier time'}. ${pending.status === 'awaiting-review' ? 'Its trends are waiting for review.' : 'It’s still running.'} Start another?` : '';
    // Paid work shows its estimate before it starts: the same lines and the same in-app dialog as Simple, the palette and
    // Ask AI (cost-lines.js), plus "nothing on Apify" when it reads saved collections.
    if (pendingRef.current) return;
    pendingRef.current = true; setPending('Checking the cost'); setError('');
    let cost = [];
    try { cost = await researchCostLines(api, program, { datasetIds, codex: capabilities.aiProvider === 'codex', editorial: capabilities.editorialTrends }); } finally { pendingRef.current = false; setPending(''); }
    const ok = await confirm(again
      ? { title: `“${program.name}” is already searching`, lines: [againLine, ...cost], confirmLabel: 'Start another' }
      : { title: `Look for new trends with “${program.name}”?`, lines: capabilities.editorialTrends || program.autoApproveThemes ? cost : [...cost, 'New trends will show up on Trends for your OK.'], confirmLabel: 'Start research' });
    if (!ok) return;
    rememberProgram(viewer, program.id);
    const result = await action('Starting research', () => api.startResearchRun({ programId: program.id, datasetIds, ...(again ? { again: true } : {}) }));
    const run = result?.run || result;
    if (run?.id) selectRun(run.id);
  }
  // The board's Find new trends does what the words do everywhere else (Home, Simple's Trends, New ›): the default
  // program's cost check, then the search. With no program to run, or a role that only sets them up, it opens Research
  // programs (and the button says Set up research).
  function findTrends() {
    const program = runGates.canStart ? defaultProgram(programs, { lastId: lastProgramId(viewer) }) : null;
    if (program) startResearch(program, []); else navigate('research');
  }
  // Ask AI's context in this layout: what is open on this page (the Library's report and folder, the run in view).
  // Each page reports for itself ({ view, report?, folder?, run? }), so a page left behind never leaks into the next.
  const [pageContext, setPageContext] = useState({});
  const shown = pageContext.view === view ? pageContext : { view };
  const contextKey = ['report', 'folder', 'run', 'trend'].map((key) => shown[key] || '').join('|');
  useEffect(() => { const { view: _view, ...open } = shown; onContextChange?.(open); }, [view, contextKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const reportContext = (forView) => (values) => setPageContext((current) => { const next = { view: forView, ...Object.fromEntries(Object.entries(values).filter(([, value]) => value)) }; return JSON.stringify(next) === JSON.stringify(current) ? current : next; });
  useEffect(() => { if (view === 'create') reportContext('create')({ run: selectedRun?.runKind === 'content' ? selectedRun.title || selectedRun.source?.title || 'Content run' : '' }); }, [view, selectedRun?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return <section className={`content-studio ${shellNavigation ? 'cs-shell-integrated' : ''}`} data-view={view} data-edition={workspace?.editionId || 'general'} aria-labelledby="content-studio-title">
    {!shellNavigation && !workspaceControlsInShell && !singleWorkspace && can('selectContentWorkspace') && <div className="cs-workspace-bar"><div>{workspace?.editionId === 'semrush' ? <img src={semrushWordmark} alt="Semrush" className="cs-workspace-wordmark" /> : <><span className="cs-edition-mark"><Layers3 size={15} aria-hidden="true" /></span><span>RESEARCH & CONTENT STUDIO</span></>}</div><label className="cs-workspace-picker"><span className="sr-only">Content workspace</span><select aria-label="Content workspace" value={workspaceId} disabled={disabled || !workspaces.length} onChange={(event) => action('Switching workspace', () => api.selectContentWorkspace(event.target.value))}>{!workspaces.length && <option value="">Create a workspace</option>}{workspaces.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>{can('saveContentWorkspace') && !hidden.has('knowledge') && <Button type="button" className="cs-quiet" disabled={disabled} onClick={() => { setNewWorkspace(true); navigate('knowledge'); }}><Plus size={14} aria-hidden="true" />New workspace</Button>}</div>}
    {/* Overview is the weekly briefing, the same Home as Simple's; every other page leads with its own title. */}
    {!shellNavigation && <nav className="cs-view-nav" aria-label="Content studio"><div>{views.map(([id, label]) => <button key={id} type="button" aria-current={view === id ? 'page' : undefined} onClick={() => { if (id !== view && !guard.confirmLeave()) return; navigate(id); }}>{label}</button>)}</div></nav>}
    {error && <div className="cs-alert" role="alert">{error}<button type="button" aria-label="Dismiss error" onClick={() => setError('')}><X size={14} /></button></div>}
    {catalogError && <div className="cs-alert" role="alert">{catalogError}</div>}
    {pending && <p className="cs-action-status" role="status"><LoaderCircle className="spin" size={14} aria-hidden="true" />{pending}…</p>}
    {!semrush && shellNavigation && view === 'create' && <div className="cs-entry-grid"><button className="cs-entry-card cs-entry-research" type="button" onClick={() => navigate('research')}><span className="cs-feature-icon"><Search size={27} aria-hidden="true" /></span><div><h2>Research your market</h2><p>Follow accounts and communities, review the themes, and build an evidence-backed point of view.</p><small>{programs.length ? `${number(programs.length)} saved ${programs.length === 1 ? 'program' : 'programs'}` : 'Start with the sources you trust'}</small></div><ChevronRight size={20} aria-hidden="true" /></button><button className="cs-entry-card cs-entry-content" type="button" onClick={() => navigate('create')}><span className="cs-feature-icon"><FileText size={27} aria-hidden="true" /></span><div><h2>Create from a trend</h2><p>Bring a report or a source brief. Create the written assets and visuals your channels need.</p><small>Source → Deliverables → Review</small></div><ChevronRight size={20} aria-hidden="true" /></button></div>}
    {view === 'overview' && <WeeklyBriefing state={state} viewer={viewer} api={api} layout="classic" busy={disabled} onAsk={onAsk} onOpenTarget={openTarget} onOpenTracker={can('readWorkbook') && onNavigate ? () => onNavigate('sheets', { workbookId: 'trend-tracker' }) : undefined} onStartResearch={(program) => (program ? startResearch(program, []) : navigate('research'))} linkOrigin={linkOrigin} onMakeAssets={makeAssets ? (request) => onMakeAssets(request) : undefined} web={web} {...briefingActions} />}
    {view === 'research' && <ResearchPrograms key={workspaceId} workflows={list(studio.workflows)} workspace={workspace} capabilities={capabilities} gates={runGates} showCosts={runs.some((run) => Number.isFinite(Number(run.costUsd)))} canEdit={can('saveResearchProgram')} canImport={can('applySetup')} askAdmin={askAdmin} onNotice={onNotice} programs={programs} datasets={datasets} runs={runs.filter((run) => run.runKind === 'research')} selectedRun={selectedRun?.runKind === 'research' ? selectedRun : null} assets={assets} disabled={disabled} api={api} action={action} onStart={startResearch} onSelectRun={selectRun} focusRunId={focusRunId} onRunFocused={() => setFocusRunId('')} onUseAsset={canCreate ? fromAsset : undefined} onViewAsset={(asset) => { setSelectedAssetId(asset.id); navigate('library'); }} onCollect={() => onNavigate?.('search')} onOpenSheets={(runId) => onNavigate?.('sheets', { workbookId: runId })} programRequest={programRequest} onProgramRequestHandled={onProgramRequestHandled} promptChanges={list(studio.promptChanges)} onContext={reportContext('research')} />}
    {view === 'create' && <CreateContent key={workspaceId} startMode={createRequest?.key ? createRequest : null} promptChanges={list(studio.promptChanges)} workspace={workspace} catalog={catalog} catalogLoading={catalogLoading} capabilities={capabilities} sourceDraft={sourceDraft?.workspaceId === workspaceId ? sourceDraft.value : null} reports={reports} runs={runs.filter((run) => run.runKind === 'content')} selectedRun={selectedRun?.runKind === 'content' ? selectedRun : null} assets={assets} api={api} action={action} disabled={disabled} onUseReport={useReport} onCreated={(run) => selectRun(run?.id)} onSelectRun={selectRun} focusRunId={focusRunId} onRunFocused={() => setFocusRunId('')} onViewAsset={(asset) => { setSelectedAssetId(asset.id); navigate('library'); }} onSettings={openSettings} askAdmin={askAdmin} gates={runGates} onOpenParentRun={(id) => openTarget({ kind: 'run', id, page: 'research' })} />}
    {view === 'board' && <TrendBoardView key={workspaceId} studio={studio} monday={state.monday} api={api} action={action} disabled={disabled} pageHeading askAdmin={askAdmin} onAsk={onAsk && can('askHelp') ? (text) => onAsk(text) : undefined} onFindTrends={runGates.canStart || can('saveResearchProgram') ? findTrends : undefined} findLabel={runGates.canStart && programs.length ? 'Find new trends' : 'Set up research'} focus={trendFocus} onOpenRun={(runId) => { selectRun(runId); navigate('research'); }} onOpenSheets={(runId) => onNavigate?.('sheets', { workbookId: runId })} onReadReport={(report) => { setSelectedAssetId(report.id); navigate('library'); }} onCreateAssets={canCreate ? (report) => useReport({ ...report, assetId: report.id }) : undefined} onMakeAssets={makeAssets} onSettings={openSettings} />}
    {view === 'library' && <StudioLibrary key={workspaceId} workspace={workspace} inputs={libraryInputs} studio={studio} selectedId={selectedAssetId} onSelect={setSelectedAssetId} api={api} action={action} disabled={disabled} onCreate={canCreate ? () => navigate('create') : undefined} onUseAsset={canCreate ? fromAsset : undefined} onNotice={onNotice} onOpenTrends={() => navigate('board')} renderLegacy={renderLegacyLibrary} folderRequest={folderRequest} linkOrigin={linkOrigin} onOpenPrompt={onOpenPrompt} onAsk={onAsk && can('askHelp') ? onAsk : undefined} onMakeAssets={makeAssets} onContext={reportContext('library')} web={web} drive={state.driveSync} onOpenDriveSettings={openDriveSettings} onError={setError} />}
    {view === 'knowledge' && shellNavigation && <div className="simple-page-head cs-setup-head"><div><h1 id="content-studio-title">{newWorkspace ? 'New workspace' : 'Brand knowledge'}</h1><p>{newWorkspace ? 'Describe the brand. You can finish it later in Brand knowledge.' : 'Who the brand is, how it sounds and what it sells. Every research brief, report and asset uses it.'}</p></div></div>}
    {view === 'knowledge' && renderResearchProfiles && !newWorkspace && <div className={shellNavigation ? 'people-tabs cs-knowledge-tabs' : 'cs-subtabs'} role="tablist" aria-label="Brand knowledge sections"><button type="button" role="tab" aria-selected={knowledgeTab !== 'profiles'} className={knowledgeTab !== 'profiles' ? 'active' : ''} onClick={() => onKnowledgeTabChange?.('workspace')}>Brand</button><button type="button" role="tab" aria-selected={knowledgeTab === 'profiles'} className={knowledgeTab === 'profiles' ? 'active' : ''} onClick={() => onKnowledgeTabChange?.('profiles')}>Product research profiles</button></div>}
    {view === 'knowledge' && (knowledgeTab !== 'profiles' || !renderResearchProfiles || newWorkspace) && <BrandKnowledge key={`${workspaceId}:${newWorkspace ? 'new' : 'edit'}`} workspace={newWorkspace ? null : workspace} pageHeading grouped={semrush} nameLocked={singleWorkspace && !newWorkspace} editions={catalog.editions} api={api} action={action} disabled={disabled} hideEdition={web} showHeading={!shellNavigation} onCancel={() => setNewWorkspace(false)} onSaved={(saved, created) => { setNewWorkspace(false); if (created && saved?.id) onWorkspaceCreated?.(saved); }} renderBrandImages={renderBrandImages} />}
    {view === 'knowledge' && knowledgeTab === 'profiles' && renderResearchProfiles && !newWorkspace && renderResearchProfiles()}
  </section>;
}

// `showCosts`: the state carries money for this role, so each program says what its last run cost.
function ResearchPrograms({ workflows = [], workspace, capabilities = {}, gates = {}, canEdit = true, canImport = true, askAdmin = 'an admin', onNotice, focusRunId, onRunFocused, programs, datasets, runs, selectedRun, assets, disabled, api, action, onStart, onSelectRun, onUseAsset, onViewAsset, onCollect, onOpenSheets, showCosts = false, programRequest = null, onProgramRequestHandled, promptChanges = [], onContext }) {
  const viewer = useViewer();
  const confirm = useConfirm();
  const guard = useUnsavedGuard();
  const guardKey = useId();
  // A program's newest finished search (quick scans are separate), with its recorded cost, reports included.
  const lastRunLine = (program) => {
    const last = runs.filter((run) => run.programId === program.id && !isQuickScan(run) && !['queued', 'running'].includes(run.status)).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0];
    if (!last || !showCosts || !gates.seeCosts) return '';
    return researchRunCost(last).map(([label, value]) => `${label} ${value}`).join(' · ');
  };
  const [editing, setEditing] = useState(!programs.length && canEdit);
  const [draft, setDraft] = useState(() => emptyProgram(workspace?.id));
  const [websiteDraft, setWebsiteDraft] = useState(null);
  const [websiteWorking, setWebsiteWorking] = useState(false);
  const [websiteKey, setWebsiteKey] = useState(0);
  // The form as it was opened (a blank program, Ask AI's draft, a saved program), so Close, New program, another draft and
  // leaving the page ask before typed changes are thrown away.
  const baseline = useRef(null);
  if (baseline.current === null) baseline.current = JSON.stringify(draft);
  const load = (next) => { baseline.current = JSON.stringify(next); setDraft(next); setWebsiteDraft(null); setWebsiteWorking(false); setWebsiteKey((key) => key + 1); };
  function applyWebsiteDraft(result) {
    const platforms = { x: 'x', 'linkedin-profile': 'linkedin', reddit: 'reddit' };
    setDraft((current) => ({
      ...fillEmptyFields(current, { name: result.about.name, query: result.about.focus }),
      sourceGroups: current.sourceGroups.map((group) => {
        const suggestions = result.sources[platforms[group.sourceId]];
        if (!suggestions?.length || (Array.isArray(group.targets) ? group.targets.length : group.targets?.trim())) return group;
        return { ...group, enabled: true, targets: suggestions.map((row) => row.target) };
      }),
    }));
    setWebsiteDraft(result);
  }
  const dirty = editing && canEdit && JSON.stringify(draft) !== baseline.current;
  useEffect(() => { guard.set(guardKey, dirty); }, [dirty]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => guard.set(guardKey, false), []); // eslint-disable-line react-hooks/exhaustive-deps
  const mayDiscard = async () => !dirty || confirm({ title: 'Discard this program’s changes?', lines: ['What you changed in the form isn’t saved yet.'], confirmLabel: 'Discard', cancelLabel: 'Keep editing', tone: 'danger' });
  // The program this page opens on: the program of the run being shown (opened from the Trend board, Home or Ask AI),
  // else the one this person chose last, else the newest (the rule every Find new trends uses).
  const runProgramId = (run) => (run?.programId && programs.some((program) => program.id === run.programId) ? run.programId : '');
  const [selectedProgramId, setSelectedProgramIdState] = useState(() => runProgramId(selectedRun) || defaultProgram(programs, { lastId: lastProgramId(viewer) })?.id || '');
  const setSelectedProgramId = (id) => { setSelectedProgramIdState(id); rememberProgram(viewer, id); };
  // A run opened while this page shows follows the same rule, without changing the program this person chose last.
  useEffect(() => { const id = runProgramId(selectedRun); if (id) setSelectedProgramIdState(id); }, [selectedRun?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [datasetIds, setDatasetIds] = useState([]);
  const [inputMode, setInputMode] = useState('collect');
  const [formError, setFormError] = useState('');
  // The section of the form to bring into view once it's drawn ({ id, key }: Workbench → Edit research program).
  const [focusSection, setFocusSection] = useState(null);
  useEffect(() => {
    if (!focusSection || !editing) return undefined;
    const timer = setTimeout(() => {
      const heading = document.getElementById(`cs-group-${focusSection.id}-title`);
      // revealSection scrolls the page's own scroll area only; scrollIntoView also shifted the frame up under the top bar.
      revealSection(heading?.closest('section'));
      if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
    }, 40);
    return () => clearTimeout(timer);
  }, [focusSection?.key, editing]); // eslint-disable-line react-hooks/exhaustive-deps
  // Another program from the editor's picker: unsaved changes are asked about first.
  async function switchProgram(id) {
    const target = programs.find((program) => program.id === id);
    if (!target || target.id === draft.id || !(await mayDiscard())) return;
    setSelectedProgramId(target.id); onSelectRun(''); edit(target);
  }
  // New › Research program (the sidebar, ⌥⌘N, the palette): a blank program form, once per request. Ask AI's program
  // draft ({ kind: 'draft', draft }) opens the same form filled in; nothing is saved until Save is pressed. Ask AI's
  // program card, Open button and [[Program]] links ({ kind: 'open', programId }) select that program, for any role
  // that sees this page. Each request is handed back once taken, so coming back to this page later doesn't replay it.
  const handledProgramRequest = useRef(null);
  useEffect(() => {
    if (!['new', 'draft', 'open', 'edit'].includes(programRequest?.kind) || !programRequest.key || handledProgramRequest.current === programRequest.key) return;
    handledProgramRequest.current = programRequest.key;
    onProgramRequestHandled?.(programRequest.key);
    // { kind: 'edit', programId, section? }: Home's program drawer "Open full page", the Research programs page's Edit and
    // Workbench → Edit research program open that program's editor here, at that section of the form. The same program
    // already open in the editor just moves to the section, keeping what was typed.
    if (programRequest.kind === 'edit' && canEdit) {
      const target = programs.find((program) => program.id === programRequest.programId);
      if (!target) { onNotice?.('That research program isn’t in this workspace. It may be in another workspace, or it was removed.'); return; }
      const section = String(programRequest.section || '');
      if (editing && draft.id === target.id) { setFocusSection({ id: section || 'basics', key: programRequest.key }); return; }
      const open = () => { setSelectedProgramId(target.id); onSelectRun(''); edit(target); setFocusSection({ id: section || 'basics', key: programRequest.key }); };
      if (!dirty) open(); else Promise.resolve(mayDiscard()).then((ok) => { if (ok) open(); });
      return;
    }
    if (programRequest.kind === 'open' || programRequest.kind === 'edit') {
      const id = programRequest.programId;
      if (!programs.some((program) => program.id === id)) { onNotice?.('That research program isn’t in this workspace. It may be in another workspace, or it was removed.'); return; }
      const collection = datasets.find((row) => row.id === programRequest.datasetId && (!row.programId || row.programId === id));
      const show = () => {
        setSelectedProgramId(id); setEditing(false); onSelectRun('');
        if (collection) { setInputMode('reuse'); setDatasetIds([collection.id]); }
      };
      if (!dirty) show(); else Promise.resolve(mayDiscard()).then((ok) => { if (ok) show(); });
      return;
    }
    if (!canEdit) { onNotice?.(`Only an admin can set up research programs. Ask ${askAdmin}.`); return; }
    if (!workspace?.id) { onNotice?.('Create a workspace in Brand knowledge first.'); return; }
    const next = programRequest.kind === 'draft' ? programFromDraft(workspace.id, programRequest.draft) : emptyProgram(workspace.id);
    const open = () => { load(next); baseUpdatedAt.current = ''; setEditing(true); setFormError(''); };
    if (!dirty) open(); else Promise.resolve(mayDiscard()).then((ok) => { if (ok) open(); });
  }, [programRequest?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const selectedProgram = programs.find((program) => program.id === selectedProgramId) || defaultProgram(programs, { lastId: lastProgramId(viewer) });
  const datasetChoices = datasets.filter((dataset) => !dataset.programId || dataset.programId === selectedProgram?.id);
  const selectedDatasetIds = datasetChoices.filter((dataset) => datasetIds.includes(dataset.id)).map((dataset) => dataset.id);
  // Quick scans from Ask AI list with the program they were sized from (or with every program when that one is gone).
  const programRuns = runs.filter((run) => !selectedProgram || run.programId === selectedProgram.id || (isQuickScan(run) && !programs.some((program) => program.id === run.programId)));
  const activeRun = selectedRun || programRuns[0];
  const { canStart = true, seeCosts = true } = gates;
  useEffect(() => { onContext?.({ run: activeRun ? activeRun.title || selectedProgram?.name || 'Research run' : '', folder: selectedProgram?.name ? `Research program “${selectedProgram.name}”` : '' }); }, [activeRun?.id, activeRun?.title, selectedProgram?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // The saved program's updatedAt when the form opened: Save sends it, so a save over someone else's newer one is refused.
  const baseUpdatedAt = useRef('');
  function edit(program) {
    load(programDraft(program, workspace?.id)); baseUpdatedAt.current = program.updatedAt || ''; setEditing(true); setFormError('');
  }
  async function save(event) {
    event.preventDefault(); setFormError('');
    if (websiteWorking) return;
    if (!workspace?.id) { setFormError('Create a workspace in Brand knowledge first.'); return; }
    if (!draft.name.trim()) { setFormError('Name this research program.'); return; }
    if (draft.window.startDate && draft.window.endDate && draft.window.startDate > draft.window.endDate) { setFormError('Choose an end date on or after the start date.'); return; }
    const savedSchedule = programs.find((program) => program.id === draft.id)?.schedule;
    if (draft.schedule.enabled && draft.schedule.frequency !== 'manual' && !savedSchedule?.enabled) {
      const ok = await confirm({
        title: `Turn on scheduled runs for “${draft.name}”?`,
        lines: [`${scheduleSummary(draft.schedule)}.`, ...researchCostLinesFrom(null, draft, { codex: capabilities.aiProvider === 'codex', editorial: capabilities.editorialTrends })],
        confirmLabel: 'Turn on schedule',
      });
      if (!ok) return;
    }
    const payload = programPayload(draft, workspace.id, { baseUpdatedAt: draft.id ? baseUpdatedAt.current : '' });
    const result = await action('Saving research program', () => api.saveResearchProgram(payload), 'Research program saved.');
    const program = result?.program || result;
    if (program?.id) { setSelectedProgramId(program.id); setEditing(false); }
  }
  return <div className="cs-research"><SectionHeading page title="Research programs" detail="Repeatable listening, with a human decision between discovery and reporting." action={canEdit ? <Button type="button" disabled={disabled || !workspace} onClick={async () => { if (!(await mayDiscard())) return; load(emptyProgram(workspace.id)); baseUpdatedAt.current = ''; setEditing(true); setFormError(''); }}><Plus size={15} />New program</Button> : null} />
    {!programs.length && canImport && <SetupShare api={api} mode="import" onImported={(done) => {
      // The banner unmounts once programs exist, so confirm here and show the imported program, not the blank form.
      if (done?.programIds?.[0]) setSelectedProgramId(done.programIds[0]);
      setEditing(false); setFormError('');
      onNotice?.(`Imported ${done?.fileName || 'the setup'}${done?.apifyTokenSaved ? ' and saved the Apify token' : ''}. Next: Settings → Writing & research → Check Claude, then start with a small run.`);
    }} />}
    {editing && canEdit ? <form className="cs-panel cs-program-editor" onSubmit={save}><div className="cs-panel-title"><div><h3>{draft.id ? 'Edit research program' : 'Build your listening brief'}</h3><p>Save the sources and boundaries once. Each run keeps a separate evidence snapshot.</p></div><div className="cs-editor-tools">{draft.id && programs.length > 1 && <label className="cs-program-pick"><span className="sr-only">Program to edit</span><select aria-label="Program to edit" value={draft.id} disabled={disabled} onChange={(event) => switchProgram(event.target.value)}>{programs.map((program) => <option key={program.id} value={program.id}>{program.name || 'Untitled program'}</option>)}</select></label>}{programs.length > 0 && <Button type="button" className="cs-quiet" onClick={async () => { if (await mayDiscard()) setEditing(false); }}>Close</Button>}</div></div><fieldset disabled={disabled}>
      {!draft.id && <WebsiteSetup key={websiteKey} api={api} mode="program" wantBrand={false} focus={draft.query} disabled={disabled} onWorking={setWebsiteWorking} onDraft={applyWebsiteDraft} result={websiteDraft} />}
      <ProgramEditorFields idPrefix="cs" grouped draft={draft} setDraft={setDraft} officialSocialAccounts={workspace?.officialSocialAccounts} capabilities={capabilities} api={api} onEdit={() => setFormError('')} />
      {formError && <div className="cs-alert" role="alert">{formError}</div>}<div className="cs-form-actions"><span>{draft.schedule.enabled && draft.schedule.frequency !== 'manual' ? 'Saving enables future runs with the limits above. No run starts immediately.' : 'Saving keeps automatic runs off. You can start research whenever you are ready.'}</span><Button type="submit" disabled={websiteWorking}>Save research program<Check size={15} /></Button></div>
    </fieldset></form> : selectedProgram ? <div className="cs-research-layout"><aside className="cs-panel cs-program-list"><div className="cs-panel-title"><h3>Saved programs</h3><Badge>{programs.length}</Badge></div>{programs.map((program) => <button type="button" key={program.id} className={`cs-program-choice ${selectedProgram.id === program.id ? 'selected' : ''}`} onClick={() => { setSelectedProgramId(program.id); onSelectRun(''); }}><strong>{program.name}</strong><small>{list(program.sourceGroups).filter((group) => group.enabled).reduce((sum, group) => sum + list(group.targets).length, 0)} targets · {program.query || 'Source-led research'}</small>{lastRunLine(program) && <small className="cs-program-cost">{lastRunLine(program)}</small>}</button>)}</aside><div className="cs-research-main"><section className="cs-panel"><div className="cs-panel-title"><div><h3>{selectedProgram.name}</h3><p>{selectedProgram.query || 'Follow the accounts and communities in this program.'}</p></div>{canEdit && <Button type="button" className="cs-quiet" disabled={disabled} onClick={() => edit(selectedProgram)}>Edit program</Button>}</div><div className="cs-program-scope">{list(selectedProgram.sourceGroups).filter((group) => group.enabled).map((group) => <SourcePill key={group.id}>{group.name} · {list(group.targets).length || 'topic'}</SourcePill>)}<SourcePill>{programWindowLabel(selectedProgram)}</SourcePill></div><ProgramSchedule program={selectedProgram} disabled={disabled} seeCosts={seeCosts} automatedBy={workflows.find((flow) => flow.status !== 'paused' && flow.steps?.[0]?.programId === selectedProgram.id && flow.trigger?.kind === 'schedule')?.name || ''} onToggle={canEdit && (() => action(selectedProgram.schedule?.enabled ? 'Pausing schedule' : 'Enabling schedule', () => api.saveResearchProgram({ ...selectedProgram, schedule: { ...selectedProgram.schedule, enabled: !selectedProgram.schedule?.enabled } }), selectedProgram.schedule?.enabled ? 'Schedule paused. A running research task is not cancelled.' : 'Schedule enabled for its next run time.'))} />{canStart && <fieldset className="cs-run-input" disabled={disabled}><legend>Evidence for this run</legend><div className="cs-choice-row"><label><input type="radio" name="cs-evidence-mode" value="collect" checked={inputMode === 'collect'} onChange={() => setInputMode('collect')} />Collect configured sources</label><label><input type="radio" name="cs-evidence-mode" value="reuse" checked={inputMode === 'reuse'} onChange={() => setInputMode('reuse')} />Use saved collections</label></div>{inputMode === 'reuse' && <div className="cs-dataset-picker">{datasetChoices.length ? datasetChoices.map((dataset) => <label className="cs-check" key={dataset.id}><input type="checkbox" checked={datasetIds.includes(dataset.id)} onChange={(event) => setDatasetIds((ids) => event.target.checked ? [...ids, dataset.id] : ids.filter((id) => id !== dataset.id))} /><span><strong>{dataset.name || dataset.title || 'Saved collection'}</strong><small>{number(dataset.itemCount)} items · {dataset.platform || 'import'}</small></span></label>) : <p>No saved collections are available for this program. <button className="cs-text-button" type="button" onClick={onCollect}>Collect evidence</button></p>}</div>}{inputMode === 'collect' && <ProgramEstimate draft={selectedProgram} api={api} />}<div className="cs-run-cost"><div>{seeCosts && <span>{inputMode === 'collect' ? `Collection cap ${money(selectedProgram.budgets?.collectionUsd)} · ` : 'Existing evidence · '}AI budget {money(selectedProgram.budgets?.aiUsd)}</span>}<small>{selectedProgram.autoApproveThemes ? 'Themes are approved automatically, so the run goes straight from discovery to tagging and reports.' : 'Discovery pauses for you to review themes before classification and reports.'}</small></div><Button type="button" disabled={!workspace || (inputMode === 'reuse' ? !selectedDatasetIds.length : !list(selectedProgram.sourceGroups).some((group) => group.enabled))} onClick={() => onStart(selectedProgram, inputMode === 'reuse' ? selectedDatasetIds : [])}>Start research<Search size={15} /></Button></div></fieldset>}</section>
      {activeRun && <RunDetail promptChanges={promptChanges} run={activeRun} program={programs.find((program) => program.id === activeRun.programId) || null} focus={focusRunId === activeRun.id} onFocused={onRunFocused} assets={assetsForRun(assets, activeRun)} capabilities={capabilities} gates={gates} api={api} action={action} disabled={disabled} onUseAsset={onUseAsset} onViewAsset={onViewAsset} onOpenSheets={onOpenSheets} />}
      {programRuns.length > 1 && <div className="cs-history"><h4>Run history</h4>{programRuns.map((run) => <button type="button" className={`${activeRun?.id === run.id ? 'selected' : ''}${isQuickScan(run) ? ' is-quick' : ''}`} key={run.id} onClick={() => onSelectRun(run.id)}>{isQuickScan(run) ? <span className="cs-history-quick"><strong><Zap size={12} aria-hidden="true" />Quick scan</strong><span>{quickScanLine(run)}</span><small>{formatDate(run.createdAt)}</small></span> : <span>{formatDate(run.createdAt)}</span>}<Status value={run.status} /></button>)}</div>}
    </div></div> : (canEdit ? <EmptyState icon={Search} title="Build your first listening program" detail="Save a source list and research question to begin." action="Create program" onAction={() => setEditing(true)} /> : <EmptyState icon={Search} title="No research programs yet" detail={`Ask ${askAdmin} to set up a research program. You can start runs and review trends once it’s saved.`} />)}
  </div>;
}


// automatedBy: the name of a workflow that runs this program on its own schedule, which locks the program's schedule.
function ProgramSchedule({ program, disabled, seeCosts = true, onToggle, automatedBy = '' }) {
  if (automatedBy) return <section className="cs-program-schedule enabled" aria-label="Program schedule"><div className="cs-schedule-summary"><CalendarClock size={19} aria-hidden="true" /><div><strong>Scheduled by the workflow</strong><p>Automated by “{automatedBy}”. Change when it runs in Workflows.</p></div></div></section>;
  const schedule = { ...emptySchedule(), ...program.schedule };
  const recurring = schedule.frequency !== 'manual';
  const nextRun = schedule.enabled ? scheduledDate(schedule.nextRunAt, schedule.timeZone) : '';
  return <section className={`cs-program-schedule ${schedule.enabled ? 'enabled' : ''}`} aria-label="Program schedule">
    <div className="cs-schedule-summary"><CalendarClock size={19} aria-hidden="true" /><div><strong>{recurring ? schedule.enabled ? 'Schedule is on' : 'Schedule is paused' : 'Run on demand'}</strong><p>{scheduleSummary(schedule)}</p>{recurring && <small>{programWindowLabel(program)}{seeCosts ? ` · Collection ${money(program.budgets?.collectionUsd)} + AI ${money(program.budgets?.aiUsd)} per run` : ''}</small>}</div>{recurring && onToggle && <Button type="button" className="cs-quiet" disabled={disabled} onClick={onToggle}>{schedule.enabled ? 'Pause schedule' : 'Resume schedule'}</Button>}</div>
    {recurring && <div className="cs-schedule-status">{nextRun && <p><strong>Next run:</strong> {nextRun}</p>}{schedule.lastError && <p className="cs-schedule-error" role="alert">{schedule.enabled ? 'Last run' : 'Schedule paused'}: {schedule.lastError}</p>}{schedule.skippedReason && <p>{schedule.skippedReason}</p>}<p>Keep the app or server running. Themes still need your review before reports are created.</p></div>}
  </section>;
}

// `program` is the run's saved research program (for the Write reports estimate), or null.
function RunDetail({ run, program = null, focus = false, onFocused, assets, capabilities = {}, gates = {}, api, action, disabled, onUseAsset, onViewAsset, onOpenSheets, onOpenParentRun, promptChanges = [] }) {
  const panelRef = useRef(null);
  const viewer = useViewer();
  const confirm = useConfirm();
  const [checking, setChecking] = useState(false); // the estimate is being read for a confirmation
  useEffect(() => { if (!focus) return; panelRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }); onFocused?.(); }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps
  const [themes, setThemes] = useState([]);
  const [themeError, setThemeError] = useState('');
  const [retryBudget, setRetryBudget] = useState(String(run.maxBudgetUsd ?? run.budgets?.aiUsd ?? ''));
  const [retryError, setRetryError] = useState('');
  const [published, setPublished] = useState(null);
  useEffect(() => { setPublished(null); }, [run.id]);
  const delivery = run.googleDelivery || published;
  const folderUrl = safeMarkdownUrl(delivery?.folderUrl);
  useEffect(() => { setRetryBudget(String(run.maxBudgetUsd ?? run.budgets?.aiUsd ?? '')); setRetryError(''); }, [run.id, run.maxBudgetUsd, run.budgets?.aiUsd]);
  const incomingThemes = list(run.themes);
  const themeVersion = JSON.stringify(incomingThemes);
  // Each box starts from the team's recorded Yes or Skip (run.decisions, from Trends, the board, Home or Ask AI): only a
  // Yes is ticked, as Write reports skips undecided trends. A decision made since keeps the box in step; edited names stay.
  const decisions = run.decisions || {};
  const decisionVersion = JSON.stringify(decisions);
  const seenDecisions = useRef({});
  useEffect(() => { seenDecisions.current = decisions; setThemes(incomingThemes.map((theme) => ({ ...theme, selected: decisions[theme.id] === 'approved' }))); setThemeError(''); }, [run.id, themeVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const before = seenDecisions.current; seenDecisions.current = decisions;
    setThemes((current) => current.map((theme) => ((before[theme.id] || '') === (decisions[theme.id] || '') ? theme : { ...theme, selected: decisions[theme.id] === 'approved' })));
  }, [decisionVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const jobs = list(run.jobs).length ? run.jobs : list(run.deliverables);
  const complete = jobs.filter((job) => ['succeeded', 'completed'].includes(job.status)).length;
  const { seeCosts = true, canApprove = true, canCancel = true, canRetry = true, canExport = true, canPublish = true } = gates;
  const codex = capabilities.aiProvider === 'codex';
  const parentRunId = run.themeId && run.researchRunId;
  // Write reports: the estimate first (the same words as Simple and Ask AI), and a plain line when the ticks overrule the
  // team's Skip. This panel sends edited names and descriptions, so it keeps its own payload.
  async function approve() {
    if (!canApprove || checking || run.editorialFlow) return;
    const selected = themes.filter((theme) => theme.selected);
    if (!selected.length) { setThemeError('Say yes to at least one trend.'); return; }
    if (selected.some((theme) => !text(theme.name).trim())) { setThemeError('Give each trend you’re writing a clear name.'); return; }
    const overruled = selected.filter((theme) => decisions[theme.id] === 'passed').length;
    const skipped = themes.length - selected.length;
    setChecking(true);
    let cost = [];
    try { cost = seeCosts ? [await reportCostLine({ api, run, program, count: selected.length })] : []; } finally { setChecking(false); }
    const ok = await confirm({ title: `Write reports for ${plural(selected.length, 'trend')}?`, lines: [...cost, 'Each one gets a trends report and an editorial toolkit.', overruled ? `${plural(overruled, 'trend')} the team skipped will be written anyway.` : '', skipped ? `${plural(skipped, 'trend')} will be skipped.` : '', codex ? CODEX_UNCAPPED : ''], items: selected.map((theme) => theme.name).slice(0, 12), confirmLabel: 'Write reports' });
    if (!ok) return;
    await action('Writing reports', async () => {
      await api.approveResearchThemes({ runId: run.id, themes: selected.map(({ selected: _, ...theme }) => theme) });
      return api.continueResearchRun({ runId: run.id });
    });
  }
  // Retry: the prompt question first (only when a prompt changed), then the budget, so the last Cancel always stops it.
  async function retry() {
    if (seeCosts && (!Number.isFinite(Number(retryBudget)) || Number(retryBudget) <= 0)) { setRetryError('Enter the total budget to authorize for this retry.'); return; }
    const newer = newerPromptsFor(run, promptChanges);
    const refreshPrompts = newer.length > 0 && await confirm(newestPromptsQuestion(newer));
    const ok = await confirm({ title: 'Retry the unfinished outputs?', lines: [seeCosts ? `This authorizes up to ${money(Number(retryBudget))} in total for the run, including what it already used. Finished outputs aren’t made again.` : 'Finished outputs aren’t made again.', refreshPrompts ? 'The unfinished steps use the newest prompts.' : '', codex ? CODEX_UNCAPPED : ''], confirmLabel: 'Retry' });
    if (!ok) return;
    await action('Retrying unfinished work', () => api.retryStudioRun({ runId: run.id, ...(seeCosts ? { maxBudgetUsd: Number(retryBudget) } : {}), ...(refreshPrompts ? { refreshPrompts: true } : {}) }));
  }
  async function cancel() {
    if (await confirm({ title: 'Cancel this run?', lines: ['Finished outputs are kept, and you can retry the rest later.'], confirmLabel: 'Cancel run', cancelLabel: 'Keep it running', tone: 'danger' })) await action('Cancelling run', () => api.cancelStudioRun({ runId: run.id }));
  }
  const decidedBy = (id) => { const by = run.decisionsBy?.[id]; const decision = decisions[id]; return by?.name && ['approved', 'passed'].includes(decision) ? `${decision === 'passed' ? 'Skipped' : 'Approved'} by ${by.name}` : decision === 'approved' ? 'Approved' : decision === 'passed' ? 'Skipped' : 'Needs your OK'; };
  return <section ref={panelRef} className="cs-panel cs-run-detail" aria-label="Run progress"><div className="cs-panel-title"><div><span className="cs-eyebrow">{isQuickScan(run) ? 'QUICK SCAN' : run.runKind === 'research' || run.programId ? 'RESEARCH RUN' : 'CONTENT RUN'}</span><h3>{run.title || run.name || run.source?.title || 'Current run'}</h3><p>{friendlyMessage(run.message) || readable(run.stage || run.status)}</p></div><Status value={run.status} /></div>
    <div className="cs-run-meta">{isQuickScan(run) && <span>Quick scan · {quickScanLine(run)}</span>}<span>Started {formatDate(run.createdAt)}</span>{run.model && <span>{run.model}</span>}{seeCosts && ((run.runKind === 'research' || run.type === 'research' || run.programId) ? researchRunCost(run).map(([label, value]) => <span key={label}>{label} {value}</span>) : <>
      {Number.isFinite(run.costUsd) && <span>Recorded cost {money(run.costUsd)}</span>}{Number.isFinite(run.reservedUsd) && <span>Reserved budget {money(run.reservedUsd)}</span>}
    </>)}</div>
    {(run.counts || run.discoveryProgress || run.assignmentProgress) && <div className="cs-research-progress">{Number.isFinite(run.counts?.retained) && <div><strong>{number(run.counts.retained)}</strong><span>Retained evidence items</span></div>}{[['discoveryProgress', 'Discovery batches'], ['assignmentProgress', 'Classification batches']].map(([key, label]) => run[key] && <div key={key}><strong>{number(run[key].completed)} / {number(run[key].total)}</strong><span>{label}</span></div>)}{onOpenSheets && run.counts?.retained > 0 && <Button type="button" className="cs-quiet cs-open-sheets" onClick={() => onOpenSheets(run.id)}><Sheet size={14} aria-hidden="true" />Open in Sheets</Button>}</div>}{list(run.warnings).length > 0 && <div className="cs-run-warnings">{run.warnings.map((warning, index) => <p key={index}>{warning}</p>)}</div>}
    {isQuickScan(run) && list(run.discoveredThemes).some((theme) => theme.breakingNews) && <section className="cs-run-warnings" aria-label="Possible breaking news">
      {list(run.discoveredThemes).filter((theme) => theme.breakingNews).map(({ id, breakingNews: news }) => <article key={id}>
        <strong>Possible breaking news · {news.headline}</strong><p>{news.development}</p>
        {list(news.sources).filter((source) => /^https:\/\//i.test(source.url)).map((source, index) => <p key={source.url}><a href={source.url} target="_blank" rel="noreferrer">Source {index + 1}</a></p>)}
      </article>)}
    </section>}
    {run.error && <div className="cs-alert" role="alert">{friendlyMessage(run.error) || 'This run needs attention.'}</div>}
    {jobs.length > 0 && <><div className="cs-progress-label"><span>{complete} of {jobs.length} outputs complete</span><small>Actual output status</small></div><progress value={complete} max={jobs.length} aria-label="Completed outputs" /><div className="cs-job-list">{jobs.map((job, index) => <div key={job.id || index}><span className="cs-job-state">{['succeeded', 'completed'].includes(job.status) ? <Check size={14} /> : job.status === 'running' ? <LoaderCircle size={14} className="spin" /> : <span />}</span><div><strong>{job.label || job.title || job.deliverableId || `Output ${index + 1}`}</strong>{job.error && <p>{typeof job.error === 'string' ? job.error : job.error.message}</p>}</div><Status value={job.status} /></div>)}</div></>}
    {run.status === 'awaiting-review' && !run.editorialFlow && <div className="cs-theme-review"><div className="cs-field-heading"><h4>Needs your OK</h4><p>Each box starts from the team’s Yes or Skip on the Trend board. Edit a name or description if you like; only the trends you tick get a trends report and an editorial toolkit.</p></div>{themes.length ? themes.map((theme, index) => <article key={theme.id} className={`cs-theme-card ${theme.selected ? 'selected' : ''}`}><label className="cs-check"><input type="checkbox" checked={theme.selected} disabled={disabled} onChange={(event) => setThemes((current) => current.map((item, i) => i === index ? { ...item, selected: event.target.checked } : item))} /><span>Write “{text(theme.name).trim() || `Trend ${index + 1}`}”<small className="cs-theme-decided">{decidedBy(theme.id)}</small></span><Badge>{number(theme.evidenceCount ?? list(theme.evidenceIds).length)} sources</Badge></label><ThemeScore theme={theme} /><Field id={`cs-theme-name-${index}`} label="Trend name"><input id={`cs-theme-name-${index}`} value={theme.name || ''} maxLength={160} disabled={disabled} onChange={(event) => setThemes((current) => current.map((item, i) => i === index ? { ...item, name: event.target.value } : item))} /></Field><Field id={`cs-theme-description-${index}`} label="Description"><textarea id={`cs-theme-description-${index}`} rows={2} value={theme.description || ''} maxLength={5000} disabled={disabled} onChange={(event) => setThemes((current) => current.map((item, i) => i === index ? { ...item, description: event.target.value } : item))} /></Field>{list(theme.evidenceIds).length > 0 && <details className="cs-theme-evidence"><summary>Source references ({theme.evidenceIds.length})</summary><div>{theme.evidenceIds.map((id) => <code key={id}>{id}</code>)}</div></details>}</article>) : <p>No trends were found. Adjust the program or add stronger evidence before another run.</p>}{themeError && <p className="cs-alert" role="alert">{themeError}</p>}{canApprove && <Button type="button" disabled={disabled || checking || !themes.length} onClick={approve}>{checking ? <LoaderCircle className="spin" size={15} aria-hidden="true" /> : null}Write reports<ArrowRight size={15} /></Button>}</div>}
    {assets.length > 0 && <div className="cs-run-assets"><h4>Saved outputs</h4>{assets.map((asset) => <article key={asset.id}><span className="cs-mini-icon">{asset.kind === 'image' ? <ImageIcon size={17} /> : <FileText size={17} />}</span><div><strong>{asset.title || 'Generated asset'}</strong><small>{asset.channel || asset.format || asset.kind}</small></div>{onViewAsset && <Button type="button" className="cs-quiet" onClick={() => onViewAsset(asset)}>Review</Button>}{onUseAsset && asset.kind !== 'image' && <Button type="button" className="cs-quiet" disabled={disabled} onClick={() => onUseAsset(asset)}>Create content<ArrowRight size={13} /></Button>}</article>)}</div>}
    {program && !isQuickScan(run) && ['succeeded', 'partial'].includes(run.status) && canCall(viewer, 'readProgramInfluencers') && typeof api.readProgramInfluencers === 'function' && <ProgramInfluencers key={run.id} api={api} programId={program.id} runId={run.id} />}
    <div className="cs-run-actions">{!TERMINAL.has(run.status) && canCancel && <Button type="button" className="cs-quiet" disabled={disabled} onClick={cancel}><Square size={12} />Cancel run</Button>}{['failed', 'partial', 'cancelled'].includes(run.status) && canRetry && (parentRunId ? <div className="cs-retry-control">
      <small>The research run sets the budget for its reports.</small>
      {onOpenParentRun && <Button type="button" className="cs-quiet" onClick={() => onOpenParentRun(parentRunId)}>Open research run<ArrowRight size={14} /></Button>}
    </div> : <div className="cs-retry-control">{seeCosts && <Field id={`cs-retry-budget-${run.id}`} label="Total retry budget (USD)" hint="Includes earlier usage and reserved costs. Increase deliberately if more budget is needed."><input id={`cs-retry-budget-${run.id}`} type="number" min="0.01" max="1000" step="0.01" value={retryBudget} disabled={disabled} onChange={(event) => { setRetryBudget(event.target.value); setRetryError(''); }} /></Field>}<Button type="button" disabled={disabled} onClick={retry}><RefreshCw size={14} />Retry unfinished outputs</Button>{retryError && <p role="alert">{retryError}</p>}</div>)}{assets.length > 0 && canExport && <Button type="button" className="cs-quiet" disabled={disabled} onClick={() => action('Exporting run', () => api.exportStudioRun({ runId: run.id }), 'Run exported with its source metadata and manifest.')}><Download size={14} />Export run</Button>}{assets.length > 0 && canPublish && capabilities.googlePublishConfigured && <Button type="button" className="cs-quiet" disabled={disabled} onClick={async () => { const result = await action('Publishing to Google Drive', () => api.publishStudioRun({ runId: run.id })); if (result) setPublished(result); }}><Upload size={14} />Publish to Google Drive</Button>}<small>Generated drafts stay here for review.</small></div>{(delivery || run.deliveryMessage) && <div className="cs-delivery-receipt"><strong>{run.deliveryMessage || `Google Drive delivery: ${readable(delivery.status)}`}</strong>{folderUrl && <MarkdownContent>{`[Open Google Drive folder](${folderUrl})`}</MarkdownContent>}</div>}
  </section>;
}

// What an attached report is, in the Library's words.
const REPORT_KIND = { 'evidence-report': 'Trends report', 'editorial-toolkit': 'Editorial toolkit', 'scan-report': 'Quick scan report' };
function CreateContent({ workspace, catalog, catalogLoading, capabilities, sourceDraft, startMode = null, reports, runs, selectedRun, focusRunId, onRunFocused, assets, api, action, disabled, onUseReport, onCreated, onSelectRun, onViewAsset, onSettings, onOpenParentRun, askAdmin = 'an admin', promptChanges = [], gates = {} }) {
  const confirm = useConfirm();
  const [step, setStep] = useState(0);
  const [source, setSource] = useState({ kind: 'text', title: '', text: '', evidence: [] });
  const [deliverableIds, setDeliverableIds] = useState([]);
  const [imageVariants, setImageVariants] = useState(3);
  const [budget, setBudget] = useState('5.00');
  const [formError, setFormError] = useState('');
  const [channel, setChannel] = useState('all');
  const [showAllFormats, setShowAllFormats] = useState(false);
  const [mode, setMode] = useState('paste');
  const [googleUrl, setGoogleUrl] = useState('');
  // A report handed over (the Library, the Trend board, Use a report) stays attached as itself: its title, what kind of
  // report it is and its source records, with Replace and Remove. Edits to the brief below are what the drafts use; the
  // report's sources stay attached and the report itself doesn't change.
  const [attached, setAttached] = useState(null); // { id, title, kind, evidence }
  const stepRefs = useRef([]);
  const editionId = workspace?.editionId || 'general';
  const available = list(catalog.deliverables).filter((item) => !item.editions || item.editions.includes(editionId));
  const selected = available.filter((item) => deliverableIds.includes(item.id));
  const images = selected.filter((item) => item.kind === 'image');
  const channels = [...new Set(available.map((item) => item.channel).filter(Boolean))];
  // The two report deliverables carry the names the Library, the board and the Inbox use, in every edition.
  const displayLabel = (item) => ({ 'evidence-report': 'Trends report', 'editorial-toolkit': 'Editorial toolkit' }[item.id]) || (editionId === 'semrush' ? item.semrushLabel || item.label : item.label);
  const featuredIds = ['evidence-report', 'editorial-toolkit', 'bloglong', 'social', 'enterprise', 'brand-image'];
  const filteredFormats = available.filter((item) => channel === 'all' || (channel === 'images' ? item.kind === 'image' : item.channel === channel));
  const featuredFormats = featuredIds.map(id => filteredFormats.find(item => item.id === id)).filter(Boolean);
  const compactFormats = editionId === 'semrush' && channel === 'all' && featuredFormats.length > 0;
  const visible = compactFormats && !showAllFormats ? featuredFormats : compactFormats ? [...featuredFormats, ...filteredFormats.filter(item => !featuredIds.includes(item.id))] : filteredFormats;
  const formatDescription = (item) => ({ 'evidence-report': 'A source-backed report with findings, evidence, and opportunities.', 'editorial-toolkit': 'Key messages, angles, headlines, and talking points.', bloglong: 'A complete article with source context and editorial structure.', social: 'LinkedIn posts and an X thread shaped for your audience.', enterprise: 'A practical trend brief for your sales team.', 'brand-image': 'Original campaign visuals guided by your source and brand.' }[item.id] || item.description || (item.kind === 'image' ? 'Original PNG visuals generated from your source and brand context.' : `${item.channel} · ${list(item.sections).slice(0, 2).map((section) => section.heading).join(' and ') || 'A structured, source-linked draft.'}`));
  useEffect(() => {
    if (!sourceDraft?.text) return;
    setSource({ ...sourceDraft, evidence: list(sourceDraft.evidence) }); setStep(0); setMode('paste'); setFormError('');
    const asset = sourceDraft.kind === 'report' && sourceDraft.id ? list(assets).find((row) => row.id === sourceDraft.id) : null;
    setAttached(sourceDraft.kind === 'report' && sourceDraft.id ? { id: sourceDraft.id, title: sourceDraft.title || asset?.title || 'Report', kind: REPORT_KIND[asset?.deliverableId] || 'Report', evidence: list(sourceDraft.evidence).length } : null);
  }, [sourceDraft]); // eslint-disable-line react-hooks/exhaustive-deps
  // Remove: back to a blank brief. Replace opens Use a report; picking one attaches it instead.
  function removeAttached() { setAttached(null); setSource({ kind: 'text', title: '', text: '', evidence: [] }); setMode('paste'); setFormError(''); }
  // New › Content from a report (`startMode`: { key, mode }) opens on that source mode, once per request.
  useEffect(() => { if (startMode?.key && startMode.mode) { setMode(startMode.mode); setStep(0); setFormError(''); } }, [startMode?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  function updateSource(key, value) { setSource((current) => ({ ...current, [key]: value })); setFormError(''); }
  function choose(id) { setDeliverableIds((ids) => ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id]); setFormError(''); }
  const imagesReady = capabilities.contentImagesConfigured ?? capabilities.imagesConfigured;
  function validateSource() {
    if (!source.title.trim()) { setFormError('Give the source brief a title.'); setStep(0); return false; }
    if (!source.text.trim()) { setFormError('Paste a source brief, import a document, or select a completed report.'); setStep(0); return false; }
    if (source.text.length > 250000) { setFormError('Keep the source document to 250,000 characters or fewer.'); setStep(0); return false; }
    return true;
  }
  function next() { if (!validateSource()) return; if (step === 1 && !selected.length) { setFormError('Choose at least one deliverable.'); return; } setFormError(''); setStep(Math.min(2, step + 1)); }
  async function importSource() {
    const result = await action('Importing source document', () => api.importStudioSource());
    if (result?.text) { setSource({ kind: 'text', title: result.title || 'Imported source', text: result.text, evidence: list(result.evidence) }); setAttached(null); setMode('paste'); setFormError(''); }
  }
  async function importGoogleDoc() {
    if (!/^https:\/\/docs\.google\.com\/document\/d\/[^/]+/.test(googleUrl.trim())) { setFormError('Enter a Google Docs document URL.'); return; }
    const result = await action('Reading Google document', () => api.importStudioSource({ url: googleUrl.trim() }));
    if (result?.text) { setSource({ kind: 'text', title: result.title || 'Google document', text: result.text, evidence: list(result.evidence) }); setAttached(null); setMode('paste'); setFormError(''); }
  }
  async function generate() {
    if (!workspace?.id) { setFormError('Create a workspace in Brand knowledge first.'); return; }
    if (!validateSource()) return;
    if (!selected.length) { setFormError('Choose at least one deliverable.'); setStep(1); return; }
    if (images.length && !imagesReady) { setFormError('Configure the image provider or remove image outputs before generating.'); setStep(1); return; }
    if (!Number.isFinite(Number(budget)) || Number(budget) <= 0) { setFormError('Set a positive generation budget.'); return; }
    // No per-draft estimate exists for Create content yet (follow-up: an estimateContentRun method), so the confirmation
    // names what will be made and the allowance it may use.
    const ok = await confirm({ title: `Generate ${plural(selected.length, 'draft')}?`, lines: [`This can spend up to ${money(Number(budget))} on AI${images.length ? ' and image generation' : ''}, your spending allowance for this run.`, capabilities.aiProvider === 'codex' ? CODEX_UNCAPPED : '', 'Nothing is published automatically.'], items: selected.map((item) => displayLabel(item)).slice(0, 12), confirmLabel: 'Generate drafts' });
    if (!ok) return;
    const result = await action('Starting content generation', () => api.createContentRun({ workspaceId: workspace.id, source, deliverableIds: selected.map((item) => item.id), imageVariants: Number(imageVariants), maxBudgetUsd: Number(budget) }));
    if (result) onCreated(result.run || result);
  }
  function keyStep(event, index) { const nextStep = event.key === 'ArrowRight' ? (index + 1) % 3 : event.key === 'ArrowLeft' ? (index + 2) % 3 : event.key === 'Home' ? 0 : event.key === 'End' ? 2 : null; if (nextStep !== null) { event.preventDefault(); setStep(nextStep); stepRefs.current[nextStep]?.focus(); } }
  return <div className="cs-create"><SectionHeading page title="Create content" detail="Bring the insight. Choose the outputs. Keep the source attached all the way through." />
    <div className="cs-create-layout"><section className="cs-panel cs-create-main"><div className="cs-create-steps" role="tablist" aria-label="Content creation steps">{STEPS.map((label, index) => <button type="button" role="tab" aria-label={label} key={label} id={`cs-create-tab-${index}`} aria-controls={`cs-create-panel-${index}`} aria-selected={step === index} tabIndex={step === index ? 0 : -1} ref={(node) => { stepRefs.current[index] = node; }} onClick={() => { setStep(index); setFormError(''); }} onKeyDown={(event) => keyStep(event, index)}><span aria-hidden="true">{index + 1}</span><div><strong>{label}</strong><small>{index === 0 ? 'Tell us what to explore' : index === 1 ? 'Select what to create' : 'Check details and run'}</small></div>{index < 2 && <ChevronRight size={16} aria-hidden="true" />}</button>)}</div>
      <section role="tabpanel" id="cs-create-panel-0" aria-labelledby="cs-create-tab-0" hidden={step !== 0}><div className="cs-field-heading"><h3>What is the story?</h3><p>A useful source is a report, an article, or a brief with the facts and links you want to build on.</p></div><div className="cs-source-modes"><button type="button" aria-pressed={mode === 'paste' && !attached} onClick={() => setMode('paste')}><FileText size={15} />Paste a brief</button><button type="button" disabled={disabled} onClick={importSource}><Upload size={15} />Import document</button><button type="button" aria-pressed={mode === 'report' || (Boolean(attached) && mode === 'paste')} onClick={() => setMode('report')}><BookOpen size={15} />Use a report</button><button type="button" aria-pressed={mode === 'google'} disabled={disabled || !capabilities.googleConfigured} onClick={() => setMode('google')} title={capabilities.googleConfigured ? 'Import a connected Google document' : 'Configure a Google connection in Settings'}><BookOpen size={15} />Google Doc</button></div>
        {mode === 'google' ? <div className="cs-google-import"><Field id="cs-google-document-url" label="Google document URL" hint="Uses your configured Google connection to read this document."><input id="cs-google-document-url" type="url" value={googleUrl} disabled={disabled} onChange={(event) => setGoogleUrl(event.target.value)} placeholder="https://docs.google.com/document/d/…" /></Field><Button type="button" disabled={disabled || !googleUrl.trim()} onClick={importGoogleDoc}>Read document<ArrowRight size={14} /></Button></div> : mode === 'report' ? <div className="cs-report-picker">{attached && <button type="button" className="cs-text-button cs-keep-attached" onClick={() => setMode('paste')}><ArrowLeft size={14} aria-hidden="true" />Keep “{attached.title}”</button>}{reports.length ? reports.map((report) => <button type="button" key={report.id} disabled={disabled} onClick={() => onUseReport(report)}><FileText size={18} /><span><strong>{report.title || report.name || 'Research report'}</strong><small>{Array.isArray(report.evidence) ? `${number(report.evidence.length)} source records` : report.createdAt ? `Saved ${formatDate(report.createdAt)}` : 'Saved report'}</small></span><ArrowRight size={15} /></button>) : <EmptyState icon={BookOpen} title="No completed reports in this workspace" detail="Run a research program, or paste/import a report you already have." />}</div> : <>{attached && <div className="cs-attached-report" role="group" aria-label={`Attached report: ${attached.title}`}><span className="cs-mini-icon" aria-hidden="true"><BookOpen size={18} /></span><div className="cs-attached-body"><span className="cs-source-chip">From a {attached.kind === 'Report' ? 'report' : attached.kind.toLowerCase()}</span><strong>{attached.title}</strong><small>{attached.evidence ? `${number(attached.evidence)} source records stay attached.` : 'Its sources stay attached.'} Edits to the brief below are used for these drafts; the report itself doesn’t change.</small></div><div className="cs-attached-actions"><Button type="button" className="cs-quiet" disabled={disabled} onClick={() => setMode('report')}>Replace</Button><Button type="button" className="cs-quiet" disabled={disabled} onClick={removeAttached}><X size={13} aria-hidden="true" />Remove</Button></div></div>}<Field id="cs-source-title" label="Source title"><input id="cs-source-title" value={source.title} maxLength={240} disabled={disabled} onChange={(event) => updateSource('title', event.target.value)} placeholder="e.g. What marketers need to know about AI search" /></Field><Field id="cs-source-text" label="Source brief" hint="Use only material you are authorized to work with. Source text and links guide the drafts; pasted claims still need verification."><textarea id="cs-source-text" value={source.text} maxLength={250000} rows={12} disabled={disabled} onChange={(event) => updateSource('text', event.target.value)} placeholder="Paste your report, article, research notes, or a detailed trend brief…" /></Field><div className="cs-source-meta"><span>{number(source.text.length)} characters</span><span>{source.evidence.length ? `${number(source.evidence.length)} evidence records attached` : 'No structured evidence records attached'}</span></div></>}
      </section>
      <section role="tabpanel" id="cs-create-panel-1" aria-labelledby="cs-create-tab-1" hidden={step !== 1}><div className="cs-field-heading"><h3>What would you like to create?</h3><p>Choose only the formats you need. Every selected output gets its own generation status.</p></div><div className="cs-deliverable-filters"><label><span className="sr-only">Filter deliverables</span><select aria-label="Filter deliverables" value={channel} onChange={(event) => setChannel(event.target.value)}><option value="all">All channels</option><option value="images">Images</option>{channels.map((item) => <option key={item} value={item}>{item}</option>)}</select></label><span>{selected.length} selected</span><button type="button" className="cs-text-button" disabled={disabled || !selected.length} onClick={() => setDeliverableIds([])}>Clear selection</button></div>{catalogLoading ? <p className="cs-action-status"><LoaderCircle className="spin" size={15} />Loading deliverables…</p> : <div className="cs-deliverable-grid">{visible.map((item) => { const selectedItem = deliverableIds.includes(item.id); const needsConfig = item.kind === 'image' && !imagesReady; return <label className={`cs-deliverable ${selectedItem ? 'selected' : ''} ${needsConfig ? 'needs-config' : ''}`} key={item.id}><input type="checkbox" checked={selectedItem} disabled={disabled || needsConfig} onChange={() => choose(item.id)} aria-label={displayLabel(item)} /><span className="cs-deliverable-icon">{item.kind === 'image' ? <ImageIcon size={23} /> : item.id === 'social' || item.id === 'ads' ? <Megaphone size={23} /> : item.id === 'enterprise' ? <Users size={23} /> : item.id === 'bloglong' || item.id === 'blogshort' ? <PenLine size={23} /> : <FileText size={23} />}</span><strong>{displayLabel(item)}</strong><p>{formatDescription(item)}</p>{needsConfig && <small>Image provider setup needed</small>}</label>; })}</div>}{compactFormats && filteredFormats.length > featuredFormats.length && <button type="button" className="cs-more-formats cs-text-button" aria-expanded={showAllFormats} onClick={() => setShowAllFormats(value => !value)}>{showAllFormats ? 'Show core formats' : `Explore ${filteredFormats.length - featuredFormats.length} more ${filteredFormats.length - featuredFormats.length === 1 ? 'format' : 'formats'}`}<ChevronRight size={14} /></button>}
        {!imagesReady && <div className="cs-capability-note"><ImageIcon size={16} />{onSettings ? <><p>Configure an image provider to create actual visuals. Written deliverables are available separately.</p><Button type="button" className="cs-quiet" onClick={onSettings}>Configure images</Button></> : <p>Pictures are off for your team. {askAdmin} can turn them on. Written deliverables are available separately.</p>}</div>}{images.length > 0 && <Field id="cs-image-variants" label="Image directions per selected image output" hint="Each direction creates a separate generated image."><select id="cs-image-variants" value={imageVariants} disabled={disabled} onChange={(event) => setImageVariants(Number(event.target.value))}>{[1, 2, 3].map((value) => <option key={value} value={value}>{value} {value === 1 ? 'direction' : 'directions'}</option>)}</select></Field>}
      </section>
      <section role="tabpanel" id="cs-create-panel-2" aria-labelledby="cs-create-tab-2" hidden={step !== 2}><div className="cs-field-heading"><h3>Ready for a first draft?</h3><p>Review the source, outputs, and budget before starting generation.</p></div><div className="cs-review-brief"><span className="cs-mini-icon"><FileText size={20} /></span><div><h4>{source.title || 'Add a source title'}</h4><p>{source.text.trim() ? `${source.text.slice(0, 350)}${source.text.length > 350 ? '…' : ''}` : 'Add the source material in Source brief.'}</p><small>{number(source.text.length)} characters · {number(source.evidence.length)} evidence records</small></div><Button type="button" className="cs-quiet" onClick={() => setStep(0)}>Edit</Button></div><div className="cs-review-outputs">{selected.map((item) => <div key={item.id}>{item.kind === 'image' ? <ImageIcon size={16} /> : <FileText size={16} />}<strong>{displayLabel(item)}</strong><span>{item.kind === 'image' ? `${imageVariants} image directions` : item.channel}</span>{item.kind === 'image' && <ReferenceNote set={list(workspace?.brandImageSets).find((entry) => entry.deliverableId === item.id)} />}</div>)}</div><div className="cs-review-context"><BookOpen size={17} /><p>Uses the saved brand knowledge and approved product registry for <strong>{workspace?.name || 'your workspace'}</strong>. Every run preserves its own context.</p></div></section>
      {formError && <div className="cs-alert" role="alert">{formError}</div>}<div className="cs-wizard-footer">{step > 0 ? <Button type="button" className="cs-quiet" disabled={disabled} onClick={() => { setStep(step - 1); setFormError(''); }}><ArrowLeft size={14} />Back</Button> : <span />}{step < 2 && <Button type="button" disabled={disabled} onClick={next}>{step === 0 ? 'Choose deliverables' : 'Review generation'}<ArrowRight size={14} /></Button>}</div>
    </section><aside className="cs-panel cs-campaign-summary"><h3>Campaign summary</h3><div className="cs-draft-note"><span><Sparkles size={18} /></span><div><strong>Drafts need review</strong><p>Check facts, source context, and brand fit before sharing.</p></div></div><h4>Selected outputs</h4>{selected.length ? <div className="cs-summary-outputs">{selected.map((item) => <div key={item.id}><span>{item.kind === 'image' ? <ImageIcon size={15} /> : <FileText size={15} />}</span><p>{displayLabel(item)}</p><button type="button" disabled={disabled} aria-label={`Remove ${displayLabel(item)}`} onClick={() => choose(item.id)}><X size={13} /></button></div>)}</div> : <p className="cs-summary-empty">Your chosen formats will appear here.</p>}<div className="cs-summary-divider" /><div className="cs-summary-config"><span>Workspace</span><strong>{workspace?.name || 'Not configured'}</strong><span>Text analysis</span><strong>{capabilities.textModel ? modelLabel(capabilities.textModel) : 'Default Claude model'}</strong><span>Image generation</span><strong>{imagesReady ? [capabilities.contentImageProvider || capabilities.imageProvider || 'Provider configured', capabilities.contentImageModel || capabilities.imageModel].filter(Boolean).join(' · ') : 'Setup needed'}</strong></div><Field id="cs-content-budget" label="Spending allowance (USD)" hint="Authorizes requests; it is not a hard cap on provider charges."><input id="cs-content-budget" type="number" min="0.01" max="1000" step="0.01" value={budget} disabled={disabled} onChange={(event) => setBudget(event.target.value)} /></Field><Button className="cs-generate" type="button" disabled={disabled || !workspace || !selected.length || step !== 2} onClick={generate}>Generate drafts<ArrowRight size={16} /></Button><small>Starts the selected AI jobs. Nothing is published automatically.</small></aside></div>
    {selectedRun && <RunDetail promptChanges={promptChanges} run={selectedRun} focus={focusRunId === selectedRun.id} onFocused={onRunFocused} assets={assetsForRun(assets, selectedRun)} capabilities={capabilities} gates={gates} api={api} action={action} disabled={disabled} onViewAsset={onViewAsset} onOpenParentRun={onOpenParentRun} />}{runs.length > 0 && <div className="cs-history"><h4>Recent content runs</h4>{runs.slice(0, 8).map((run) => <button type="button" key={run.id} className={selectedRun?.id === run.id ? 'selected' : ''} onClick={() => onSelectRun(run.id)}><span>{run.title || run.source?.title || formatDate(run.createdAt)}</span><Status value={run.status} /></button>)}</div>}
  </div>;
}

const TREE_ROOT = '#library';
const NODE_ICONS = { 'research-run': Radar, trend: Sparkles, kits: Layers3, 'kit-run': FolderOpen, channel: Folder, drafts: PenLine, 'draft-run': PenLine, pictures: ImageIcon, askai: Sparkles, source: FileText, orphans: FolderOpen, earlier: CalendarClock, legacy: BookOpen };
const nodeIcon = (node) => (node?.meta?.origin === 'quick-scan' ? Zap : NODE_ICONS[node?.type] || Folder);
const newestItem = (a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''));

// The library as folders, filed by src/shared/library-tree.js: research run → trend → its report and toolkit, channel
// assets by set and channel team, drafts and pictures. The tree (left) and the open folder (right) move together;
// searching or filtering lists matching files flat, each with the folders it sits in. The preview reads the file that
// was picked, or else the newest file in the open folder.
// The reader matches Simple's: Edit (with the brand check), Copy link, Share, Make channel assets, Ask AI about this and
// How this was made. `onAsk(text, context)` opens the Ask AI drawer; `onMakeAssets(report)` opens the asset dialog over
// this page; `onContext({ report, folder })` says what is open, for Ask AI.
function StudioLibrary({ workspace, inputs, studio = {}, selectedId, onSelect, api, action, disabled, onCreate, onUseAsset, onNotice, onOpenTrends, renderLegacy, folderRequest = null, linkOrigin = '', onOpenPrompt, onAsk, onMakeAssets, onContext, web = false, drive = null, onOpenDriveSettings, onError }) {
  const viewer = useViewer();
  const can = (method) => canCall(viewer, method);
  const guard = useUnsavedGuard();
  // With the live report editor a written file is edited in place in the preview, saved as people type.
  const live = liveDocsOn(api, viewer);
  const editionId = workspace?.editionId || 'general';
  // Ask AI's pictures, read again whenever Ask AI makes one (the drawer sits over this page, which stays mounted).
  const helpImages = useHelpImages(api, []);
  const tree = useMemo(() => buildLibraryTree({ ...inputs, editionId, helpImages }), [inputs, editionId, helpImages]);
  const studioItem = (id) => (id ? tree.itemsByKey[`studio:${id}`] || null : null);
  const [cwd, setCwd] = useState(() => studioItem(selectedId)?.location || '');
  const [expanded, setExpanded] = useState(() => new Set([...(tree.roots[0] ? [tree.roots[0]] : []), ...pathTo(tree, studioItem(selectedId)?.location).map((node) => node.id)]));
  const [focusId, setFocusId] = useState(TREE_ROOT);
  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');
  const [channel, setChannel] = useState('all');
  const [status, setStatus] = useState('any'); // Draft · In review · Approved · Scheduled · Published
  const [helpKey, setHelpKey] = useState(''); // an Ask AI picture open in the preview (studio files use selectedId)
  // The file Edit was pressed on, kept in the preview so a newer file landing in the open folder (a running asset set)
  // doesn't replace the editor. An explicit pick still wins; it doesn't move the folder pane like a selection would.
  const [pinKey, setPinKey] = useState('');
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(false);
  const [readError, setReadError] = useState('');
  const [thumbs, setThumbs] = useState({});
  const [editing, setEditing] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const itemRefs = useRef(new Map());
  const previewRef = useRef(null);
  const folderId = tree.nodes[cwd] ? cwd : ''; // a folder that emptied out falls back to the top
  const folder = tree.nodes[folderId] || null;
  const assetOf = (item) => (item?.source === 'studio' ? list(inputs.assets).find((asset) => asset.id === item.id) || item.asset : null);
  const filter = useMemo(() => {
    const found = filterLibrary(tree, { query, types: type === 'all' ? [] : [type], channels: channel === 'all' ? [] : [channel] });
    if (status === 'any') return found;
    // The status filter lists matching files flat, like a search, with the folders each sits in.
    const items = (found.active ? found.items : tree.items).filter((item) => item.source === 'studio' && statusOf(assetOf(item)) === status);
    const counts = {}; for (const item of items) for (const node of pathTo(tree, item.location)) counts[node.id] = (counts[node.id] || 0) + 1;
    return { ...found, active: true, items, counts };
  }, [tree, query, type, channel, status]); // eslint-disable-line react-hooks/exhaustive-deps
  // Files in the open folder and every folder inside it, newest first (the whole library at the top).
  const inFolder = useMemo(() => {
    if (!folderId) return tree.items.filter((item) => item.source !== 'legacy');
    const keys = new Set(); const walk = (id) => { const node = tree.nodes[id]; node.itemKeys.forEach((key) => keys.add(key)); node.children.forEach(walk); };
    walk(folderId);
    return [...keys].map((key) => tree.itemsByKey[key]).filter((item) => item && item.source !== 'legacy').sort(newestItem);
  }, [tree, folderId]);
  const picked = tree.itemsByKey[helpKey] || studioItem(selectedId) || tree.itemsByKey[pinKey];
  const selected = picked || (filter.active ? filter.items.find((item) => item.source !== 'legacy') : folder?.type === 'legacy' ? null : inFolder[0]) || null;
  function reveal(id) { setExpanded((current) => { const next = new Set(current); for (const node of pathTo(tree, id)) next.add(node.id); return next; }); }
  // A file opened from elsewhere (the Trend board, a run, Create content) opens in its folder.
  useEffect(() => {
    const item = studioItem(selectedId);
    if (!item || tree.nodes[folderId]?.itemKeys.includes(item.key)) return;
    setCwd(item.location); reveal(item.location);
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps
  // Someone else's save reads the file again; the live editor is that text already, so it never reloads under the typist.
  const editedKey = live ? '' : selected?.edited?.at || '';
  useEffect(() => {
    let cancelled = false; setPayload(null); setReadError('');
    if (!selected || selected.source === 'legacy') { setLoading(false); return undefined; }
    setLoading(true);
    Promise.resolve().then(() => (selected.source === 'help' ? api.readHelpImage({ id: selected.id }) : api.readStudioAsset({ assetId: selected.id }))).then((result) => { if (!cancelled) { setPayload(result); setLoading(false); } }).catch((failure) => { if (!cancelled) { setReadError(failure?.message || 'Could not read this asset.'); setLoading(false); } });
    return () => { cancelled = true; };
  }, [selected?.key, editedKey, reloadKey, api.readStudioAsset, api.readHelpImage]);
  useEffect(() => { setEditing(false); }, [selected?.key]);
  // Unsaved edits are asked about before another file or folder replaces the editor.
  const mayLeave = () => !editing || guard.confirmLeave();
  function openFolder(id) {
    if (!mayLeave()) return;
    const next = id === TREE_ROOT ? '' : id;
    setCwd(next); if (next) reveal(next); setFocusId(id);
    setHelpKey(''); setPinKey(''); if (selectedId) onSelect('');
  }
  // A channel-asset folder asked for from outside (Ask AI's Open folder): a node id, or a kit's sourceKey, which opens
  // the newest trend or source made from it, at its Channel assets when it has them.
  useEffect(() => {
    if (!folderRequest?.key) return;
    const key = folderRequest.folderKey; const id = tree.nodes[key] ? key : list(tree.bySourceKey?.[key])[0];
    if (id) openFolder(tree.nodes[`kits:${id}`] ? `kits:${id}` : id);
  }, [folderRequest?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  function toggle(id, open) { setExpanded((current) => { const next = new Set(current); if (open ?? !next.has(id)) next.add(id); else next.delete(id); return next; }); }
  function pick(item, { place = false } = {}) {
    if (item.key !== selected?.key && !mayLeave()) return;
    if (item.source === 'legacy') { openFolder('legacy'); return; }
    if (place) { setCwd(item.location); reveal(item.location); }
    setPinKey('');
    if (item.source === 'help') { setHelpKey(item.key); if (selectedId) onSelect(''); } else { setHelpKey(''); onSelect(item.id); }
    // The preview sits under the folder; bring it up when it's out of sight.
    const box = previewRef.current?.getBoundingClientRect?.();
    if (box && box.top > window.innerHeight - 120) previewRef.current.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  }
  async function saveFolder(runId) {
    const result = await action('Saving the folder', () => api.saveAssetKitFolder({ runId }));
    if (result) onNotice?.(result.savedTo === 'downloads' ? 'Saved to your Downloads folder.' : 'Download started.');
  }
  async function savePicture(item) {
    const result = await action('Saving the picture', () => api.saveHelpImage({ id: item.id }));
    if (result && !result.cancelled) onNotice?.('Picture saved.');
  }

  // Thumbnails for the folder covers and picture rows on screen, a few at a time, kept for the visit.
  const cards = folder ? folder.children : tree.roots;
  const rows = folder ? folder.itemKeys.map((key) => tree.itemsByKey[key]).filter(Boolean) : [];
  const thumbKeys = [...new Set([...cards.flatMap((id) => tree.nodes[id].cover.map((assetId) => `studio:${assetId}`)), ...(filter.active ? filter.items : rows).filter((item) => item.kind === 'image').slice(0, 30).map((item) => item.key)])];
  useEffect(() => {
    let cancelled = false; const queue = thumbKeys.filter((key) => !(key in thumbs));
    async function worker() {
      while (!cancelled && queue.length) {
        const key = queue.shift(); const id = key.slice(key.indexOf(':') + 1); let url = '';
        try { url = key.startsWith('help:') ? (await api.readHelpImage({ id }))?.dataUrl : (await api.readStudioAsset({ assetId: id }))?.imageDataUrl; } catch { /* the card keeps its placeholder */ }
        if (!cancelled) setThumbs((current) => ({ ...current, [key]: safeImage(url) }));
      }
    }
    Promise.all([worker(), worker(), worker()]);
    return () => { cancelled = true; };
  }, [thumbKeys.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  // The folder tree: arrow keys move, Right opens a level, Left closes it or goes up, Enter opens the folder.
  const visible = useMemo(() => { const ids = [TREE_ROOT]; const walk = (id) => { ids.push(id); if (expanded.has(id)) tree.nodes[id].children.forEach(walk); }; tree.roots.forEach(walk); return ids; }, [tree, expanded]);
  const tabStop = visible.includes(focusId) ? focusId : folderId && visible.includes(folderId) ? folderId : TREE_ROOT;
  const treeRef = (id) => (element) => { if (element) itemRefs.current.set(id, element); else itemRefs.current.delete(id); };
  function onTreeKey(event) {
    const id = event.target.closest?.('[role="treeitem"]')?.dataset.node; if (!id) return;
    const index = visible.indexOf(id); const node = tree.nodes[id]; const kids = node?.children || []; const open = expanded.has(id);
    const go = (next) => { if (!next) return; event.preventDefault(); setFocusId(next); itemRefs.current.get(next)?.focus(); };
    if (event.key === 'ArrowDown') go(visible[index + 1]);
    else if (event.key === 'ArrowUp') go(visible[index - 1]);
    else if (event.key === 'Home') go(visible[0]);
    else if (event.key === 'End') go(visible[visible.length - 1]);
    else if (event.key === 'ArrowRight') { if (kids.length && !open) { event.preventDefault(); toggle(id, true); } else if (kids.length) go(kids[0]); }
    else if (event.key === 'ArrowLeft') { if (kids.length && open) { event.preventDefault(); toggle(id, false); } else if (node?.parentId) go(node.parentId); else if (id !== TREE_ROOT) go(TREE_ROOT); }
    else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openFolder(id); }
  }
  const focusHere = (id) => (event) => { if (event.target === event.currentTarget) setFocusId(id); };
  function treeItem(id, level) {
    const node = tree.nodes[id]; const kids = node.children; const open = expanded.has(id); const Icon = nodeIcon(node);
    const matches = filter.active ? filter.counts[id] || 0 : null;
    return <li key={id} role="treeitem" data-node={id} ref={treeRef(id)} aria-level={level} aria-expanded={kids.length ? open : undefined} aria-selected={folderId === id} tabIndex={tabStop === id ? 0 : -1} className={matches === 0 ? 'is-dim' : undefined} onFocus={focusHere(id)} onClick={(event) => { event.stopPropagation(); openFolder(id); }}>
      <span className="cs-tree-row" style={{ '--depth': level - 1 }}><span className="cs-tree-toggle" aria-hidden="true" onClick={(event) => { if (!kids.length) return; event.stopPropagation(); toggle(id); }}>{kids.length > 0 && <ChevronRight size={13} />}</span><Icon size={14} aria-hidden="true" /><span className="cs-tree-title">{node.title}</span>{node.live ? <><LoaderCircle className="spin" size={12} aria-hidden="true" /><span className="sr-only">, working</span></> : <small><span className="sr-only">, </span>{number(matches ?? node.counts.files)}<span className="sr-only">{matches === null ? ' files' : ' matches'}</span></small>}</span>
      {kids.length > 0 && open && <ul role="group">{kids.map((child) => treeItem(child, level + 1))}</ul>}
    </li>;
  }
  const usedByLine = (node) => (list(node?.meta?.usedBy).length ? <small className="cs-used-by"><Megaphone size={11} aria-hidden="true" />Used by {node.meta.usedBy.map((row) => row.name).join(', ')}</small> : null);
  const card = (id) => {
    const node = tree.nodes[id]; const Icon = nodeIcon(node);
    // A trend's folder (or a run's) can be dragged into the Ask AI drawer to ask about it (ask-slash.js).
    const dragRef = !onAsk ? null : node.type === 'trend' ? { kind: 'asset-folder', ref: node.title, id } : node.type === 'research-run' ? { kind: 'run', ref: node.title, id } : null;
    return <button type="button" key={id} className={`cs-folder-card${node.live ? ' is-live' : ''}`} {...(dragRef ? studioRefDragProps(dragRef) : {})} onClick={() => openFolder(id)}>
      <span className="cs-folder-cover" aria-hidden="true">{node.cover.length ? node.cover.map((assetId) => (thumbs[`studio:${assetId}`] ? <img key={assetId} src={thumbs[`studio:${assetId}`]} alt="" /> : <span key={assetId} className="cs-thumb-wait" />)) : <span className="cs-folder-glyph"><Icon size={22} /></span>}</span>
      <span className="cs-folder-copy"><strong>{node.title}</strong><small>{node.live ? <><LoaderCircle className="spin" size={12} aria-hidden="true" />{node.liveText || 'Working…'}</> : folderSummary(node)}</small>{usedByLine(node)}</span>
    </button>;
  };
  const row = (item, { place = false } = {}) => {
    const on = selected?.key === item.key; const where = place ? pathTo(tree, item.location).map((node) => node.title).join(' › ') : '';
    // The status chip sits beside the row (a menu can't live inside the row's button).
    // A written report can be dragged into the Ask AI drawer to ask about it (ask-slash.js).
    const dragRef = onAsk && item.source === 'studio' && item.kind !== 'image' && item.kind !== 'video' ? studioRefDragProps({ kind: 'report', ref: item.title, id: item.id }) : {};
    return <div className="cs-file-row-wrap" key={item.key}><button type="button" className={`cs-file-row${on ? ' selected' : ''}`} aria-pressed={on} {...dragRef} onClick={() => pick(item, { place })}>
      <span className="cs-mini-icon">{item.kind === 'image' ? (thumbs[item.key] ? <img src={thumbs[item.key]} alt="" /> : <ImageIcon size={17} aria-hidden="true" />) : item.kind === 'video' ? <Clapperboard size={17} aria-hidden="true" /> : <FileText size={17} aria-hidden="true" />}</span>
      <span><strong>{item.title}</strong><small>{[item.label || TYPE_LABEL[item.type], item.edited ? 'Edited' : '', item.createdAt ? formatDate(item.createdAt) : ''].filter(Boolean).join(' · ')}{item.source === 'studio' && <NoteCount counts={studio?.noteCounts} ids={[item.id]} />}</small>{where && <small className="cs-file-path">{where}</small>}</span>
      <ChevronRight size={15} aria-hidden="true" />
    </button>{item.source === 'studio' && <AssetStatusMenu api={api} asset={assetOf(item) || item} align="end" onNotice={onNotice} />}</div>;
  };

  const typeOptions = LIBRARY_TYPES.filter((option) => tree.items.some((item) => item.types.includes(option.id)));
  const channelOptions = [...libraryChannels(editionId), { id: 'other', name: 'Other' }].filter((option) => tree.items.some((item) => item.channelId === option.id));
  const running = tree.pending.some((run) => ['queued', 'running'].includes(run.status));
  const pendingLine = tree.pending.length > 0 && <p className="cs-library-pending">{running ? <LoaderCircle className="spin" size={14} aria-hidden="true" /> : <Radar size={14} aria-hidden="true" />}<span>{plural(tree.pending.length, 'research run')} in progress or waiting for review. Their folders appear once reports are written.</span>{onOpenTrends && <button type="button" className="cs-text-button" onClick={onOpenTrends}>Open the Trend board<ArrowRight size={13} aria-hidden="true" /></button>}</p>;
  const path = pathTo(tree, folderId);
  const files = tree.items.filter((item) => item.source !== 'legacy').length;
  const folderView = <>
    {folderId && <nav className="cs-crumbs" aria-label="Folder path"><ol><li><button type="button" onClick={() => openFolder(TREE_ROOT)}>Library</button></li>{path.map((node, index) => <li key={node.id}>{index === path.length - 1 ? <span aria-current="page">{node.title}</span> : <button type="button" onClick={() => openFolder(node.id)}>{node.title}</button>}</li>)}</ol></nav>}
    {folder?.type !== 'legacy' && <div className="cs-folder-head"><div><h2>{folder ? folder.title : 'All folders'}</h2><p>{folder ? [folder.subtitle, folderSummary(folder)].filter(Boolean).join(' · ') : `${plural(files, 'file')} in ${plural(tree.roots.length, 'folder')}, newest research first`}</p>{usedByLine(folder)}</div>
      {folder?.type === 'kit-run' && can('saveAssetKitFolder') && <Button type="button" className="cs-quiet" disabled={disabled || !folder.counts.files} onClick={() => saveFolder(folder.meta.kitRunId)}><Download size={14} aria-hidden="true" />Save folder</Button>}</div>}
    {folder?.live && <p className="cs-folder-live" role="status"><LoaderCircle className="spin" size={13} aria-hidden="true" />{folder.liveText || 'Working…'}</p>}
    {!folderId && pendingLine}
    {cards.length > 0 && <div className="cs-folder-grid">{cards.map(card)}</div>}
    {folder?.type === 'legacy' ? renderLegacy?.() : rows.length > 0 ? <div className="cs-file-list">{rows.map((item) => row(item))}</div> : folderId && !cards.length && <p className="cs-inline-empty">{folder.live ? 'Files appear here as they’re made.' : 'Nothing in this folder yet.'}</p>}
  </>;
  const results = <>
    <div className="cs-folder-head"><div><h2>{filter.items.length ? plural(filter.items.length, 'match', 'matches') : 'No matches'}</h2><p>{[query.trim() && `“${query.trim()}”`, type !== 'all' && LIBRARY_TYPES.find((option) => option.id === type)?.label, channel !== 'all' && channelOptions.find((option) => option.id === channel)?.name, status !== 'any' && statusLabel(status), 'newest first'].filter(Boolean).join(' · ')}</p></div><Button type="button" className="cs-quiet" onClick={() => { setQuery(''); setType('all'); setChannel('all'); setStatus('any'); }}><X size={13} aria-hidden="true" />Clear filters</Button></div>
    {filter.items.length ? <div className="cs-file-list">{filter.items.map((item) => row(item, { place: true }))}</div> : <p className="cs-inline-empty">No assets match these filters.</p>}
  </>;
  const imageUrl = safeImage(selected?.source === 'help' ? payload?.dataUrl : payload?.imageDataUrl);
  const markdown = assetMarkdown(payload || {});
  const generationReceipt = payload?.asset?.provenance || payload?.asset?.receipt;
  // Copy link: a report or draft opens in the reader; a channel asset opens its folder in Assets.
  const kitSource = selected?.kitRunId ? list(inputs.contentRuns).find((run) => run.id === selected.kitRunId)?.kit?.sourceKey || '' : '';
  const shareLink = linkOrigin && selected?.source === 'studio' ? (kitSource ? linkFor('assets', kitSource, { origin: linkOrigin }) : selected.kind !== 'image' ? linkFor('report', selected.id, { origin: linkOrigin }) : '') : '';
  async function copyLink() { onNotice?.((await copyText(shareLink)) ? LINK_COPIED : 'The link couldn’t be copied. Try again.'); }
  // Save to Drive's answer: a refusal in the page's alert (ContentStudioView's error line), a confirmation in the notice line.
  function driveToast(text, options = {}) { if (options.tone === 'error' && onError) { onError(text); return; } onError?.(''); onNotice?.(text); }
  const where = selected ? pathTo(tree, selected.location).map((node) => node.title).join(' › ') : '';
  // A written studio file (not a picture) gets the reader's tools; a channel asset (in a kit) is edited the same way.
  const written = Boolean(selected && selected.source === 'studio' && selected.kind !== 'image' && selected.kind !== 'video');
  const fileAsset = written ? assetOf(selected) || selected.asset || selected : null;
  const canEdit = written && Boolean(api.editStudioAsset) && can('editStudioAsset') && canEditAsset(fileAsset) && Boolean(markdown);
  const canEditLive = Boolean(live && written && canEditAsset(fileAsset) && can('pushReportDocUpdate'));
  const brand = useMemo(() => brandFrom(workspace || { editionId }), [workspace?.id, workspace?.knowledge?.forbiddenClaims, workspace?.knowledge?.voice, workspace?.knowledge?.editorialRules, editionId]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadedEdit = payload?.edited?.at ? { at: payload.edited.at, byName: payload.edited.byName || payload.edited.by?.name || '' } : null;
  const ask = (id) => { const entry = MARKETER_ASKS.find(([key]) => key === id) || MARKETER_ASKS[0]; onAsk(entry[3](selected.title), reportAskContext(selected.title, markdown), { attachments: [{ kind: 'report', ref: selected.title }] }); };
  const mayMake = written && !selected.kitRunId && onMakeAssets;
  // What's open, for Ask AI: the file, the folder, and the trend and research run it is filed under.
  useEffect(() => { const trail = selected ? pathTo(tree, selected.location) : pathTo(tree, folderId); onContext?.({ report: written ? selected.title : '', folder: folder?.title || '', trend: trail.find((node) => node.type === 'trend')?.title || '', run: trail.find((node) => node.type === 'research-run')?.title || '' }); }, [selected?.key, folder?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  function saved(result) { setEditing(false); if (result?.restored) setReloadKey((value) => value + 1); else setPayload((current) => ({ ...(current || {}), markdown: result?.markdown ?? markdown, edited: result?.asset?.edited || current?.edited || null })); }
  return <div className="cs-library"><SectionHeading page title="Your asset library" detail={`Research runs, trends, channel assets, drafts and pictures for ${workspace?.name || 'this workspace'}.`} action={onCreate ? <Button type="button" onClick={onCreate}><Plus size={15} />Create content</Button> : null} />
    {!tree.roots.length ? <>{pendingLine}<EmptyState icon={FolderOpen} title="Make something worth sharing" detail="Run a research program or turn a source brief into your first content pack. Real outputs will appear here." action={onCreate ? 'Create content' : undefined} onAction={onCreate} /></> : <div className="cs-library-layout">
      <section className="cs-panel cs-library-list" aria-label="Find files">
        <div className="cs-library-filters" data-spot="library.search">
          <label className="cs-search-input"><Search size={15} aria-hidden="true" /><input aria-label="Search content assets" placeholder="Search files, trends and runs" value={query} onChange={(event) => setQuery(event.target.value)} />{query && <button type="button" className="cs-search-clear" aria-label="Clear search" onClick={() => setQuery('')}><X size={13} /></button>}</label>
          <div className="cs-library-selects"><select aria-label="Asset type" value={type} onChange={(event) => setType(event.target.value)}><option value="all">All types</option>{typeOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select><select aria-label="Channel" value={channel} onChange={(event) => setChannel(event.target.value)}><option value="all">All channels</option>{channelOptions.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}</select><select aria-label="Status" value={status} onChange={(event) => setStatus(event.target.value)}><option value="any">Any status</option>{[['draft', 'Draft'], ['in-review', 'In review'], ['approved', 'Approved'], ['scheduled', 'Scheduled'], ['published', 'Published']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        </div>
        <ul className="cs-tree" role="tree" aria-label="Library folders" data-spot="library.tree" onKeyDown={onTreeKey}>
          <li role="treeitem" data-node={TREE_ROOT} ref={treeRef(TREE_ROOT)} aria-level={1} aria-selected={!folderId} tabIndex={tabStop === TREE_ROOT ? 0 : -1} onFocus={focusHere(TREE_ROOT)} onClick={() => openFolder(TREE_ROOT)}><span className="cs-tree-row" style={{ '--depth': 0 }}><span className="cs-tree-toggle" aria-hidden="true" /><Layers3 size={14} aria-hidden="true" /><span className="cs-tree-title">Library</span><small><span className="sr-only">, </span>{number(filter.active ? filter.items.length : files)}<span className="sr-only">{filter.active ? ' matches' : ' files'}</span></small></span></li>
          {tree.roots.map((id) => treeItem(id, 1))}
        </ul>
      </section>
      <div className="cs-library-main">
        <section className="cs-panel cs-library-folder" aria-label={filter.active ? 'Search results' : 'Folder'}>{filter.active ? results : folderView}</section>
        {selected && <section ref={previewRef} className="cs-panel cs-asset-preview" aria-label="Asset preview"><div className="cs-asset-head"><div className="cs-panel-title"><div><span className="cs-eyebrow">{selected.label || TYPE_LABEL[selected.type]}</span><h3>{selected.title}</h3>{where && <small className="cs-asset-where">{where}</small>}</div>{selected.source === 'studio' && <AssetStatusMenu api={api} asset={assetOf(selected) || selected} align="end" onNotice={onNotice} />}</div>
          <div className="cs-asset-tools">{selected.source === 'help' ? (typeof api.saveHelpImage === 'function' && can('saveHelpImage') && <Button type="button" className="cs-quiet" disabled={disabled || loading} onClick={() => savePicture(selected)}><Download size={14} />Save picture</Button>) : <>{canEdit && !editing && !live && <Button type="button" className="cs-quiet" {...writeProps(viewer, disabled || loading)} onClick={() => { setPinKey(selected.key); setEditing(true); }}><PenLine size={14} aria-hidden="true" />Edit</Button>}{shareLink && <Button type="button" className="cs-quiet" onClick={copyLink}><Link2 size={14} aria-hidden="true" />Copy link</Button>}{written && <ReportShareMenu api={api} studio={studio} asset={fileAsset} markdown={markdown} shareLink={shareLink} action={(fn, done) => action('Saving to Google', fn, done)} busy={disabled} disabled={loading || editing} onToast={(text) => onNotice?.(text)} />}{selected.source === 'studio' && <DriveSaveButton api={api} studio={studio} drive={drive} asset={fileAsset || assetOf(selected) || selected} onOpenSettings={onOpenDriveSettings} onToast={driveToast} blocked={editing ? 'Save your edits first.' : ''} className="cs-quiet" />}<Button type="button" className="cs-quiet" disabled={disabled || loading} onClick={() => action('Opening asset', () => api.openStudioAsset({ assetId: selected.id }))}>{web ? <Download size={14} /> : <FolderOpen size={14} />}{web ? 'Download' : 'Open file'}</Button>{can('exportStudioRun') && <Button type="button" className="cs-quiet" disabled={disabled || !selected.runId} onClick={() => action('Exporting asset pack', () => api.exportStudioRun({ runId: selected.runId }), 'Run exported with source metadata and a manifest.')}><Download size={14} />Export pack</Button>}{selected.kitRunId && can('saveAssetKitFolder') && <Button type="button" className="cs-quiet" disabled={disabled} onClick={() => saveFolder(selected.kitRunId)}><FolderOpen size={14} />Save folder</Button>}{/* Both read the saved file, so while the editor is open they wait for Save, like Ask AI. */}{selected.kind !== 'image' && onUseAsset && <Button type="button" className="cs-quiet" disabled={disabled || loading || editing} title={editing ? 'Save your edits first.' : undefined} onClick={() => onUseAsset(selected.asset)}>Create from this<ArrowRight size={14} /></Button>}{mayMake && <Button type="button" className="cs-quiet" title={editing ? 'Save your edits first.' : undefined} {...writeProps(viewer, disabled || editing)} onClick={() => onMakeAssets(fileAsset)}><Images size={14} aria-hidden="true" />Make channel assets</Button>}{written && onAsk && <span className="cs-ask-split" role="group" aria-label="Ask AI about this report"><Button type="button" {...writeProps(viewer, !markdown || editing)} onClick={() => ask('next')}><Sparkles size={14} aria-hidden="true" />Ask AI about this</Button><MoreMenu label="More questions for Ask AI" icon={ChevronDown} disabled={!markdown || editing || viewer.preview} align="end" items={MARKETER_ASKS.map(([id, label, icon]) => ({ label, icon, onSelect: () => ask(id) }))} /></span>}</>}</div></div>
          {loading ? <div className="cs-preview-loading" role="status"><LoaderCircle className="spin" size={22} />Loading saved output…</div> : readError ? <div className="cs-alert" role="alert">{readError}</div> : selected.kind === 'video' ? <VideoPlayer asset={payload?.asset || assetOf(selected) || selected} api={api} /> : selected.kind === 'image' ? imageUrl ? <figure className="cs-generated-image"><img src={imageUrl} alt={payload?.asset?.altText || selected.title || 'Generated campaign visual'} /><figcaption>{selected.source === 'help' ? 'Made in Ask AI' : `Generated image · Review visual claims and brand fit before use.${generationReceipt?.model ? ` Model: ${generationReceipt.model}.` : ''}`}</figcaption></figure> : <EmptyState icon={ImageIcon} title="Image preview is unavailable" detail="The saved file may still be available through Open file. No placeholder image is substituted." /> : markdown ? (editing ? <AssetEditor api={api} asset={fileAsset} markdown={markdown} edited={loadedEdit} web={web} onSaved={saved} onCancel={() => setEditing(false)} brand={brand} onAsk={onAsk} /> : <>{live && written ? <ReportDocument key={selected.key} api={api} asset={fileAsset} markdown={markdown} web={web} editable={canEditLive} edited={fileAsset?.edited?.at ? { at: fileAsset.edited.at, byName: fileAsset.edited.byName || fileAsset.edited.by?.name || '' } : loadedEdit} baseEditedAt={loadedEdit?.at || ''} variant="library"
            onMarkdown={(text) => setPayload((current) => (current ? { ...current, markdown: text } : current))}
            onSaved={(result) => { if (result?.restored) setPayload((current) => ({ ...(current || {}), edited: null })); }}
            onUnsaved={(value) => guard.set('library-live', value)} /> : <MarkdownContent>{markdown}</MarkdownContent>}{selected.source === 'studio' && <HowItWasMade asset={assetOf(selected) || selected} studio={studio} api={api} onOpenPrompt={onOpenPrompt} />}</>) : <EmptyState icon={FileText} title="No readable content was returned" detail="Open the saved file or review the run’s output status." />}{generationReceipt && <details className="cs-details"><summary>Generation receipt</summary><dl className="cs-receipt">{Object.entries(generationReceipt).filter(([, value]) => ['string', 'number', 'boolean'].includes(typeof value)).map(([key, value]) => <React.Fragment key={key}><dt>{readable(key)}</dt><dd>{String(value)}</dd></React.Fragment>)}</dl></details>}</section>}
      </div>
    </div>}
  </div>;
}

// `nameLocked`: a one-workspace build, where the workspace's name (Main) comes with the app.
function BrandKnowledge({ workspace, pageHeading = false, grouped = pageHeading, editions, api, action, disabled, onSaved, nameLocked = false, renderBrandImages, hideEdition = false, showHeading = true, onCancel }) {
  const [draft, setDraft] = useState(() => workspace ? { ...clone(workspace), knowledge: { ...emptyWorkspace().knowledge, ...workspace.knowledge }, products: clone(list(workspace.products)) } : emptyWorkspace());
  const [socials, setSocials] = useState(() => Object.fromEntries(['linkedin', 'x'].map(platform => [platform, list(workspace?.officialSocialAccounts?.[platform]).join('\n')])));
  const [socialsChanged, setSocialsChanged] = useState(false);
  const [error, setError] = useState('');
  const [websiteDraft, setWebsiteDraft] = useState(null);
  const [websiteWorking, setWebsiteWorking] = useState(false);
  // Unsaved knowledge is asked about before the page moves on (the guard), against the form as it was opened or saved.
  const guard = useUnsavedGuard();
  const guardKey = useId();
  const formId = useId();
  const baseline = useRef(null);
  if (baseline.current === null) baseline.current = JSON.stringify(draft);
  const dirty = socialsChanged || JSON.stringify(draft) !== baseline.current;
  useEffect(() => { guard.set(guardKey, dirty); }, [dirty]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => guard.set(guardKey, false), []); // eslint-disable-line react-hooks/exhaustive-deps
  // A registry import replaces the products; keep the form in step so saving never restores a stale list (and an import
  // isn't counted as an unsaved change).
  const productsVersion = JSON.stringify(list(workspace?.products));
  useEffect(() => { if (!workspace) return; const products = clone(list(workspace.products)); baseline.current = JSON.stringify({ ...JSON.parse(baseline.current), products }); setDraft((current) => ({ ...current, products })); }, [productsVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  function knowledge(key, value) { setDraft((current) => ({ ...current, knowledge: { ...current.knowledge, [key]: value } })); }
  function product(index, key, value) { setDraft((current) => ({ ...current, products: current.products.map((item, i) => i === index ? { ...item, [key]: value } : item) })); }
  // Products collapse to one summary row each; new or incomplete ones open so they can be finished.
  const [openProducts, setOpenProducts] = useState(() => new Set());
  const productKey = (item, index) => item.id || `product-index-${index}`;
  const setProductOpen = (key, open) => setOpenProducts((current) => { if (current.has(key) === open) return current; const next = new Set(current); if (open) next.add(key); else next.delete(key); return next; });
  function applyWebsiteDraft(result) {
    const suggestedProducts = result.products.map((item) => ({ ...item, id: `product-${crypto.randomUUID()}` }));
    setDraft((current) => ({
      ...current,
      name: current.name.trim() ? current.name : result.about.company || '',
      knowledge: fillEmptyFields(current.knowledge, result.knowledge),
      products: [...current.products, ...suggestedProducts.filter((item) => !current.products.some((product) => product.url === item.url || product.name?.trim().toLowerCase() === item.name.toLowerCase()))],
    }));
    setWebsiteDraft(result);
  }
  async function save(event) {
    event.preventDefault(); setError('');
    if (websiteWorking) return;
    if (!draft.name.trim()) { setError('Name this workspace.'); return; }
    if (draft.products.some((item) => !text(item.name).trim())) { draft.products.forEach((item, index) => { if (!text(item.name).trim()) setProductOpen(productKey(item, index), true); }); setError('Name every product, or remove unfinished records.'); return; }
    const result = await action('Saving brand knowledge', () => api.saveContentWorkspace({ id: draft.id, name: draft.name.trim(), editionId: draft.editionId, knowledge: { ...draft.knowledge, name: draft.name.trim(), editionId: draft.editionId },
      ...(socialsChanged && { officialSocialAccounts: Object.fromEntries(Object.entries(socials).map(([platform, value]) => [platform, value.split(/\r?\n/).map(line => line.trim()).filter(Boolean)])) }), products: draft.products.map((item) => ({ ...item, capabilities: Array.isArray(item.capabilities) ? item.capabilities : split(item.capabilities), tools: Array.isArray(item.tools) ? item.tools : split(item.tools) })) }), workspace ? 'Brand knowledge saved. New runs use it; runs already made keep theirs.' : `Created “${draft.name.trim()}”.`);
    if (result) { baseline.current = JSON.stringify(draft); setSocialsChanged(false); onSaved?.(result, !workspace); }
  }
  // Save sits at the top of the page and in a bar that stays on screen while the form is in view, so a change never
  // needs a hunt for the button.
  const saveLabel = workspace ? 'Save brand knowledge' : 'Create workspace';
  const discard = () => { if (baseline.current) { setDraft(JSON.parse(baseline.current)); setError(''); } };
  // "3 unsaved changes" in the save bar: the name, each knowledge field, and the product list as one change.
  const base = baseline.current ? JSON.parse(baseline.current) : null;
  const changes = !base ? 0 : Math.max(dirty ? 1 : 0, [draft.name !== base.name, ...KNOWLEDGE_FIELDS.map(([key]) => (draft.knowledge?.[key] || '') !== (base.knowledge?.[key] || '')), JSON.stringify(draft.products) !== JSON.stringify(base.products)].filter(Boolean).length);
  // One way to draw the form in every edition: three groups, in no particular order, so no numbers.
  const groups = [{ title: 'Audience & positioning', detail: 'Who the brand helps, and why it matters to them.', keys: ['audience', 'positioning', 'icp'] }, { title: 'Voice & editorial guardrails', detail: 'Keep the writing consistent and the claims grounded.', keys: ['voice', 'editorialRules', 'forbiddenClaims'] }, { title: 'Product context', detail: 'How the products below meet real customer needs.', keys: ['productContext'] }];
  return <div className="cs-knowledge">{showHeading && <SectionHeading page={pageHeading} title={workspace ? 'Brand knowledge' : 'New workspace'} detail={workspace ? 'Who the brand is, how it sounds and what it sells. Every research brief, report and asset uses it.' : 'Describe the brand. You can finish it later in Brand knowledge.'} />}
    {/* One save bar for the page (studio-kit.jsx): it appears when something changed; creating a workspace keeps it up. */}
    {workspace ? <SaveBar changes={changes} form={formId} saveLabel={saveLabel} onDiscard={discard} disabled={disabled || websiteWorking} />
      : <SaveBar always form={formId} note={draft.name.trim() ? `Creates “${draft.name.trim()}” and switches to it.` : 'Name the workspace to create it.'} saveLabel={saveLabel} discardLabel="Cancel" onDiscard={onCancel} disabled={disabled || websiteWorking || !draft.name.trim()} />}
    {error && <div className="cs-alert" role="alert">{error}</div>}
    <form id={formId} className="cs-knowledge-form" onSubmit={save} onInvalidCapture={(event) => { const row = event.target.closest?.('details.cs-product-record'); if (row && !row.open) row.open = true; }}><fieldset disabled={disabled}><section className="cs-panel"><div className="cs-panel-title"><div><h3>{workspace ? 'Workspace' : 'Name and website'}</h3><p>{workspace ? 'Research, channels and assets stay inside this workspace.' : 'Start from the brand’s website to draft everything below, or fill it in yourself.'}</p></div></div>{!workspace && <WebsiteSetup api={api} mode="workspace" disabled={disabled} onWorking={setWebsiteWorking} onDraft={applyWebsiteDraft} onReview={() => document.getElementById('cs-knowledge-audience')?.focus()} result={websiteDraft} />}<div className={hideEdition ? 'cs-one-field' : 'cs-two-fields'}><Field id="cs-workspace-name" className={workspace ? '' : 'is-required'} label="Workspace name" hint={nameLocked ? 'This studio has one workspace. Its name comes with the app.' : undefined}><input id="cs-workspace-name" value={draft.name} maxLength={160} readOnly={nameLocked} onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))} placeholder="Your team or client" required /></Field>{!hideEdition && <Field id="cs-workspace-edition" label="Edition" hint={workspace ? "Edition is fixed for an existing workspace. Create another workspace for a different edition." : "Controls the available channel families and editorial policies."}><select id="cs-workspace-edition" disabled={Boolean(workspace)} value={draft.editionId} onChange={(event) => setDraft((current) => ({ ...current, editionId: event.target.value }))}>{(editions.length ? editions : [{ id: 'general', label: 'General studio' }, { id: 'semrush', label: 'Semrush workspace' }]).map((edition) => <option key={edition.id} value={edition.id}>{edition.label}</option>)}</select></Field>}</div></section>
    <section className="cs-panel"><div className="cs-panel-title"><div><h3>The brand</h3><p>Plain language works best. Be specific about the people, value and claims that matter.</p></div></div>{groups.map((group, index) => <div className="cs-knowledge-group" key={index}><div className="cs-knowledge-group-heading"><div><h4>{group.title}</h4><p>{group.detail}</p></div></div><div className="cs-knowledge-grid">{KNOWLEDGE_FIELDS.filter(([key]) => group.keys.includes(key)).map(([key, label, placeholder]) => <Field key={key} id={`cs-knowledge-${key}`} label={label}><textarea id={`cs-knowledge-${key}`} rows={key === 'voice' || key === 'editorialRules' ? 4 : 3} maxLength={20000} value={draft.knowledge[key] || ''} onChange={(event) => knowledge(key, event.target.value)} placeholder={placeholder} /></Field>)}</div></div>)}</section>
    <section className="cs-panel" id="cs-official-social-accounts">
      <div className="cs-panel-title"><div><h3>Official social accounts</h3><p>Save the public profiles your brand owns. Add these profiles to a research program to collect public post counts with Apify.</p></div></div>
      <div className="cs-two-fields">{[['linkedin', 'LinkedIn', 'https://www.linkedin.com/company/your-brand'], ['x', 'X', 'https://x.com/yourbrand']].map(([platform, label, placeholder]) => <Field key={platform} id={`cs-official-${platform}`} label={`${label} profile URLs`}>
        <textarea id={`cs-official-${platform}`} rows={3} maxLength={2400} placeholder={placeholder} value={socials[platform]}
          onChange={event => { setSocials({ ...socials, [platform]: event.target.value }); setSocialsChanged(true); }} />
      </Field>)}</div><p>Enter one URL per line. Day-7 benchmarks use comparable organic LinkedIn posts.</p>
    </section>
    <section className="cs-panel" id="cs-products"><div className="cs-panel-title"><div><h3>Products</h3><p>The one list of what the brand sells. Writers only use the capabilities you give here, and research and the editorial toolkit read the same list: mark each product Enterprise or Self-serve.</p></div><Button type="button" className="cs-quiet" onClick={() => { const id = `product-${Date.now()}-${draft.products.length}`; setProductOpen(id, true); setDraft((current) => ({ ...current, products: [...current.products, { id, name: '', url: '', segment: 'general', affiliateEligible: false, description: '', capabilities: [], tools: [] }] })); }}><Plus size={14} />Add product</Button></div>{draft.products.length ? <div className="cs-product-list">{draft.products.map((item, index) => { const key = productKey(item, index); const lines = (value) => (Array.isArray(value) ? value : String(value || '').split('\n')).filter((entry) => (typeof entry === 'string' ? entry.trim() : entry)).length; const host = (() => { try { return new URL(item.url).hostname.replace(/^www\./, ''); } catch (_) { return ''; } })(); return <details className="cs-product-record" key={key} open={openProducts.has(key)} onToggle={(event) => setProductOpen(key, event.currentTarget.open)}><summary className="cs-product-summary"><span className="cs-product-summary-main"><strong>{text(item.name).trim() || 'New product'}</strong><small>{[{ enterprise: 'Enterprise', 'self-serve': 'Self-serve / PLG' }[item.segment] || 'General', host, lines(item.capabilities) ? plural(lines(item.capabilities), 'capability', 'capabilities') : '', lines(item.tools) ? plural(lines(item.tools), 'tool') : ''].filter(Boolean).join(' · ')}</small></span>{item.affiliateEligible && <span className="cs-product-flag">Affiliate</span>}<ChevronDown size={15} className="cs-product-chevron" aria-hidden="true" /></summary><div className="cs-product-body"><div className="cs-three-fields"><Field id={`cs-product-name-${index}`} label="Product name"><input id={`cs-product-name-${index}`} value={item.name || ''} onChange={(event) => product(index, 'name', event.target.value)} /></Field><Field id={`cs-product-url-${index}`} label="Approved product URL"><input id={`cs-product-url-${index}`} type="url" value={item.url || ''} onChange={(event) => product(index, 'url', event.target.value)} placeholder="https://…" /></Field><Field id={`cs-product-segment-${index}`} label="Product segment"><select id={`cs-product-segment-${index}`} value={item.segment || 'general'} onChange={(event) => product(index, 'segment', event.target.value)}><option value="general">General</option><option value="enterprise">Enterprise</option><option value="self-serve">Self-serve / PLG</option></select></Field></div><Field id={`cs-product-description-${index}`} label="What it does"><textarea id={`cs-product-description-${index}`} rows={2} value={item.description || ''} onChange={(event) => product(index, 'description', event.target.value)} /></Field><div className="cs-two-fields"><Field id={`cs-product-capabilities-${index}`} label="Supported capabilities" hint="One verified capability per line."><textarea id={`cs-product-capabilities-${index}`} rows={3} value={Array.isArray(item.capabilities) ? item.capabilities.join('\n') : item.capabilities || ''} onChange={(event) => product(index, 'capabilities', event.target.value)} /></Field><Field id={`cs-product-tools-${index}`} label="Approved tools" hint="One tool name per line."><textarea id={`cs-product-tools-${index}`} rows={3} value={Array.isArray(item.tools) ? item.tools.map((tool) => typeof tool === 'string' ? tool : tool.name).join('\n') : item.tools || ''} onChange={(event) => product(index, 'tools', event.target.value)} /></Field></div><label className="cs-check"><input type="checkbox" checked={Boolean(item.affiliateEligible)} onChange={(event) => product(index, 'affiliateEligible', event.target.checked)} /><span>Approved for affiliate use<small>Only self-serve products should be eligible for affiliate content.</small></span></label><div className="cs-product-record-foot"><Button type="button" className="cs-quiet" aria-label={`Remove product ${index + 1}`} onClick={() => setDraft((current) => ({ ...current, products: current.products.filter((_, i) => i !== index) }))}><X size={13} />Remove product</Button></div></div></details>; })}</div> : <div className="cs-inline-empty">No products yet. Without approved facts, product claims and recommendations must remain a stated gap.</div>}</section>
    </fieldset></form>{workspace && renderBrandImages && <section className="cs-brand-images" aria-label="Brand reference images">{renderBrandImages()}</section>}{workspace && <ResearchKnowledge workspace={workspace} api={api} action={action} disabled={disabled} />}</div>;
}

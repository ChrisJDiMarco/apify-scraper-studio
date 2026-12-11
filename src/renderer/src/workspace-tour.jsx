import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronDown, ChevronUp, Compass, X } from 'lucide-react';
import { Dialog } from './role-screens.jsx';
import { can, roleLabel } from './viewer.js';
import './workspace-tour.css';

export const tourKey = (viewer, workspace) => `${workspace?.id || viewer?.workspaceId || ''}:${viewer?.isSuperAdmin && !viewer?.preview ? 'superadmin' : viewer?.roleId || viewer?.role || ''}`;
const personKey = (viewer, workspace) => `${viewer?.id || ''}:${tourKey(viewer, workspace)}`;
export function tourSteps(viewer, pages = []) {
  const role = viewer?.base || viewer?.role;
  const channel = role === 'channel';
  const admin = role === 'admin';
  const approves = can(viewer, 'decideResearchTheme') || can(viewer, 'approveResearchThemes');
  const generates = can(viewer, 'createAssetKit');
  const editsPrograms = can(viewer, 'saveResearchProgram');
  const editsInstructions = can(viewer, 'saveChannelInstructions');
  const addsTypes = can(viewer, 'saveChannelAssetType');
  const editsKnowledge = can(viewer, 'saveChannelKnowledge');
  const addsExamples = can(viewer, 'addChannelReference');
  const home = [
    'Start here for your next actions and recent activity.',
    can(viewer, 'readShareOfVoiceOverview') && 'Share of Conversation shows your 30-day summary for the research programs you can see. Open the dashboard to compare programs or filter to one.',
    ['admin', 'editor'].includes(role) && can(viewer, 'readTrendHistory') && 'Recent activity and Inbox flag possible breaking news and link to the source posts.',
  ].filter(Boolean).join(' ');
  const instructions = [
    channel ? 'In My channel, open Asset types and choose a format.' : 'Under Studio setup, open Channels and choose a channel, then select an asset type.',
    editsInstructions ? 'For an editable format, update Writing instructions and save. Include your audience, tone, length, and required sections.' : 'Review the guidance for that format. Ask an admin if it needs an update.',
    addsTypes && 'Use Add asset type to make a reusable written format with its own sections and instructions.',
  ].filter(Boolean).join(' ');
  const guidance = [
    editsKnowledge && 'Save who you write for, your voice, and what to avoid in Channel knowledge.',
    addsExamples && 'In Image examples, add an approved visual and explain what should carry over, such as the layout or type style.',
  ].filter(Boolean).join(' ');
  const tools = ['datasets', 'sheets', 'workflows', 'runs'].some((page) => pages.includes(page));
  const rows = [
    { page: 'home', title: 'Start on Home', text: home + (tools && pages.includes('programs') ? ' Open Workbench in the sidebar for your research tools.' : '') },
    { page: pages.includes('programs') ? 'programs' : 'research', title: 'See what research tracks', text: editsPrograms ? 'Programs follow topics and sources, then turn the results into trends. Set the focus and sources first. Schedule shows estimated spend per run and for the next 30 days as you adjust it. Share of Conversation can use the program’s focus and brand to set up tracking.' : 'Open a program to see what it follows and where the research comes from. Programs feed the trends you can see. Ask an admin if you need a program changed.' },
    { page: 'trends', title: channel ? 'Choose trends for your channel' : 'Review trends and their reports', text: channel ? can(viewer, 'setTrendAdoption') ? 'Open an approved trend to read the brief and its sources. Choose Using or Not for us to update your channel’s shared board.' : 'You can view approved trends and your channel’s shared decisions. Open a trend to read the brief and its sources.' : `${approves ? 'Open a trend to inspect the evidence, then approve the ones worth covering.' : 'Open a trend to read its reports and inspect the evidence.'} Follow-up reports explain what changed or why discussion picked up again and link back to prior coverage when available.${can(viewer, 'retryStudioRun') ? ' If report writing stops, Trends offers one retry for the unfinished outputs.' : ''}` },
    { page: channel ? 'mychannel' : 'channels', section: 'instructions', title: 'Set instructions for your assets', text: instructions },
    guidance && { page: channel ? 'mychannel' : 'channels', section: editsKnowledge ? 'knowledge' : 'images', title: 'Show the AI your channel’s style', text: guidance },
    { page: 'assets', title: generates ? 'Make and review assets' : 'Review your assets', text: generates ? 'Open a trend’s report or choose a trend in Assets. Select Make channel assets, choose formats, and review the estimate before confirming. Finished drafts and images appear in Assets.' : 'Read and download the reports and assets available to your role. Ask an admin if you need access to generate drafts.' },
    { page: channel ? 'plan' : 'calendar', title: 'Plan what goes out', text: 'Use Calendar to see what is planned and when it goes out. Open an item to find the trend and assets behind it.' },
    admin && { page: 'people', title: 'Manage workspace access', text: viewer?.isSuperAdmin && !viewer?.preview ? 'Manage people in this workspace, or add an existing account from another workspace. Choose their role and channel here without creating another account.' : 'Manage the people and roles in this workspace. A Super Admin creates workspaces and adds existing accounts across workspaces.' },
    { page: 'ask', title: 'Ask AI about your work', text: 'Try “Summarize my latest trend” or ask for a draft or an image. Open the suggested action to check what it will make before you confirm.' },
  ].filter(Boolean);
  if (pages.includes('workflows') && can(viewer, 'saveWorkflow')) {
    rows.splice(rows.findIndex((row) => row.page === 'trends') + 1, 0, { page: 'workflows', title: 'Schedule a breaking news check',
      text: 'Set up a scheduled Quick scan and turn on breaking news alerts. Review the estimate and approve its budget before enabling the schedule.' });
  }
  const available = rows.filter((step) => pages.includes(step.page) || step.page === 'home' && pages.includes('overview'));
  return available.length ? available : [{ page: '', title: 'Your workspace', text: 'Use the workspace menu to see where you’re working. Your role controls the pages and actions available to you.' }];
}

// Completion is keyed by person in memory and workspace + role in the server's per-person preferences. Replays in
// View as demonstrate the other role without writing completion to the admin's real preferences.
export function WorkspaceTour({ viewer, workspace, pages = [], onOpenPage, onSave, onClose, enabled = true }) {
  const titleId = useId();
  const [closed, setClosed] = useState({});
  const [replay, setReplay] = useState('');
  const [active, setActive] = useState({ key: '', index: -1 });
  const [minimized, setMinimized] = useState(false);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const titleRef = useRef(null);
  const key = tourKey(viewer, workspace);
  const personal = personKey(viewer, workspace);
  const live = useRef({ personal, key, viewer }); live.current = { personal, key, viewer };
  useEffect(() => {
    const start = () => { setReplay(live.current.personal); setActive({ key: live.current.personal, index: -1 }); setProblem(''); };
    window.addEventListener('golden-thread-replay-tour', start);
    return () => window.removeEventListener('golden-thread-replay-tour', start);
  }, []);
  const seen = Boolean(viewer?.prefs?.workspaceTours?.[key]);
  const show = enabled && Boolean(viewer?.id && viewer?.role && workspace?.id) && (replay === personal || (viewer.workspaceId && !viewer.preview && !seen && !closed[personal]));
  const index = active.key === personal ? active.index : -1;
  const steps = tourSteps(viewer, pages);
  const step = steps[index];
  useEffect(() => { if (show && index >= 0) titleRef.current?.focus({ preventScroll: true }); }, [show, index, personal]);
  async function finish() {
    if (saving) return;
    const finishing = personal;
    setSaving(true); setProblem('');
    try {
      if (!viewer.preview && onSave) await onSave({ workspaceTours: { [key]: new Date().toISOString() } });
      setClosed((value) => ({ ...value, [finishing]: true }));
      setReplay((value) => value === finishing ? '' : value);
      if (live.current.personal === finishing) onClose?.();
    } catch (error) { setMinimized(false); setProblem(error?.message || 'The walkthrough could not be saved. Try again.'); }
    finally { setSaving(false); }
  }
  function go(next) {
    setProblem('');
    setMinimized(false);
    if (next >= steps.length) { finish(); return; }
    const target = steps[next];
    if (target?.page && onOpenPage?.(target.page, target.section || '') === false) return;
    setActive({ key: personal, index: next });
  }
  if (!show) return null;
  const label = viewer.isSuperAdmin && !viewer.preview ? 'Super Admin' : roleLabel(viewer);
  if (!step) return <Dialog labelledBy={titleId} onClose={finish} closeDisabled={saving} className="workspace-tour-intro">
    <header className="studio-dialog-head"><div><h2 id={titleId}>Welcome to {workspace.name || 'your workspace'}</h2><p className="studio-dialog-meta">{label}{viewer.channelName ? ` · ${viewer.channelName}` : ''}</p></div></header>
    <div className="studio-dialog-body"><p>See where to start and what you can do in this workspace. The walkthrough opens each page so you can try it as you go. Replay it anytime from the account menu.</p>{problem && <p className="studio-error" role="alert">{problem}</p>}</div>
    <footer className="workspace-tour-actions"><button type="button" className="studio-quiet" disabled={saving} onClick={finish}>Skip for now</button><button type="button" className="studio-primary" disabled={saving} onClick={() => go(0)}><Compass size={15} aria-hidden="true" />Start walkthrough</button></footer>
  </Dialog>;
  return <aside className="workspace-tour-card" role="region" aria-label="Workspace walkthrough" data-minimized={minimized}>
    <header><span>{workspace.name} · {label}</span><div className="workspace-tour-controls">
      <button type="button" className="studio-quiet workspace-tour-toggle" aria-expanded={!minimized} onClick={() => setMinimized((value) => !value)}>{minimized ? <><ChevronUp size={15} aria-hidden="true" />Continue walkthrough</> : <><ChevronDown size={15} aria-hidden="true" />Minimize</>}</button>
      <button type="button" className="studio-icon-button" aria-label="Skip walkthrough" disabled={saving} onClick={finish}><X size={16} aria-hidden="true" /></button>
    </div></header>
    <p className="workspace-tour-progress">Step {index + 1} of {steps.length}</p>
    <h2 ref={titleRef} tabIndex={-1}>{step.title}</h2><p>{step.text}</p>
    {problem && <p className="studio-error" role="alert">{problem}</p>}
    <footer className="workspace-tour-actions">{index > 0 ? <button type="button" className="studio-quiet" disabled={saving} onClick={() => go(index - 1)}><ArrowLeft size={15} aria-hidden="true" />Back</button> : <span />}
      <button type="button" className="studio-primary" disabled={saving} onClick={() => go(index + 1)}>{index === steps.length - 1 ? <><Check size={15} aria-hidden="true" />Finish walkthrough</> : <>Next<ArrowRight size={15} aria-hidden="true" /></>}</button></footer>
  </aside>;
}

import { InboxDesk } from './editorial-desk.jsx';
import React, { useMemo, useState } from 'react';
import { ArrowRight, BadgeCheck, Bell, CheckCheck, CircleAlert, ExternalLink, FileText, FolderOpen, Megaphone, MessageSquareText, PenLine, Radar, ScrollText, Send, TrendingUp, Workflow, Wallet } from 'lucide-react';
import { officialIncidentUrl } from '../../shared/news-identity.js';
import { INBOX_KIND_LABEL, buildInbox } from './inbox-model.js';
import { formatDay, useViewer, writeProps } from './viewer.js';
import { readChoice, saveChoice } from './choices.js';
import './weekly-briefing.css';

// Inbox, for every role: trends that need this person's OK, channel answers, edits, finished and stopped runs, prompt
// changes and (for channel owners) trends routed to their channel. Built on the client from the pushed state
// (inbox-model.js); "Mark all read" saves the time in the person's prefs (setViewPrefs({ inboxSeenAt })), with this
// browser's copy as a fallback when the studio can't save it.
const LOCAL_SEEN = 'studio.inbox.seenAt';
const ICONS = { 'publication-reminder': Bell, 'official-update': BadgeCheck, 'breaking-news': CircleAlert, 'needs-ok': TrendingUp, adoption: Megaphone, edit: PenLine, 'run-finished': Radar, 'run-stopped': CircleAlert, 'prompt-change': ScrollText, routed: Send, 'workflow-review': TrendingUp, 'workflow-budget': Wallet, 'workflow-draft': Wallet, 'workflow-finished': Workflow, 'workflow-stopped': CircleAlert, note: MessageSquareText };
const TARGET_ICONS = { report: FileText, folder: FolderOpen };
const readLocal = () => { try { return window.localStorage.getItem(LOCAL_SEEN) || ''; } catch { return ''; } };
const writeLocal = (value) => { try { window.localStorage.setItem(LOCAL_SEEN, value); } catch { /* a convenience only */ } };
const later = (a, b) => ((Date.parse(a || '') || 0) >= (Date.parse(b || '') || 0) ? a || '' : b || '');

// When something happened, in short words: "Just now", "3 hours ago", "Yesterday", "Oct 14".
export function whenLabel(value, now = Date.now()) {
  const ms = Date.parse(value || ''); if (!Number.isFinite(ms)) return '';
  const minutes = Math.round((now - ms) / 60000);
  if (minutes < 2) return 'Just now';
  if (minutes < 60) return `${minutes} minutes ago`;
  if (minutes < 24 * 60) { const hours = Math.round(minutes / 60); return `${hours} ${hours === 1 ? 'hour' : 'hours'} ago`; }
  const today = new Date(now); const then = new Date(ms);
  const days = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()) - new Date(then.getFullYear(), then.getMonth(), then.getDate())) / 86400000);
  return days === 1 ? 'Yesterday' : formatDay(value);
}

// Mark all read: this browser's copy first (so the badge clears even when the save is refused), then the person's prefs.
// Shared with the ⌘K palette's Mark Inbox read. Throws when the studio couldn't save it; the local copy still holds.
export async function markInboxRead(api, now = new Date().toISOString()) {
  writeLocal(now);
  if (typeof api?.setViewPrefs === 'function') await api.setViewPrefs({ inboxSeenAt: now });
  return now;
}

// The unread count for the sidebar's Inbox badge, from the same rows.
export function inboxUnread(state, viewer) {
  return buildInbox({ state, viewer, seenAt: later(viewer?.prefs?.inboxSeenAt, readLocal()) }).unread;
}

function InboxRow({ item, onOpenTarget, compact = false }) {
  const Icon = ICONS[item.kind] || TARGET_ICONS[item.target?.kind] || Bell;
  const href = item.target?.kind === 'official-update' ? officialIncidentUrl(item.target.id) : '';
  const Item = href ? 'a' : 'button';
  const Go = href ? ExternalLink : ArrowRight;
  const action = href ? { href, target: '_blank', rel: 'noopener noreferrer' } : { type: 'button', onClick: () => onOpenTarget?.(item.target) };
  return <li>
    <Item className={`ib-row${item.unread ? ' is-unread' : ''} kind-${item.kind}`} {...action}>
      <span className="ib-icon" aria-hidden="true"><Icon size={compact ? 16 : 17} /></span>
      <span className="ib-copy"><strong>{item.title}</strong>{item.detail && <small>{item.detail}</small>}</span>
      <span className="ib-meta"><time dateTime={item.at}>{whenLabel(item.at)}</time>{item.unread && <span className="ib-dot"><span className="sr-only">Unread</span></span>}</span>
      {!compact && <Go size={15} aria-hidden="true" className="ib-go" />}
      {!compact && <span className="sr-only">, {INBOX_KIND_LABEL[item.kind]}</span>}
    </Item>
    {!compact && item.relatedTarget && <button type="button" className="studio-quiet ib-related" onClick={() => onOpenTarget?.(item.relatedTarget)}>View related coverage<ArrowRight size={14} aria-hidden="true" /></button>}
  </li>;
}

export function InboxView({ focusTask, state = {}, viewer: viewerIn, api = {}, onOpenTarget, onMarkRead }) {
  const contextViewer = useViewer(); const viewer = viewerIn || contextViewer;
  const [seenLocal, setSeenLocal] = useState(readLocal);
  const [saving, setSaving] = useState(false);
  // The filter is remembered for this person on this device.
  const [filter, setFilterState] = useState(() => readChoice(viewer, 'inbox.filter', 'all') || 'all');
  const setFilter = (value) => { setFilterState(value); saveChoice(viewer, 'inbox.filter', value === 'all' ? '' : value); };
  const [note, setNote] = useState('');
  const seenAt = later(viewer.prefs?.inboxSeenAt, seenLocal);
  const { items, unread } = useMemo(() => buildInbox({ state, viewer, seenAt }), [state.contentStudio, state.resultNotices, state.activity, viewer, seenAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const kinds = [...new Set(items.map((item) => item.kind))];
  // A remembered filter that has nothing to show any more (that kind of row is gone) falls back to All.
  const active = filter === 'all' || filter === 'unread' || kinds.includes(filter) ? filter : 'all';
  const shown = items.filter((item) => active === 'all' || (active === 'unread' ? item.unread : item.kind === active));
  async function markAllRead() {
    if (saving || viewer.preview || !items.length) return;
    const now = new Date().toISOString();
    setSaving(true); setNote(''); setSeenLocal(now);
    try { await markInboxRead(api, now); setNote('All caught up.'); onMarkRead?.(now); }
    catch { setNote('Marked read on this browser. The studio couldn’t save it for your other devices.'); onMarkRead?.(now); }
    finally { setSaving(false); }
  }
  return <div className="studio-screen studio-page ib-page">
    <div className="studio-page-head"><div><h1>Inbox</h1><p>{unread ? `${unread} new since you last looked.` : 'You’re all caught up.'} What changed that needs you, from the last 30 days.</p></div>
      <div className="studio-head-actions"><button type="button" className="studio-quiet" {...writeProps(viewer, saving || !unread)} onClick={markAllRead}><CheckCheck size={15} aria-hidden="true" />Mark all read</button></div></div>
    <InboxDesk focusTask={focusTask} viewer={viewer} api={api} open={onOpenTarget} />
    <p className="ib-note" role="status">{note}</p>
    {items.length > 0 && <div className="studio-filters" role="group" aria-label="Show">
      {[['all', 'All', items.length], ['unread', 'Unread', unread], ...kinds.map((kind) => [kind, INBOX_KIND_LABEL[kind] || kind, items.filter((item) => item.kind === kind).length])].filter(([value, , count]) => value === 'all' || count).map(([value, label, count]) => <button type="button" key={value} aria-pressed={active === value} onClick={() => setFilter(value)}>{label}<span>{count}</span></button>)}
    </div>}
    {!items.length ? <div className="studio-empty big ib-empty"><Bell size={28} aria-hidden="true" /><p>Nothing here yet. Trends that need your OK, finished and stopped runs, channel answers, edits to reports and notes that mention you show up here as they happen.</p></div>
      : !shown.length ? <div className="studio-empty"><p>Nothing {active === 'unread' ? 'unread' : 'like that'} right now.</p><button type="button" className="studio-quiet small" onClick={() => setFilter('all')}>Show everything</button></div>
      : <ul className="ib-list" aria-label="Inbox">{shown.map((item) => <InboxRow key={item.id} item={item} onOpenTarget={onOpenTarget} />)}</ul>}
  </div>;
}

// Home's "Recent": the newest Inbox rows on the page, so what changed is one glance away, with the same unread dot,
// Mark all read, and a way to the whole Inbox (the older ones, and its filters).
export function InboxRecent({ state = {}, viewer: viewerIn, api = {}, limit = 5, onOpenTarget, onOpenInbox, onMarkRead, showEmpty = false }) {
  const contextViewer = useViewer(); const viewer = viewerIn || contextViewer;
  const [seenLocal, setSeenLocal] = useState(readLocal);
  const [saving, setSaving] = useState(false);
  const seenAt = later(viewer.prefs?.inboxSeenAt, seenLocal);
  const { items, unread } = useMemo(() => buildInbox({ state, viewer, seenAt }), [state.contentStudio, state.resultNotices, state.activity, viewer, seenAt]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!items.length && !showEmpty) return null;
  async function markAllRead() {
    if (saving || viewer.preview) return;
    const now = new Date().toISOString();
    setSaving(true); setSeenLocal(now);
    try { await markInboxRead(api, now); } catch { /* this browser's copy still counts */ }
    finally { setSaving(false); onMarkRead?.(now); }
  }
  return <section className="wb-card wb-recent" aria-labelledby="wb-recent-title" data-spot="home.recent">
    <header className="wb-card-head"><span className="wb-icon tone-ink" aria-hidden="true"><Bell size={17} /></span><h2 id="wb-recent-title"><span className="wb-title-text">Recent</span>{unread > 0 && <> <span className="wb-count">{unread} new</span></>}</h2>
      {unread > 0 && <button type="button" className="wb-link" {...writeProps(viewer, saving)} onClick={markAllRead}>Mark all read</button>}</header>
    {!items.length && <p className="wb-empty">No recent activity yet.</p>}
    <ul className="ib-list is-compact" aria-label="Recent">{items.slice(0, limit).map((item) => <InboxRow key={item.id} item={item} onOpenTarget={onOpenTarget} compact />)}</ul>
    {onOpenInbox && <button type="button" className="wb-link" data-spot="home.inbox" onClick={onOpenInbox}>{items.length > limit ? `See all ${items.length} in Inbox` : 'Open Inbox'}<ArrowRight size={13} aria-hidden="true" /></button>}
  </section>;
}

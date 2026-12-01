import React, { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, ClipboardCopy, LoaderCircle, UserPlus, X } from 'lucide-react';
import { Dialog, DialogClose, copyText } from './role-screens.jsx';
import { AccessList, capabilityRules, linkMessage, roleOf, roleSummary } from './person-sheet.jsx';
import { plural, writeProps } from './viewer.js';
import { ProgramAccessField } from './program-access-field.jsx';

// Invite people: paste one or more work emails, choose their role (and channel for a channel role), optionally adjust
// what they can do, then one inviteMembers call adds everyone. The answer depends on how this studio signs in: with
// personal links each person gets one to copy and send; with company sign-in they just sign in. When the server sends
// email (signIn.email), each invite is also emailed, and a link is offered to copy only as the fallback. The Mac doesn't invite.
const list = (value) => (Array.isArray(value) ? value : []);
const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;
const runWith = (action, fn) => (action ? action(fn, '', true) : Promise.resolve().then(fn));
// "pat.lee@semrush.com" → "Pat Lee", the name the server gives an invite without one.
export const nameFromEmail = (email) => String(email || '').split('@')[0].split(/[._+-]+/).filter(Boolean).map((word) => word[0].toUpperCase() + word.slice(1)).join(' ');
// Pasted text → addresses. Commas, semicolons and new lines separate entries; "Pat Lee <pat@x.com>" from a mail client
// keeps just the email, and so does "mailto:". An entry with no email in it is kept word by word, so a mistyped
// address shows up (and is flagged) instead of vanishing.
const EMAIL_IN_TEXT = /[^\s<>(),;"']+@[^\s<>(),;"']+/g;
export function parseEmails(text) {
  return String(text || '').split(/[,;\n\r]+/).flatMap((entry) => {
    const found = entry.match(EMAIL_IN_TEXT);
    return found || entry.split(/\s+/);
  }).map((part) => part.replace(/^mailto:/i, '').trim().toLowerCase()).filter(Boolean);
}
// Each pasted address with what's wrong with it, if anything.
export function checkEmails(entries, members) {
  const taken = new Set(list(members).map((member) => String(member.email || '').toLowerCase()).filter(Boolean));
  const seen = new Set();
  return entries.map((entry) => {
    const problem = !EMAIL.test(entry.email) ? 'Not an email address' : seen.has(entry.email) ? 'Listed twice' : taken.has(entry.email) ? 'Already in the studio' : '';
    seen.add(entry.email);
    return { ...entry, problem };
  });
}

export function InviteDialog({ team, viewer = {}, api, action, preset = {}, studioName, origin = '', onClose, onInvited }) {
  const access = team?.access || null;
  const rules = useMemo(() => capabilityRules(access), [access]);
  const roles = list(access?.roles);
  const channels = list(team?.channels);
  const signIn = team?.signIn || {};
  const titleId = useId(); const pasteId = useId(); const hintId = useId();
  const pasteRef = useRef(null);
  const recipientsRef = useRef(null);
  const committedCount = useRef(0);
  const [draft, setDraft] = useState('');
  // Addresses handed in (Ask AI's invite-people) start as rows, the same as pasted ones.
  const [entries, setEntries] = useState(() => [...new Set(list(preset.emails).map((email) => String(email || '').trim().toLowerCase()).filter(Boolean))].slice(0, 50).map((email) => ({ key: `${email}-${Math.random().toString(36).slice(2, 8)}`, email, name: '' })));
  const [role, setRole] = useState(preset.role || (roles.some((entry) => entry.id === 'editor') ? 'editor' : roles[0]?.id || 'editor'));
  const [channelId, setChannelId] = useState(preset.channelId || '');
  // Which research programs they see: every program unless the admin chooses (preset.programIds: a program's Invite).
  const [programIds, setProgramIds] = useState(Array.isArray(preset.programIds) ? preset.programIds : null);
  const [adjust, setAdjust] = useState(false);
  const [grants, setGrants] = useState([]);
  const [denies, setDenies] = useState([]);
  const [notes, setNotes] = useState({});
  const [problem, setProblem] = useState('');
  const [overLimit, setOverLimit] = useState(false);
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null);
  const [copied, setCopied] = useState('');
  const roleDef = roleOf(access, role);
  const base = roleDef?.base || 'editor';
  const checked = checkEmails(entries, team?.members);
  const draftEntries = parseEmails(draft).map((email) => ({ key: email, email, name: '' }));
  const people = checkEmails([...entries, ...draftEntries].slice(0, 50), team?.members).filter((entry) => !entry.problem);
  const ready = people.length;
  useLayoutEffect(() => {
    const recipients = recipientsRef.current;
    if (recipients && committedCount.current && entries.length > committedCount.current) {
      recipients.scrollTop = recipients.scrollHeight;
    }
    committedCount.current = entries.length;
  }, [entries.length]);

  function take(text = draft) {
    const emails = parseEmails(text);
    if (emails.length) {
      const next = [...entries, ...emails.map((email) => ({ key: `${email}-${Math.random().toString(36).slice(2, 8)}`, email, name: '' }))];
      setOverLimit(next.length > 50);
      setEntries(next.slice(0, 50));
      setProblem('');
    }
    setDraft('');
  }
  function remove(entry) {
    setEntries((current) => current.filter((row) => row.key !== entry.key));
    setOverLimit(false);
    setProblem('');
    pasteRef.current?.focus();
  }
  function chooseRole(id) { setRole(id); setGrants([]); setDenies([]); setNotes({}); setProblem(''); }
  async function send(event) {
    event.preventDefault();
    if (draft.trim()) take();
    if (!ready) { setProblem(entries.length || draftEntries.length ? 'None of these can be invited. Check the addresses marked below.' : 'Paste at least one work email.'); pasteRef.current?.focus(); return; }
    if (base === 'channel' && !channelId) { setProblem('Choose the channel they own.'); return; }
    setSending(true); setProblem('');
    try {
      const answer = await runWith(action, () => api.inviteMembers({ people: people.map((entry) => ({ email: entry.email, ...(entry.name.trim() ? { name: entry.name.trim() } : {}) })), role, ...(base === 'channel' ? { channelId } : {}), ...(base !== 'admin' && programIds ? { programIds } : {}), ...(adjust && (grants.length || denies.length) ? { grants, denies } : {}) }));
      setSending(false);
      if (answer === null) { setProblem('Nobody was invited. Try again.'); return; }
      setResult(answer || { members: [], links: [], skipped: [] });
      onInvited?.(answer);
    } catch (failure) { setSending(false); setProblem(failure?.message || 'Nobody was invited. Try again.'); }
  }
  async function copy(key, text) { if (await copyText(text)) { setCopied(key); setTimeout(() => setCopied(''), 1800); } }

  if (result) {
    const members = list(result.members); const links = list(result.links); const skipped = list(result.skipped);
    const byId = new Map(members.map((member) => [member.id, member]));
    const emailOf = new Map(list(result.emails).map((row) => [row.id, row.status]));
    const linkRows = links.map((link) => ({ ...link, member: byId.get(link.id), email: emailOf.get(link.id) || '' })).filter((row) => row.member);
    const emailed = members.filter((member) => emailOf.get(member.id) === 'sent');
    const unsent = linkRows.filter((row) => row.email !== 'sent');
    const sso = Boolean(result.signIn?.sso ?? signIn.sso); const google = Boolean(result.signIn?.google ?? signIn.google);
    const where = origin || (typeof window !== 'undefined' ? window.location.origin : '');
    const ssoMessage = google ? `You’re invited to the ${studioName || 'research studio'}. Go to ${where} and choose “Sign in with Google” with your work Google account.` : `You’re invited to the ${studioName || 'research studio'}. Sign in at ${where} with your company account.`;
    const all = unsent.map((row) => `${row.member.name}: ${row.url}`).join('\n');
    const emailNote = (row) => (row.email === 'failed' ? `Couldn’t email ${row.member.email}. Copy their link and send it yourself.` : row.email === 'sending' ? `Still emailing ${row.member.email}. If it doesn’t arrive, copy their link.` : '');
    return <Dialog labelledBy={titleId} onClose={onClose} className="people-sheet people-invite" wide>
      <header className="studio-dialog-head"><div><small>People & access</small><h2 id={titleId}>{members.length ? `${plural(members.length, 'person', 'people')} invited` : 'Nobody was invited'}</h2></div><DialogClose onClose={onClose} /></header>
      <div className="studio-dialog-body">
        {emailed.length > 0 && <ul className="people-invite-emailed" aria-label="Invites emailed">{emailed.map((member) => <li key={member.id}><Check size={14} aria-hidden="true" /><span>Invite emailed to <strong>{member.email}</strong></span></li>)}</ul>}
        {members.length > 0 && unsent.length > 0 && <>
          <p className="studio-hint">{emailed.length ? 'These invites weren’t emailed. Send each person their own link, and don’t open it yourself: it works once and signs in as them.' : 'Send each person their own link, and don’t open it yourself: it works once and signs in as them.'}</p>
          <ul className="people-invite-links">{unsent.map((row) => <li key={row.id}>
            <span><strong>{row.member.name}</strong><small>{emailNote(row) || row.member.email}</small></span>
            <span className="people-invite-actions">
              <button type="button" className="studio-quiet small" aria-label={`Copy ${row.member.name}’s link`} onClick={() => copy(`link-${row.id}`, row.url)}>{copied === `link-${row.id}` ? <Check size={14} aria-hidden="true" /> : <ClipboardCopy size={14} aria-hidden="true" />}{copied === `link-${row.id}` ? 'Copied' : 'Copy link'}</button>
              <button type="button" className="studio-quiet small" aria-label={`Copy the message for ${row.member.name}`} onClick={() => copy(`message-${row.id}`, linkMessage({ url: row.url, expiresAt: row.expiresAt, studioName }))}>{copied === `message-${row.id}` ? <Check size={14} aria-hidden="true" /> : <ClipboardCopy size={14} aria-hidden="true" />}{copied === `message-${row.id}` ? 'Copied' : 'Copy message'}</button>
            </span>
          </li>)}</ul>
          {unsent.length > 1 && <button type="button" className="studio-quiet small" onClick={() => copy('all', all)}>{copied === 'all' ? <Check size={14} aria-hidden="true" /> : <ClipboardCopy size={14} aria-hidden="true" />}{copied === 'all' ? 'Copied' : 'Copy all links'}</button>}
        </>}
        {members.length > 0 && !linkRows.length && emailed.length < members.length && (sso || google
          ? <div className="people-invite-sso"><p>They can sign in at <strong>{where}</strong> with their {google ? 'Google account' : 'company account'}.</p><button type="button" className="studio-quiet small" onClick={() => copy('sso', ssoMessage)}>{copied === 'sso' ? <Check size={14} aria-hidden="true" /> : <ClipboardCopy size={14} aria-hidden="true" />}{copied === 'sso' ? 'Copied' : 'Copy invite message'}</button></div>
          : <p className="studio-hint">They’re in the studio. Make each person’s sign-in link from their row when you’re ready to send it.</p>)}
        {skipped.length > 0 && <section className="people-invite-skipped" aria-label="Not invited"><h3>Not invited</h3><ul>{skipped.map((row, index) => <li key={`${row.email}-${index}`}><span>{row.email || 'A blank line'}</span><small>{row.reason}</small></li>)}</ul></section>}
      </div>
      <footer className="studio-dialog-foot"><button type="button" className="studio-primary" onClick={onClose}>Done</button></footer>
    </Dialog>;
  }

  return <Dialog labelledBy={titleId} onClose={onClose} closeDisabled={sending} initialFocus={pasteRef} className="people-sheet people-invite" wide>
    <form className="people-sheet-form" noValidate onSubmit={send}>
      <header className="studio-dialog-head"><div><small>People & access</small><h2 id={titleId}>Invite people</h2></div><DialogClose onClose={onClose} disabled={sending} /></header>
      <div className="studio-dialog-body">
        <div className="people-invite-recipients">
          <label htmlFor={pasteId}>Work emails</label>
          <div className="people-invite-input">
            {checked.length > 0 && <ul className="people-invite-list" ref={recipientsRef} aria-label="People to invite">{checked.map((entry) => <li key={entry.key} className={entry.problem ? 'is-invalid' : ''}>
              <span className="people-invite-email"><strong>{entry.email}</strong>{entry.problem && <small>{entry.problem}</small>}</span>
              <button type="button" className="studio-icon-button" aria-label={`Remove ${entry.email}`} disabled={sending} onClick={() => remove(entry)}><X size={15} aria-hidden="true" /></button>
            </li>)}</ul>}
            <textarea id={pasteId} ref={pasteRef} className="people-invite-paste" rows={1} value={draft} disabled={sending}
              placeholder={checked.length ? 'Add another email' : 'pat@company.com, sam@company.com'} aria-describedby={hintId}
              onChange={(event) => { const value = event.target.value; if (/[\s,;]$/.test(value) && value.trim()) take(value); else setDraft(value); }}
              onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); take(); } }}
              onPaste={(event) => { const text = event.clipboardData?.getData('text') || ''; if (/[\s,;]/.test(text.trim())) { event.preventDefault(); take(`${draft} ${text}`); } }}
              onBlur={() => { if (draft) take(); }} />
          </div>
          <p id={hintId} className="studio-hint">Paste a list or type one at a time. Up to 50 people.</p>
          {overLimit && <p role="alert" className="studio-error">Only the first 50 addresses were added. Invite the rest in another batch.</p>}
          {checked.some((entry) => !entry.problem) && <details className="people-invite-names">
            <summary>Set recipient names (optional)</summary>
            <div>{checked.filter((entry) => !entry.problem).map((entry) => <label key={entry.key} className="studio-field">
              <span>{entry.email}</span>
              <input aria-label={`Name for ${entry.email} (optional)`} placeholder={nameFromEmail(entry.email) || 'Name'} value={entry.name} disabled={sending} maxLength={120}
                onChange={(event) => setEntries((current) => current.map((row) => row.key === entry.key ? { ...row, name: event.target.value } : row))} />
            </label>)}</div>
          </details>}
        </div>
        <fieldset className="people-roles">
          <legend>Role</legend>
          <div className="people-role-cards" role="radiogroup" aria-label="Role">{roles.map((entry) => <label key={entry.id} className={`people-role-card role-${entry.base}${role === entry.id ? ' checked' : ''}`}>
            <input type="radio" name={`${titleId}-role`} value={entry.id} checked={role === entry.id} onChange={() => chooseRole(entry.id)} />
            <span><strong>{entry.label}{!entry.builtIn && <em className="people-custom-tag">Custom</em>}</strong><small>{entry.description}</small><small className="people-role-summary">{roleSummary(entry, rules)}</small></span>
          </label>)}</div>
        </fieldset>
        {base === 'channel' && <label className="studio-field"><span>Channel</span><select value={channelId} onChange={(event) => { setChannelId(event.target.value); setProblem(''); }}><option value="">Choose a channel</option>{channels.map((channel) => <option key={channel.id} value={channel.id}>{channel.name}</option>)}</select></label>}
        {base !== 'admin' && Array.isArray(team?.programs) && team.programs.length > 0 && <ProgramAccessField programs={team.programs} value={programIds} onChange={(next) => { setProgramIds(next); setProblem(''); }} />}
        {base !== 'admin' && <div className="people-invite-adjust">
          <button type="button" className="studio-link" aria-expanded={adjust} onClick={() => setAdjust((value) => !value)}><ChevronDown size={15} aria-hidden="true" className={adjust ? 'is-open' : ''} />Adjust access</button>
          {adjust && <AccessList access={access} base={base} roleCaps={roleDef?.capabilities} roleName={roleDef?.label || 'chosen'} grants={grants} denies={denies} notes={notes} onChange={(next) => { setGrants(next.grants); setDenies(next.denies); setNotes(next.note ? { [next.id]: next.note } : {}); }} />}
        </div>}
        {!signIn.links && !signIn.sso && <p className="studio-hint">This studio doesn’t use sign-in links, so nobody is sent one.</p>}
        {signIn.email && (signIn.links || signIn.sso) && <p className="studio-hint">Each person gets an email with {signIn.google || signIn.sso ? 'how to sign in' : 'their own one-time sign-in link'}.</p>}
        {problem && <p className="studio-error" role="alert">{problem}</p>}
      </div>
      <footer className="studio-dialog-foot">
        <button type="button" className="studio-quiet" disabled={sending} onClick={onClose}>Cancel</button>
        <button type="submit" className="studio-primary" {...writeProps(viewer, sending)}>{sending ? <LoaderCircle className="spin" size={15} aria-hidden="true" /> : <UserPlus size={16} aria-hidden="true" />}{sending ? 'Inviting…' : ready ? `Invite ${plural(ready, 'person', 'people')}` : 'Invite people'}</button>
      </footer>
    </form>
  </Dialog>;
}

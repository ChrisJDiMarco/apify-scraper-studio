import React, { useEffect, useState } from 'react';
import { ResultsSheet } from './publication-record-form.jsx';
import { copyText } from './role-screens.jsx';
import { routeLink } from './deep-links.js';
import { canRun, useViewer } from './viewer.js';
import './editorial-desk.css';

const statuses = ['Assigned','In progress','In review','Changes requested','Completed'];
const types = ['Trend review','Report','Draft review','Publish asset','Record results','Revision request'];
const fields = e => { e.preventDefault(); return Object.fromEntries(new FormData(e.currentTarget)); };
const request = detail => window.dispatchEvent(new CustomEvent('gt-assign',{detail}));

export function Assign({ api, kind, id, type, runId }) {
  const viewer = useViewer();
  if (!api?.updateEditorialDesk || !canRun(viewer,'updateEditorialDesk') || viewer.preview) return null;
  return <button type="button" className="simple-quiet" onClick={() => request({ target:kind,id,type,runId })}>Assign</button>;
}

export function Direction({ plan, value, change }) {
  const suggestion = plan?.direction;
  const [alternate, setAlternate] = useState(false);
  if (!suggestion) return null;
  const prompt = alternate ? 'Lead with the strongest sourced finding. Explain one consequence and end with a question.' : suggestion.hook;
  const text = ['Angle — '+suggestion.angle,'Format — '+(alternate ? 'Short Q&A' : suggestion.format),'Hook — '+prompt,suggestion.source && 'Source — '+suggestion.source].filter(Boolean).join('\n');
  return <div className="gt-desk">
    <label>Editorial direction<textarea rows={5} maxLength={900} value={value ?? text} onChange={e => change(e.target.value)} /></label>
    <small>{suggestion.why} {suggestion.source && <a href={suggestion.source} target="_blank" rel="noreferrer">Check source</a>}</small>
    <div><button type="button" className="simple-quiet" onClick={() => { setAlternate(!alternate); change(alternate ? text.replace('Short Q&A',suggestion.format).replace(prompt,suggestion.hook) : text.replace(suggestion.format,'Short Q&A').replace(prompt,'Lead with the strongest sourced finding. Explain one consequence and end with a question.')); }}>Suggest another</button></div>
    {suggestion.guidance?.map(rule => <small key={rule}>LinkedIn guidance · {rule}</small>)}
  </div>;
}

function Draft({ api, target, send, data }) {
  const [text,setText] = useState('');
  const [error,setError] = useState('');
  return <div className="gt-desk">
    <button type="button" className="simple-quiet" onClick={async () => {
      try { setText((await api.readStudioAsset({assetId:target.id})).markdown || 'No text available.'); }
      catch (e) { setError(e.message); }
    }}>Read draft</button>
    {error && <p role="alert">{error}</p>}
    {text && <pre>{text}</pre>}
    {target.used?.map(item => <small key={item}>Guidance used · {item}</small>)}
    {text && data.review && data.pilot && target.pilot && <form className="gt-desk" onSubmit={e => send({ ...fields(e), action:'feedback', id:target.id, reviewed:text })}>
      <label>LinkedIn decision<select required name="decision" defaultValue=""><option value="">Choose a decision</option>{['Approve','Revise','Reject'].map(x => <option key={x}>{x}</option>)}</select></label>
      <label>Reason<select required name="reason" defaultValue=""><option value="">Choose a reason</option>{data.reasons.map(x => <option key={x}>{x}</option>)}</select></label>
      <label>Editorial note<input name="note" maxLength={1200} /></label>
      <small>Approval covers the whole Social asset, including X and Facebook. Revise and Reject return it to Draft.</small>
      <button className="simple-primary">Record decision</button>
    </form>}
  </div>;
}

function Pilot({ api, data, send }) {
  const [id,setId] = useState('');
  const options = data.targets.filter(t => t.pilot);
  const selected = options.find(t => t.id === id) || options[0];
  const revisions = data.feedback.filter(f => f.decision === 'Revise');
  const approved = data.feedback.filter(f => f.decision === 'Approve' && f.createdAt);
  const hours = approved.reduce((sum,f) => sum+(Date.parse(f.at)-Date.parse(f.createdAt))/3600000,0);
  return <details><summary>Semrush LinkedIn · Editorial feedback</summary>
    <p>{revisions.length} revisions across {new Set(revisions.map(row => row.assetId)).size} drafts · {approved.length} approvals {approved.length > 0 && '· '+(hours/approved.length).toFixed(1)+'h average to approval'}</p>
    {selected ? <><label>Social draft<select value={selected.id} onChange={e => setId(e.target.value)}>{options.map(t => <option key={t.id} value={t.id}>{t.title}</option>)}</select></label>
      <Draft key={selected.id} api={api} data={data} send={send} target={selected} />
      {data.feedback.filter(f => f.assetId === selected.id).map(f => <details key={f.at}><summary>{f.decision} · {f.reason} · {new Date(f.at).toLocaleDateString()}</summary>
        <p>{f.note}</p><b>Original</b><pre>{f.original}</pre><b>Reviewed version</b><pre>{f.current}</pre></details>)}</> : <p>Generate a Social draft to start reviewing.</p>}
    <h3>Guidance for future drafts</h3>
    <p>Suggestions require three distinct drafts with the same revision or a comparable Day 1 or Day 7 LinkedIn result pattern. Paid and organic posts are evaluated separately.</p>
    {data.lessons.map(row => <form className="gt-desk" key={row.key} onSubmit={e => send({...fields(e),action:'lesson',key:row.key,decision:e.nativeEvent.submitter.value})}>
      <small>{row.count} {row.basis}</small><textarea name="text" defaultValue={row.text} maxLength={300} disabled={!data.manage} />
      {data.manage && <div><button className="simple-primary" value="Approve">Approve guidance</button> <button className="simple-quiet" value="Dismiss">Dismiss</button></div>}
    </form>)}
    {data.guidance.map(row => <p key={row.key}>{row.decision === 'Approve' ? 'Active' : row.decision} · {row.text} {data.manage && row.decision === 'Approve' && <button className="simple-quiet" onClick={() => send({action:'lesson',decision:'Revoke',key:row.key})}>Revoke</button>}</p>)}
  </details>;
}

function Desk({ api, viewer, open, initial, close, focusTask }) {
  const [data,setData] = useState(null);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  useEffect(() => {
    let live = true;
    const read = () => api.readEditorialDesk().then(value => { if (live) setData(value); }, e => { if (live) setError(e.message); });
    read();
    const refresh = setInterval(() => { if (!document.hidden) read(); },60000);
    window.addEventListener('desk-changed',read);
    return () => { live = false; clearInterval(refresh); window.removeEventListener('desk-changed',read); };
  },[api]);
  async function send(payload) {
    if (busy || viewer.preview) return;
    setBusy(true); setError(''); setNotice('');
    try {
      setData(await api.updateEditorialDesk(payload));
      setNotice('Saved');
      if (close) { window.dispatchEvent(new Event('desk-changed')); close(); }
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  const ready = Boolean(data);
  useEffect(() => {
    if (!ready || !focusTask) return;
    const node = document.getElementById('assignment-'+focusTask);
    if (node) { node.open = true; node.querySelector('summary')?.focus(); }
    else setError('This assignment is unavailable in this workspace.');
  },[ready,focusTask]);
  if (!data) return <p role="status">{error || 'Loading assignments…'}</p>;
  const person = id => data.people.find(row => row.id === id)?.name || 'Teammate';
  const options = data.people.map(row => <option key={row.id} value={row.id}>{row.name} · {row.channel || row.role}</option>);
  const selected = data.targets.findIndex(t => t.id === initial?.id && t.kind === initial.target && (!initial.runId || initial.runId === t.runId));
  const visit = target => open(target.kind === 'asset' ? viewer.base === 'channel' && target.runId ? {kind:'run',id:target.runId} : { kind:'report', id:target.id } : {...target,tab:'overview'});
  return <section className="gt-desk wb-card">
    {error && <p role="alert">{error}</p>}{notice && <small role="status">{notice}</small>}
    {initial ? <form className="gt-desk" onSubmit={e => {
      const input = fields(e);
      const target = data.targets[Number(input.target)];
      send({...input,action:'assign',kind:target.kind,id:target.id,runId:target.runId});
    }}>
      <label>Work<select name="type" defaultValue={initial.type}>{types.map(t => <option key={t}>{t}</option>)}</select></label>
      <label>Item<select required name="target" defaultValue={selected >= 0 ? selected : ''}><option value="">Choose an item</option>{data.targets.map((t,i) => <option key={i} value={i}>{t.kind} · {t.title}{t.kind === 'trend' && t.runId ? ' · '+t.runId.slice(-6) : ''}</option>)}</select></label>
      <label>Assign to<select name="owner" required defaultValue=""><option value="">Choose a teammate</option>{options}</select></label>
      <div className="gt-flex"><label>Due date<input name="due" type="date" /></label><label>Priority<select name="priority"><option>Normal</option><option>High</option><option>Low</option></select></label></div>
      <label>Instructions<textarea name="instructions" maxLength={1200} /></label>
      <button className="simple-primary" disabled={busy || viewer.preview}>Assign in Inbox</button>
    </form> : <>
      <div className="gt-flex"><h2>Assignments · {data.tasks.filter(t => t.status !== 'Completed').length} open</h2>
        {!viewer.preview && <button className="simple-primary" onClick={() => request({})}>New assignment</button>}</div>
      {data.tasks.map(task => <details key={task.id} id={'assignment-'+task.id}>
        <summary>{task.type} · {task.target.title} · {task.status}</summary>
        <p>{person(task.owner)} · {task.priority} priority {task.due && '· Due '+task.due}</p><p>{task.instructions}</p>
        <button className="simple-quiet" onClick={() => visit(task.target)}>{task.target.kind === 'publication' ? 'Record results' : 'Open '+task.target.kind}</button>
        {window.location.protocol === 'https:' && <button className="simple-quiet" type="button" onClick={async () => {
          const link = routeLink({kind:'page',page:'inbox',task:task.id},{origin:window.location.origin});
          setNotice(link && await copyText(link) ? 'Assignment link copied' : 'Could not copy this link.');
        }}>Copy assignment link</button>}
        {task.owner === data.me && task.status === 'Assigned' && <button className="simple-primary" disabled={busy} onClick={() => send({action:'update',task:task.id,version:task.history.length,status:'In progress'})}>Accept assignment</button>}
        {task.target.text && <Draft api={api} data={data} target={task.target} send={send} />}
        {task.history.map((h,i) => <p key={i}>{new Date(h.at).toLocaleString()} · {person(h.by)} · {h.status} {h.mention && '@'+person(h.mention)} {h.comment}</p>)}
        {[task.by,task.owner].includes(data.me) && !viewer.preview && <form key={task.history.length} className="gt-desk" onSubmit={e => send({...fields(e),action:'update',task:task.id,version:task.history.length})}>
          <div className="gt-flex"><label>Status<select name="status" defaultValue={task.status}>{statuses.map(s => <option key={s}>{s}</option>)}</select></label><label>Mention<select name="mention"><option value="">None</option>{options}</select></label></div>
          <label>Comment<input name="comment" maxLength={1200} /></label>
          <button className="simple-quiet" disabled={busy}>Update assignment</button>
        </form>}
      </details>)}
      {data.pilot && <Pilot api={api} send={send} data={data} />}
      <details><summary>Email preferences · Preview only</summary>
        <p>Choose which email previews to show. Staging sends no assignment emails.</p>
        <form onSubmit={e => { e.preventDefault(); send({action:'prefs',keys:new FormData(e.currentTarget).getAll('key')}); }}>
          {data.preferences.map(key => <label className="gt-check" key={key}><input type="checkbox" name="key" value={key} defaultChecked={data.prefs.includes(key)} /> {key}</label>)}
          <button className="simple-quiet" disabled={busy || viewer.preview}>Save preferences</button>
        </form>
        {data.previews.map((p,i) => <p key={i}><b>{p.key}</b> · {p.text} {p.target && <button className="studio-link" onClick={() => visit(p.target)}>Open</button>}</p>)}
      </details>
    </>}
  </section>;
}

export function InboxDesk(props) {
  return props.api?.readEditorialDesk && !props.viewer.preview && canRun(props.viewer,'updateEditorialDesk') ? <Desk key={[props.viewer.id,props.viewer.roleId,props.viewer.channelId,props.viewer.workspaceId].join("|")} {...props} /> : null;
}
export function AssignmentHost({api,viewer}) {
  const [initial,set] = useState(null);
  useEffect(() => { const show = e => set(e.detail); window.addEventListener('gt-assign',show); return () => window.removeEventListener('gt-assign',show); },[]);
  if (!initial || !api.readEditorialDesk || viewer.preview || !canRun(viewer,'updateEditorialDesk')) return null;
  return <ResultsSheet title="Assign work" onClose={() => set(null)}><Desk initial={initial} close={() => set(null)} api={api} viewer={viewer} /></ResultsSheet>;
}

import React, { useEffect, useId, useState } from 'react';
import { ArrowDown, ArrowUp, ClipboardCopy, Eye, FileText, Link2, Plus, Trash2, Upload } from 'lucide-react';
import { copyText } from './role-screens.jsx';
import { useConfirm } from './confirm-dialog.jsx';
import './creator-page-editor.css';

const SECTIONS = [
  { kind: 'brief', action: 'Add from Trends', icon: FileText },
  { kind: 'data', action: 'Add data drop', icon: Upload },
  { kind: 'update', action: 'Write an update', icon: Plus },
];
const newItem = (kind, trend) => ({
  id: crypto.randomUUID(), kind, title: trend?.title || '', body: trend?.summary || '', links: [], files: [],
  ...(trend ? { trendId: trend.id } : {}),
});
function encodeFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('This file could not be read.'));
    reader.readAsDataURL(file);
  });
}

export function CreatorPageEditor({ api, channelId, initialTrendId, onDirty, onNotice }) {
  const confirm = useConfirm();
  const titleId = useId();
  const [page, setPage] = useState(null);
  const [draft, setDraft] = useState(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [preview, setPreview] = useState('');
  const [picking, setPicking] = useState(false);
  const [trendId, setTrendId] = useState('');
  const [activeId, setActiveId] = useState('');
  const [sources, setSources] = useState(null);
  const write = (payload) => api.creatorPage({ channelId, ...payload });
  const dirty = Boolean(page && draft && (password || JSON.stringify(page.draft) !== JSON.stringify(draft)));
  useEffect(() => { onDirty(dirty); return () => onDirty(false); }, [dirty, onDirty]);

  useEffect(() => {
    let live = true;
    api.creatorPage({ channelId, action: 'read' }).then((result) => {
      if (!live) return;
      setPage(result);
      const from = result.trends.find((trend) => trend.id === initialTrendId);
      const item = from ? newItem('brief', from) : null;
      setDraft(item ? { ...result.draft, items: [...result.draft.items, item] } : result.draft);
      if (item) setActiveId(item.id);
      if (initialTrendId && !item) setProblem('This trend isn’t available to the briefing channel.');
    }).catch((error) => { if (live) setProblem(error.message); });
    return () => { live = false; };
  }, [api, channelId, initialTrendId]);

  async function perform(fn) {
    setBusy(true);
    setProblem('');
    try { await fn(); }
    catch (error) { setProblem(error.message || 'Try again in a moment.'); }
    finally { setBusy(false); }
  }
  function replace(item, change) {
    setDraft((current) => ({ ...current, items: current.items.map((row) => row.id === item.id ? { ...row, ...change } : row) }));
  }
  function add(kind, trend) {
    const item = newItem(kind, trend);
    setDraft((current) => ({ ...current, items: [...current.items, item] }));
    setActiveId(item.id);
    setPicking(false);
  }
  function move(item, direction) {
    const list = [...draft.items];
    const same = list.filter((row) => row.kind === item.kind);
    const neighbor = same[same.indexOf(item) + direction];
    if (!neighbor) return;
    const index = list.indexOf(item);
    const other = list.indexOf(neighbor);
    [list[index], list[other]] = [list[other], list[index]];
    setDraft({ ...draft, items: list });
  }
  function moveSection(index, direction) {
    setDraft((current) => {
      const sections = [...current.sections];
      const other = index + direction;
      if (other < 0 || other >= sections.length) return current;
      [sections[index], sections[other]] = [sections[other], sections[index]];
      return { ...current, sections };
    });
  }
  async function save() {
    const result = await write({ action: 'save', rev: page.rev, draft, ...(password ? { password } : {}) });
    setPage(result);
    setDraft(result.draft);
    setPassword('');
    return result;
  }
  function attach(item, file) {
    if (!file) return;
    void perform(async () => {
      if (file.size > 8 * 1024 * 1024) throw new Error('Choose a file smaller than 8 MB.');
      const result = await write({ action: 'upload', rev: page.rev, name: file.name, data: await encodeFile(file) });
      setPage(result);
      replace(item, { files: [...item.files, result.file.id] });
    });
  }
  function openSources(item) {
    void perform(async () => {
      const { links } = await write({ action: 'sources', trendId: item.trendId });
      setSources({ itemId: item.id, links });
    });
  }
  async function copy(value, label) {
    if (await copyText(value)) onNotice?.(label);
    else setProblem('Couldn’t copy. Select the text and copy it from the page.');
  }

  if (!page || !draft) return <p role={problem ? 'alert' : 'status'} className={problem ? 'studio-error' : 'studio-hint'}>{problem || 'Opening the briefing…'}</p>;
  const live = Boolean(page.published);
  const status = live ? page.published.rev !== page.rev || dirty ? 'Live · Unpublished changes' : 'Live' : 'Draft';
  const baseUrl = live ? new URL(page.url, window.location.origin).href : '';
  const groups = draft.sections.map((section) => ({ ...section, items: draft.items.filter((item) => item.kind === section.kind) }));
  return <section className="creator-editor" aria-labelledby={titleId}>
    <header className="creator-editor-head">
      <div><h2 id={titleId}>Creator briefing</h2><span className="creator-status" data-live={live}>{status}</span></div>
      <div className="creator-actions">
        <button type="button" className="simple-quiet" disabled={busy} onClick={() => perform(async () => {
          const result = await write({ action: 'preview', rev: page.rev, draft });
          setPreview(result.html);
        })}><Eye size={16} aria-hidden="true" />Preview</button>
        <button type="button" className="simple-quiet" disabled={busy || !dirty} onClick={() => perform(async () => { await save(); onNotice?.('Draft saved.'); })}>Save draft</button>
        <button type="button" className="simple-primary" disabled={busy || !draft.items.length || (live && page.published.rev === page.rev && !dirty)} onClick={() => perform(async () => {
          const latest = dirty ? await save() : page;
          const updated = await write({ action: 'publish', rev: latest.rev });
          setPage(updated);
          onNotice?.('Briefing published.');
        })}>{live ? 'Publish changes' : 'Publish page'}</button>
      </div>
    </header>
    {problem && <p className="studio-error" role="alert">{problem} {problem.includes('Reload') && <button type="button" className="simple-quiet" onClick={async () => {
      if (await confirm({ title: 'Reload the saved briefing?', lines: ['Your unsaved changes will be discarded.'], confirmLabel: 'Reload briefing', cancelLabel: 'Keep editing' })) {
        await perform(async () => { const result = await write({ action: 'read' }); setPage(result); setDraft(result.draft); setPassword(''); });
      }
    }}>Reload saved briefing</button>}</p>}
    {live && <div className="creator-sharing">
      <a href={baseUrl} rel="noreferrer" target="_blank">{baseUrl}</a>
      <div className="creator-actions">
        <button type="button" className="simple-quiet" onClick={() => copy(baseUrl, 'Briefing link copied.')}><Link2 size={16} aria-hidden="true" />Copy public link</button>
        <button type="button" className="simple-quiet" disabled={busy} onClick={async () => {
          if (await confirm({ title: 'Unpublish this briefing?', lines: ['Readers will lose access to the page and its files. Your saved draft stays available.'], confirmLabel: 'Unpublish', cancelLabel: 'Keep live' })) {
            await perform(async () => { const result = await write({ action: 'unpublish', rev: page.rev }); setPage(result); onNotice?.('Briefing unpublished.'); });
          }
        }}>Unpublish</button>
      </div>
      {page.review && <div className="creator-review"><span>{page.published.access === 'password' ? 'Staging readers enter the reviewer code, then the page password.' : 'Staging readers need the reviewer code to open this page.'}</span>
        <button type="button" className="simple-quiet" onClick={() => copy(page.reviewCode, 'Reviewer code copied.')}><ClipboardCopy size={16} aria-hidden="true" />Copy reviewer code</button></div>}
    </div>}
    <fieldset className="creator-fields" disabled={busy}>
      <div className="creator-details">
        <label>Page title<input value={draft.title} maxLength={150} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
        <label>Introduction<textarea rows={2} value={draft.intro} maxLength={800} onChange={(event) => setDraft({ ...draft, intro: event.target.value })} /></label>
        <div className="creator-access">
          <label>Reader access<select value={draft.access} onChange={(event) => setDraft({ ...draft, access: event.target.value })}><option value="password">Password required</option><option value="anyone">Anyone with the link</option></select></label>
          {draft.access === 'password' && <label>{page.hasPassword ? 'New page password' : 'Page password'}
            <input autoComplete="new-password" type="password" placeholder={page.hasPassword ? 'Keep the saved password' : 'At least 8 characters'} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>}
        </div>
      </div>
      <div className="creator-add">
        {SECTIONS.map(({ kind, action, icon: Icon }) => <button type="button" className="simple-quiet" key={kind} onClick={() => kind === 'brief' ? setPicking(!picking) : add(kind)}><Icon size={17} aria-hidden="true" />{action}</button>)}
      </div>
      {picking && <div className="creator-picker"><label>Choose a trend<select value={trendId} onChange={(event) => setTrendId(event.target.value)}>
        <option value="">{page.trends.length ? 'Select a trend' : 'No ready trends for this channel'}</option>
        {page.trends.map((trend) => <option key={trend.id} value={trend.id}>{trend.title}</option>)}
      </select></label><button className="simple-primary" type="button" disabled={!trendId} onClick={() => add('brief', page.trends.find((trend) => trend.id === trendId))}>Add brief</button></div>}
      {groups.map(({ kind, title, items }, index) => <section className="creator-group" key={kind} aria-label={title || 'Unnamed section'}>
        <div className="creator-group-head">
          <label>Section name<input maxLength={80} required value={title} onChange={(event) => {
            const name = event.target.value;
            setDraft((current) => ({ ...current, sections: current.sections.map((section) => section.kind === kind ? { ...section, title: name } : section) }));
          }} /></label>
          <button type="button" className="creator-icon" aria-label={`Move ${title || 'section'} section up`} disabled={!index} onClick={() => moveSection(index, -1)}><ArrowUp size={16} aria-hidden="true" /></button>
          <button type="button" className="creator-icon" aria-label={`Move ${title || 'section'} section down`} disabled={index === groups.length - 1} onClick={() => moveSection(index, 1)}><ArrowDown size={16} aria-hidden="true" /></button>
        </div>
        {items.map((item, index) => <article key={item.id} className="creator-item">
          <div className="creator-item-head">
            <button className="creator-item-title" type="button" aria-expanded={activeId === item.id} onClick={() => setActiveId(activeId === item.id ? '' : item.id)}>{item.title || 'Untitled'}</button>
            <button className="creator-icon" type="button" aria-label={`Move ${item.title || title} up`} disabled={!index} onClick={() => move(item, -1)}><ArrowUp size={16} /></button>
            <button className="creator-icon" type="button" aria-label={`Move ${item.title || title} down`} disabled={index === items.length - 1} onClick={() => move(item, 1)}><ArrowDown size={16} /></button>
            <button className="creator-icon" type="button" aria-label={`Remove ${item.title || title}`} onClick={() => setDraft({ ...draft, items: draft.items.filter((row) => row.id !== item.id) })}><Trash2 size={16} /></button>
          </div>
          {activeId === item.id && <div className="creator-item-fields">
            <label>Title<input value={item.title} maxLength={160} onChange={(event) => replace(item, { title: event.target.value })} /></label>
            <label>{kind === 'brief' ? 'Summary' : kind === 'data' ? 'Context for creators' : 'Update'}<textarea rows={4} value={item.body} maxLength={5000} onChange={(event) => replace(item, { body: event.target.value })} /></label>
            {item.links.map((link, linkIndex) => <div className="creator-link" key={linkIndex}>
              <label>Link label<input value={link.label} maxLength={100} onChange={(event) => replace(item, { links: item.links.map((row, i) => i === linkIndex ? { ...row, label: event.target.value } : row) })} /></label>
              <label>URL<input type="url" value={link.url} maxLength={1500} onChange={(event) => replace(item, { links: item.links.map((row, i) => i === linkIndex ? { ...row, url: event.target.value } : row) })} /></label>
              <button className="creator-icon" type="button" aria-label="Remove link" onClick={() => replace(item, { links: item.links.filter((_, i) => i !== linkIndex) })}><Trash2 size={16} /></button>
            </div>)}
            <div className="creator-actions">
              <button type="button" className="simple-quiet" disabled={item.links.length >= 8} onClick={() => replace(item, { links: [...item.links, { label: '', url: '' }] })}>Add link</button>
              {kind === 'brief' && <button type="button" className="simple-quiet" onClick={() => openSources(item)}>Choose sources</button>}
              <label className="creator-file">{kind === 'update' ? 'Attach image' : 'Attach file'}
                <input type="file" disabled={item.files.length >= (kind === 'update' ? 1 : 5)} accept={kind === 'update' ? '.png,.jpg,.jpeg,.webp' : '.pdf,.csv,.xlsx,.png,.jpg,.jpeg,.webp'} onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  attach(item, file);
                }} />
              </label>
            </div>
            {sources?.itemId === item.id && <div className="creator-source-list">
              {sources.links.length ? sources.links.map((url) => {
                const selected = item.links.some((link) => link.url === url);
                return <label key={url}><input type="checkbox" checked={selected} disabled={!selected && item.links.length >= 8} onChange={() => replace(item, {
                  links: selected ? item.links.filter((link) => link.url !== url) : [...item.links, { label: '', url }],
                })} /><span>{url}</span></label>;
              }) : <p>No source links were found in this brief. You can add a link above.</p>}
            </div>}
            {item.files.map((id) => <div className="creator-file-row" key={id}>
              <span>{page.files.find((file) => file.id === id)?.name || 'Attachment'}</span>
              <button className="creator-icon" type="button" aria-label="Remove attachment" onClick={() => replace(item, { files: item.files.filter((file) => file !== id) })}><Trash2 size={16} /></button>
            </div>)}
          </div>}
        </article>)}
      </section>)}
    </fieldset>
    {preview && <div className="creator-preview">
      <div><h3>Reader preview</h3><button className="simple-quiet" type="button" onClick={() => setPreview('')}>Close preview</button></div>
      <iframe title="Creator briefing preview" sandbox="allow-same-origin" srcDoc={preview} />
    </div>}
  </section>;
}

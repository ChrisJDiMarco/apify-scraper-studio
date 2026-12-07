import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ClipboardCopy, Eye, GripVertical, Link2, Plus, Trash2, Upload } from 'lucide-react';
import { copyText } from './role-screens.jsx';
import { useConfirm } from './confirm-dialog.jsx';
import './creator-page-editor.css';

const TREND_DRAG_TYPE = 'application/x-golden-thread-trend';
const sectionKey = (section) => section.id || section.kind;
const itemSection = (item) => item.sectionId || item.kind;
const newItem = (kind, trend) => ({
  id: crypto.randomUUID(), kind, title: trend?.title || '', body: trend?.body || trend?.summary || '', links: trend?.links || [], files: [],
  ...(trend ? { trendId: trend.id, context: trend.context || '', angle: trend.angle || '' } : {}),
});
function encodeFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('This file could not be read.'));
    reader.readAsDataURL(file);
  });
}

function TrendLibrary({ api, channelId, added, busy, onAdd, onDrag }) {
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [result, setResult] = useState({ trends: [], hasMore: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const pageSize = 8;
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError('');
    const search = setTimeout(async () => {
      try {
        const next = await api.creatorPage({ action: 'trends', channelId, query, offset });
        if (current) setResult(next);
      } catch (failure) {
        if (current) setError(failure.message || 'Trends couldn’t load.');
      } finally {
        if (current) setLoading(false);
      }
    }, query ? 180 : 0);
    return () => { current = false; clearTimeout(search); };
  }, [api, channelId, offset, query]);
  return <aside className="creator-library" aria-label="Trend library">
    <h3>{query.trim() ? 'Matching trends' : 'Recent trends'}</h3>
    <p>Choose a trend or drag it into Briefs.</p>
    <label className="creator-search"><span className="sr-only">Search trends</span>
      <input type="search" placeholder="Search current and past trends" value={query} maxLength={120} onChange={(event) => { setQuery(event.target.value); setOffset(0); }} />
    </label>
    {loading ? <p role="status">Loading trends…</p> : error ? <p role="alert">{error}</p>
      : !result.trends.length ? <p>{query.trim() ? 'No eligible trends match your search.' : 'Reports appear here when they’re ready for this channel.'}</p>
        : <ul className="creator-library-list">{result.trends.map((trend) => {
          const present = added.has(trend.id);
          return <li key={trend.id}>
            <button type="button" className="creator-trend-option" disabled={present || busy} draggable={!present && !busy}
              aria-label={present ? `${trend.title}, added to draft` : `Add ${trend.title} to draft`}
              onClick={() => onAdd(trend)}
              onDragStart={(event) => { event.dataTransfer.effectAllowed = 'copy'; event.dataTransfer.setData(TREND_DRAG_TYPE, trend.id); onDrag(trend); }}
              onDragEnd={() => onDrag(null)}>
              <GripVertical size={15} aria-hidden="true" />
              <span className="creator-trend-name">{trend.title}{trend.readyAt && <small>{trend.readyAt.slice(0, 10)}</small>}</span>
              {present ? <small>Added</small> : <Plus size={16} aria-hidden="true" />}
            </button>
          </li>;
        })}</ul>}
    {!loading && !error && (offset > 0 || result.hasMore) && <nav className="creator-library-nav" aria-label="Trend results pages">
      <button type="button" className="studio-quiet" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - pageSize))}>Previous</button>
      <button type="button" className="studio-quiet" disabled={!result.hasMore} onClick={() => setOffset(offset + pageSize)}>Next</button>
    </nav>}
  </aside>;
}

export function CreatorPageEditor({ api, channelId, readOnly = false, initialTrendId, onDirty, onNotice }) {
  const confirm = useConfirm();
  const titleId = useId();
  const [page, setPage] = useState(null);
  const [draft, setDraft] = useState(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [preview, setPreview] = useState('');
  const [draggedTrend, setDraggedTrend] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [activeId, setActiveId] = useState('');
  const [sources, setSources] = useState(null);
  const [newSectionId, setNewSectionId] = useState('');
  const sectionNameField = useRef(null);
  const previewDialog = useRef(null);
  const settings = useRef(null);
  const write = (payload) => api.creatorPage({ channelId, ...payload });
  const dirty = Boolean(page && draft && (password || JSON.stringify(page.draft) !== JSON.stringify(draft)));
  useEffect(() => { onDirty(dirty); return () => onDirty(false); }, [dirty, onDirty]);
  useEffect(() => { if (preview && !previewDialog.current?.open) previewDialog.current?.showModal(); }, [preview]);
  useEffect(() => { if (newSectionId) sectionNameField.current?.select(); }, [newSectionId]);

  useEffect(() => {
    let live = true;
    api.creatorPage({ channelId, action: 'read', ...(!readOnly && initialTrendId ? { trendId: initialTrendId } : {}) }).then((result) => {
      if (!live) return;
      setPage(result);
      const from = result.initialTrend;
      const existing = from && result.draft.items.find((item) => item.trendId === from.id);
      const item = from && !existing ? newItem('brief', from) : null;
      setDraft(item ? { ...result.draft, items: [...result.draft.items, item] } : result.draft);
      if (item || existing) setActiveId((item || existing).id);
      if (item) setFeedback(`Added “${item.title}” to the draft.`);
      if (!readOnly && initialTrendId && !from) setProblem('This trend isn’t available to the briefing channel.');
    }).catch((error) => { if (live) setProblem(error.message); });
    return () => { live = false; };
  }, [api, channelId, initialTrendId, readOnly]);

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
    if (readOnly || (trend && draft.items.some((item) => item.trendId === trend.id))) return;
    const item = newItem(kind, trend);
    setDraft((current) => ({ ...current, items: [...current.items, item] }));
    setActiveId(item.id);
    if (trend) setFeedback(`Added “${trend.title}” to the draft.`);
  }
  function addTrend(trend) {
    if (readOnly || busy || draft.items.some((item) => item.trendId === trend.id)) return;
    setFeedback('');
    void perform(async () => {
      const { brief } = await write({ action: 'brief', trendId: trend.id });
      add('brief', brief);
    });
  }
  function fillFromTrend(item) {
    void perform(async () => {
      const { brief } = await write({ action: 'brief', trendId: item.trendId });
      replace(item, {
        body: !item.body || item.body.trim() === brief.summary ? brief.body : item.body,
        context: item.context || brief.context,
        angle: item.angle || brief.angle,
        links: item.links.length ? item.links : brief.links,
      });
      setFeedback(`Filled available details for “${item.title}”.`);
    });
  }
  function addSection() {
    const section = { kind: 'custom', id: crypto.randomUUID(), title: 'New section' };
    setDraft((current) => ({ ...current, sections: [...current.sections, section] }));
    setNewSectionId(section.id);
    setFeedback('Section added. Name it and add content when you’re ready.');
  }
  function addSectionContent(sectionId) {
    const item = { ...newItem('note'), sectionId };
    setDraft((current) => ({ ...current, items: [...current.items, item] }));
    setActiveId(item.id);
  }
  function renameSection(id, title) {
    setDraft((current) => ({ ...current, sections: current.sections.map((section) => sectionKey(section) === id ? { ...section, title } : section) }));
  }
  async function removeSection(section) {
    const id = sectionKey(section);
    if (section.items.length && !(await confirm({
      title: `Remove “${section.title}” from the draft?`,
      lines: ['The section and its contents will be removed from the draft. The live page stays available until you publish.'],
      confirmLabel: 'Remove section', cancelLabel: 'Keep section', tone: 'danger',
    }))) return;
    setDraft((current) => ({
      ...current,
      sections: current.sections.filter((row) => sectionKey(row) !== id),
      items: current.items.filter((item) => itemSection(item) !== id),
    }));
    setFeedback('Section removed from the draft.');
  }
  function move(item, direction) {
    const list = [...draft.items];
    const same = list.filter((row) => itemSection(row) === itemSection(item));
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
  async function publish() {
    const incomplete = draft.items.find((item) => item.kind === 'note'
      ? !item.title.trim() && !item.body.trim() && !item.files.length && !item.links.some((link) => link.url.trim())
      : !item.title.trim() || (item.kind === 'data' && !item.files.length && !item.links.some((link) => link.url.trim())));
    if (incomplete) {
      setActiveId(incomplete.id);
      if (incomplete.kind === 'note') throw new Error('Add text, a link, or a file to the content block before publishing.');
      throw new Error(incomplete.title.trim() ? 'Add a file or link to the data drop before publishing.' : 'Give the item a title before publishing.');
    }
    if (!draft.title.trim() || (draft.access === 'password' && !page.hasPassword && !password)) {
      settings.current.open = true;
      settings.current.scrollIntoView({ block: 'nearest' });
      throw new Error(draft.title.trim() ? 'Set a password in Page settings before publishing.' : 'Give the page a title in Page settings.');
    }
    const latest = dirty ? await save() : page;
    setPage(await write({ action: 'publish', rev: latest.rev }));
    onNotice?.('Briefing published.');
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
  const unpublished = live && (page.published.rev !== page.rev || dirty);
  const status = live ? unpublished ? 'Unpublished changes' : 'Live' : 'Draft';
  const baseUrl = live ? new URL(page.url, window.location.origin).href : '';
  const groups = draft.sections.map((section) => ({ ...section, items: draft.items.filter((item) => itemSection(item) === sectionKey(section)) }));
  const added = new Set(draft.items.map((item) => item.trendId).filter(Boolean));
  return <section className="creator-editor" aria-labelledby={titleId}>
    <header className="creator-editor-head">
      <div>
        <h2 id={titleId}>Creator briefing</h2><span className="creator-status" data-live={live && !unpublished}>{status}</span>
        <p>{readOnly ? 'Read-only channel preview.' : unpublished ? 'Readers still see the last published version.' : live ? 'Publish when your draft is ready for readers.' : 'Add content to the draft, then publish to get a shareable link.'}</p>
      </div>
      {!readOnly && <div className="creator-actions">
        <button type="button" className="simple-quiet" disabled={busy} onClick={() => perform(async () => {
          const result = await write({ action: 'preview', rev: page.rev, draft });
          setPreview(result.html);
        })}><Eye size={16} aria-hidden="true" />Preview</button>
        <button type="button" className="simple-quiet" disabled={busy || !dirty} onClick={() => perform(async () => { await save(); onNotice?.('Draft saved.'); })}>Save draft</button>
        <button type="button" className="simple-primary" disabled={busy || !draft.items.length || (live && !unpublished)} onClick={() => perform(publish)}>{live ? 'Publish changes' : 'Publish page'}</button>
      </div>}
    </header>
    {problem && <p className="studio-error" role="alert">{problem} {problem.includes('Reload') && <button type="button" className="simple-quiet" onClick={async () => {
      if (await confirm({ title: 'Reload the saved briefing?', lines: ['Your unsaved changes will be discarded.'], confirmLabel: 'Reload briefing', cancelLabel: 'Keep editing' })) {
        await perform(async () => { const result = await write({ action: 'read' }); setPage(result); setDraft(result.draft); setPassword(''); });
      }
    }}>Reload saved briefing</button>}</p>}
    {live && <div className="creator-sharing">
      <div>
        <a href={baseUrl} rel="noreferrer" target="_blank">Open live page</a>
        <p>{page.review ? page.published.access === 'password' ? 'Reviewer code and page password required.' : 'Reviewer code required on staging.' : page.published.access === 'password' ? 'Page password required.' : 'Anyone with the link can read it.'}</p>
      </div>
      <div className="creator-actions">
        <button type="button" className="simple-quiet" onClick={() => copy(baseUrl, 'Briefing link copied.')}><Link2 size={16} aria-hidden="true" />Copy public link</button>
        {!readOnly && page.reviewCode && <button type="button" className="simple-quiet" onClick={() => copy(page.reviewCode, 'Reviewer code copied.')}><ClipboardCopy size={16} aria-hidden="true" />Copy reviewer code</button>}
        {!readOnly && <details className="creator-publishing-options"><summary>Link options</summary>
          <button type="button" className="simple-quiet" disabled={busy} onClick={async () => {
            if (await confirm({ title: 'Unpublish this briefing?', lines: ['Readers will lose access to the page and its files. Your saved draft stays available.'], confirmLabel: 'Unpublish', cancelLabel: 'Keep live', tone: 'danger' })) {
              await perform(async () => { const result = await write({ action: 'unpublish', rev: page.rev }); setPage(result); onNotice?.('Briefing unpublished.'); });
            }
          }}>Unpublish</button>
        </details>}
      </div>
    </div>}
    <details className="creator-settings" ref={settings}>
      <summary>Page settings <span>Title, reader access, and layout</span></summary>
      <fieldset className="creator-fields creator-details" disabled={busy || readOnly}>
        <label>Page title<input value={draft.title} maxLength={150} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label>
        <label>Introduction<textarea rows={2} value={draft.intro} maxLength={800} onChange={(event) => setDraft({ ...draft, intro: event.target.value })} /></label>
        <div className="creator-access">
          <label>Reader access<select value={draft.access} onChange={(event) => setDraft({ ...draft, access: event.target.value })}><option value="password">Password required</option><option value="anyone">Anyone with the link</option></select></label>
          {draft.access === 'password' && <label>{page.hasPassword ? 'New page password' : 'Page password'}
            <input autoComplete="new-password" type="password" placeholder={page.hasPassword ? 'Keep the saved password' : 'At least 8 characters'} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>}
        </div>
        <h3>Section layout</h3>
        {groups.map((group, index) => <div className="creator-group-head" key={sectionKey(group)}>
          <label><span className="sr-only">Section name</span><input maxLength={80} required value={group.title}
            onChange={(event) => renameSection(sectionKey(group), event.target.value)} /></label>
          <button type="button" className="creator-icon" aria-label={`Move ${group.title || 'section'} section up`} disabled={!index} onClick={() => moveSection(index, -1)}><ArrowUp size={16} aria-hidden="true" /></button>
          <button type="button" className="creator-icon" aria-label={`Move ${group.title || 'section'} section down`} disabled={index === groups.length - 1} onClick={() => moveSection(index, 1)}><ArrowDown size={16} aria-hidden="true" /></button>
        </div>)}
      </fieldset>
    </details>
    <div className={'creator-workspace' + (readOnly ? ' is-readonly' : '')}>
      {!readOnly && <TrendLibrary api={api} channelId={channelId} added={added} busy={busy} onAdd={addTrend} onDrag={setDraggedTrend} />}
      <fieldset className="creator-fields creator-content" disabled={busy || readOnly}>
        <div className="creator-content-head">
          <div><h3>Briefing content</h3>
            <p role="status">{feedback || (!draft.items.length ? 'Choose a trend or add a section of your own.' : dirty ? 'Draft has unsaved changes.' : '')}</p>
          </div>
          {!readOnly && <button type="button" className="simple-quiet" disabled={groups.length >= 20} onClick={addSection}><Plus size={15} aria-hidden="true" />Add section</button>}
        </div>
        {groups.map(({ id, kind, title, items }) => <section className={'creator-group' + (kind === 'brief' && draggedTrend ? ' is-drop-target' : '')} key={id || kind} aria-label={title || 'Unnamed section'}
          onDragOver={kind === 'brief' ? (event) => { if (draggedTrend) { event.preventDefault(); event.dataTransfer.dropEffect = 'copy'; } } : undefined}
          onDrop={kind === 'brief' ? (event) => {
            if (!draggedTrend || event.dataTransfer.getData(TREND_DRAG_TYPE) !== draggedTrend.id) return;
            event.preventDefault();
            addTrend(draggedTrend);
            setDraggedTrend(null);
          } : undefined}>
          <div className="creator-section-title">
            {kind === 'custom' && !readOnly ? <label className="creator-custom-title"><span className="sr-only">Custom section title</span>
              <input ref={id === newSectionId ? sectionNameField : undefined} maxLength={80} required value={title} onChange={(event) => renameSection(id, event.target.value)} />
            </label> : <h4>{title || 'Unnamed section'}</h4>}
            {!readOnly && <div className="creator-actions">
              {kind === 'data' && <button className="simple-quiet" type="button" onClick={() => add('data')}><Upload size={15} aria-hidden="true" />Add data drop</button>}
              {kind === 'update' && <button className="simple-quiet" type="button" onClick={() => add('update')}><Plus size={15} aria-hidden="true" />Write an update</button>}
              {kind === 'custom' && <button className="simple-quiet" type="button" onClick={() => addSectionContent(id)}><Plus size={15} aria-hidden="true" />Add content</button>}
              {kind !== 'brief' && <button type="button" className="creator-icon" aria-label={`Remove ${title || 'unnamed'} section`} onClick={() => removeSection({ id, kind, title, items })}><Trash2 size={16} aria-hidden="true" /></button>}
            </div>}
          </div>
          {kind === 'brief' && (!items.length || draggedTrend) && <p className="creator-drop-hint">{readOnly ? 'No briefs yet.' : 'Drop a trend here or choose it from the trend library.'}</p>}
          {kind === 'custom' && !items.length && <p className="creator-drop-hint">Add text, links, or attachments.</p>}
          {items.map((item, index) => <article key={item.id} className="creator-item">
            <div className="creator-item-head">
              <button className="creator-item-title" type="button" aria-expanded={readOnly || activeId === item.id} onClick={() => setActiveId(activeId === item.id ? '' : item.id)}>{item.title || (kind === 'custom' ? 'Content block' : 'Untitled')}</button>
              <button className="creator-icon" type="button" aria-label={`Move ${item.title || title} up`} disabled={!index} onClick={() => move(item, -1)}><ArrowUp size={16} /></button>
              <button className="creator-icon" type="button" aria-label={`Move ${item.title || title} down`} disabled={index === items.length - 1} onClick={() => move(item, 1)}><ArrowDown size={16} /></button>
              <button className="creator-icon" type="button" aria-label={`Remove ${item.title || title}`} onClick={() => setDraft({ ...draft, items: draft.items.filter((row) => row.id !== item.id) })}><Trash2 size={16} /></button>
            </div>
            {(readOnly || activeId === item.id) && <div className="creator-item-fields">
              <label>{kind === 'custom' ? 'Title (optional)' : 'Title'}<input value={item.title} maxLength={160} onChange={(event) => replace(item, { title: event.target.value })} /></label>
              <label>{kind === 'brief' ? 'Summary' : kind === 'data' ? 'Context for creators' : kind === 'custom' ? 'Text' : 'Update'}<textarea rows={4} value={item.body} maxLength={5000} onChange={(event) => replace(item, { body: event.target.value })} /></label>
              {kind === 'brief' && <label>Why it matters<textarea rows={3} value={item.context || ''} maxLength={2500} onChange={(event) => replace(item, { context: event.target.value })} /></label>}
              {kind === 'brief' && <label>Creator angle<textarea rows={3} value={item.angle || ''} maxLength={2500} onChange={(event) => replace(item, { angle: event.target.value })} /></label>}
              {item.links.map((link, linkIndex) => <div className="creator-link" key={linkIndex}>
                <label>Link label<input value={link.label} maxLength={100} onChange={(event) => replace(item, { links: item.links.map((row, i) => i === linkIndex ? { ...row, label: event.target.value } : row) })} /></label>
                <label>URL<input type="url" value={link.url} maxLength={1500} onChange={(event) => replace(item, { links: item.links.map((row, i) => i === linkIndex ? { ...row, url: event.target.value } : row) })} /></label>
                <button className="creator-icon" type="button" aria-label="Remove link" onClick={() => replace(item, { links: item.links.filter((_, i) => i !== linkIndex) })}><Trash2 size={16} /></button>
              </div>)}
              <div className="creator-actions">
                <button type="button" className="simple-quiet" disabled={item.links.length >= 8} onClick={() => replace(item, { links: [...item.links, { label: '', url: '' }] })}>Add link</button>
                {kind === 'brief' && <button type="button" className="simple-quiet" onClick={() => openSources(item)}>Choose sources</button>}
                {kind === 'brief' && item.trendId && (!item.context || !item.angle || !item.links.length) && <button type="button" className="simple-quiet" onClick={() => fillFromTrend(item)}>Fill from trend</button>}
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
    </div>
    {preview && <dialog className="creator-preview" ref={previewDialog} aria-label="Reader preview" onClose={() => setPreview('')}>
      <div><h3>Reader preview</h3><button className="simple-quiet" type="button" onClick={() => previewDialog.current.close()}>Close preview</button></div>
      <iframe title="Creator briefing preview" sandbox="allow-same-origin" srcDoc={preview} />
    </dialog>}
  </section>;
}

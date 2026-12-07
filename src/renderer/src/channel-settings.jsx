import React, { useEffect, useId, useRef, useState } from 'react';
import { Archive, ArrowLeft, ChevronRight, FileText, History, Image, ImagePlus, LoaderCircle, Pencil, Plus, Save, Trash2, Video } from 'lucide-react';
import IMAGE_FORMAT_SIZES from '../../shared/image-format-sizes.json';
import CHANNEL_STARTERS from '../../shared/channel-starters.json';
import KIT, { customChannelList, isCustomChannel } from '../../shared/channel-table.js';
import { EmptyBlock, SaveBar } from './studio-kit.jsx';
import { can, formatDay, plural, useViewer, writeProps } from './viewer.js';
import { useUnsavedGuard } from './asset-editor.jsx';
import { moveTab } from './tab-keys.js';
import { useConfirm } from './confirm-dialog.jsx';
import { CreatorPageEditor } from './creator-page-editor.jsx';
import './channel-settings.css';

// A channel's settings: its knowledge (what the channel's team knows about writing for it, shared/channel-knowledge.json)
// and its asset instructions (the editable text of the prompts that write its assets, with versions and Restore). A
// channel owner sees their own channel (Studio › My channel: `channelId` fixed); admins and editors pick any channel
// (Studio › Channels). Saving goes through the server, which pins a channel owner to their own channel and keeps a
// prompt an admin locked read-only. Nothing here costs anything.
// Studio › Channels opens on a table of every channel (who owns it, how much of its knowledge is filled in, when it was
// last saved), so an empty or ownerless channel is visible at a glance; a row opens that channel.
const list = (value) => (Array.isArray(value) ? value : []);
function useChannelDraft(dirty) {
  const guard = useUnsavedGuard();
  const key = useId();
  useEffect(() => {
    guard.set(key, dirty);
    return () => guard.set(key, false);
  }, [guard, key, dirty]);
  useEffect(() => {
    if (!dirty) return undefined;
    function beforeUnload(event) { event.preventDefault(); event.returnValue = ''; }
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirty]);
}

export function ChannelSettings({ api, channels = [], formats = [], channelId: fixed = '', tabRequest, onNotice }) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState(false); // the Edit channel form, for a channel an admin added
  const viewer = useViewer();
  const pickId = useId();
  const guard = useUnsavedGuard();
  const [channelId, setChannelId] = useState(fixed || tabRequest?.channelId || '');
  const [data, setData] = useState(null);
  const [problem, setProblem] = useState('');
  const [tab, setTab] = useState(tabRequest?.section || 'knowledge');
  const [reload, setReload] = useState(0);
  const [creatorDirty, setCreatorDirty] = useState(false);
  useChannelDraft(creatorDirty);
  useEffect(() => {
    if (!channelId || typeof api?.readChannelSettings !== 'function') return undefined;
    let live = true; setProblem('');
    Promise.resolve(api.readChannelSettings({ channelId })).then((result) => { if (live) setData(result || null); }, (failure) => { if (live) setProblem(failure?.message || 'This channel’s settings couldn’t be loaded.'); });
    return () => { live = false; };
  }, [channelId, reload]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setEditing(false); setData(null); }, [channelId]);
  useEffect(() => { if (tabRequest) { setTab(tabRequest.section); if (!fixed && tabRequest.channelId) setChannelId(tabRequest.channelId); } }, [tabRequest, fixed]);
  function openChannel(id, section = tabRequest?.section) {
    if (id === channelId || !guard.confirmLeave()) return;
    setTab(section && section !== 'published' ? section : 'knowledge');
    setChannelId(id);
  }
  const name = data?.channelName || list(channels).find((row) => row.id === channelId)?.name || 'this channel';
  const tabs = [['knowledge', 'Channel knowledge'], ['images', 'Image examples'], ['instructions', 'Asset types']];
  if (channelId && (viewer.creatorPageChannel === channelId || viewer.creatorPagesAllChannels) && api?.creatorPage) tabs.push(['published', 'Published page']);
  const shownTab = tabs.some(([id]) => id === tab) ? tab : 'knowledge';
  if (!fixed && !channelId) return <ChannelTable api={api} channels={channels} formats={formats} onOpen={openChannel} onNotice={onNotice} />;
  // A channel an admin added (custom-channels.js) can be edited or removed here; its asset instructions are the built-in
  // formats' own, shown read only.
  const added = !fixed && (Boolean(data?.custom) || isCustomChannel(channelId));
  const mayManage = added && can(viewer, 'saveCustomChannel') && typeof api?.saveCustomChannel === 'function';
  const current = list(channels).find((row) => row.id === channelId) || null;
  async function remove() {
    if (!guard.confirmLeave()) return;
    if (!(await confirm({ title: `Remove “${name}”?`, lines: ['It leaves the channel lists, trend routing and the Calendar, and anyone who owns it will need another channel.', 'Assets already made for it keep their files.'], confirmLabel: 'Remove channel', cancelLabel: 'Keep it', tone: 'danger' }))) return;
    try { await api.removeCustomChannel({ channelId }); onNotice?.(`Removed “${name}”.`); setChannelId(''); }
    catch (failure) { setProblem(failure?.message || 'That channel couldn’t be removed.'); }
  }
  return <div className="simple-page channel-settings" data-spot="channel.settings">
    {!fixed && <button type="button" className="simple-back" onClick={() => { if (guard.confirmLeave()) setChannelId(''); }}><ArrowLeft size={15} aria-hidden="true" />All channels</button>}
    <div className="simple-page-head"><div><h1>{fixed ? 'My channel' : name === 'this channel' ? 'Channel' : name}</h1><p>{fixed ? `Publishing settings for ${name}.` : 'Manage what this channel makes and the guidance it uses.'}</p></div>
      {!fixed && list(channels).length > 0 && <div className="simple-head-actions">{mayManage && <><button type="button" className="studio-quiet" {...writeProps(viewer)} onClick={() => setEditing(true)}><Pencil size={14} aria-hidden="true" />Edit channel</button><button type="button" className="studio-quiet" {...writeProps(viewer)} onClick={remove}><Trash2 size={14} aria-hidden="true" />Remove</button></>}<label className="cs-program-pick" htmlFor={pickId}><span className="sr-only">Channel</span><select id={pickId} className="simple-program-pick" value={channelId} onChange={(event) => openChannel(event.target.value)}>{channels.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label></div>}</div>
    {editing && mayManage && <ChannelForm api={api} formats={formats} channel={{ id: channelId, name: current?.name || name, short: current?.short || '', formats: list(customChannelList().find((row) => row.id === channelId)?.formats) }} onCancel={() => setEditing(false)} onSaved={(saved) => { setEditing(false); onNotice?.(`Saved “${saved?.name || name}”.`); setReload((value) => value + 1); }} />}
    <div className="people-tabs channel-tabs" role="tablist" aria-label="Channel settings" onKeyDown={moveTab}>{tabs.map(([id, label]) => <button key={id} type="button" role="tab" id={`${pickId}-${id}`} aria-selected={shownTab === id} aria-controls={`${pickId}-panel`} tabIndex={shownTab === id ? 0 : -1} onClick={(event) => {
      if (id === shownTab) return;
      if (guard.confirmLeave()) setTab(id);
      else event.currentTarget.parentElement.querySelector('[aria-selected="true"]')?.focus();
    }}>{label}</button>)}</div>
    <div role="tabpanel" id={`${pickId}-panel`} aria-labelledby={`${pickId}-${shownTab}`}>
      {problem && <p className="studio-error" role="alert">{problem}</p>}
      {!data && !problem && <p className="studio-hint" role="status">Loading {name}…</p>}
      {data && shownTab === 'knowledge' && <KnowledgeForm key={data.channelId} api={api} data={data} viewer={viewer} onNotice={onNotice} />}
      {data && shownTab === 'images' && <ChannelImages key={data.channelId} api={api} data={data} viewer={viewer} onNotice={onNotice} />}
      {data && shownTab === 'instructions' && <InstructionsTab key={data.channelId} api={api} data={data} viewer={viewer} channels={channels} onOpenChannel={fixed ? undefined : openChannel} onNotice={onNotice} onSaved={() => setReload((value) => value + 1)} />}
      {shownTab === 'published' && <CreatorPageEditor key={`${channelId}:${tabRequest?.key || ''}`} api={api} channelId={channelId} readOnly={viewer.preview} initialTrendId={tabRequest?.trendId} onDirty={setCreatorDirty} onNotice={onNotice} />}
    </div>
  </div>;
}

function ChannelImages({ api, data, viewer, onNotice, format, onDirty, onSaved }) {
  const confirm = useConfirm();
  const scope = { channelId: data.channelId, ...(format ? { formatId: format.id } : {}) };
  const [references, setReferences] = useState(list(format ? data.formatImageReferences?.[format.id] : data.references));
  const [pictures, setPictures] = useState({});
  const [drafts, setDrafts] = useState({});
  const [description, setDescription] = useState('');
  const [pending, setPending] = useState('');
  const [problem, setProblem] = useState('');
  const mayAdd = can(viewer, 'addChannelReference');
  const mayEdit = can(viewer, 'saveChannelReference');
  const mayRemove = can(viewer, 'removeChannelReference');
  const dirty = !viewer.preview && (Boolean(description.trim()) || references.some((row) => drafts[row.id] !== undefined && drafts[row.id] !== row.description));
  useChannelDraft(dirty);
  useEffect(() => { onDirty?.(dirty); return () => onDirty?.(false); }, [dirty, onDirty]);
  useEffect(() => {
    let live = true;
    if (typeof api.readChannelReference !== 'function') return undefined;
    for (const reference of references) if (!pictures[reference.id]) Promise.resolve().then(() => api.readChannelReference({ ...scope, imageId: reference.id })).then((result) => { if (live && /^data:image\/(png|jpeg|webp);base64,/.test(result?.dataUrl || '')) setPictures((current) => ({ ...current, [reference.id]: result.dataUrl })); }, () => { if (live) setProblem('An example image couldn’t be loaded. Reopen this channel to try again.'); });
    return () => { live = false; };
  }, [references.map((row) => row.id).join('|')]); // eslint-disable-line react-hooks/exhaustive-deps
  async function add(event) {
    event.preventDefault(); if (!description.trim() || viewer.preview || pending) return;
    setPending('add'); setProblem('');
    try {
      const result = await api.addChannelReference({ ...scope, description: description.trim() });
      if (result?.cancelled) return;
      if (!result?.reference?.id) throw new Error('The image example wasn’t saved. Try again.');
      setReferences((current) => [...current, result.reference]);
      if (result.dataUrl) setPictures((current) => ({ ...current, [result.reference.id]: result.dataUrl }));
      setDescription(''); onSaved?.(); onNotice?.(`Saved an image example for ${format?.name || data.channelName}.`);
    } catch (failure) { setProblem(failure?.message || 'That example couldn’t be saved. Try again.'); }
    finally { setPending(''); }
  }
  async function update(reference) {
    const next = String(drafts[reference.id] ?? reference.description).trim();
    if (!next || viewer.preview || pending) return;
    setPending(reference.id); setProblem('');
    try { const result = await api.saveChannelReference({ ...scope, imageId: reference.id, description: next }); setReferences((current) => current.map((row) => row.id === reference.id ? result.reference : row)); setDrafts((current) => { const next = { ...current }; delete next[reference.id]; return next; }); onSaved?.(); onNotice?.('Saved the example’s description.'); }
    catch (failure) { setProblem(failure?.message || 'That description couldn’t be saved.'); }
    finally { setPending(''); }
  }
  async function remove(reference) {
    if (viewer.preview || pending || !(await confirm({ title: `Remove “${reference.name}”?`, lines: ['Future pictures will stop using this example. Existing assets stay as they are.'], confirmLabel: 'Remove example', danger: true }))) return;
    setPending(reference.id); setProblem('');
    try { await api.removeChannelReference({ ...scope, imageId: reference.id }); setReferences((current) => current.filter((row) => row.id !== reference.id)); onSaved?.(); onNotice?.('Removed the image example.'); }
    catch (failure) { setProblem(failure?.message || 'That example couldn’t be removed.'); }
    finally { setPending(''); }
  }
  return <div className="channel-image-examples" data-spot="channel.image-examples">
    <p className="studio-hint">{format ? 'Upload past work to guide images made with this format.' : `Show the visual styles that work for ${data.channelName}. Future pictures use these examples and their descriptions alongside the brand rules.`} PNG, JPEG or WebP, up to 10 MB each and four examples.</p>
    <div className="channel-example-list">{references.map((reference) => {
      const draft = drafts[reference.id] ?? reference.description;
      return <section className="cs-panel channel-example" key={reference.id} aria-label={reference.name}>
        {pictures[reference.id] ? <img src={pictures[reference.id]} alt={`Example: ${reference.name}`} /> : <div className="channel-example-placeholder" role="status">Loading image…</div>}
        <div className="channel-example-copy"><strong>{reference.name}</strong><label className="studio-field"><span className="sr-only">Description for {reference.name}</span><textarea rows={3} maxLength={2000} disabled={viewer.preview || !mayEdit} value={draft} onChange={(event) => setDrafts((current) => ({ ...current, [reference.id]: event.target.value }))} /></label>
          <div className="channel-actions">{mayRemove && <button type="button" className="studio-quiet" aria-label={`Remove ${reference.name}`} {...writeProps(viewer, Boolean(pending))} onClick={() => remove(reference)}><Trash2 size={15} aria-hidden="true" />Remove</button>}{mayEdit && <button type="button" className="studio-primary" aria-label={`Save description for ${reference.name}`} {...writeProps(viewer, Boolean(pending) || !draft.trim() || draft.trim() === reference.description)} onClick={() => update(reference)}><Save size={15} aria-hidden="true" />Save description</button>}</div>
        </div>
      </section>;
    })}</div>
    {!references.length && <p className="studio-hint">No image examples yet. Add a post or design that worked well, and explain why.</p>}
    {problem && <p className="studio-error" role="alert">{problem}</p>}
    {mayAdd && references.length < 4 && <form className="cs-panel channel-example-add" onSubmit={add}><label className="studio-field"><span>Why this example works</span><textarea rows={3} maxLength={2000} required disabled={viewer.preview || Boolean(pending)} value={description} placeholder="This post performed well last week. The bold headline and simple product layout work well for our audience." onChange={(event) => setDescription(event.target.value)} /></label><div className="channel-actions"><button type="submit" className="studio-primary" {...writeProps(viewer, Boolean(pending) || !description.trim() || typeof api.addChannelReference !== 'function')}>{pending === 'add' ? <LoaderCircle size={15} className="spin" aria-hidden="true" /> : <ImagePlus size={15} aria-hidden="true" />}Choose image and save example</button></div></form>}
    {references.length >= 4 && <p className="studio-hint">Four examples saved. Remove one before adding another.</p>}
  </div>;
}

function KnowledgeForm({ api, data, viewer, onNotice }) {
  const examplesLimitId = useId();
  const [values, setValues] = useState(data.knowledge || {});
  const [saved, setSaved] = useState(data.knowledge || {}); // what the server has, so the save bar leaves once it's saved
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const changes = viewer.preview ? 0 : list(data.fields).filter((field) => (values[field.id] || '') !== (saved[field.id] || '')).length;
  useChannelDraft(changes > 0);
  async function save(event) {
    event?.preventDefault?.(); if (!changes) return;
    setSaving(true); setProblem('');
    try { await api.saveChannelKnowledge({ channelId: data.channelId, knowledge: values }); setSaved({ ...values }); onNotice?.(`Saved ${data.channelName}’s channel knowledge. New assets for it use it.`); }
    catch (failure) { setProblem(failure?.message || 'That couldn’t be saved. Try again.'); }
    finally { setSaving(false); }
  }
  return <form id="channel-knowledge-form" className="channel-knowledge" onSubmit={save} data-spot="channel.knowledge">
    <SaveBar changes={changes} form="channel-knowledge-form" saving={saving} saveLabel="Save channel knowledge" onDiscard={() => { setValues({ ...saved }); setProblem(''); }} />
    <p className="studio-hint">The AI reads this when it writes {data.channelName}’s assets, after the studio’s brand knowledge.{data.updatedAt ? ` Last saved ${formatDay(data.updatedAt)}${data.updatedBy?.name ? ` by ${data.updatedBy.name}` : ''}.` : ''}</p>
    {list(data.fields).map((field) => <div key={field.id} className="studio-field"><label className="studio-field"><span>{field.label}</span>
      <textarea rows={field.id === 'examples' ? 10 : 3} maxLength={field.limit} aria-describedby={field.id === 'examples' ? examplesLimitId : undefined} value={values[field.id] || ''} placeholder={field.placeholder} disabled={viewer.preview} onChange={(event) => setValues((current) => ({ ...current, [field.id]: event.target.value }))} /></label>
      {field.id === 'examples' && <small id={examplesLimitId}>{(values.examples || '').length.toLocaleString()} / {field.limit.toLocaleString()} characters</small>}
    </div>)}
    {problem && <p className="studio-error" role="alert">{problem}</p>}
  </form>;
}

const TYPE_ICONS = { text: FileText, image: Image, video: Video };
const TYPE_LABELS = { text: 'Written', image: 'Image', video: 'Video' };

function InstructionsTab({ api, data, viewer, channels = [], onOpenChannel, onNotice, onSaved }) {
  const confirm = useConfirm();
  const detailId = useId();
  const inspection = useRef(null);
  const guard = useUnsavedGuard();
  const [selected, select] = useState('');
  const [editing, setEditing] = useState(null);
  const [archiving, setArchiving] = useState(false);
  const [drafts, setDrafts] = useState({}); // promptId → { blockId: text }
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const [examplesDirty, setExamplesDirty] = useState(false);
  const [imageExamplesDirty, setImageExamplesDirty] = useState(false);
  const prompts = list(data.prompts);
  const savedTypes = list(data.assetTypes);
  const formats = data.formats || prompts.map(detail => ({ id: detail.prompt.id, kind: 'text', name: detail.prompt.name, promptId: detail.prompt.id }));
  const types = [...formats, ...savedTypes.filter(type => !type.archived).map(type => ({ ...type, kind: type.kind || 'text', customType: true }))];
  const current = types.find(type => type.id === selected) || types[0];
  const detail = prompts.find(row => row.prompt.id === current?.promptId);
  const mayManageTypes = can(viewer, 'saveChannelAssetType') && typeof api.saveChannelAssetType === 'function';
  const mayEditInstructions = can(viewer, 'saveChannelInstructions');
  const readOnlyAll = Boolean(data.custom) || viewer.preview;
  const changedOf = (detail) => Object.fromEntries(Object.entries(drafts[detail.prompt.id] || {}).filter(([blockId, text]) => text !== (detail.blocks?.[blockId] ?? '')));
  const changedPrompts = readOnlyAll || !mayEditInstructions ? [] : prompts.filter((detail) => !detail.lockedForYou && Object.keys(changedOf(detail)).length);
  const changes = changedPrompts.reduce((sum, detail) => sum + Object.keys(changedOf(detail)).length, 0);
  useChannelDraft(changes > 0);
  // Where a borrowed prompt's own channel is: the built-in channel whose formats include it (assets.<format>).
  const ownerOf = (detail) => { const format = String(detail.prompt?.id || '').replace(/^assets\./, ''); const folder = KIT.folders.find((row) => !row.custom && list(row.deliverables).includes(format)); return folder ? list(channels).find((row) => row.id === folder.id) || { id: folder.id, name: folder.general } : null; };
  async function saveAll() {
    const saved = new Set();
    setSaving(true); setProblem('');
    try {
      for (const detail of changedPrompts) {
        await api.saveChannelInstructions({ channelId: data.channelId, promptId: detail.prompt.id, blocks: changedOf(detail), expectedVersion: detail.version, note: note.trim() || 'Changed in Channels' });
        saved.add(detail.prompt.id);
      }
      onNotice?.(changedPrompts.length === 1 ? `Saved “${changedPrompts[0].prompt.name}”. New assets use it.` : `Saved ${changedPrompts.length} instructions. New assets use them.`);
      setNote('');
    } catch (failure) { setProblem(failure?.message || 'That couldn’t be saved. Try again.'); }
    finally {
      if (saved.size) {
        setDrafts((current) => Object.fromEntries(Object.entries(current).filter(([id]) => !saved.has(id))));
        onSaved?.();
      }
      setSaving(false);
    }
  }
  async function restore(detail, version) {
    setSaving(true); setProblem('');
    try { await api.revertChannelInstructions({ channelId: data.channelId, promptId: detail.prompt.id, toVersion: version, expectedVersion: detail.version }); setDrafts((current) => ({ ...current, [detail.prompt.id]: {} })); onNotice?.(`Restored version ${version} of “${detail.prompt.name}”.`); onSaved?.(); }
    catch (failure) { setProblem(failure?.message || 'That couldn’t be restored. Try again.'); }
    finally { setSaving(false); }
  }
  async function setArchived(type, archived) {
    if (viewer.preview || archiving || !leaveExamples()) return;
    if (archived && !(await confirm({ title: `Archive “${type.name}”?`, lines: ['This removes the type from new asset sets. You can restore it here, and existing assets stay available.'], confirmLabel: 'Archive asset type', tone: 'danger' }))) return;
    setArchiving(true); setProblem('');
    try {
      await api.saveChannelAssetType({ channelId: data.channelId, assetTypeId: type.id, revision: type.revision, archived });
      select(archived ? '' : type.id); onSaved?.(); onNotice?.(`${archived ? 'Archived' : 'Restored'} “${type.name}”.`);
    } catch (failure) { setProblem(failure?.message || 'That asset type couldn’t be updated. Try again.'); }
    finally { setArchiving(false); }
  }
  const archived = savedTypes.filter(type => type.archived);
  const leaveExamples = () => (!examplesDirty && !imageExamplesDirty) || guard.confirmLeave();
  function inspect(type) {
    if (type.id === current?.id || !leaveExamples()) return;
    select(type.id);
    if (window.matchMedia?.('(max-width: 680px)').matches) window.requestAnimationFrame(() => {
      inspection.current?.focus({ preventScroll: true });
      inspection.current?.scrollIntoView({ block: 'start' });
    });
  }
  return <div className="channel-prompts" data-spot="channel.asset-types">
    <header className="channel-types-head">
      <div><h2>Asset types</h2><p>Choose a format to see its output and instructions. These formats appear in Make channel assets.</p></div>
      {mayManageTypes && !editing && <button type="button" className="simple-primary" {...writeProps(viewer)} onClick={() => { if (leaveExamples()) setEditing({}); }}><Plus size={16} aria-hidden="true" />Add format</button>}
    </header>
    <SaveBar changes={changes} saving={saving} saveLabel={changes && changedPrompts.length > 1 ? 'Save instructions' : 'Save instruction'} onSave={saveAll} onDiscard={() => { setDrafts({}); setNote(''); setProblem(''); }} />
    {changes > 0 && <label className="studio-field channel-history-note"><span>Note for the history</span><input value={note} maxLength={200} disabled={saving} placeholder="What changed, and why" onChange={(event) => setNote(event.target.value)} /></label>}
    {problem && <p className="studio-error" role="alert">{problem}</p>}
    {editing ? <AssetTypeForm api={api} channelId={data.channelId} assetType={editing} onCancel={() => setEditing(null)} onSaved={(type) => { setEditing(null); select(type.id); onSaved?.(); onNotice?.(`Saved “${type.name}”. It is available in Make channel assets.`); }} /> :
      <div className="channel-types-grid">
        <div>
          {types.length > 0 && <ul className="channel-type-list" aria-label="Available asset types">{types.map(type => {
            const Icon = TYPE_ICONS[type.kind] || FileText;
            return <li key={type.id}><button type="button" aria-pressed={current?.id === type.id} aria-controls={detailId} onClick={() => inspect(type)}><span className="channel-type-icon"><Icon size={18} aria-hidden="true" /></span><span><strong>{type.name}</strong><small>{type.customType ? `Custom · ${TYPE_LABELS[type.kind]}` : TYPE_LABELS[type.kind]}</small></span><ChevronRight size={15} aria-hidden="true" /></button></li>;
          })}</ul>}
          {mayManageTypes && archived.length > 0 && <details className="channel-history channel-type-archive"><summary><Archive size={14} aria-hidden="true" />{plural(archived.length, 'archived type')}</summary><ul>{archived.map(type => <li key={type.id}><span>{type.name}</span><button type="button" className="simple-link" {...writeProps(viewer, archiving)} onClick={() => setArchived(type, false)}>Restore</button></li>)}</ul></details>}
        </div>
        {!current ? <EmptyBlock title="No asset types yet">Add a format to use it when making channel assets.</EmptyBlock> :
          <section ref={inspection} id={detailId} tabIndex={-1} className="channel-type-detail" aria-label={current.name}>
            <header><div><p>{current.customType ? `Custom ${TYPE_LABELS[current.kind].toLowerCase()} format` : `${TYPE_LABELS[current.kind] || 'Asset'} format`}</p><h3>{current.name}</h3></div>{current.customType && mayManageTypes && <div className="channel-actions"><button type="button" className="studio-quiet" {...writeProps(viewer, archiving)} onClick={() => { if (leaveExamples()) setEditing(current); }}><Pencil size={14} aria-hidden="true" />Edit format</button><button type="button" className="studio-quiet" {...writeProps(viewer, archiving)} onClick={() => setArchived(current, true)}><Archive size={14} aria-hidden="true" />Archive</button></div>}</header>
            {list(current.sections).length > 0 && <div className="channel-type-sections"><h4>Output sections</h4><ol>{current.sections.map((heading, index) => <li key={index}>{heading}</li>)}</ol></div>}
            <FormatExamples key={current.id} api={api} viewer={viewer} channelId={data.channelId} formatId={current.id} entry={data.formatExamples?.[current.id]} onDirty={setExamplesDirty} onSaved={onSaved} onNotice={onNotice} />
            {current.customType ? <div className="channel-type-sections">
              {current.kind === 'image' && <p>{IMAGE_FORMAT_SIZES[current.size]}</p>}
              <h4>{current.kind === 'image' ? 'Visual guidance' : 'Writing instructions'}</h4>
              <p className="channel-type-instruction">{current.instruction}</p>
            </div> :
              detail ? <InstructionCard key={`${detail.prompt.id}:${detail.version}`} detail={detail} viewer={viewer} readOnly={readOnlyAll || !mayEditInstructions} owner={data.custom ? ownerOf(detail) : null} onOpenChannel={onOpenChannel} draftOf={(blockId) => drafts[detail.prompt.id]?.[blockId]} onDraft={(blockId, text) => setDrafts((current) => ({ ...current, [detail.prompt.id]: { ...(current[detail.prompt.id] || {}), [blockId]: text } }))} saving={saving} onRestore={(version) => restore(detail, version)} /> :
                <div className="channel-type-sections"><h4>Generation guidance</h4><p>{current.kind === 'image' ? 'Image generation uses the studio’s visual prompts and this channel’s image examples.' : 'Short video uses the studio’s video prompts. Select it when making channel assets to include it in a set.'}</p>{can(viewer, 'listPrompts') && <a className="simple-link" href="#/studio/prompts">Open Prompt Library <ChevronRight size={13} aria-hidden="true" /></a>}</div>}
            {current.kind === 'image' && <div className="channel-type-sections">
              <h4>Image examples for this format</h4>
              <ChannelImages key={current.id} api={api} data={data} viewer={viewer} format={current} onDirty={setImageExamplesDirty} onNotice={onNotice} onSaved={onSaved} />
            </div>}
          </section>}
      </div>}
  </div>;
}

function FormatExamples({ api, viewer, channelId, formatId, entry, onDirty, onSaved, onNotice }) {
  const baseRevision = useRef(0);
  const [saved, setSaved] = useState(entry);
  const [draft, setDraft] = useState(null);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState('');
  const examples = list(saved?.examples);
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(examples);
  useChannelDraft(dirty);
  useEffect(() => { onDirty(dirty); return () => onDirty(false); }, [dirty, onDirty]);
  useEffect(() => { setSaved(entry); }, [entry]);
  const editable = can(viewer, 'saveChannelFormatExamples') && typeof api.saveChannelFormatExamples === 'function';
  const blank = () => ({ title: '', sample: '', url: '' });
  const change = (index, key, value) => setDraft((rows) => rows.map((row, i) => i === index ? { ...row, [key]: value } : row));
  async function save(event) {
    event.preventDefault();
    if (!dirty || pending || viewer.preview || !editable) return;
    setPending(true); setProblem('');
    try {
      const next = await api.saveChannelFormatExamples({ channelId, formatId, revision: baseRevision.current,
        examples: draft.map(({ title, sample, url }) => ({ title: title.trim(), sample: sample.trim(), url: url.trim() })) });
      setSaved(next); setDraft(null); onSaved?.(); onNotice?.('Format examples saved.');
    } catch (failure) { setProblem(failure?.message || 'These examples couldn’t be saved.'); }
    finally { setPending(false); }
  }
  return <div className="channel-type-sections">
    <h4>Format examples</h4>
    {draft === null ? <>
      {examples.length ? examples.map((example, index) => <article className="channel-format-example" key={index}>
        <strong>{example.title}</strong>
        {example.sample && <p className="channel-type-instruction">{example.sample}</p>}
        {example.url && <a className="simple-link" href={example.url} target="_blank" rel="noreferrer" aria-label={`Open reference for ${example.title}`}>Open reference</a>}
      </article>) : <p className="studio-hint">No examples saved for this format.</p>}
      {editable && <div><button className="simple-quiet" type="button" {...writeProps(viewer)} onClick={() => {
        baseRevision.current = saved?.revision || 0;
        setDraft(examples.length ? examples : [blank()]);
      }}>
        {examples.length ? 'Edit examples' : 'Add example'}</button></div>}
    </> : <form className="channel-format-examples" aria-label="Edit format examples" onSubmit={save}>
      <fieldset className="channel-format-examples" disabled={pending || viewer.preview}>
        {draft.map((example, index) => <div className="channel-format-example" key={index}>
          <label className="studio-field"><span>Example {index + 1} title</span><input required maxLength={100} value={example.title} onChange={event => change(index, 'title', event.target.value)} /></label>
          <label className="studio-field"><span>Sample or notes</span><textarea rows={2} maxLength={2400} value={example.sample} onChange={event => change(index, 'sample', event.target.value)} /></label>
          <label className="studio-field"><span>Reference URL</span><input type="url" maxLength={1500} value={example.url} onChange={event => change(index, 'url', event.target.value)} /></label>
          <button className="simple-link" type="button" onClick={() => setDraft((rows) => rows.filter((_, i) => i !== index))}>Remove example {index + 1}</button>
        </div>)}
        <div><button className="simple-quiet" type="button" disabled={draft.length >= 5} onClick={() => setDraft((rows) => [...rows, blank()])}><Plus size={14} aria-hidden="true" />Add another example</button></div>
        {problem && <p className="studio-error" role="alert">{problem}</p>}
        <div className="channel-actions"><button className="simple-quiet" type="button" onClick={() => { setDraft(null); setProblem(''); }}>Cancel</button>
          <button className="simple-primary" type="submit" disabled={!dirty}>{pending ? 'Saving…' : 'Save examples'}</button></div>
      </fieldset>
    </form>}
  </div>;
}

const FORMAT_STARTERS = {
  text: [
    ...CHANNEL_STARTERS.map(({ name, sections, instruction }) => ({ name, sections: sections.join('\n'), instruction })),
    { name: 'Carousel brief', sections: 'Opening hook\nSlide outline\nCall to action', instruction: 'Build a short carousel from one well-supported idea. Give each slide a clear point and close with a practical call to action.' },
    { name: 'LinkedIn post', sections: 'Opening hook\nWhat happened\nWhy it matters\nClosing question', instruction: 'Give the reader a specific reason to stop scrolling. Explain the development and what it changes for practitioners. Use short paragraphs and end with a question people can answer from experience.' },
    { name: 'Instagram caption', sections: 'First line\nCaption\nCall to action', instruction: 'Use a short first line that complements the visual. Explain one takeaway in plain language and close with an action that makes sense on Instagram.' },
    { name: 'Email announcement', sections: 'Subject line\nPreview text\nMessage\nCall to action', instruction: 'Tell subscribers what changed, who it affects, and what they can do next. Make the subject specific and use one primary call to action.' },
    { name: 'Executive brief', sections: 'Key takeaway\nEvidence\nImplications\nNext step', instruction: 'Lead with the decision or takeaway. Cite the strongest evidence, distinguish known facts from open questions, and end with a next step.' },
  ],
  image: [
    { name: 'Blog hero image', size: '1536x1024', instruction: 'Illustrate the report’s main idea with one strong focal point and generous negative space. Keep it legible as a thumbnail. Avoid on-image text.' },
    { name: 'Instagram feed post', size: '1024x1024', instruction: 'Make one clear visual point in a square composition. Keep the main subject readable on a phone and away from the edges. Leave room for a short headline if the channel calls for one.' },
    { name: 'Instagram story concept', size: '1024x1536', instruction: 'Compose vertically around one subject. Keep important details centered so the image can be cropped for Stories. Leave room for text and stickers.' },
    { name: 'LinkedIn graphic', size: '1536x1024', instruction: 'Turn one finding into a clear feed graphic. Use a simple hierarchy and label any data with its units and source. Use only figures supported by the brief.' },
    { name: 'Carousel slide', size: '1024x1536', instruction: 'Make one point per slide. Use a consistent grid with space for a headline and a clear visual that can be understood on its own.' },
    { name: 'Newsletter banner', size: '1536x1024', instruction: 'Use a simple horizontal composition with one recognizable subject. Keep important details in the middle for cropping and rely on the email for text.' },
  ],
};
const DEFAULT_IMAGE_SIZE = '1536x1024';

function AssetTypeForm({ api, channelId, assetType, onCancel, onSaved }) {
  const initialKind = assetType.id ? assetType.kind || 'text' : '';
  const [kind, setKind] = useState(initialKind);
  const [starter, setStarter] = useState('');
  const [name, setName] = useState(assetType.name || '');
  const [sections, setSections] = useState(list(assetType.sections).join('\n'));
  const [size, setSize] = useState(assetType.size || DEFAULT_IMAGE_SIZE);
  const [instruction, setInstruction] = useState(assetType.instruction || '');
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState('');
  const instructionInput = useRef(null);
  const groupId = useId();
  const isImage = kind === 'image';
  const title = assetType.id ? 'Edit format' : 'Add format';
  useChannelDraft(name !== (assetType.name || '') || sections !== list(assetType.sections).join('\n') ||
    size !== (assetType.size || DEFAULT_IMAGE_SIZE) || instruction !== (assetType.instruction || ''));
  function chooseStarter(value) {
    setStarter(value);
    const preset = FORMAT_STARTERS[kind].find(row => row.name === value);
    if (!preset) return;
    setName(preset.name);
    setSections(preset.sections || '');
    setSize(preset.size || DEFAULT_IMAGE_SIZE);
    setInstruction(preset.instruction);
  }
  function draftInstruction() {
    if (!name.trim() || instruction.trim()) return;
    const format = `“${name.trim()}”`;
    if (!isImage && !sections.trim()) setSections('Opening\nKey points\nNext step');
    setInstruction(isImage
      ? `Create a ${format} image for this channel. Use the source’s main idea as the subject, with one clear focal point and enough space around it to read at a glance. Follow the channel’s visual and brand guidance.`
      : `Write a ${format} draft for this channel’s audience. Open with a specific point from the source, explain why it matters, and finish with a useful next step. Follow the output sections and use the channel’s voice.`);
    instructionInput.current?.focus();
  }
  async function save(event) {
    event.preventDefault();
    if (pending || !kind) return;
    setPending(true); setProblem('');
    try {
      const output = isImage ? { size } : { sections: sections.split('\n').map(value => value.trim()).filter(Boolean) };
      const result = await api.saveChannelAssetType({ channelId, assetTypeId: assetType.id, revision: assetType.revision, kind, name, ...output, instruction });
      onSaved(result.assetType);
    } catch (failure) { setProblem(failure?.message || 'This format couldn’t be saved. Try again.'); }
    finally { setPending(false); }
  }
  return <form className="channel-type-detail channel-type-form" aria-label={title} onSubmit={save}>
    <header><div>{assetType.id && <p>{TYPE_LABELS[kind]}</p>}<h3>{title}</h3></div></header>
    {!assetType.id && <fieldset className="channel-format-kinds">
      <legend>Output type</legend>
      {['text', 'image'].map(value => <label key={value}>
        <input type="radio" name={groupId} value={value} checked={kind === value} disabled={pending}
          onChange={() => { setKind(value); setStarter(''); }} />{TYPE_LABELS[value]}
      </label>)}
    </fieldset>}
    {kind && <>
      {!assetType.id && <label className="studio-field"><span>Starter</span><select value={starter} disabled={pending} onChange={event => chooseStarter(event.target.value)}>
        <option value="" disabled>Choose a starter (optional)</option>{FORMAT_STARTERS[kind].map(row => <option key={row.name}>{row.name}</option>)}
      </select></label>}
      <label className="studio-field"><span>Format name</span><input required maxLength={80} disabled={pending} value={name}
        placeholder={isImage ? 'e.g. Instagram feed post' : 'e.g. Carousel brief'} onChange={event => setName(event.target.value)} /></label>
      {isImage ? <label className="studio-field"><span>Image shape</span><select value={size} disabled={pending} onChange={event => setSize(event.target.value)}>
        {Object.entries(IMAGE_FORMAT_SIZES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label> : <label className="studio-field"><span>Output sections</span><textarea required rows={4} disabled={pending} value={sections}
        placeholder={'Opening hook\nSlide outline\nCall to action'} onChange={event => setSections(event.target.value)} /><small>Enter one heading per line. Use up to 12.</small></label>}
      {!assetType.id && !instruction.trim() && <div><button type="button" className="simple-quiet" disabled={pending || !name.trim()} onClick={draftInstruction}><Pencil size={14} aria-hidden="true" />Draft guidance</button></div>}
      <label className="studio-field"><span>{isImage ? 'Visual guidance' : 'Writing instructions'}</span><textarea ref={instructionInput} required rows={5} maxLength={8000} disabled={pending} value={instruction}
        placeholder={isImage ? 'Describe the image’s purpose, subject and composition.' : 'Describe what to write, the audience and any length or style requirements.'}
        onChange={event => setInstruction(event.target.value)} /><small>{isImage ? 'After saving, upload past examples in the format’s details.' : 'Used alongside brand and channel knowledge when a draft is generated.'}</small></label>
    </>}
    {problem && <p className="studio-error" role="alert">{problem}</p>}
    <div className="channel-actions"><button type="button" className="studio-quiet" disabled={pending} onClick={onCancel}>Cancel</button>
      <button type="submit" className="simple-primary" disabled={pending || !kind}>{pending ? 'Saving…' : 'Save format'}</button></div>
  </form>;
}

// One prompt that writes this channel's assets: its editable parts (the tab keeps the drafts) and earlier versions to
// restore. Read only (locked by an admin, or borrowed by an added channel) shows the text as text.
function InstructionCard({ detail, viewer, readOnly = false, owner = null, onOpenChannel, draftOf, onDraft, saving, onRestore }) {
  const titleId = useId();
  const editable = list(detail.prompt?.blocks).filter((block) => block.editable && Object.prototype.hasOwnProperty.call(detail.blocks || {}, block.id));
  const locked = Boolean(detail.lockedForYou) || readOnly;
  return <section className="channel-prompt channel-type-sections" aria-labelledby={titleId}>
    <div className="cs-panel-title"><div><h4 id={titleId}>Writing instructions</h4><p>{detail.version ? `Version ${detail.version}${detail.updatedBy?.name ? `, saved by ${detail.updatedBy.name}` : ''}${detail.updatedAt ? ` on ${formatDay(detail.updatedAt)}` : ''}` : owner ? `Shared with ${owner.name}` : 'Studio default'}{detail.lockedForYou ? ' · Locked by an admin' : ''}</p></div>
      {owner && onOpenChannel && <button type="button" className="studio-quiet" onClick={() => onOpenChannel(owner.id)}>Open {owner.name}</button>}</div>
    {editable.map((block) => <div key={block.id} className="studio-field"><span>{block.label}</span>
      {locked ? <div className="channel-readonly-text">{detail.blocks?.[block.id] ?? ''}</div>
        : <textarea rows={6} aria-label={`${detail.prompt?.name}: ${block.label}`} value={draftOf(block.id) ?? detail.blocks?.[block.id] ?? ''} disabled={saving} onChange={(event) => onDraft(block.id, event.target.value)} />}</div>)}
    {list(detail.history).length > 1 && <details className="channel-history"><summary><History size={14} aria-hidden="true" />Earlier versions</summary>
      <ul>{list(detail.history).filter((row) => row.version !== detail.version).map((row) => <li key={row.version}><span>Version {row.version}{row.by?.name ? `, ${row.by.name}` : ''}{row.at ? `, ${formatDay(row.at)}` : ''}{row.note ? `: ${row.note}` : ''}</span>
        {!locked && <button type="button" className="simple-link" {...writeProps(viewer, saving)} onClick={() => onRestore(row.version)}>Restore</button>}</li>)}</ul>
    </details>}
  </section>;
}

// Every channel in one table. Each channel's settings are read once (free), and the owners come from People when this
// role can read it; without it the Owner column is left out.
export function knowledgeFilled(data) {
  const fields = list(data?.fields);
  return { filled: fields.filter((field) => String(data?.knowledge?.[field.id] || '').trim()).length, total: fields.length };
}
const assetCount = (data) => list(data.formats || data.prompts).length + list(data.assetTypes).filter(type => !type.archived).length;
function ChannelTable({ api, channels = [], formats = [], onOpen, onNotice }) {
  const viewer = useViewer();
  const [adding, setAdding] = useState(false);
  const mayAdd = can(viewer, 'saveCustomChannel') && typeof api?.saveCustomChannel === 'function';
  const [rows, setRows] = useState({}); // channelId → settings, or { problem }
  const [owners, setOwners] = useState(null); // channelId → [name], null when People can't be read
  const ids = list(channels).map((row) => row.id).join('|');
  useEffect(() => {
    if (typeof api?.readChannelSettings !== 'function') return undefined;
    let live = true; setRows({});
    for (const channel of list(channels)) Promise.resolve().then(() => api.readChannelSettings({ channelId: channel.id })).then((result) => { if (live) setRows((current) => ({ ...current, [channel.id]: result || {} })); }, (failure) => { if (live) setRows((current) => ({ ...current, [channel.id]: { problem: failure?.message || 'Couldn’t be loaded' } })); });
    return () => { live = false; };
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (typeof api?.getTeam !== 'function') return undefined;
    let live = true;
    Promise.resolve().then(() => api.getTeam()).then((team) => { if (!live) return; const map = {}; for (const member of list(team?.members)) if (!member.disabled && member.base === 'channel' && member.channelId) (map[member.channelId] ||= []).push(member.name); setOwners(map); }, () => {});
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const loaded = list(channels).filter((channel) => rows[channel.id] && !rows[channel.id].problem);
  const empty = loaded.filter((channel) => knowledgeFilled(rows[channel.id]).filled === 0).length;
  const unowned = owners ? list(channels).filter((channel) => !list(owners[channel.id]).length).length : 0;
  return <div className="simple-page channel-settings" data-spot="channel.settings">
    <div className="simple-page-head"><div><h1>Channels</h1><p>Each channel’s knowledge and the instructions that write its assets. Channel owners edit their own.</p></div>{mayAdd && !adding && channels.length > 0 && <div className="simple-head-actions"><button type="button" className="simple-primary" {...writeProps(viewer)} onClick={() => setAdding(true)}><Plus size={15} aria-hidden="true" />Add channel</button></div>}</div>
    {adding && <ChannelForm api={api} onCancel={() => setAdding(false)} onSaved={(saved) => { setAdding(false); onNotice?.(`Added “${saved?.name || 'the channel'}”.`); if (saved?.id) onOpen(saved.id, 'instructions'); }} />}
    {/* One notice for what needs doing; the table itself states facts in plain grey, never alarm red. */}
    {unowned > 0 && <div className="channel-notice" role="status"><span><strong>{unowned === list(channels).length ? 'No channel has an owner yet.' : `${unowned} ${unowned === 1 ? 'channel has' : 'channels have'} no owner.`}</strong> Owners get their channel’s briefs and say what they used.</span><a className="studio-quiet" href="#/studio/people">Assign owners</a></div>}
    {loaded.length === list(channels).length && empty > 0 && <p className="channel-table-note">{empty === list(channels).length ? 'No channel has channel knowledge yet' : `${empty} of ${list(channels).length} ${empty === 1 ? 'has' : 'have'} no channel knowledge yet`}: their assets are written from the brand knowledge alone.</p>}
    {list(channels).length ? <div className="simple-file-table-wrap"><table className="simple-file-table channel-table">
      <thead><tr><th scope="col">Channel</th>{owners && <th scope="col">Owner</th>}<th scope="col">Channel knowledge</th><th scope="col">Asset types</th><th scope="col">Last saved</th></tr></thead>
      <tbody>{list(channels).map((channel) => { const data = rows[channel.id]; const fill = data && !data.problem ? knowledgeFilled(data) : null; const own = list(owners?.[channel.id]); return <tr key={channel.id} className="channel-row" onClick={(event) => { if (!event.target.closest('button, a')) onOpen(channel.id); }}>
        <th scope="row"><button type="button" className="simple-file-open" onClick={() => onOpen(channel.id)}>{channel.name}</button>{isCustomChannel(channel.id) && <span className="channel-added-tag">Added</span>}</th>
        {owners && <td>{own.length ? own.join(', ') : <span className="channel-table-none">None</span>}</td>}
        <td>{!data ? 'Loading…' : data.problem ? data.problem : fill.filled === 0 ? <span className="channel-table-none">None yet</span> : `${fill.filled} of ${fill.total} filled in`}</td>
        <td>{fill ? plural(assetCount(data), 'asset type') : ''}</td>
        <td className="simple-file-date">{fill && data.updatedAt ? `${formatDay(data.updatedAt)}${data.updatedBy?.name ? `, ${data.updatedBy.name}` : ''}` : fill ? 'Never' : ''}</td>
      </tr>; })}</tbody>
    </table></div> : <EmptyBlock title="No channels yet" action={mayAdd && !adding ? <button type="button" className="simple-primary" {...writeProps(viewer)} onClick={() => setAdding(true)}><Plus size={15} aria-hidden="true" />Add channel</button> : null}>Channels are where the team publishes. Each gets its own knowledge, owner and assets.</EmptyBlock>}
    {/* Under 600px the table is a list: the name, then its facts on one line; the whole row opens the channel. */}
    {list(channels).length > 0 && <ul className="channel-list-narrow" aria-label="Channels">{list(channels).map((channel) => { const data = rows[channel.id]; const fill = data && !data.problem ? knowledgeFilled(data) : null; const own = list(owners?.[channel.id]); return <li key={channel.id}><button type="button" onClick={() => onOpen(channel.id)}><strong>{channel.name}{isCustomChannel(channel.id) && <span className="channel-added-tag">Added</span>}</strong><small>{[owners ? (own.length ? own.join(', ') : 'No owner') : '', !data ? 'Loading…' : data.problem ? data.problem : fill.filled === 0 ? 'No knowledge yet' : `Knowledge ${fill.filled} of ${fill.total}`, fill ? plural(assetCount(data), 'asset type') : ''].filter(Boolean).join(', ')}</small></button></li>; })}</ul>}
  </div>;
}


// Add channel offers generic starters. Existing channels can still edit the built-in formats they use.
function ChannelForm({ api, formats = [], channel = null, onCancel, onSaved }) {
  const viewer = useViewer();
  const nameId = useId(); const shortId = useId(); const groupId = useId();
  const [name, setName] = useState(channel?.name || '');
  const [short, setShort] = useState(channel?.short && channel.short !== channel.name ? channel.short : '');
  const [picked, setPicked] = useState(() => new Set(list(channel?.formats)));
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState('');
  const [nameError, setNameError] = useState('');
  const legacyFormats = Boolean(channel?.formats?.length);
  const options = channel?.id ? list(formats) : CHANNEL_STARTERS;
  const toggle = (id) => setPicked((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else if (next.size < 4) next.add(id); return next; });
  async function submit(event) {
    event.preventDefault(); setProblem('');
    const missingName = !name.trim();
    setNameError(missingName ? 'Name the channel.' : '');
    if (missingName) { document.getElementById(nameId)?.focus(); return; }
    if (legacyFormats && !picked.size) { setProblem('Choose at least one kind of asset.'); return; }
    setSaving(true);
    try {
      const formatSettings = channel?.id ? { channelId: channel.id, ...(legacyFormats ? { formats: [...picked] } : {}) } : { starterIds: [...picked] };
      const result = await api.saveCustomChannel({ name: name.trim(), short: short.trim(), ...formatSettings });
      onSaved?.(result?.channel || { name: name.trim() });
    } catch (failure) { setProblem(failure?.message || 'That channel couldn’t be saved. Try again.'); }
    finally { setSaving(false); }
  }
  return <form className="cs-panel channel-form" onSubmit={submit} aria-label={channel?.id ? 'Edit channel' : 'Add a channel'}>
    <div className="cs-panel-title"><div><h3>{channel?.id ? 'Edit channel' : 'Add a channel'}</h3></div></div>
    <div className="channel-form-names">
      <label className="studio-field" htmlFor={nameId}><span>Channel name</span><input id={nameId} value={name} maxLength={60} placeholder="e.g. Podcast" disabled={saving} aria-invalid={nameError ? 'true' : undefined} aria-describedby={nameError ? `${nameId}-error` : undefined} onChange={(event) => { setName(event.target.value); setNameError(''); }} />{nameError && <small id={`${nameId}-error`} className="channel-field-error" role="alert">{nameError}</small>}</label>
      <label className="studio-field" htmlFor={shortId}><span>Short name <small>Optional, for narrow columns</small></span><input id={shortId} value={short} maxLength={24} placeholder={name.trim().slice(0, 24) || 'e.g. Podcast'} disabled={saving} onChange={(event) => setShort(event.target.value)} /></label>
    </div>
    {(!channel?.id || legacyFormats) && <fieldset className="channel-form-formats" aria-describedby={groupId} disabled={saving}>
      <legend>{legacyFormats ? 'What it makes' : 'Starter formats'}</legend>
      <p id={groupId} className="studio-hint">{legacyFormats ? 'Choose up to four.' : 'Optional. You can edit these or add your own under Asset types after saving.'}</p>
      <div className="channel-format-grid">{options.map((format) => <label key={format.id} className={`channel-format${picked.has(format.id) ? ' is-on' : ''}`}><input type="checkbox" checked={picked.has(format.id)} disabled={!picked.has(format.id) && picked.size >= 4} onChange={() => toggle(format.id)} /><span><strong>{format.name || format.label}</strong></span></label>)}</div>
    </fieldset>}
    {problem && <p className="studio-error" role="alert">{problem}</p>}
    <div className="channel-actions"><button type="button" className="studio-quiet" disabled={saving} onClick={onCancel}>Cancel</button><button type="submit" className="simple-primary" {...writeProps(viewer, saving)}>{saving ? <LoaderCircle size={15} className="spin" aria-hidden="true" /> : <Save size={15} aria-hidden="true" />}{channel?.id ? 'Save channel' : 'Add channel'}</button></div>
  </form>;
}

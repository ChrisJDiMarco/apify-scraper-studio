import React, { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { statusLabel, statusOf, updateAssetStatus } from './asset-editor.jsx';
import { PublicationSetup, publicationFields } from './publication-setup.jsx';
import { friendlyMessage } from './ui.jsx';
import { canRun, writeProps } from './viewer.js';

export function ResultsSheet({ title, onClose, busy = false, children }) {
  const heading = useId();
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  return <dialog className="results-sheet" ref={dialog} aria-labelledby={heading} onCancel={event => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <header className="results-sheet-head">
      <h2 id={heading}>{title}</h2>
      <button type="button" className="results-close" aria-label="Close" disabled={busy} onClick={onClose}><X size={19} aria-hidden="true" /></button>
    </header>
    <div className="results-sheet-body">{children}</div>
  </dialog>;
}

export function PublicationRecordForm({ api, viewer, assets, record, linkedinRefreshAvailable, onClose, onSaved, onBrowse }) {
  const { preset, details, candidates } = record;
  const [assetId, setAssetId] = useState(preset || '');
  const [search, setSearch] = useState('');
  const [link, setLink] = useState(() => details?.url || assets.find(asset => asset.id === preset)?.review?.link || '');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);
  const available = candidates ? assets.filter(asset => candidates.includes(asset.id)) : assets;
  const selected = available.find(asset => asset.id === assetId);
  const visible = available.filter(asset => asset.id === assetId || [asset.title, asset.channel, statusLabel(statusOf(asset))].join(' ').toLowerCase().includes(search.trim().toLowerCase()));
  const known = details || (preset ? selected?.review : null) || {};
  const title = details ? 'Edit publication details' : 'Record publication';
  async function save(event) {
    event.preventDefault();
    if (!selected || busy || !canRun(viewer, 'setAssetStatus')) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setProblem('');
    try {
      const { result, notice } = await updateAssetStatus(api, viewer, {
        assetId: selected.id, status: 'published', link: String(fields.get('link') || '').trim(),
        ...publicationFields(fields, known),
      });
      if (live.current) onSaved(result?.publicationId, notice === 'Marked Published.' ? 'Publication saved.' : notice);
    } catch (error) {
      if (live.current) setProblem(friendlyMessage(error.message));
    } finally {
      if (live.current) setBusy(false);
    }
  }
  return <ResultsSheet title={title} busy={busy} onClose={onClose}>
    <p className="results-description">{details ? 'Update the date or placement of this publication.' : 'Connect the live link and actual publication date to the asset you shipped.'}</p>
    {!available.length ? <div className="results-subcard">
      <h3>No assets available</h3>
      <p className="results-meta">Create an asset in this workspace to record where it was published.</p>
      <button className="simple-quiet" type="button" onClick={onBrowse}>Go to Assets</button>
    </div> : <form className="results-record-form" onSubmit={save}>
      <fieldset disabled={busy}>
        {preset && selected ? <div className="results-selection"><span>Asset</span><strong>{selected.title || 'Untitled asset'}</strong>{selected.channel && <small>{selected.channel}</small>}</div> : <>
          {available.length > 8 && <label>Find an asset<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by title or channel" /></label>}
          <label>Asset<select required value={assetId} onChange={event => setAssetId(event.target.value)}>
            <option value="">{visible.length ? 'Choose an asset' : 'No matching assets'}</option>
            {visible.map(asset => <option key={asset.id} value={asset.id}>{[asset.title || 'Untitled asset', asset.channel, statusLabel(statusOf(asset))].filter(Boolean).join(' · ')}</option>)}
          </select></label>
        </>}
        <label>Live link<input name="link" type="text" inputMode="url" autoComplete="off" placeholder="https://…" maxLength={2048}
          required value={link} onChange={event => setLink(event.target.value)} readOnly={Boolean(details)} /></label>
        <PublicationSetup link={link} details={known} required linkedinRefreshAvailable={linkedinRefreshAvailable} />
      </fieldset>
      {problem && <p className="results-error" role="alert">{problem}</p>}
      <div className="results-actions">
        <button className="simple-primary" type="submit" {...writeProps(viewer, busy || !selected)}>{busy ? 'Saving…' : 'Save publication'}</button>
        <button className="simple-quiet" type="button" disabled={busy} onClick={onClose}>Cancel</button>
      </div>
    </form>}
  </ResultsSheet>;
}

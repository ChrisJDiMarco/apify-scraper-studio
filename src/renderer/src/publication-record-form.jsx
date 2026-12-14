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

export function PublicationRecordForm({ api, viewer, assets, record, linkedinRefreshAvailable, officialSocialAccounts, onClose, onSaved, onBrowse, onReminderAction }) {
  const { preset, details, candidates, plan } = record;
  const [assetId, setAssetId] = useState(preset || '');
  const [titleValue, setTitleValue] = useState('');
  const [search, setSearch] = useState('');
  const [link, setLink] = useState(() => details?.url || plan?.link || assets.find(asset => asset.id === preset)?.review?.link || '');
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
    const method = plan ? 'recordTrendPublication' : 'setAssetStatus';
    if ((!plan && !selected) || busy || !canRun(viewer, method)) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setProblem('');
    try {
      const values = { link: String(fields.get('link') || '').trim(), ...publicationFields(fields, known) };
      const { result, notice } = plan
        ? { result: await api.recordTrendPublication({ ...values, themeId: plan.themeId, channelId: plan.channelId, assetId: selected?.id || '', title: titleValue.trim() }), notice: 'Publication saved.' }
        : await updateAssetStatus(api, viewer, { ...values, assetId: selected.id, status: 'published' });
      if (live.current) onSaved(result?.publicationId, notice === 'Marked Published.' ? 'Publication saved.' : notice);
    } catch (error) {
      if (live.current) setProblem(friendlyMessage(error.message));
    } finally {
      if (live.current) setBusy(false);
    }
  }
  async function updateReminder(action) {
    setBusy(true);
    setProblem('');
    try {
      await onReminderAction(action);
      if (live.current) onClose();
    } catch (error) {
      if (live.current) setProblem(friendlyMessage(error.message));
    } finally {
      if (live.current) setBusy(false);
    }
  }
  return <ResultsSheet title={title} busy={busy} onClose={onClose}>
    <p className="results-description">{details ? 'Update the date or placement of this publication.' : plan ? 'Enter the live link and the date it actually went out.' : 'Connect the live link and actual publication date to the asset you shipped.'}</p>
    {!plan && !available.length ? <div className="results-subcard">
      <h3>No assets available</h3>
      <p className="results-meta">Create an asset in this workspace to record where it was published.</p>
      <button className="simple-quiet" type="button" onClick={onBrowse}>Go to Assets</button>
    </div> : <form className="results-record-form" onSubmit={save}>
      <fieldset disabled={busy}>
        {plan && <div className="results-selection"><span>Trend</span><strong>{plan.title}</strong>{plan.channelName && <small>{plan.channelName}</small>}</div>}
        {(available.length > 0 || !plan) && (preset && selected ? <div className="results-selection"><span>Asset</span><strong>{selected.title || 'Untitled asset'}</strong>{selected.channel && <small>{selected.channel}</small>}</div> : <>
          {available.length > 8 && <label>Find an asset<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by title or channel" /></label>}
          <label>{plan ? 'Golden Thread asset (optional)' : 'Asset'}<select required={!plan} value={assetId} onChange={event => setAssetId(event.target.value)}>
            <option value="">{plan ? 'Published independently' : visible.length ? 'Choose an asset' : 'No matching assets'}</option>
            {visible.map(asset => <option key={asset.id} value={asset.id}>{[asset.title || 'Untitled asset', asset.channel, statusLabel(statusOf(asset))].filter(Boolean).join(' · ')}</option>)}
          </select></label>
        </>)}
        {plan && !selected && <label>Publication title<input required maxLength={200} value={titleValue} onChange={event => setTitleValue(event.target.value)} /></label>}
        <label>Live link<input name="link" type="text" inputMode="url" autoComplete="off" placeholder="https://…" maxLength={2048}
          required value={link} onChange={event => setLink(event.target.value)} readOnly={Boolean(details)} /></label>
        <PublicationSetup link={link} details={known} required linkedinRefreshAvailable={linkedinRefreshAvailable} officialSocialAccounts={officialSocialAccounts} />
      </fieldset>
      {problem && <p className="results-error" role="alert">{problem}</p>}
      <div className="results-actions">
        <button className="simple-primary" type="submit" {...writeProps(viewer, busy || (!selected && (!plan || !titleValue.trim())))}>{busy ? 'Saving…' : 'Save publication'}</button>
        <button className="simple-quiet" type="button" disabled={busy} onClick={onClose}>Cancel</button>
        {onReminderAction && <>
          <button className="simple-link" type="button" {...writeProps(viewer, busy)} onClick={() => updateReminder('snooze')}>Snooze</button>
          <button className="simple-link" type="button" {...writeProps(viewer, busy)} onClick={() => updateReminder('dismiss')}>Dismiss reminder</button>
        </>}
      </div>
    </form>}
  </ResultsSheet>;
}

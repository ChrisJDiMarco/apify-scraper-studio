import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Clapperboard, FileText, Image as ImageIcon, MessageSquareText } from 'lucide-react';
import { statusLabel, statusOf } from './asset-editor.jsx';
import { ResultsSheet } from './publication-record-form.jsx';
import { formatDate } from './ui.jsx';
import { TYPE_LABEL, cleanTitle } from '../../shared/library-tree.js';
import './asset-preview-card.css';

const isImage = value => /^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(value || '');
const reference = item => ['trend-report', 'toolkit', 'scan-report'].includes(item.type);
const itemIcon = item => item.kind === 'video' ? Clapperboard : item.kind === 'image' ? ImageIcon : item.channelId === 'social' ? MessageSquareText : FileText;
const itemType = item => {
  if (reference(item)) return TYPE_LABEL[item.type];
  if (item.kind === 'video') return 'Video';
  if (item.kind === 'image') return 'Image';
  const label = item.type === 'channel-asset' && item.label?.includes(' — ')
    ? item.label.slice(item.label.indexOf(' — ') + 3) : item.label;
  return label && label !== item.channelName ? label : TYPE_LABEL[item.type] || 'Document';
};
const itemTitle = item => reference(item) ? cleanTitle(item.title) || item.title : item.title;
const itemMeta = item => [item.channelName, item.createdAt && formatDate(item.createdAt)].filter(Boolean).join(' · ');

function usePreview(api, item, saved = '') {
  const node = useRef(null);
  const [preview, setPreview] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!node.current || saved) return undefined;
    const readAsset = item.source === 'help' ? api?.readHelpImage : api?.readStudioAsset;
    if (typeof readAsset !== 'function') return undefined;
    let active = true;
    const request = item.source === 'help' ? { id: item.id } : { assetId: item.id, preview: true };
    const read = () => {
      Promise.resolve().then(() => readAsset(request)).then(value => {
        if (active) setPreview(value);
      }).catch(() => { if (active) setFailed(true); });
    };
    const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      read();
    }, { rootMargin: '100px' }) : null;
    if (observer) observer.observe(node.current);
    else read();
    return () => { active = false; observer?.disconnect(); };
  }, [api, item.id, item.source, item.asset?.edited?.at, saved]);
  return { node, excerpt: preview?.excerpt, unavailable: Boolean(preview || failed), image: saved || preview?.imageDataUrl || preview?.posterDataUrl || preview?.dataUrl };
}

export function AssetThumbnail({ api, assetId, kind = 'image', source = 'studio', saved = '' }) {
  const { node, image } = usePreview(api, { id: assetId, kind, source }, saved);
  const Icon = kind === 'video' ? Clapperboard : ImageIcon;
  return <span className="asset-thumbnail" ref={node}>{isImage(image) ? <img src={image} alt="" loading="lazy" /> : <Icon size={22} aria-hidden="true" />}</span>;
}

function AssetPreview({ api, item, full = false }) {
  const { node, excerpt, image, unavailable } = usePreview(api, item);
  const Icon = itemIcon(item);
  return <span ref={node} className={`asset-preview-body is-${item.kind}${full ? ' is-full' : ''}`}>
    {isImage(image) ? <img src={image} alt="" loading="lazy" />
      : excerpt ? <span className="asset-preview-paper">
        <span className="asset-preview-excerpt">{excerpt}</span>
      </span> : <span className="asset-preview-placeholder">
        <Icon size={23} aria-hidden="true" />{unavailable && <small>Preview unavailable</small>}
      </span>}
  </span>;
}

export function AssetPreviewStatus({ item, asset = item.asset }) {
  if (!asset) return null;
  const status = statusOf(asset);
  if (reference(item) && status === 'draft') return <span className="asset-reference-status">Reference</span>;
  return <span className={`studio-status status-${status}`}><span className="studio-status-dot" aria-hidden="true" />{statusLabel(status)}</span>;
}

export function AssetPreviewCard({ api, item, onPreview, action }) {
  const label = itemTitle(item);
  const type = itemType(item);
  const accessibleLabel = reference(item) ? label + ' · ' + type : label;
  const Icon = itemIcon(item);
  return <article className="asset-preview-card" aria-label={accessibleLabel}>
    <button type="button" className="asset-preview-open" data-spot="assets.result" data-spot-item={label} aria-label={`Preview ${accessibleLabel}`} onClick={onPreview}>
      <AssetPreview api={api} item={item} />
      <span className="asset-preview-label">
        <span className="asset-preview-type"><Icon size={13} aria-hidden="true" />{type}</span>
        <strong>{label}</strong>
        <small>{itemMeta(item)}</small>
      </span>
    </button>
    <div className="asset-preview-footer">
      <AssetPreviewStatus item={item} />
      <button type="button" className="simple-link asset-next-action" {...action.props} aria-label={`${action.label} for ${accessibleLabel}`} onClick={action.onClick}>
        {action.label}<ArrowRight size={14} aria-hidden="true" />
      </button>
    </div>
  </article>;
}

export function AssetPreviewDrawer({ api, item, source, busy, problem, onClose, onOpenFile, action, onSource }) {
  return <ResultsSheet title="Asset preview" busy={busy} onClose={onClose}>
    <div className="asset-drawer-title"><AssetPreviewStatus item={item} /><h3>{itemTitle(item)}</h3><p className="results-meta">{[itemType(item), itemMeta(item)].filter(Boolean).join(' · ')}</p></div>
    <AssetPreview api={api} item={item} full />
    {source && <div className="asset-drawer-source">
      {source.title !== itemTitle(item) && <strong>{source.title}</strong>}
      {onSource && <button type="button" className="simple-link asset-source-link" disabled={busy} onClick={onSource}>{source.label}<ArrowRight size={14} aria-hidden="true" /></button>}
    </div>}
    {problem && <p className="results-error" role="alert">{problem}</p>}
    <div className="results-actions">
      {action ? <button type="button" className="simple-primary" {...action.props} onClick={action.onClick}>{action.label}</button> : null}
      <button type="button" className={action ? 'simple-quiet' : 'simple-primary'} disabled={busy} onClick={onOpenFile}>{item.kind === 'video' ? 'Play video' : 'Open file'}</button>
    </div>
  </ResultsSheet>;
}

import { Assign } from './editorial-desk.jsx';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Clapperboard, FileText, Image as ImageIcon, Mail, MessageSquareText, PenLine } from 'lucide-react';
import { statusLabel, statusOf } from './asset-editor.jsx';
import { ResultsSheet } from './publication-record-form.jsx';
import { formatDate } from './ui.jsx';
import { TYPE_LABEL, cleanTitle } from '../../shared/library-tree.js';
import KIT from '../../shared/channel-table.js';
import './asset-preview-card.css';

const isImage = value => /^data:image\/(?:png|jpeg|webp|gif);base64,/i.test(value || '');
export const isAssetReference = item => ['trend-report', 'toolkit', 'scan-report'].includes(item.type);
export const assetIcon = item => item.kind === 'video' ? Clapperboard : item.kind === 'image' ? ImageIcon
  : item.channelId === 'social' ? MessageSquareText : item.channelId === 'newsletter' ? Mail : item.channelId === 'blog' ? PenLine : FileText;

export function assetFormat(item) {
  if (isAssetReference(item)) return TYPE_LABEL[item.type];
  if (item.kind === 'video') return 'Video';
  if (item.kind === 'image') return 'Image';
  const label = item.type === 'channel-asset' && item.label || KIT.semrushFileLabels[item.deliverableId] || '';
  return label && label !== item.channelName ? label.split(' — ').slice(-1)[0] : 'Document';
}

export const assetTitle = item => isAssetReference(item) ? cleanTitle(item.title) || item.title : item.title;

export function assetStatus(item, asset = item.asset) {
  if (!asset) return '';
  const status = statusOf(asset);
  return isAssetReference(item) && status === 'draft' ? 'reference' : status;
}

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

function AssetPreview({ api, item }) {
  const { node, excerpt, image, unavailable } = usePreview(api, item);
  const Icon = assetIcon(item);
  const heading = assetTitle(item);
  if (item.kind === 'text') return <article ref={node} className="asset-inspector-paper">
    <small>{assetFormat(item)}</small>
    <h3>{heading}</h3>
    {excerpt ? <p>{excerpt}</p> : <p role="status">{unavailable ? 'Preview unavailable. Open the asset to read it.' : 'Loading preview…'}</p>}
  </article>;
  return <div ref={node} className={`asset-preview-body is-${item.kind}`}>
    {isImage(image) ? <img src={image} alt={heading} loading="lazy" /> : <span className="asset-preview-placeholder">
      <Icon size={23} aria-hidden="true" /><small role="status">{unavailable ? 'Preview unavailable' : 'Loading preview…'}</small>
    </span>}
  </div>;
}

export function AssetPreviewStatus({ item, asset = item.asset }) {
  const status = assetStatus(item, asset);
  if (!status) return null;
  if (status === 'reference') return <span className="asset-reference-status">Reference</span>;
  return <span className={`studio-status status-${status}`}><span className="studio-status-dot" aria-hidden="true" />{statusLabel(status)}</span>;
}

export function AssetPreviewDetails({ api, item, source, busy, problem, onOpenFile, action, onSource, onTrend, onRelated }) {
  return <div className="asset-inspector-content">
    <AssetPreview api={api} item={item} />
    <dl className="asset-inspector-meta">
      {item.channelName && <div><dt>Channel</dt><dd>{item.channelName}</dd></div>}
      {source?.trend && <div><dt>Source trend</dt><dd>{onTrend ? <button type="button" className="studio-link simple-link" disabled={busy} onClick={onTrend}>{source.trend.title}</button> : source.trend.title}</dd></div>}
      {source?.node && <div><dt>Research run</dt><dd>{onSource ? <button type="button" className="studio-link simple-link" disabled={busy} onClick={onSource}>{source.node.title}</button> : source.node.title}</dd></div>}
      {item.createdAt && <div><dt>Made</dt><dd>{formatDate(item.createdAt)}</dd></div>}
    </dl>
    {problem && <p className="results-error" role="alert">{problem}</p>}
    {item.asset?.guidance?.map(text => <p key={text}>LinkedIn guidance used · {text}</p>)}
    <div className="asset-inspector-actions">
      {item.asset?.id && <Assign api={api} kind="asset" id={item.asset.id} type="Draft review" />}
      <button type="button" className="studio-quiet simple-quiet" disabled={busy} onClick={onOpenFile}>{item.kind === 'video' ? 'Play video' : 'Open asset'}<ArrowRight size={14} aria-hidden="true" /></button>
      {action && <button type="button" className="simple-primary" {...action.props} onClick={action.onClick}>{action.label}</button>}
      {onRelated && <button type="button" className="studio-link simple-link" disabled={busy} onClick={onRelated}>Related assets<ArrowRight size={14} aria-hidden="true" /></button>}
    </div>
  </div>;
}

export function AssetInspector({ item, ...details }) {
  const Icon = assetIcon(item);
  return <aside className="asset-inspector" aria-label="Selected asset preview">
    <div className="asset-inspector-head"><span><Icon size={16} aria-hidden="true" /></span><h2>Preview</h2><AssetPreviewStatus item={item} /></div>
    <AssetPreviewDetails key={item.key} item={item} {...details} />
  </aside>;
}

export function AssetPreviewDrawer({ onClose, ...props }) {
  return <ResultsSheet title="Asset preview" busy={props.busy} onClose={onClose}>
    <div className="asset-drawer-title"><AssetPreviewStatus item={props.item} /></div>
    <AssetPreviewDetails {...props} />
  </ResultsSheet>;
}

import { useEffect, useRef, useState } from 'react';
import { Clapperboard, FileText, Image as ImageIcon } from 'lucide-react';
import { statusLabel, statusOf } from './asset-editor.jsx';
import { formatDate } from './ui.jsx';
import './asset-preview-card.css';

function usePreview(api, item, saved = '') {
  const node = useRef(null);
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    if (!node.current || saved) return undefined;
    const readAsset = item.source === 'help' ? api?.readHelpImage : api?.readStudioAsset;
    if (typeof readAsset !== 'function') return undefined;
    let active = true;
    const request = item.source === 'help' ? { id: item.id } : { assetId: item.id, preview: true };
    const read = () => {
      Promise.resolve().then(() => readAsset(request)).then(value => {
        if (active) setPreview(value);
      }).catch(() => {});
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
  return { node, preview, image: saved || preview?.imageDataUrl || preview?.posterDataUrl || preview?.dataUrl };
}

export function AssetThumbnail({ api, assetId, kind = 'image', source = 'studio', saved = '' }) {
  const { node, image } = usePreview(api, { id: assetId, kind, source }, saved);
  const Icon = kind === 'video' ? Clapperboard : ImageIcon;
  return <span className="asset-thumbnail" ref={node}>{image?.startsWith('data:image/') ? <img src={image} alt="" loading="lazy" /> : <Icon size={22} aria-hidden="true" />}</span>;
}

export function AssetPreviewCard({ api, item, onOpen }) {
  const { node, preview, image } = usePreview(api, item);
  const show = image?.startsWith('data:image/png;base64,');
  const Icon = item.kind === 'video' ? Clapperboard : item.kind === 'image' ? ImageIcon : FileText;
  const status = statusOf(item.asset);
  return <button ref={node} type="button" className="asset-preview-card" onClick={() => onOpen(item)}>
    <span className={`asset-preview-body is-${item.kind}`}>
      {show ? <img src={image} alt="" loading="lazy" /> : preview?.excerpt ? <span className="asset-preview-excerpt">{preview.excerpt}</span> : <Icon size={22} aria-hidden="true" />}
    </span>
    <span className="asset-preview-label">
      <strong>{item.title}</strong>
      <small>{[item.channelName || item.label, formatDate(item.createdAt)].filter(Boolean).join(' · ')}</small>
      <span className={`studio-status status-${status}`}><span className="studio-status-dot" aria-hidden="true" />{statusLabel(status)}</span>
    </span>
  </button>;
}

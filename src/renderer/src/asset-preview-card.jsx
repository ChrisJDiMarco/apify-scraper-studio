import { useEffect, useRef, useState } from 'react';
import { Clapperboard, FileText, Image as ImageIcon } from 'lucide-react';
import { statusLabel, statusOf } from './asset-editor.jsx';
import { formatDate } from './ui.jsx';
import './asset-preview-card.css';

export function AssetPreviewCard({ api, item, onOpen }) {
  const node = useRef(null);
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    if (!node.current || typeof api?.readStudioAsset !== 'function') return undefined;
    let active = true;
    const read = () => {
      api.readStudioAsset({ assetId: item.id, preview: true }).then(value => {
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
  }, [api, item.id, item.asset?.edited?.at]);
  const image = preview?.imageDataUrl || preview?.posterDataUrl;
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

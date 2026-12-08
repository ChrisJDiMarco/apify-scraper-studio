import { useEffect, useRef } from 'react';
import { MarkdownContent, MarkdownLink, safeMarkdownUrl } from './markdown-content.jsx';
import { claimStarts } from './report-editor/claim-text.js';
import './report-claims.css';

export function reportClaims(output) {
  if (output?.deliverableId !== 'evidence-report') return [];
  const sources = new Map((output.evidenceRegister || []).filter(row => safeMarkdownUrl(row.url)).map(row => [row.id, row]));
  return (output.claims || (output.quotes || []).map(row => ({ text: row.text, evidenceIds: [row.evidenceId] })))
    .map((row, index) => ({ id: String(index + 1), text: row.text, sources: row.evidenceIds.map(id => sources.get(id)).filter(Boolean) }))
    .filter(row => row.text && row.sources.length);
}

export function ClaimSources({ claim, onClose }) {
  const dialog = useRef(null);
  useEffect(() => {
    if (!claim || !dialog.current) return;
    const element = dialog.current;
    if (!element.open) element.showModal();
    return () => { if (element.open) element.close(); };
  }, [claim]);
  if (!claim) return null;
  return <dialog className="report-claim-sources" ref={dialog} aria-label="Sources for this claim" onCancel={onClose}>
    <header><h2>Sources for this claim</h2><button type="button" className="simple-quiet" onClick={onClose}>Close</button></header>
    <blockquote>{claim.text}</blockquote>
    <ol>{claim.sources.map(source => <li key={source.id}>
      <strong>{[source.author, source.platform, source.publishedAt?.slice(0, 10)].filter(Boolean).join(' · ')}</strong>
      <p>{source.text}{source.excerptTruncated ? '…' : ''}</p>
      <MarkdownLink href={source.url}>Open original source</MarkdownLink>
    </li>)}</ol>
  </dialog>;
}

export function CitedMarkdown({ claims, onClaim, children }) {
  if (!claims.length) return <MarkdownContent>{children}</MarkdownContent>;
  const remaining = new Map(claims.map(claim => [claim.id, claim]));
  function withClaims(nodes) {
    if (Array.isArray(nodes)) return nodes.map(withClaims);
    if (typeof nodes !== 'string') return nodes;
    const matches = [...remaining.values()].flatMap(claim => {
      const matches = claimStarts(nodes, claim.text);
      return matches.length === 1 ? [{ claim, index: matches[0] }] : [];
    }).sort((a, b) => a.index - b.index || b.claim.text.length - a.claim.text.length);
    if (!matches.length) return nodes;
    const segments = [];
    let end = 0;
    for (const { claim, index } of matches) {
      if (index < end) continue;
      segments.push(nodes.slice(end, index), <button key={claim.id} className="report-claim-inline" type="button" onClick={() => onClaim(claim.id)}>{claim.text}<sup aria-label="Open sources">[{claim.id}]</sup></button>);
      end = index + claim.text.length;
      remaining.delete(claim.id);
    }
    return [...segments, nodes.slice(end)];
  }
  const paragraph = ({ children: text }) => <p>{withClaims(text)}</p>;
  const listItem = ({ children: text }) => <li>{withClaims(text)}</li>;
  return <MarkdownContent components={{ p: paragraph, li: listItem }}>{children}</MarkdownContent>;
}

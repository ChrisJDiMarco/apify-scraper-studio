import { useEffect, useId, useState } from 'react';
import { ChevronDown, ExternalLink, ScanSearch } from 'lucide-react';
import { MarkdownContent, MarkdownLink, safeMarkdownUrl } from './markdown-content.jsx';

// The saved Markdown includes editorial corrections. Keep summaries in Overview and leave the
// original document (including any custom headings, edits and anchored notes) reachable from here.
const SECTIONS = new Map([
  ['top 3 pain points', 'Pain points'],
  ['opportunities & requests', 'Opportunities and requests'],
  ['evidence & validation', 'Evidence and engagement'],
  ['top performing content', 'Top performing content'],
  ['technical details', 'Technical details'],
  ['key takeaways', 'Key takeaways'],
  ['limitations', 'Limitations'],
  ['method note', 'Method'],
]);

function evidenceSections(markdown) {
  const blocks = markdown.split(/^##[ \t]+/m).slice(1);
  const sections = blocks.flatMap(block => {
    const line = block.indexOf('\n');
    const title = SECTIONS.get(block.slice(0, line).trim().toLowerCase());
    const body = block.slice(line + 1).trim();
    return line > 0 && title && body ? [{ title, body }] : [];
  });
  if (sections.length) return sections;
  const body = markdown.replace(/^# [^\n]*\n/, '').trim();
  return body ? [{ title: 'Research', body }] : [];
}

function EvidenceText({ api, assetId }) {
  const [read, setRead] = useState(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    Promise.resolve().then(() => api.readStudioAsset({ assetId })).then(result => {
      if (current) setRead({ sections: evidenceSections(result?.markdown || '') });
    }).catch(() => { if (current) setRead({ error: true }); });
    return () => { current = false; };
  }, [api, assetId, attempt]);
  if (!read) return <p role="status">Opening the evidence…</p>;
  if (read.error) return <p role="alert">The evidence couldn’t be loaded. <button className="studio-link" type="button" onClick={() => { setRead(null); setAttempt(n => n + 1); }}>Try again</button></p>;
  if (!read.sections.length) return <p>This document has a different layout. Open the original to review the research.</p>;
  return read.sections.map(({ title, body }, index) => <section key={index}>
    <h3>{title}</h3>
    <MarkdownContent onOpenSourceUrl={api.openSourceUrl} components={{
      a: ({ href, children }) => {
        const url = safeMarkdownUrl(href);
        const label = url && safeMarkdownUrl(String(children)) === url ? 'View source on ' + new URL(url).hostname.replace(/^www\./, '') : children;
        return <MarkdownLink href={href} onOpenSourceUrl={api.openSourceUrl}>{label}</MarkdownLink>;
      },
    }}>{body}</MarkdownContent>
  </section>);
}

export function TrendEvidence({ api, report, onDocument }) {
  const [expanded, setExpanded] = useState(false);
  const bodyId = useId();
  return <section className="trend-evidence" aria-label="Evidence and analysis">
    <button type="button" className="trend-evidence-toggle" aria-expanded={expanded} aria-controls={bodyId} onClick={() => setExpanded(open => !open)}>
      <span className="simple-doc-icon"><ScanSearch size={18} aria-hidden="true" /></span>
      <span><strong>Evidence &amp; analysis</strong><small>Quotes, engagement, pain points and requests</small></span>
      <ChevronDown size={18} aria-hidden="true" />
    </button>
    <div id={bodyId} hidden={!expanded}>
      {expanded && <div className="trend-evidence-body">
        <button type="button" className="studio-link" onClick={onDocument}>Open original document<ExternalLink size={14} aria-hidden="true" /></button>
        <EvidenceText api={api} assetId={report.id} />
      </div>}
    </div>
  </section>;
}

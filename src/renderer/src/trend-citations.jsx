import React, { useId } from 'react';
import { formatDate } from './ui.jsx';
import { trendPreview } from './trend-copy.js';

function safeLink(post) {
  try {
    const url = new URL(post.url);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}

// One number per distinct set of verified posts. A batch-local p# is never a standalone source.
export function useTrendCitations(sourceGroups, compactRefs) {
  const prefix = useId();
  const groups = [];
  const numbers = new Map();
  const byLinks = new Map();
  for (const ref of new Set(compactRefs || Object.keys(sourceGroups || {}))) {
    const rows = sourceGroups?.[ref];
    if (!Array.isArray(rows)) continue;
    const posts = [...new Map(rows.filter(safeLink).map(post => [post.url, post])).values()];
    if (!posts.length) continue;
    const key = JSON.stringify(posts.map(post => post.url).sort());
    if (!byLinks.has(key)) {
      groups.push(posts);
      byLinks.set(key, groups.length);
    }
    numbers.set(ref, byLinks.get(key));
  }
  const id = n => prefix + '-source-' + n;
  function cite(refs) {
    return [...new Set(refs.map(ref => numbers.get(ref)).filter(Boolean))].map(n => {
      const posts = groups[n - 1];
      if (compactRefs && posts.length === 1) return <a key={n} className="studio-link trend-citation" href={posts[0].url}
        target="_blank" rel="noopener noreferrer" aria-label={'Open source ' + n}> [{n}]</a>;
      return <button type="button" key={n} className="studio-link trend-citation" aria-label={'Show source ' + n} aria-controls={id(n)} onClick={() => {
        const node = document.getElementById(id(n));
        if (node) { node.open = true; node.querySelector('summary')?.focus(); }
      }}> [{n}]</button>;
    });
  }
  const details = groups.map((posts, i) => compactRefs && posts.length === 1 ? null : <details key={i} id={id(i + 1)}>
    <summary>Source {i + 1} · {posts.length} {posts.length === 1 ? 'post' : 'posts'}</summary>
    {posts.map(post => <p key={post.url}><a href={post.url} target="_blank" rel="noopener noreferrer">
      {[post.author, post.platform, post.publishedAt && formatDate(post.publishedAt)].filter(Boolean).join(' · ') || 'Open post'}
    </a></p>)}
  </details>);
  return { cite, sources: !details.some(Boolean) ? null : compactRefs ? details
    : <section aria-label="Supporting sources"><h2>Supporting sources</h2>{details}</section> };
}

export function TrendPreview({ detail, limit, sentences, sourceGroups, reason, fallback }) {
  const summary = trendPreview(detail, { limit, sentences });
  const why = trendPreview(reason, { limit: 160 });
  const distinct = why.text && why.text.toLowerCase() !== summary.text.toLowerCase();
  const { cite, sources } = useTrendCitations(sourceGroups, [...summary.refs, ...(distinct ? why.refs : [])]);
  return <>
    {summary.text && <p>{summary.text}{cite(summary.refs)}</p>}
    {fallback && <div className="recommended-reason"><strong>Why recommended</strong>
      <p>{distinct ? <>{why.text}{cite(why.refs)}</> : fallback}</p></div>}
    {sources}
  </>;
}

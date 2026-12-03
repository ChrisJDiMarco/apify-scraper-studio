import React from 'react';
import { normalizeSourceTarget } from '../../shared/research-source-target.mjs';

const list = (value) => Array.isArray(value) ? value : [];
const platformNames = { x: 'X', linkedin: 'LinkedIn', reddit: 'Reddit' };
const comparable = (value) => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();

function followedSources(program) {
  const result = new Map();
  for (const group of list(program.sourceGroups)) {
    if (!group || group.enabled === false) continue;
    const source = group.sourceId || group.platform || '';
    const platform = source === 'twitter' ? 'x' : source.startsWith('linkedin') ? 'linkedin' : source;
    if (!Object.hasOwn(platformNames, platform)) continue;
    const keyword = source === 'linkedin-search';
    const targets = Array.isArray(group.targets) ? group.targets : String(group.targets || '').split(/[,\r\n]+/);
    const entries = targets.map((target) => typeof target === 'string' ? target.trim() : '').filter(Boolean);
    if (keyword && !entries.length && program.query?.trim()) entries.push(program.query.trim());
    for (const entry of entries) {
      if (entry.length > (keyword ? 500 : 2000)) continue;
      let target;
      try { target = keyword ? entry : normalizeSourceTarget(entry, platform); }
      catch { continue; } // The editor accepts partial text while the person types.
      result.set(`${keyword ? source : platform}:${comparable(target)}`, { platform, keyword, target });
    }
  }
  return result;
}

export function ProgramOverlap({ draft, programs, compareFocus = true }) {
  const peers = list(programs).filter((program) => program && program.id !== draft.id && (!program.workspaceId || program.workspaceId === draft.workspaceId));
  if (!peers.length) return null;
  const sources = followedSources(draft);
  const focus = comparable(draft.query);
  const comparisons = peers.map((program) => ({
    ...program,
    sameFocus: Boolean(focus && focus === comparable(program.query)),
    shared: [...followedSources(program).keys()].filter((key) => sources.has(key)).map((key) => sources.get(key)),
  }));
  const overlaps = comparisons.filter(({ sameFocus, shared }) => sameFocus || shared.length);
  const label = ({ platform, keyword, target }) => keyword ? `LinkedIn search · ${target}` : `${platformNames[platform]} · ${platform === 'x' ? '@' : platform === 'reddit' ? 'r/' : ''}${target.replace(/^https:\/\/www\.linkedin\.com\//, '')}`;
  return <aside className="cs-program-overlap" aria-label="Compare with existing programs">
    {overlaps.length > 0 && <div className="cs-program-overlap-summary" role="status">
      <strong>Overlap with existing programs</strong>
      <p>Keep shared sources where they cover both topics. Give each program a distinct research focus.</p>
      <ul>{overlaps.map((program) => <li key={program.id}>
        <strong>{program.name}</strong>
        {program.sameFocus && <span>Same research focus</span>}
        {program.shared.length > 0 && <details className="cs-program-shared"><summary>{program.shared.length} shared {program.shared.length === 1 ? 'source' : 'sources'}</summary>
          <ul>{program.shared.slice(0, 12).map((row) => <li key={label(row)}>{label(row)}</li>)}</ul>
          {program.shared.length > 12 && <p>Showing the first 12 shared sources.</p>}
        </details>}
      </li>)}</ul>
    </div>}
    {compareFocus && <details className="cs-program-focus">
      <summary>Compare existing research focus</summary>
      <dl>{comparisons.map((program) => <React.Fragment key={program.id}>
        <dt>{program.name}</dt><dd>{program.query?.trim() || 'No research focus set.'}</dd>
      </React.Fragment>)}</dl>
    </details>}
    {!compareFocus && !overlaps.length && sources.size > 0 && <p className="cs-program-overlap-clear" role="status">No shared sources with the other programs you can see.</p>}
  </aside>;
}

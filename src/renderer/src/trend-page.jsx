import { Assign } from './editorial-desk.jsx';
import { useState } from 'react';
import { moveTab } from './tab-keys.js';
// A trend's one page: what it is, where it stands and its one next step in the header, then tabs for the overview, the
// trends report, the editorial toolkit and the channel assets made from them. The page is laid out here; the documents
// and the assets are the same reader (simple-reports.jsx) and folder view (simple-assets.jsx) as before, embedded, so
// nothing about reading, editing or making assets changes. simple-mode.jsx owns the data and what each step does.
//
// card      the board card shown (src/shared/trend-board.js); `runs` are this theme's cards in every research run
// stage     stageOf(card, { can }) (trend-stage.js): the chip, the line under it and the next step
// tab       'overview' | 'report' | 'toolkit' | 'assets'; a tab with nothing to show yet is disabled and says why
// onNext(next), onSkip()  the header's buttons; `yes` replaces the Approve button with Trends' own (Yes, with a note…)
// why, decided            the "why it matters" block and who decided it, as Trends shows them
// uses      channels using this trend ({ channelId, name, link, byName }), from the channel owners' answers
// renderDoc(assetId), renderAssets(reportAssetId)  the embedded reader and folder view
import { ArrowLeft, ExternalLink, Send, FileText, Images, Link2, LoaderCircle, Megaphone, TriangleAlert } from 'lucide-react';
import { writeProps } from './viewer.js';
import { formatDate, number } from './ui.jsx';
import { TrendPosts } from './trend-pulse.jsx';
import { TrendDecisionSheet } from './trend-decision-sheet.jsx';
import { stripEvidenceReferences, trendNotes } from './trend-copy.js';

const list = (value) => (Array.isArray(value) ? value : []);
const plural = (count, word) => `${number(count)} ${word}${count === 1 ? '' : 's'}`;
const PLATFORM = { x: 'X', linkedin: 'LinkedIn', reddit: 'Reddit', google: 'Google Search Status Dashboard' };
const readable = (value) => String(value || '').replaceAll('-', ' ').replace(/^./, (letter) => letter.toUpperCase());
export const editorialStatus = (card) => ({ watch: 'Watching', resurfacing: 'Renewed discussion', development: 'New development' }[card.editorial?.kind]);
export const TREND_PAGE_TABS = Object.freeze([['overview', 'Overview'], ['report', 'Trends report', 'Report'], ['toolkit', 'Editorial toolkit', 'Toolkit'], ['assets', 'Channel assets', 'Assets']]);

// The document a tab reads: the trends report, or the editorial toolkit.
export const docOf = (card, tab) => list(card?.reportAssets).find((asset) => asset.deliverableId === (tab === 'toolkit' ? 'editorial-toolkit' : 'evidence-report')) || null;
// The tab a document opens on.
export const tabOfDoc = (asset) => (asset?.deliverableId === 'editorial-toolkit' ? 'toolkit' : 'report');
// Why a tab has nothing yet, '' when it can be opened.
export function tabBlocked(card, tab) {
  if (tab === 'overview') return '';
  const waiting = card.stage === 'potential' || card.stage === 'approved' ? (card.editorialFlow && card.stage === 'approved' ? 'Use Write report to create the trends report and editorial toolkit.' : card.editorialFlow ? 'Reports are available after editorial review.' : 'Reports are written after a trend is approved.') : card.stage === 'passed' || card.homeStage === 'passed' ? 'This trend was skipped, so no reports were written.' : 'The reports are still being written.';
  if (tab === 'assets') return list(card.reportAssets).length ? '' : waiting;
  return docOf(card, tab) ? '' : waiting;
}

export function StageChip({ stage }) {
  if (!stage) return null;
  return <span className="stage-chip" data-tone={stage.tone}>{stage.tone === 'working' && <LoaderCircle className="spin" size={12} aria-hidden="true" />}{stage.tone === 'attention' && <TriangleAlert size={12} aria-hidden="true" />}{stage.label}</span>;
}

export function TrendPage({ card, runs = [], stage, tab = 'overview', onTab, onRun, onBack, backLabel = 'Trends', busy = false, viewer = {}, momentum = null, yes = null, onNext, onSkip, why = null, decided = null, uses = [], onCopyLink, earlierCoverage = [], onOpenPrior, onAddToBriefing, api = {}, postsApi, shareTrend, channels, renderDoc, renderAssets, channelActions, requestReport }) {
  const [sharing, setSharing] = useState(false);
  const shown = tab;
  const missing = tabBlocked(card, tab);
  const groups = Object.entries(card.sourceGroups || {});
  const explain = list(card.reportAssets).length ? 'This scan did not include that document. You can still read the available document or request the missing one from an editor.'
    : channelActions ? 'An editor can create the report and toolkit together. Channel drafts follow once the report is ready.' : missing;
  const report = docOf(card, 'report'); const toolkit = docOf(card, 'toolkit');
  const nextId = stage?.next?.id;
  const next = nextId === 'open-assets' || (nextId === 'make-assets' && shown !== 'overview') ? null : stage?.next;
  const metadata = [card.programName, card.evidenceCount ? plural(card.evidenceCount, 'matching post') : ''].filter(Boolean).join(' · ');
  const facts = [
    ['Research program', card.programName],
    ['Found', card.discoveredAt ? formatDate(card.discoveredAt) : ''],
    ['Sources', card.evidenceCount ? plural(card.evidenceCount, 'post') : ''],
    ['Platforms', list(card.platforms).map((platform) => PLATFORM[platform] || platform).join(', ')],
    ['Category', card.category ? readable(String(card.category).toLowerCase()) : ''],
    ['Seen in', card.detectionCount > 1 ? plural(card.detectionCount, 'research run') : ''],
    ['Keywords', list(card.keywords).join(', ')],
  ].filter(([, value]) => value);
  const editorial = card.editorial;
  const notes = trendNotes(card.description, true);
  const citations = refs => refs.map(key => {
    const n = groups.findIndex(([ref]) => ref === key) + 1;
    return n ? <button key={key} className="studio-link" aria-label={'Show source '+n} onClick={() => {
      const node = document.getElementById('trend-source-'+n);
      if (node) { node.open = true; node.querySelector('summary')?.focus(); }
    }}> [{n}]</button> : null;
  });
  const editorialLabel = editorialStatus(card);
  const otherRuns = list(runs).filter((row) => row.runId !== card.runId);
  return <div className="simple-page trend-page" data-stage={stage?.id}>
    {sharing && <TrendDecisionSheet sharing trend={card} channels={channels} host={document.querySelector('.studio-frame')} onClose={() => setSharing(false)} onConfirm={(choice) => shareTrend(card, choice)} />}
    <header className="trend-page-head">
      <div className="trend-page-top">
        <button type="button" className="simple-back" onClick={onBack}><ArrowLeft size={15} aria-hidden="true" />{backLabel}</button>
        <div className="trend-page-context-actions">
          {otherRuns.length > 0 && <label className="trend-page-run"><span className="sr-only">Research run</span><select value={card.runId} onChange={(event) => onRun?.(event.target.value)}>{list(runs).map((row) => <option key={row.runId} value={row.runId}>{[row.discoveredAt ? formatDate(row.discoveredAt) : 'Undated', row.programName].filter(Boolean).join(' · ')}</option>)}</select></label>}
          {card.editorialFlow && card.decision === 'approved' && shareTrend && <button type="button" className="simple-quiet" {...writeProps(viewer, busy)} onClick={() => setSharing(true)}><Send size={15} aria-hidden="true" />Share with a channel</button>}
          <Assign api={api} kind="trend" id={card.themeId} runId={card.runId} type="Trend review" />
          {onCopyLink && <button type="button" className="simple-quiet trend-copy-link" onClick={onCopyLink}><Link2 size={15} aria-hidden="true" /><span>Copy trend link</span></button>}
          {onAddToBriefing && <button type="button" className="simple-quiet" onClick={() => onAddToBriefing(card.themeId)}>Add to briefing</button>}
        </div>
      </div>
      <div className="trend-page-title">
        <div>
          <h1>{card.name}</h1>
          <div className="trend-page-metadata">
            <StageChip stage={stage} />
            {card.priorityTier && <strong>{readable(card.priorityTier.toLowerCase())}</strong>}
            {momentum}
            {metadata && <span>{metadata}</span>}
          </div>
          {stage?.detail && stage.id !== 'assets-ready' && <p className="trend-page-detail">{stage.detail}</p>}
        </div>
        {next && <div className="simple-head-actions trend-page-actions">
          {next?.id === 'decide' && onSkip && <button type="button" className="simple-skip" aria-label={`Skip ${card.name}`} {...writeProps(viewer, busy)} onClick={onSkip}>Skip</button>}
          {next?.id === 'decide' && yes ? yes
            : next && onNext ? <button type="button" className={['restore', 'unarchive'].includes(next.id) ? 'simple-quiet' : 'simple-primary'} data-spot="trend.next" {...writeProps(viewer, busy)} onClick={() => onNext(next)}>{next.label}</button> : null}
        </div>}
      </div>
      <div className="trend-page-tabs trend-document-tabs" role="tablist" aria-label="This trend" onKeyDown={moveTab}>
        {TREND_PAGE_TABS.map(([id, label, compact]) => {
          const blocked = tabBlocked(card, id);
          const assetCount = id === 'assets' ? Number(card.assetCount) : 0;
          return <button type="button" role="tab" key={id} id={`trend-tab-${id}`} aria-label={assetCount > 0 ? `${label}, ${plural(assetCount, 'file')}` : label} aria-selected={shown === id} aria-controls="trend-panel" tabIndex={shown === id ? 0 : -1} title={blocked ? channelActions ? explain : blocked : undefined} onClick={() => onTab?.(id)}>
            {compact ? <><span className="trend-tab-wide">{label}</span><span className="trend-tab-compact">{compact}</span></> : label}
            {assetCount > 0 && <span className="trend-tab-count" aria-hidden="true">{number(assetCount)}</span>}
          </button>;
        })}
      </div>
    </header>

    {channelActions}
    <div id="trend-panel" role="tabpanel" aria-labelledby={`trend-tab-${shown}`} className="trend-page-panel">
      {missing && <section className="wb-card"><h2>{shown === 'assets' ? 'Create channel assets' : shown === 'report' ? 'Trends report' : 'Editorial toolkit'}</h2>
        <p>{explain}</p>
        {requestReport ? <button className="simple-quiet" type="button" {...writeProps(viewer, busy)} onClick={requestReport}>{shown === 'toolkit' ? 'Request toolkit' : 'Request report'}</button>
          : next && onNext && <p>{next.label} above to continue. You can review the estimate before generation.</p>}
      </section>}
      {shown === 'overview' && <div className="trend-overview">
        <div className="trend-overview-main">
          {notes.map(({ title, text, refs }, index) => title
            ? <section className="trend-overview-note" key={index}><h2>{title}</h2><p>{text}{citations(refs)}</p></section>
            : <p className="trend-overview-summary" key={index}>{text}{citations(refs)}</p>)}
          {groups.length > 0 && <section aria-label="Supporting sources"><h2>Supporting sources</h2>
            {groups.map(([key, links], i) => <details key={key} id={'trend-source-'+(i+1)}><summary>Source {i + 1} · {plural(links.length, 'post')}</summary>
              {links.map(post => <p key={post.url}><a href={post.url} target="_blank" rel="noreferrer">{[post.author, post.platform, post.publishedAt && formatDate(post.publishedAt)].filter(Boolean).join(' · ') || 'Open post'}</a></p>)}</details>)}
          </section>}
          {card.source && /^https?:\/\//.test(card.source) && <a href={card.source} target="_blank" rel="noreferrer">Open source</a>}
          {notes.length > 0 && postsApi && card.evidenceCount > 0 && <TrendPosts key={card.key} api={postsApi} card={card} cited />}
          {card.judgement?.reason && !editorialLabel && <section aria-label={card.stage === 'potential' ? 'Why it needs review' : 'What changed'}>
            <h2>{card.stage === 'potential' ? 'Why it needs review' : 'What changed'}</h2>
            {card.judgement.change && card.judgement.change !== card.description && <p>{stripEvidenceReferences(card.judgement.change)}</p>}
            <p>{stripEvidenceReferences(card.judgement.reason)}</p>
          </section>}
          {card.reportSkipped && <p>No report was generated for this trend.</p>}
          {card.breakingNews && <section aria-label={card.breakingNews.officialUpdateId ? 'Confirmed Google update' : 'Possible breaking news'}>
            <h2>{card.breakingNews.officialUpdateId ? 'Confirmed Google update' : 'Possible breaking news'}</h2>
            {!card.breakingNews.officialUpdateId && <><p><strong>{card.breakingNews.headline}</strong></p><p>{stripEvidenceReferences(card.breakingNews.development)}</p></>}
            {list(card.breakingNews.sources).map((source, index) => /^https:\/\//i.test(source.url || '') && <p key={source.url}>
              <a href={source.url} target="_blank" rel="noreferrer" onClick={(event) => { if (api.openSourceUrl) { event.preventDefault(); api.openSourceUrl(source.url); } }}>{source.platform === 'google' ? 'View Google’s announcement' : `${PLATFORM[source.platform] || 'Source'} ${index + 1}`}</a>
            </p>)}
          </section>}
          {editorialLabel && <section className="trend-follow-up" aria-label="What changed">
            <h2>What changed</h2>
            <p><strong>{editorialLabel}</strong></p>
            {editorial.newInformation && !notes.some(note => note.text === stripEvidenceReferences(editorial.newInformation)) && <p>{stripEvidenceReferences(editorial.newInformation)}{citations([...new Set(editorial.newInformation.match(/\bc\d+\b/g) || [])])}</p>}
            {editorial.reason && editorial.reason !== editorial.newInformation && !notes.some(note => note.text === stripEvidenceReferences(editorial.newInformation)) && <p>{stripEvidenceReferences(editorial.reason)}</p>}
            {editorial.freshPosts > 0 && <p className="trend-follow-up-meta">{plural(editorial.freshPosts, 'fresh post')}{editorial.freshAuthors > 0 ? ` from ${plural(editorial.freshAuthors, 'author')}` : ''} in the cited evidence</p>}
            {postsApi && editorial.evidenceIds?.length > 0 && <TrendPosts key={card.key} api={postsApi} card={card} followUp />}
            {earlierCoverage.map(({ prior, destination }) => <p key={`${prior.runId}:${prior.themeId}`}>
              {destination ? <button type="button" className="studio-link" onClick={() => onOpenPrior?.(destination)}>{prior.assetId ? 'Read earlier report' : 'Open earlier observation'}{prior.at ? ` · ${formatDate(prior.at)}` : ''}</button>
                : <span className="trend-follow-up-meta">Earlier observation{prior.at ? ` · ${formatDate(prior.at)}` : ''}</span>}
            </p>)}
          </section>}
          {why}
          {decided}
          <section aria-labelledby="trend-docs-title">
            <h2 id="trend-docs-title">Documents</h2>
            {report || toolkit ? <div className="simple-report-list">
              {[[report, 'report', 'Trends report', 'What people are saying, with the evidence.'], [toolkit, 'toolkit', 'Editorial toolkit', 'Angles, headlines and briefs for writers.']].filter(([asset]) => asset).map(([asset, id, label, hint]) => <button type="button" key={asset.id} onClick={() => onTab?.(id)}><span className="simple-doc-icon"><FileText size={18} aria-hidden="true" /></span><span><strong>{label}</strong><small>{hint}</small></span></button>)}
              <button type="button" onClick={() => onTab?.('assets')}><span className="simple-doc-icon"><Images size={18} aria-hidden="true" /></span><span><strong>Channel assets</strong><small>{Number(card.assetCount) > 0 ? `${plural(card.assetCount, 'file')} made from the report.` : 'None made yet.'}</small></span></button>
            </div> : <p className="trend-overview-none">{channelActions ? explain : tabBlocked(card, 'report')}</p>}
          </section>
          <section aria-labelledby="trend-uses-title">
            <h2 id="trend-uses-title">Channels using it</h2>
            {uses.length ? <ul className="trend-uses">{uses.map((use) => <li key={use.channelId}><span><Megaphone size={15} aria-hidden="true" />{use.name}</span>
              {use.link ? <a href={use.link} target="_blank" rel="noreferrer" onClick={(event) => { if (api.openSourceUrl) { event.preventDefault(); api.openSourceUrl(use.link); } }}>Open link<ExternalLink size={13} aria-hidden="true" /></a> : <small>No link yet</small>}</li>)}</ul>
              : <p className="trend-overview-none">No channel has said it’s using this trend yet.</p>}
          </section>
        </div>
        {facts.length > 0 && <aside className="trend-facts" aria-label="About this trend"><dl>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></aside>}
      </div>}
      {!missing && (shown === 'report' || shown === 'toolkit') && renderDoc?.(docOf(card, shown).id)}
      {!missing && shown === 'assets' && renderAssets?.((report || toolkit).id)}
    </div>
  </div>;
}

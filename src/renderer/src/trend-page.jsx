import { Assign } from './editorial-desk.jsx';
import { useEffect, useRef, useState } from 'react';
import { moveTab } from './tab-keys.js';
import { hasStarterToolkit } from './trend-stage.js';
import { TrendEvidence } from './trend-evidence.jsx';
// Overview contains the research. The existing /report address opens the original document
// inside Overview so all old links, edits, exports and note anchors still work.
//
// card      the board card shown (src/shared/trend-board.js); `runs` are this theme's cards in every research run
// stage     stageOf(card, { can }) (trend-stage.js): the chip, the line under it and the next step
// tab       'overview' | 'report' | 'toolkit' | 'assets'; a missing document opens an explanation
// channelActions  channel-scoped generation, decision and notices, in the same layout as the editorial reader
// onNext(next), onSkip()  the header's buttons; `yes` replaces the Approve button with Trends' own (Yes, with a note…)
// why, decided            the "why it matters" block and who decided it, as Trends shows them
// uses      channels using this trend ({ channelId, name, link, byName }), from the channel owners' answers
// renderDoc(assetId), renderAssets(reportAssetId)  the embedded reader and folder view
import { ArrowLeft, ExternalLink, Send, FileText, Images, Link2, LoaderCircle, Megaphone, TriangleAlert } from 'lucide-react';
import { writeProps } from './viewer.js';
import { formatDate, number } from './ui.jsx';
import { TrendPosts } from './trend-pulse.jsx';
import { TrendDecisionSheet } from './trend-decision-sheet.jsx';
import { MarkdownLink } from './markdown-content.jsx';
import { trendNotes } from './trend-copy.js';
import { useTrendCitations } from './trend-citations.jsx';

const list = (value) => (Array.isArray(value) ? value : []);
const plural = (count, word) => `${number(count)} ${word}${count === 1 ? '' : 's'}`;
const PLATFORM = { x: 'X', linkedin: 'LinkedIn', reddit: 'Reddit', google: 'Google Search Status Dashboard' };
const readable = (value) => String(value || '').replaceAll('-', ' ').replace(/^./, (letter) => letter.toUpperCase());
export const editorialStatus = (card) => ({ watch: 'Watching', resurfacing: 'Renewed discussion', development: 'New development' }[card.editorial?.kind]);
export const TREND_PAGE_TABS = Object.freeze([['overview', 'Overview'], ['toolkit', 'Editorial toolkit', 'Toolkit'], ['assets', 'Channel assets', 'Assets']]);

// The document a tab reads: the trends report, or the editorial toolkit.
export const docOf = (card, tab) => list(card?.reportAssets).find((asset) => asset.deliverableId === (tab === 'toolkit' ? 'editorial-toolkit' : 'evidence-report')) || null;
// The tab a document opens on.
export const tabOfDoc = (asset) => (asset?.deliverableId === 'editorial-toolkit' ? 'toolkit' : 'report');
// Official alerts are free. An alert or a scan without room for a model call can still
// supply a short, source-based toolkit without inventing a saved asset or a product claim.
function StarterToolkit({ card, api }) {
  const official = card.breakingNews?.officialUpdateId;
  const upcoming = official && /preannounc|pre-announc|^announced/i.test(card.description || '');
  const source = card.breakingNews?.sources?.[0]?.url;
  const notes = trendNotes(card.description);
  const takeaway = notes.find(note => note.title === 'What to do with it')?.text;
  const limit = notes.find(note => note.title === 'Evidence limits')?.text;
  return <article className="simple-doc" aria-label="Starter toolkit"><div className="markdown-content">
    <p>{official ? 'Based on Google’s announcement' : 'Based on the scan summary'}{card.programName && ' · ' + card.programName}</p>
    <h2>Suggested headline</h2>
    <p>{card.name} — {official ? 'what Google confirmed and what to check next' : 'what the early evidence tells us'}</p>
    <h2>Opening line</h2>
    <p>{notes[0]?.text || card.name}</p>
    <h2>How to cover it</h2>
    {upcoming ? <>
      <p>Lead with what Google announced and when it expects the update to start. Wait for rollout data before attributing traffic changes to it.</p>
      {source && <MarkdownLink href={source} onOpenSourceUrl={api.openSourceUrl}>View Google’s announcement</MarkdownLink>}
    </> : official ? <>
      <p>Lead with the rollout status and the date Google reported it. Show readers how to compare affected pages with a similar group that stayed steady.</p>
      <p>A traffic change can coincide with a rollout for many reasons. Keep site-specific results separate from Google’s announcement.</p>
      {source && <MarkdownLink href={source} onOpenSourceUrl={api.openSourceUrl}>View Google’s announcement</MarkdownLink>}
    </> : <>
      <p>{takeaway || 'Lead with one example from the scan. Explain what changed for the people involved and what a reader could check in their own work.'}</p>
      <p>{limit || 'Check the original sources before quoting anyone or making a wider claim.'}</p>
    </>}
    <h2>Question for readers</h2>
    <p>{upcoming ? 'Which pages will you monitor when the update starts?' : official ? 'Which pages changed during the rollout, and which stayed steady?' : 'Have you seen the same pattern? What evidence helped you confirm it?'}</p>
  </div></article>;
}

// Why a tab has nothing yet, '' when it can be opened.
export function tabBlocked(card, tab) {
  if (tab === 'overview' || (tab === 'toolkit' && hasStarterToolkit(card))) return '';
  const waiting = card.needsAttention ? 'Preparation stopped. An editor can retry the unfinished work.'
    : card.stage === 'approved' && card.editorialFlow ? 'No toolkit was created for this scan. An editor can prepare one from the saved research.'
    : card.stage === 'potential' || card.stage === 'approved' ? 'Reports are written after a trend is approved.'
    : card.stage === 'passed' || card.homeStage === 'passed' ? 'This trend was skipped, so no reports were written.'
    : 'The research and editorial toolkit are still being written.';
  if (tab === 'assets') return list(card.reportAssets).length ? '' : waiting;
  return docOf(card, tab) ? '' : waiting;
}

export function StageChip({ stage }) {
  if (!stage) return null;
  return <span className="stage-chip" data-tone={stage.tone}>{stage.tone === 'working' && <LoaderCircle className="spin" size={12} aria-hidden="true" />}{stage.tone === 'attention' && <TriangleAlert size={12} aria-hidden="true" />}{stage.label}</span>;
}

export function TrendPage({ card, runs = [], stage, tab = 'overview', onTab, onRun, onBack, backLabel = 'Trends', busy = false, viewer = {}, momentum = null, yes = null, onNext, onSkip, why = null, decided = null, uses, onCopyLink, earlierCoverage = [], onOpenPrior, onAddToBriefing, api = {}, postsApi, shareTrend, channels, renderDoc, renderAssets, channelActions, requestReport }) {
  const [sharing, setSharing] = useState(false);
  const selectedTab = tab === 'report' ? 'overview' : tab;
  const shown = tab === 'report' && !docOf(card, 'report') ? 'overview' : tab;
  const missing = tabBlocked(card, shown);
  const previousTab = useRef(shown);
  useEffect(() => {
    if (previousTab.current !== shown) {
      document.querySelector('.trend-page')?.closest('.simple-main, .channel-main')?.scrollTo?.({ top: 0 });
      previousTab.current = shown;
    }
  }, [shown]);
  const { cite, sources } = useTrendCitations(card.sourceGroups);
  const report = docOf(card, 'report'); const toolkit = docOf(card, 'toolkit');
  const starter = hasStarterToolkit(card);
  function explainMissing(id) {
    if (starter && id === 'assets') return 'The starter toolkit is ready to read. Creating channel assets requires the full toolkit.';
    if (card.stage === 'production' && !card.needsAttention) return id === 'assets'
      ? 'Once the toolkit is ready, you can create channel assets here.'
      : 'The editorial toolkit is being prepared. It will appear here when it’s ready.';
    if (card.toolkitOmission === 'budget') return 'The scan reached its AI budget. A starter toolkit is available from the scan summary.';
    if (card.toolkitOmission === 'evidence') return 'The scan found too little evidence for a full toolkit. Check the sources before using the starter.';
    if (card.toolkitOmission) return 'The full toolkit is unavailable. A starter is available from the scan summary.';
    if (id === 'toolkit' && report && !card.needsAttention) return 'This scan didn’t include a toolkit. You can review the evidence in Overview.';
    return tabBlocked(card, id);
  }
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
  const showFacts = shown === 'overview' && facts.length > 0;
  const notes = trendNotes(card.description, true);
  const editorialLabel = editorialStatus(card);
  const shownNotes = new Map(notes.map(note => [note.text, note]));
  function uniqueNotes(...values) {
    const pending = [];
    for (const value of values) for (const note of trendNotes(value, true)) {
      const earlier = shownNotes.get(note.text);
      if (earlier) earlier.refs.push(...note.refs);
      else { pending.push(note); shownNotes.set(note.text, note); }
    }
    return pending;
  }
  const change = editorialLabel ? uniqueNotes(editorial.newInformation, editorial.reason)
    : uniqueNotes(card.judgement?.change, card.judgement?.reason);
  const news = !card.breakingNews?.officialUpdateId ? uniqueNotes(card.breakingNews?.development) : [];
  const paragraphs = rows => rows.map(({ text, refs }, i) => <p key={i}>{text}{cite(refs)}</p>);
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
          <h1 id={channelActions?.titleId}>{card.name}</h1>
          <div className="trend-page-metadata">
            <StageChip stage={stage} />
            {card.priorityTier && <strong>{readable(card.priorityTier.toLowerCase())}</strong>}
            {momentum}
            {metadata && <span>{metadata}</span>}
          </div>
          {stage?.detail && stage.id !== 'assets-ready' && <p className="trend-page-detail">{stage.detail}</p>}
        </div>
        {channelActions?.make}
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
          return <button type="button" role="tab" key={id} id={`trend-tab-${id}`} aria-label={assetCount > 0 ? `${label}, ${plural(assetCount, 'file')}` : label} aria-selected={selectedTab === id} aria-controls="trend-panel" tabIndex={selectedTab === id ? 0 : -1} title={blocked ? explainMissing(id) : undefined} onClick={() => onTab?.(id)}>
            {compact ? <><span className="trend-tab-wide">{label}</span><span className="trend-tab-compact">{compact}</span></> : label}
            {assetCount > 0 && <span className="trend-tab-count" aria-hidden="true">{number(assetCount)}</span>}
          </button>;
        })}
      </div>
    </header>

    {channelActions?.notice}
    <div id="trend-panel" role="tabpanel" aria-labelledby={`trend-tab-${selectedTab}`} className={shown === 'overview' ? 'trend-page-panel trend-overview' : 'trend-page-panel'}>
      {missing && <section className="wb-card"><h2>{shown === 'assets' ? 'Create channel assets' : 'Editorial toolkit'}</h2>
        <p>{explainMissing(shown)}</p>
        {requestReport && (card.stage !== 'production' || card.needsAttention) ? <button className="simple-quiet" type="button" {...writeProps(viewer, busy)} onClick={requestReport}>Request toolkit</button>
          : next?.id === 'write-reports' && onNext && <p>Choose {next.label} above to review the estimate.</p>}
      </section>}
      {shown === 'report' && <div><button type="button" className="simple-back" onClick={() => onTab?.('overview')}><ArrowLeft size={15} aria-hidden="true" />Back to overview</button></div>}
      {shown === 'overview' && <div className="trend-overview-main">
          {notes.map(({ title, text, refs }, index) => title
            ? <section className="trend-overview-note" key={index}><h2>{title}</h2><p>{text}{cite(refs)}</p></section>
            : <p className="trend-overview-summary" key={index}>{text}{cite(refs)}</p>)}
          {sources}
          {card.source && /^https?:\/\//.test(card.source) && <a href={card.source} target="_blank" rel="noreferrer">Open source</a>}
          {notes.length > 0 && postsApi && card.evidenceCount > 0 && <TrendPosts key={card.key} api={postsApi} card={card} cited />}
          {change.length > 0 && !editorialLabel && <section aria-label={card.stage === 'potential' ? 'Why it needs review' : 'What changed'}>
            <h2>{card.stage === 'potential' ? 'Why it needs review' : 'What changed'}</h2>
            {paragraphs(change)}
          </section>}
          {card.reportSkipped && <p>No report was generated for this trend.</p>}
          {card.breakingNews && <section aria-label={card.breakingNews.officialUpdateId ? 'Confirmed Google update' : 'Possible breaking news'}>
            <h2>{card.breakingNews.officialUpdateId ? 'Confirmed Google update' : 'Possible breaking news'}</h2>
            {!card.breakingNews.officialUpdateId && <><p><strong>{card.breakingNews.headline}</strong></p>{paragraphs(news)}</>}
            {list(card.breakingNews.sources).map((source, index) => /^https:\/\//i.test(source.url || '') && <p key={source.url}>
              <a href={source.url} target="_blank" rel="noreferrer" onClick={(event) => { if (api.openSourceUrl) { event.preventDefault(); api.openSourceUrl(source.url); } }}>{source.platform === 'google' ? 'View Google’s announcement' : `${PLATFORM[source.platform] || 'Source'} ${index + 1}`}</a>
            </p>)}
          </section>}
          {editorialLabel && <section className="trend-follow-up" aria-label="What changed">
            <h2>What changed</h2>
            <p><strong>{editorialLabel}</strong></p>
            {paragraphs(change)}
            {editorial.freshPosts > 0 && <p className="trend-follow-up-meta">{plural(editorial.freshPosts, 'fresh post')}{editorial.freshAuthors > 0 && editorial.freshAuthors <= editorial.freshPosts ? ` from ${plural(editorial.freshAuthors, 'author')}` : ''} in the cited evidence</p>}
            {postsApi && editorial.evidenceIds?.length > 0 && <TrendPosts key={card.key} api={postsApi} card={card} followUp />}
            {earlierCoverage.map(({ prior, destination }) => <p key={`${prior.runId}:${prior.themeId}`}>
              {destination ? <button type="button" className="studio-link" onClick={() => onOpenPrior?.(destination)}>{prior.assetId ? 'Read earlier report' : 'Open earlier observation'}{prior.at ? ` · ${formatDate(prior.at)}` : ''}</button>
                : <span className="trend-follow-up-meta">Earlier observation{prior.at ? ` · ${formatDate(prior.at)}` : ''}</span>}
            </p>)}
          </section>}
          {why}
          {decided}
          {report && <TrendEvidence key={report.id} api={api} report={report} onDocument={() => onTab?.('report')} />}
          <section aria-labelledby="trend-docs-title">
            <h2 id="trend-docs-title">Create content</h2>
            {starter && card.toolkitOmission && <p className="trend-overview-none">{explainMissing('toolkit')}</p>}
            {report || toolkit || starter ? <div className="simple-report-list">
              {(toolkit || starter) && <button type="button" onClick={() => onTab?.('toolkit')}><span className="simple-doc-icon"><FileText size={18} aria-hidden="true" /></span><span><strong>Editorial toolkit</strong><small>{starter ? 'Starter toolkit with a headline, talking points and a reader question' : 'Talking points, angles, headlines and hooks'}</small></span></button>}
              {!starter && <button type="button" onClick={() => onTab?.('assets')}><span className="simple-doc-icon"><Images size={18} aria-hidden="true" /></span><span><strong>Channel assets</strong><small>{Number(card.assetCount) > 0 ? `${plural(card.assetCount, 'file')} made from this trend` : 'Create drafts when you’re ready'}</small></span></button>}
            </div> : <p className="trend-overview-none">{explainMissing('toolkit')}</p>}
          </section>
          {uses && <section aria-labelledby="trend-uses-title">
            <h2 id="trend-uses-title">Internal teams using this trend</h2>
            {uses.length ? <ul className="trend-uses">{uses.map((use) => <li key={use.channelId}><span><Megaphone size={15} aria-hidden="true" />{use.name}</span>
              {use.link ? <a href={use.link} target="_blank" rel="noreferrer" onClick={(event) => { if (api.openSourceUrl) { event.preventDefault(); api.openSourceUrl(use.link); } }}>Open link<ExternalLink size={13} aria-hidden="true" /></a> : <small>No link yet</small>}</li>)}</ul>
              : <p className="trend-overview-none">No internal teams have selected this trend yet. This tracks our own coverage plans.</p>}
          </section>}
      </div>}
      {shown === 'toolkit' && starter && <StarterToolkit card={card} api={api} />}
      {!missing && (shown === 'report' || (shown === 'toolkit' && toolkit)) && renderDoc?.(docOf(card, shown).id)}
      {!missing && shown === 'assets' && renderAssets?.((report || toolkit).id)}
      {(showFacts || channelActions?.answer) && <aside className="trend-facts" aria-label={showFacts ? 'About this trend' : 'Your channel'}>
        {showFacts && <dl>{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
        {channelActions?.answer}
      </aside>}
    </div>
  </div>;
}

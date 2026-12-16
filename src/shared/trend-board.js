// Trend board: one card per discovered research theme, placed in the column its real run state implies.
// Pure and renderer-side. The Monday.com sync builds the same cards on the server (src/main/monday-cards.js mirrors these
// stage rules; test/monday-cards.test.js keeps the two in step).

// The same stage words in both layouts. `empty` is what an empty column says comes next. Monday.com keeps its own
// Status labels (stageLabels in src/shared/monday.json, renamed per board in Settings → Monday.com), so renaming these
// never renames items on a connected board.
export const TREND_STAGES = [
  { id: 'potential', label: 'Needs your OK', hint: 'Found by research. Say yes or skip.', empty: 'New trends from research land here for your OK.' },
  { id: 'approved', label: 'Approved', hint: 'Write reports when you’re ready.', empty: 'Say yes to a trend and it waits here until you write reports.' },
  { id: 'production', label: 'Being written', hint: 'Reports, or assets made from them, being written.', empty: 'Nothing is being written. Write reports for approved trends to start.' },
  { id: 'ready', label: 'Ready', hint: 'Reports done. Create assets any time.', empty: 'Finished trends reports and editorial toolkits appear here.' },
];
// Filed away by a person once it's done with (run.archivedThemes): a Ready or Skipped trend of a finished run. Its reports
// and assets stay in Assets. `homeStage` on the card is where Bring back returns it.
export const ARCHIVED_STAGE = { id: 'archived', label: 'Archived', hint: 'Done with. Reports and assets stay in Assets.', empty: 'Drag a finished trend here to file it away.' };
export const PASSED_STAGE = { id: 'passed', label: 'Skipped', hint: 'Not taken forward.', empty: 'Skipped trends stay here in case you change your mind.' };

const list = (value) => (Array.isArray(value) ? value : []);
const ACTIVE = new Set(['queued', 'running']);
const TROUBLE = new Set(['failed', 'partial', 'cancelled']);
const REPORT_DELIVERABLES = new Set(['evidence-report', 'editorial-toolkit']);

function baseCard(run, theme, programName) {
  return {
    key: `${run.id}:${theme.id}`,
    runId: run.id,
    themeId: theme.id,
    name: theme.name || 'Untitled trend',
    description: theme.description || '', sourceGroups: theme.sourceGroups,
    evidenceCount: Number(theme.evidenceCount ?? list(theme.evidenceIds).length) || 0,
    platforms: list(theme.platforms),
    novelty: theme.novelty || '',
    category: theme.scoring?.taxonomy?.category && theme.scoring.taxonomy.category !== 'UNMAPPED' ? theme.scoring.taxonomy.category : theme.taxonomyCategory || '',
    priorityTier: theme.scoring?.priorityTier || '',
    priorityScore: Number.isFinite(theme.scoring?.priorityScore) ? theme.scoring.priorityScore : null,
    velocity: theme.scoring?.velocity || '',
    detectionCount: theme.scoring?.count || 1,
    gapSignal: theme.scoring?.gapSignal || '',
    matchedExisting: Boolean(theme.match?.matched),
    ...(theme.editorial ? { editorial: theme.editorial } : {}),
    ...(run.editorialFlow ? { editorialFlow: true, judgement: theme.editorialJudgement, ...(run.toolkitOmissions?.[theme.id] ? { toolkitOmission: run.toolkitOmissions[theme.id] } : {}) } : {}),
    ...(theme.breakingNews ? { breakingNews: theme.breakingNews } : {}),
    keywords: list(theme.matchingKeywords).slice(0, 6),
    programId: run.programId || '',
    programName: programName || run.title || 'Research run',
    discoveredAt: (run.editorialFlow && theme.breakingNews?.updatedAt) || run.createdAt || '',
  };
}

// Only another search of this program can replace a failed search. Keep independent scans
// and report jobs actionable, even when the next scheduled search succeeds.
export function supersededResearchFailure(run, researchRuns) {
  const separate = row => ['quick-scan', 'official-search'].includes(row.origin);
  if (!run.programId || separate(run) || list(run.reportRunIds).length) return false;
  const started = Date.parse(run.createdAt || run.updatedAt);
  return list(researchRuns).some(other => other !== run && !separate(other)
    && other.workspaceId === run.workspaceId && other.programId === run.programId
    && ['awaiting-review', 'succeeded', 'partial'].includes(other.status)
    && Date.parse(other.createdAt || other.updatedAt) > started);
}

export function buildTrendBoard({ researchRuns = [], contentRuns = [], assets = [], programs = [], editorialFlow = false } = {}) {
  const programNames = new Map(list(programs).map((program) => [program.id, program.name]));
  const contentById = new Map(list(contentRuns).map((run) => [run.id, run]));
  // Indexed once: a card's reports, the runs made from them and those runs' assets are lookups, not scans of every asset
  // and run for every card (the board is rebuilt whenever a run moves).
  const group = (rows, keyOf) => { const map = new Map(); for (const row of list(rows)) { const key = keyOf(row); if (!key) continue; const held = map.get(key); if (held) held.push(row); else map.set(key, [row]); } return map; };
  const assetsByRun = group(assets, (asset) => asset.runId);
  const runsBySource = group(contentRuns, (row) => row.sourceAssetId);
  const cards = [];
  const scouting = [];
  for (const run of list(researchRuns)) {
    // Quick scans stop after finding trends, with no review: their themes are a pulse in chat and the Trend tracker,
    // never cards to decide (and a running scan isn't the program's search).
    if (run.origin === 'quick-scan') continue;
    const discovered = list(run.discoveredThemes).length ? run.discoveredThemes : list(run.themes);
    const programName = programNames.get(run.programId);
    if (!discovered.length) {
      // Still collecting or discovering: show the run so new trends never appear from nowhere.
      if (ACTIVE.has(run.status) || (run.status === 'failed' && !supersededResearchFailure(run, researchRuns))) scouting.push({ runId: run.id, programId: run.programId || '', title: programName || run.title || 'Research run', status: run.status, stage: run.stage || '', progress: run.discoveryProgress || null, message: run.message || '', error: typeof run.error === 'string' ? run.error : run.error?.message || '', createdAt: run.createdAt || '' });
      continue;
    }
    if (run.status === 'cancelled' && !run.reportRunIds?.length) continue;
    const decisions = run.decisions || {};
    if (run.status === 'awaiting-review' && !run.editorialFlow) {
      for (const theme of discovered) {
        const decision = decisions[theme.id];
        cards.push({ ...baseCard(run, theme, programName), stage: decision === 'approved' ? 'approved' : decision === 'passed' ? 'passed' : 'potential', decision: decision || 'pending', canDecide: true });
      }
      continue;
    }
    const approved = new Map(list(run.themes).map((theme) => [theme.id, theme]));
    for (const original of discovered) {
      const entry = list(run.reportRunIds).find((row) => row.themeId === original.id);
      if (run.editorialFlow) {
        if (original.disposition === 'watch') continue;
        const decision = decisions[original.id];
        if (!entry || decision !== 'approved') {
          cards.push({ ...baseCard(run, original, programName), stage: decision === 'approved' ? 'approved' : decision === 'passed' ? 'passed' : 'potential', decision: decision || 'pending', canDecide: run.status === 'awaiting-review' });
          continue;
        }
      }
      const theme = approved.get(original.id);
      if (!theme) { cards.push({ ...baseCard(run, original, programName), stage: 'passed', decision: 'passed', canDecide: false }); continue; }
      const card = { ...baseCard(run, theme, programName), decision: 'approved', canDecide: false };
      const report = entry && contentById.get(entry.runId);
      const reportAssets = report ? list(assetsByRun.get(report.id)).filter((asset) => REPORT_DELIVERABLES.has(asset.deliverableId)) : [];
      const savedReports = reportAssets.map(({ id, title, deliverableId }) => ({ id, title, deliverableId }));
      if (report?.status === 'succeeded') {
        const reportAssetIds = new Set(reportAssets.map((asset) => asset.id));
        const followUps = reportAssets.length > 1 ? list(contentRuns).filter((row) => row.sourceAssetId && reportAssetIds.has(row.sourceAssetId)) : list(runsBySource.get(reportAssets[0]?.id));
        const creating = followUps.some((row) => ACTIVE.has(row.status));
        cards.push({ ...card, stage: creating ? 'production' : 'ready', activity: creating ? 'Creating assets' : '', reportRunId: report.id, reportAssets: savedReports, assetCount: followUps.reduce((sum, row) => sum + list(assetsByRun.get(row.id)).length, 0), contentRunCount: followUps.length });
        continue;
      }
      if (!entry && run.status === 'succeeded') {
        cards.push({ ...card, stage: 'passed', reportSkipped: true });
        continue;
      }
      const stuck = TROUBLE.has(report?.status) || (TROUBLE.has(run.status) && !ACTIVE.has(report?.status));
      const activity = report ? 'Writing reports' : run.stage === 'classification' ? `Sorting evidence${run.assignmentProgress ? ` · ${run.assignmentProgress.completed} of ${run.assignmentProgress.total}` : ''}` : 'Queued for reports';
      cards.push({ ...card, stage: 'production', activity: stuck ? 'Needs attention' : activity, needsAttention: stuck, reportRunId: report?.id || '', ...(savedReports.length ? { reportAssets: savedReports } : {}) });
    }
  }
  // Archived wins over Ready and over Skipped in a finished run; a trend still being decided or written is never archived.
  const archivedBy = new Map(list(researchRuns).map((run) => [run.id, run.archivedThemes || {}]));
  for (const card of cards) {
    const filed = archivedBy.get(card.runId)?.[card.themeId];
    if (filed && (card.stage === 'ready' || (card.stage === 'passed' && !card.canDecide))) { card.homeStage = card.stage; card.stage = 'archived'; card.archivedAt = filed.at || ''; }
  }
  const tierRank = (card) => ({ 'FAST-TRACK': 0, STRONG: 1, MONITOR: 2, LOW: 3 }[card.priorityTier] ?? 4);
  const order = (a, b) => String(b.discoveredAt).localeCompare(String(a.discoveredAt)) || tierRank(a) - tierRank(b) || b.evidenceCount - a.evidenceCount || a.name.localeCompare(b.name);
  cards.sort(order);
  const latest = new Set();
  const current = cards.filter(card => {
    const key = JSON.stringify([card.programId, card.themeId]);
    if (latest.has(key)) return false;
    if (card.editorialFlow && card.stage !== 'potential' && card.stage !== 'passed') latest.add(key);
    return true;
  });
  const columns = Object.fromEntries([...TREND_STAGES, PASSED_STAGE, ARCHIVED_STAGE].map((stage) => [stage.id, current.filter((card) => card.stage === stage.id)]));
  return { columns, cards: current, historyCards: cards, editorialFlow, scouting: scouting.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))) };
}

// One run generates reports for every approved trend at once (evidence is classified per run).
export function generationPlan(cards, runId) {
  const own = list(cards).filter((card) => card.runId === runId && card.canDecide);
  return { approved: own.filter((card) => card.decision === 'approved'), undecided: own.filter((card) => card.decision === 'pending') };
}

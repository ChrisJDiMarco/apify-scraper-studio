const DAY = 86400000;
const STATUSES = { complete: 'collected', failed: 'missing', partial: 'partial', capped: 'partial', unknown: 'unknown' };

function bounds(window) {
  if (!window) return null;
  const start = Date.parse(window.startAt || window.startDate);
  const end = window.endAt ? Date.parse(window.endAt) : Date.parse(window.endDate) + DAY;
  return Number.isFinite(start) && Number.isFinite(end) && start < end ? { start, end } : null;
}

function spans(intervals, start, end) {
  let cursor = start;
  for (const row of intervals) {
    if (row.end <= cursor) continue;
    if (row.start > cursor) return false;
    cursor = row.end;
    if (cursor >= end) return true;
  }
  return false;
}

function dailyCoverage(runs, program, start, end, platform = '') {
  const first = Date.parse(start); const last = Date.parse(end);
  if (!Number.isFinite(first) || !Number.isFinite(last) || last < first) return [];
  const groups = (program.sourceGroups || []).filter(group => group.enabled && (!platform || platform === group.platform));
  const allowed = new Set(groups.map(group => group.id));
  const rosters = new Map();
  const receipts = [...runs].sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
  for (const [order, run] of receipts.entries()) {
    const jobs = (run.collectionReceipt?.sourceCoverage || []).filter(job => allowed.has(job.sourceGroupId) && (job.key || job.jobId));
    if (!jobs.length) continue;
    const signature = JSON.stringify(jobs.map(job => [job.sourceGroupId, job.key || job.jobId]).sort());
    const roster = rosters.get(signature) || { tasks: new Map(), intervals: [], order: 0 };
    for (const job of jobs) {
      const key = job.key || job.jobId;
      const range = bounds(job.window || run.window);
      if (!range || range.end <= first || range.start >= last + DAY) continue;
      const entries = roster.tasks.get(job.sourceGroupId) || new Map();
      const items = entries.get(key) || [];
      items.push({ ...range, status: STATUSES[job.status] || 'unknown' });
      roster.intervals.push(range);
      entries.set(key, items);
      roster.tasks.set(job.sourceGroupId, entries);
      roster.order = order;
    }
    rosters.set(signature, roster);
  }
  const ordered = [...rosters.entries()].sort((a, b) => b[1].order - a[1].order);
  return groups.length ? Array.from({ length: Math.min(730, Math.floor((last - first) / DAY) + 1) }, (_, index) => {
    const startOfDay = first + index * DAY;
    const endOfDay = startOfDay + DAY;
    const matching = ordered.filter(([, roster]) => roster.intervals.some(row => row.end > startOfDay && row.start < endOfDay));
    const selected = matching[0]?.[1];
    const platforms = {};
    for (const group of groups) {
      const jobs = [...(selected?.tasks.get(group.id)?.values() || [])];
      const statuses = jobs.map((items) => {
        const active = items.filter(item => item.end > startOfDay && item.start < endOfDay);
        if (spans(active.filter(item => item.status === 'collected').sort((a, b) => a.start - b.start), startOfDay, endOfDay)) return 'collected';
        return active.some(item => item.status === 'collected' || item.status === 'partial') ? 'partial'
          : active.some(item => item.status === 'missing') ? 'missing' : 'unknown';
      });
      const status = statuses.length && statuses.every(value => value === 'collected') ? 'collected'
        : statuses.some(value => value === 'collected' || value === 'partial') ? 'partial' : statuses.includes('missing') ? 'missing' : 'unknown';
      const previous = platforms[group.platform];
      platforms[group.platform] = !previous || previous === status ? status
        : previous === 'collected' || status === 'collected' || previous === 'partial' || status === 'partial' ? 'partial'
        : previous === 'missing' || status === 'missing' ? 'missing' : 'unknown';
    }
    return { day: new Date(startOfDay).toISOString().slice(0, 10), platforms, roster: matching.length === 1 ? selected.order + 1 : null };
  }) : [];
}

function singleCompleteRoster(days) {
  const first = days[0]?.roster;
  return first != null && days.every(row => row.roster === first && Object.keys(row.platforms).length > 0
    && Object.values(row.platforms).every(status => status === 'collected'));
}

module.exports = { dailyCoverage, singleCompleteRoster };

const { createHash } = require('node:crypto');
const { singleCompleteRoster } = require('../shared/voice-coverage');

const DAY = 86400000;
const PUBLICATION_METRICS = Object.freeze({
  reactions: 'Reactions', comments: 'Comments', shares: 'Shares', impressions: 'Impressions',
  clicks: 'Clicks', visits: 'Visits', conversions: 'Conversions',
});
const CHECKPOINTS = Object.freeze([{ id: 'day-1', days: 1, tolerance: 0.5 }, { id: 'day-7', days: 7, tolerance: 1 }]);
const MIN_COMPARABLE = 10;
const PILOT_ACCOUNT = 'https://www.linkedin.com/company/semrush';
const TRACKING_PARAM = /^(utm_.*|trk|trackingId|li_fat_id|refId|fbclid|gclid)$/i;
const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const digest = (value) => createHash('sha256').update(value).digest('hex').slice(0, 32);

function publicationLink(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 2048) return null;
  let url;
  try { url = new URL(value.trim()); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !url.hostname.includes('.') || url.port || [...url.searchParams.keys()].some(key => /^(token|access_token|api_key|apikey|signature|password)$/i.test(key))) return null;
  const host = url.hostname.replace(/^www\./, '');
  const linkedin = host === 'linkedin.com' || host === 'm.linkedin.com';
  const linkedinId = linkedin && /(?:urn:li:(?:activity|share|ugcPost):|activity-|ugcPost-)(\d+)(?:\b|_)/i.exec(url.pathname)?.[1];
  const platform = linkedin ? 'linkedin' : ['x.com', 'twitter.com', 'mobile.twitter.com'].includes(host) ? 'x' : host === 'reddit.com' || host === 'old.reddit.com' || host === 'redd.it' ? 'reddit' : 'web';
  const xId = platform === 'x' && /\/status\/(\d+)(?:\/|$)/.exec(url.pathname)?.[1];
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) if (TRACKING_PARAM.test(key)) url.searchParams.delete(key);
  url.searchParams.sort();
  url.pathname = url.pathname.replace(/\/+$/, '') || '/';
  return {
    url: url.href, platform, providerId: linkedinId || xId || '',
    key: linkedinId ? 'linkedin:' + linkedinId : xId ? 'x:' + xId : url.href.replace(/^https?:\/\/(www\.)?/, ''),
  };
}

function publicationDate(value) {
  if (typeof value !== 'string' || !value) return null;
  if (DAY_PATTERN.test(value)) {
    const parsed = new Date(value);
    if (Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value) return { publishedAt: value, precision: 'day' };
  } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value))) {
    publicationDate(value.slice(0, 10));
    return { publishedAt: new Date(value).toISOString(), precision: 'instant' };
  }
  throw new Error('Enter a valid publication date.');
}

function attachmentFor(asset, run, index, channelId, themeTitle = '') {
  return {
    assetId: asset.id, title: asset.title || 'Untitled asset', programId: index.ofAsset(asset.id),
    themeId: run?.kit?.themeId || run?.themeId || '', themeTitle, channelId,
    format: asset.deliverableId || asset.kind || '',
  };
}

function recordPublication(rows, { workspaceId, attachment, input, link, by, now }) {
  const previous = rows.find((row) => row.workspaceId === workspaceId && row.key === link.key);
  const programId = previous?.ownerProgramId ?? previous?.attachments[0]?.programId ?? attachment.programId;
  const channelId = previous?.ownerChannelId ?? previous?.attachments[0]?.channelId ?? attachment.channelId;
  if (programId !== attachment.programId || channelId !== attachment.channelId) {
    throw Object.assign(new Error('This destination is already recorded under another program or channel.'), { status: 409 });
  }
  const askedDate = publicationDate(input.publishedAt);
  if (askedDate && Date.parse(askedDate.publishedAt) > Date.parse(now)) throw new Error('Enter a publication date that has already passed.');
  const account = typeof input.account === 'string' ? input.account.trim().replace(/^@/, '').slice(0, 160) : '';
  const alreadyAttached = previous?.attachments.some(item => item.assetId === attachment.assetId);
  const changesMetadata = previous && (askedDate && previous.publishedAt && (askedDate.publishedAt !== previous.publishedAt || askedDate.precision !== previous.precision)
    || account && previous.account && account !== previous.account || input.distribution && input.distribution !== previous.distribution);
  if (changesMetadata && (!alreadyAttached || input.publicationRevision !== (previous.metadataRevision || previous.revision))) {
    throw Object.assign(new Error('This link already has publication details. Open its recorded asset to correct them.'), { status: 409 });
  }
  const next = {
    ...previous, ...link, ...(askedDate || {}),
    id: previous?.id || 'publication-' + digest(workspaceId + '\n' + link.key),
    workspaceId, ownerProgramId: programId, ownerChannelId: channelId, recordedAt: previous?.recordedAt || now, recordedBy: previous?.recordedBy || by,
    account: account || previous?.account || '', distribution: input.distribution === 'paid' ? 'paid' : input.distribution === 'organic' || !previous ? 'organic' : previous.distribution,
    attachments: alreadyAttached ? previous.attachments.map(item => item.assetId === attachment.assetId ? attachment : item) : [...(previous?.attachments || []), attachment],
    observations: previous?.observations || [],
  };
  const same = previous && JSON.stringify({ ...previous, revision: '' }) === JSON.stringify({ ...next, revision: '' });
  if (same) return previous;
  next.metadataRevision = digest(JSON.stringify([next.publishedAt, next.precision, next.account, next.distribution]));
  next.revision = digest(JSON.stringify({ ...next, revision: '' }));
  return next;
}

function linkedinMeasurement(value, publication) {
  const link = publicationLink(value?.url);
  if (!link || link.platform !== 'linkedin' || link.key !== publication.key || value.authorUrl?.replace(/\/$/, '').toLowerCase() !== PILOT_ACCOUNT) return null;
  const metrics = Object.fromEntries(['reactions', 'comments'].filter(key => Number.isSafeInteger(value[key]) && value[key] >= 0).map(key => [key, value[key]]));
  if (!Object.keys(metrics).length || !Number.isFinite(Date.parse(value.scrapedAt))) return null;
  return { observedAt: new Date(value.scrapedAt).toISOString(), source: 'linkedin-public', sourceUrl: link.url, metrics };
}

function observationFor({ observedAt, metrics, source = 'manual', sourceUrl = '', by }, now) {
  const date = publicationDate(observedAt || now);
  if (date.precision !== 'instant' || Date.parse(date.publishedAt) > Date.parse(now) + 60000) throw new Error('Choose an observation time that has already passed.');
  const values = {};
  for (const key of Object.keys(PUBLICATION_METRICS)) {
    const value = metrics?.[key];
    if (value === undefined || value === null || value === '') continue;
    if (!Number.isSafeInteger(value) || value < 0) throw new Error('Results must be whole numbers of zero or more.');
    values[key] = value;
  }
  if (!Object.keys(values).length) throw new Error('Enter at least one measured result.');
  return { observedAt: date.publishedAt, metrics: values, source, sourceUrl: publicationLink(sourceUrl)?.url || '', recordedAt: now, ...(by ? { recordedBy: by } : {}) };
}

function withObservation(publication, observation) {
  const same = (item) => item.source === observation.source && item.observedAt === observation.observedAt;
  const existing = publication.observations.find(same);
  const metrics = { ...existing?.metrics, ...observation.metrics };
  const sourceUrl = observation.sourceUrl || existing?.sourceUrl || '';
  if (existing && JSON.stringify(existing.metrics) === JSON.stringify(metrics) && existing.sourceUrl === sourceUrl) return publication;
  const next = {
    ...publication, observations: [...publication.observations.filter(item => !same(item)), { ...observation, metrics, sourceUrl }].sort((a, b) => b.observedAt.localeCompare(a.observedAt)).slice(0, 40),
  };
  next.revision = digest(JSON.stringify({ ...next, revision: '' }));
  return next;
}

const observedAge = (publication, observation) => (Date.parse(observation.observedAt) - Date.parse(publication.publishedAt)) / DAY;

function checkpointObservation(publication, checkpoint, metric) {
  if (publication.precision !== 'instant') return null;
  const available = publication.observations.filter((item) => !metric || Number.isSafeInteger(item.metrics[metric]));
  return available.reduce((closest, item) => {
    const distance = Math.abs(observedAge(publication, item) - checkpoint.days);
    return distance <= checkpoint.tolerance && (!closest || distance < Math.abs(observedAge(publication, closest) - checkpoint.days)) ? item : closest;
  }, null);
}

function typicalResults(publication, rows) {
  const checkpoint = CHECKPOINTS[1];
  if (!publication.account || publication.distribution !== 'organic' || publication.platform !== 'linkedin') return [];
  const format = publication.attachments[0]?.format;
  const older = rows.filter((row) => row.id !== publication.id && row.platform === publication.platform && row.account.toLowerCase() === publication.account.toLowerCase()
    && row.distribution === 'organic' && row.attachments[0]?.format === format && Date.parse(row.publishedAt) < Date.parse(publication.publishedAt)
    && Date.parse(row.publishedAt) >= Date.parse(publication.publishedAt) - 120 * DAY)
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).slice(0, 30);
  return ['reactions', 'comments'].flatMap((metric) => {
    const observation = checkpointObservation(publication, checkpoint, metric);
    if (!observation) return [];
    const sample = older.map(row => checkpointObservation(row, checkpoint, metric)?.metrics[metric]).filter(Number.isSafeInteger).sort((a, b) => a - b);
    if (sample.length < MIN_COMPARABLE) return [{ metric, kind: 'thin-sample', count: sample.length }];
    const mid = Math.floor(sample.length / 2);
    const median = sample.length % 2 ? sample[mid] : (sample[mid - 1] + sample[mid]) / 2;
    const low = sample[Math.floor((sample.length - 1) * 0.25)];
    const high = sample[Math.ceil((sample.length - 1) * 0.75)];
    return { metric, kind: 'measured', count: sample.length, value: observation.metrics[metric], median, low, high, observedAt: observation.observedAt, status: observation.metrics[metric] > high ? 'above-typical' : observation.metrics[metric] < low ? 'below-typical' : 'typical' };
  });
}

function linkedinCheckpoint(publication, now) {
  const age = (Date.parse(now) - Date.parse(publication.publishedAt)) / DAY;
  return CHECKPOINTS.find(checkpoint => publication.precision === 'instant' && age >= checkpoint.days && age <= checkpoint.days + checkpoint.tolerance)?.id
    || `public-count:${String(now).slice(0, 10)}`;
}

function dueCheckpoints(publication, now) {
  if (!publication.publishedAt) return [];
  const publishedAt = Date.parse(publication.publishedAt);
  if (!Number.isFinite(publishedAt)) return [];
  return CHECKPOINTS.flatMap((checkpoint) => {
    const due = publishedAt + (checkpoint.days + (publication.precision === 'day' ? 1 : 0)) * DAY;
    const observed = publication.precision === 'instant' ? checkpointObservation(publication, checkpoint) : publication.observations.find(row => Date.parse(row.observedAt) >= due - 0.5 * DAY);
    return due <= Date.parse(now) && !observed ? [{ id: publication.id + '-' + checkpoint.id, publicationId: publication.id, checkpoint: checkpoint.id, dueAt: new Date(due).toISOString() }] : [];
  });
}

function marketMovement(report, day) {
  const observed = report.coverage?.days || [];
  const comparable = observed.filter(row => row.day !== day);
  if (report.coverage?.failed || report.coverage?.partial || (report.settings?.brands?.length || 0) < 2 || comparable.length !== 14 || !singleCompleteRoster(comparable)) return { status: 'insufficient' };
  const tally = (predicate) => (report.series || []).filter(predicate).reduce((total, row) => ({
    brand: total.brand + (row.brands[0] || 0),
    mentions: total.mentions + row.brands.reduce((sum, count) => sum + count, 0),
  }), { brand: 0, mentions: 0 });
  const before = tally(row => row.date < day);
  const after = tally(row => row.date > day);
  if (before.mentions < 10 || after.mentions < 10) return { status: 'insufficient' };
  return { status: 'measured', before, after, start: report.start, end: report.end,
    delta: 100 * (after.brand / after.mentions - before.brand / before.mentions),
    nearby: (report.publicationMarkers || []).filter(item => item.day >= report.start && item.day <= report.end).length,
  };
}

module.exports = { marketMovement, PUBLICATION_METRICS, PILOT_ACCOUNT, linkedinCheckpoint, linkedinMeasurement, publicationLink, publicationDate, attachmentFor, recordPublication, observationFor, withObservation, typicalResults, dueCheckpoints };

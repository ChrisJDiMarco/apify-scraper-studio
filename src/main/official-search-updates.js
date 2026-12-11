'use strict';

const { googleUpdateKey, matchingOfficialUpdate, officialIncidentUrl } = require('../shared/news-identity');

const FEED_URL = 'https://status.search.google.com/incidents.json';
const RANKING = 'rGHU1u87FJnkP6W2GwMi';
const MAX_RESPONSE_BYTES = 1024 * 1024;
const RETENTION_MS = 30 * 86400000;
const NEW_ALERT_MS = 48 * 3600000;
const LIMIT = 50;

const tidy = (value, max) => typeof value === 'string' ? value.replace(/<[^>]*>/g, '').replace(/\s+([.,;:!?])/g, '$1').replace(/\s+/g, ' ').trim().slice(0, max) : '';
const instant = (value) => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : '';

function incidentPhase(note, incident, observedAt) {
  if (/\b(?:preannounc\w*|pre-announc\w*)\b/i.test(note)) return 'announced';
  if (/\b(?:rollout (?:was|is|has been) complete|finished rolling out|completed the rollout)\b/i.test(note)
    || (incident.most_recent_update.status === 'AVAILABLE' && Date.parse(incident.end) <= observedAt)) return 'complete';
  if (/^(?:released|launched|started rolling out)\b|\b(?:rollout (?:has begun|started)|now rolling out)\b/i.test(note)) return 'started';
  return 'update';
}

function normalizeIncidents(body, now = new Date()) {
  if (!Array.isArray(body)) throw new Error('Google Search returned an invalid status feed.');
  const latest = new Map();
  for (const incident of body) {
    if (!incident || typeof incident !== 'object' || !incident.most_recent_update) continue;
    const { id, uri } = incident;
    const url = officialIncidentUrl(id);
    if (!url || uri !== `incidents/${id}` || !Array.isArray(incident.affected_products) || !incident.affected_products.some((product) => product?.id === RANKING)) continue;
    const title = tidy(incident.external_desc, 130);
    const issueKey = googleUpdateKey(title);
    const summary = tidy(incident.most_recent_update.text, 440);
    const announcedAt = instant(incident.most_recent_update.when);
    const eventAt = instant(incident.begin);
    if (!/^(?:[A-Za-z]+) 20\d{2} (?:link )?(?:core|spam) update$/i.test(title) || !issueKey || !summary || !announcedAt || !eventAt) continue;
    const observedAt = Date.parse(announcedAt);
    if (observedAt > now.getTime() + 60000 || observedAt < now.getTime() - RETENTION_MS) continue;
    const phase = incidentPhase(summary, incident, observedAt);
    const row = { id, title, issueKey, url, summary, phase, eventAt, updatedAt: announcedAt };
    const previous = latest.get(id);
    if (!previous || previous.updatedAt < row.updatedAt) latest.set(id, row);
  }
  return [...latest.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, LIMIT);
}

async function readOfficialSearchUpdates({ fetchImpl = globalThis.fetch, signal, now = new Date() } = {}) {
  const timeout = AbortSignal.timeout(8000);
  const response = await fetchImpl(FEED_URL, {
    headers: { accept: 'application/json' }, redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok || !/\bapplication\/json\b/i.test(response.headers.get('content-type') || '') || !response.body) {
    await response.body?.cancel();
    throw new Error('Google Search status feed is unavailable.');
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_RESPONSE_BYTES) throw new Error('Google Search status feed was too large.');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  return normalizeIncidents(JSON.parse(Buffer.concat(chunks).toString('utf8')), now);
}

function mergeOfficialSearchUpdates(previous, incoming, now) {
  const activityAt = now.toISOString();
  const rows = new Map((Array.isArray(previous) ? previous : []).filter((row) => officialIncidentUrl(row?.id)).map((row) => [row.id, row]));
  for (const item of incoming) {
    const existing = rows.get(item.id);
    if (!existing) {
      if (Date.parse(item.updatedAt) >= now.getTime() - NEW_ALERT_MS) rows.set(item.id, { ...item, firstSeenAt: activityAt, activityAt });
    } else if (item.updatedAt >= existing.updatedAt && (item.phase !== existing.phase || item.summary !== existing.summary || item.title !== existing.title)) {
      rows.set(item.id, { ...item, firstSeenAt: existing.firstSeenAt || existing.updatedAt, activityAt });
    }
  }
  return [...rows.values()].filter((row) => Date.parse(row.updatedAt) >= now.getTime() - RETENTION_MS)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, LIMIT);
}

const PHASE_LABELS = { announced: 'Announced', started: 'Rollout started', complete: 'Rollout complete', update: 'Rollout update' };

function freshOfficialTrend(update, now) {
  return Date.parse(update.updatedAt) >= now.getTime() - NEW_ALERT_MS;
}

function officialTrendMatch(theme, update) {
  if (theme.breakingNews?.officialUpdateId === update.id) return true;
  const headline = value => String(value || '').trim().toLowerCase().replace(/^google(?: search)?[ :–—-]+/, '');
  const followUp = ['development', 'resurfacing'].includes(theme.editorial?.kind);
  return (!followUp && headline(theme.name) === headline(update.title))
    || Boolean(theme.breakingNews && matchingOfficialUpdate(theme.breakingNews, [update]));
}

function officialTrendSource(update) {
  const description = `${PHASE_LABELS[update.phase] || PHASE_LABELS.update} · ${update.summary}`;
  return { description, platform: 'google', author: 'Google Search Status Dashboard', title: update.title,
    text: update.summary, url: officialIncidentUrl(update.id), publishedAt: update.updatedAt, dateKnown: true };
}

module.exports = { FEED_URL, normalizeIncidents, readOfficialSearchUpdates, mergeOfficialSearchUpdates, freshOfficialTrend, officialTrendMatch, officialTrendSource };

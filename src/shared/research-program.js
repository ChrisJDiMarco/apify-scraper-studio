const { createHash } = require('node:crypto');
const { validateResearchSchedule } = require('./research-schedule');
const intel = require('./research-intel');
const { normalizeSourceTarget, safeUrl } = require('./research-source-target.mjs');

// Pure research contracts. No provider calls, files, clocks, or workflow-global state.
// Defaults and formulas follow the n8n "Golden Thread" workflow node by node.
const MAX_EVIDENCE_ITEMS = 10000;
const PLATFORMS = ['x', 'linkedin', 'reddit'];
const PLATFORM_LABELS = { x: 'Twitter', linkedin: 'LinkedIn', reddit: 'Reddit' };
const PAIN_POINTS = ['Loss of Traffic/Visibility', 'Proving ROI/Attribution', 'Workflow/Resource Overload', 'Technical Complexity', 'Platform Frustration', 'None'];
const URGENCY_SIGNALS = ['Immediate Crisis', 'Strategic Planning', 'Passive Observation', 'None'];
const DEFAULT_THRESHOLDS = { discovery: { x: 40, linkedin: 25, reddit: 15 }, tagging: { x: 20, linkedin: 1, reddit: 1 } };
const RESEARCH_STAGES = ['discovery', 'synthesis', 'matching', 'tagging', 'reports'];
const EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max'];
// n8n ran Opus 4.8 for discovery/synthesis/matching and Fable 5 for tagging and reports; these
// are the current models in the same tiers. Prices are list USD per million tokens (input, output).
// `discovery` marks the models strong enough to read 200-post batches and cite evidence ids reliably;
// a small quick scan uses the cheapest of them.
// The Claude models come from the studio's model catalog (src/shared/ai-models.json), so Settings → Model routing, program
// forms and cost estimates all read one list. Haiku 5.5 is priced in tiers (prompts above 100K tokens cost more).
const AI_MODELS = require('./ai-models.json');
const AI_PROVIDERS = require('./ai-providers.json');
const RESEARCH_MODELS = AI_MODELS.text.filter((entry) => entry.family === 'claude').map((entry) => ({ id: entry.id, label: entry.label, input: entry.inputUsdPerMTok, output: entry.outputUsdPerMTok, discovery: entry.strongReader === true, ...(entry.tiers ? { tiers: entry.tiers } : {}) }));
const DEFAULT_RESEARCH_AI = Object.freeze({
  models: { discovery: 'claude-opus-5-5', synthesis: 'claude-opus-5-5', matching: 'claude-opus-5-5', tagging: 'claude-fable-5-1', reports: 'claude-fable-5-1' },
  effort: { discovery: 'medium', synthesis: 'high', matching: 'medium', tagging: 'low', reports: 'high' },
  concurrency: 3,
});
const DEFAULT_TAGGING_BATCH_SIZES = Object.freeze({ x: 50, linkedin: 40, reddit: 50 });
// Reddit departs from n8n (one run, 90s scroll): on a live run 90s reached only 3–4 days back in busy
// subreddits, so subreddits run in parallel groups of 6 with 300s of scrolling each.
const DEFAULT_COLLECTION_SETTINGS = Object.freeze({ xMaxItemsPerHandle: 50, xHandlesPerJob: 5, linkedinPostsPerProfile: 30, linkedinProfilesPerJob: 100, redditPostsPerSub: 300, redditScrollTimeoutSecs: 300, redditSubsPerJob: 6, laneConcurrency: 4 });
const DEFAULT_RESEARCH_PROGRAM = {
  targetPerPlatform: 3000, maxEvidenceItems: MAX_EVIDENCE_ITEMS, perAuthorCap: 10, lookbackDays: 7,
  discoveryBatchSize: 200, taggingBatchSize: 40, taggingBatchSizes: { ...DEFAULT_TAGGING_BATCH_SIZES }, maxThemes: 6,
  confidenceThreshold: 0.55, autoAcceptThreshold: 0.7, includeUndated: false, topicFiltersTargets: false, autoApproveThemes: false,
  budgets: { collectionUsd: 10, aiUsd: 25 }, thresholds: DEFAULT_THRESHOLDS, ai: DEFAULT_RESEARCH_AI, collection: { ...DEFAULT_COLLECTION_SETTINGS }, delivery: { publishToDrive: false },
};
const text = (v) => typeof v === 'string' ? v.trim() : '';
const digest = (v) => createHash('sha256').update(v).digest('hex').slice(0, 24);
const isObject = (v) => v && typeof v === 'object' && !Array.isArray(v);
function fail(field, message) { const error = new Error(message); error.field = field; throw error; }
function object(v, field) { if (!isObject(v)) fail(field, `${field} must be an object.`); return v; }
function string(v, field, max = 1000, required = false) {
  if (v != null && typeof v !== 'string') fail(field, `${field} must be text.`);
  const value = text(v);
  if ((required && !value) || value.length > max) fail(field, `${field} must contain ${required ? '1' : '0'}–${max} characters.`);
  return value;
}
function number(v, field, min, max, fallback, integer = false) {
  if (v === undefined) return fallback;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (integer && !Number.isInteger(v))) fail(field, `${field} must be ${integer ? 'a whole number ' : ''}between ${min} and ${max}.`);
  return v;
}
function bool(v, field, fallback = false) { if (v === undefined) return fallback; if (typeof v !== 'boolean') fail(field, `${field} must be true or false.`); return v; }
function array(v, field, max = MAX_EVIDENCE_ITEMS) { if (!Array.isArray(v) || v.length > max) fail(field, `${field} must be a list of at most ${max} entries.`); return v; }
function date(v, field) {
  const value = string(v, field, 10);
  if (value && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(`${value}T00:00:00Z`)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value)) fail(field, `Use a valid YYYY-MM-DD date for ${field}.`);
  return value;
}
// Time bounds are UTC. Quick scan start times use second precision.
function datetime(v, field, precise = false) {
  const value = string(v, field, 40);
  if (!value) return '';
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(Date.parse(value))) fail(field, `Use a valid ISO date and time for ${field}.`);
  const instant = Date.parse(value);
  return new Date(precise ? instant : Math.floor(instant / 1000) * 1000).toISOString();
}
function platform(v) { const p = text(v).toLowerCase(); return p === 'twitter' ? 'x' : p.startsWith('linkedin') ? 'linkedin' : p; }
function boundedOptions(v = {}, field) {
  object(v, field);
  if (Object.keys(v).length > 40) fail(field, 'Too many source options.');
  return Object.fromEntries(Object.entries(v).map(([key, value]) => {
    if (!/^[a-zA-Z][a-zA-Z0-9]{0,49}$/.test(key) || /token|secret|password|apiKey|authorization/i.test(key)) fail(field, 'Source options must not contain credentials or unsafe keys.');
    if (typeof value === 'boolean' || value === null) return [key, value];
    if (typeof value === 'number') return [key, number(value, field, 0, 1000000, 0)];
    return [key, string(value, field, 2000)];
  }));
}
function normalizeTarget(value, p, field) {
  const target = string(value, field, 2000, true);
  try { return normalizeSourceTarget(target, p); }
  catch (error) { return fail(field, error.message); }
}
// A stage model is a Claude ID unless the program routes the stage to another connection (ai.overrides[stage].route), whose
// own ID pattern then applies (ai-providers.json modelPatterns), e.g. an OpenRouter ID such as anthropic/claude-opus-5.5.
const TEXT_ROUTES = ['auto', 'claude', 'claude-api', 'codex', 'openai', 'openrouter'];
const ROUTE_FAMILY = Object.fromEntries([...AI_PROVIDERS.connections, ...AI_PROVIDERS.pseudo].map((entry) => [entry.id, entry.family]));
function modelId(v, field, fallback, route = '') {
  if (v === undefined || v === '') return fallback;
  const family = ROUTE_FAMILY[route] || 'claude';
  const value = string(v, field, family === 'claude' ? 80 : 160, family !== 'codex');
  if (!new RegExp(AI_PROVIDERS.modelPatterns[family]).test(value)) fail(field, family === 'claude' ? `${field} must be a Claude model ID such as claude-opus-5-5.` : `${field} isn’t a model ID this connection uses.`);
  return value;
}
// ai.overrides: the stages a program chooses for itself ({ route?, model?, effort? }); every other stage follows Settings →
// Model routing. A program saved before overrides existed has none; the router treats its stage models and efforts that
// differ from DEFAULT_RESEARCH_AI as its choices (src/main/ai-routing.js).
function validateOverrides(input) {
  if (input === undefined || input === null) return undefined;
  const overrides = object(input, 'ai.overrides');
  return Object.fromEntries(RESEARCH_STAGES.filter((stage) => overrides[stage] != null).map((stage) => {
    const entry = object(overrides[stage], `ai.overrides.${stage}`);
    const route = entry.route === undefined || entry.route === '' ? '' : string(entry.route, `ai.overrides.${stage}.route`, 20);
    if (route && !TEXT_ROUTES.includes(route)) fail(`ai.overrides.${stage}.route`, 'Choose a writing connection: Claude, Codex, OpenAI or OpenRouter.');
    const model = modelId(entry.model, `ai.overrides.${stage}.model`, '', route);
    const effort = entry.effort === undefined || entry.effort === '' ? '' : entry.effort;
    if (effort && !EFFORT_LEVELS.includes(effort)) fail(`ai.overrides.${stage}.effort`, `Choose an effort level: ${EFFORT_LEVELS.join(', ')}.`);
    if (!route && !model && !effort) return null;
    return [stage, { ...(route ? { route } : {}), ...(model ? { model } : {}), ...(effort ? { effort } : {}) }];
  }).filter(Boolean));
}
function validateResearchAi(input) {
  const ai = input === undefined ? {} : object(input, 'ai');
  const overrides = validateOverrides(ai.overrides);
  // With overrides, the legacy models/effort become a mirror of them (the defaults elsewhere), kept for older readers.
  // A stage routed to another connection keeps the default Claude model in the mirror.
  const mirrored = (field) => overrides ? Object.fromEntries(RESEARCH_STAGES.map((stage) => [stage, overrides[stage]?.[field] && (field === 'effort' || !overrides[stage].route || ROUTE_FAMILY[overrides[stage].route] === 'claude') ? overrides[stage][field] : undefined])) : null;
  const models = mirrored('model') || (ai.models === undefined ? {} : object(ai.models, 'ai.models'));
  const effort = mirrored('effort') || (ai.effort === undefined ? {} : object(ai.effort, 'ai.effort'));
  return {
    ...(overrides ? { overrides } : {}),
    models: Object.fromEntries(RESEARCH_STAGES.map((stage) => [stage, modelId(models[stage], `ai.models.${stage}`, DEFAULT_RESEARCH_AI.models[stage])])),
    effort: Object.fromEntries(RESEARCH_STAGES.map((stage) => {
      const value = effort[stage] === undefined || effort[stage] === '' ? DEFAULT_RESEARCH_AI.effort[stage] : effort[stage];
      if (!EFFORT_LEVELS.includes(value)) fail(`ai.effort.${stage}`, `Choose an effort level: ${EFFORT_LEVELS.join(', ')}.`);
      return [stage, value];
    })),
    concurrency: number(ai.concurrency, 'ai.concurrency', 1, 6, DEFAULT_RESEARCH_AI.concurrency, true),
  };
}
function validateCollectionSettings(input) {
  const value = input === undefined ? {} : object(input, 'collection');
  const pick = (key, min, max) => number(value[key], `collection.${key}`, min, max, DEFAULT_COLLECTION_SETTINGS[key], true);
  return { xMaxItemsPerHandle: pick('xMaxItemsPerHandle', 10, 1000), xHandlesPerJob: pick('xHandlesPerJob', 1, 500), linkedinPostsPerProfile: pick('linkedinPostsPerProfile', 1, 100), linkedinProfilesPerJob: pick('linkedinProfilesPerJob', 1, 1000), redditPostsPerSub: pick('redditPostsPerSub', 10, 1000), redditScrollTimeoutSecs: pick('redditScrollTimeoutSecs', 10, 600), redditSubsPerJob: pick('redditSubsPerJob', 1, 50), laneConcurrency: pick('laneConcurrency', 1, 10) };
}
function validateResearchProgram(input = {}) {
  object(input, 'program');
  const name = string(input.name, 'name', 160, true);
  const query = string(input.query, 'query', 500);
  const sourceGroups = array(input.sourceGroups || [], 'sourceGroups', 20).map((group, index) => {
    object(group, `sourceGroups.${index}`);
    const sourceId = string(group.sourceId || group.platform, 'sourceId', 50, true);
    const p = platform(group.platform || sourceId);
    if (!PLATFORMS.includes(p) || platform(sourceId) !== p || !['x', 'twitter', 'reddit', 'linkedin', 'linkedin-profile', 'linkedin-search'].includes(sourceId)) fail('sourceGroups', 'Choose Reddit, X, or LinkedIn sources.');
    const values = typeof group.targets === 'string' ? group.targets.split(/[,\r\n]+/).filter((v) => v.trim()) : (group.targets || []);
    const targets = [...new Set(array(values, 'targets', 1000).map((v) => sourceId === 'linkedin-search' ? string(v, 'targets', 500, true) : normalizeTarget(v, p, 'targets')))];
    const enabled = bool(group.enabled, 'enabled', true);
    if (enabled && !targets.length && !(query && sourceId === 'linkedin-search')) fail('targets', 'Add targets to each enabled source group.');
    return { id: string(group.id, 'sourceGroup.id', 160) || `source-${digest(`${sourceId}:${index}:${targets.join(',')}`)}`, name: string(group.name, 'sourceGroup.name', 160) || `${p} sources`, sourceId: sourceId === 'linkedin' ? 'linkedin-profile' : sourceId === 'twitter' ? 'x' : sourceId, platform: p, targets, enabled, options: boundedOptions(group.options, 'sourceGroup.options') };
  });
  if (new Set(sourceGroups.map((g) => g.id)).size !== sourceGroups.length) fail('sourceGroups', 'Source group IDs must be unique.');
  if (sourceGroups.reduce((sum, group) => sum + group.targets.length, 0) > 2000) fail('targets', 'Use no more than 2,000 targets in a research program.');
  const window = object(input.window || {}, 'window');
  // An hour-level start (window.startAt) is optional; when set, startDate is its UTC day so day-based readers still work.
  const endAt = datetime(window.endAt, 'window.endAt', true);
  const startAt = datetime(window.startAt, 'window.startAt', Boolean(endAt)); const savedStartDate = date(window.startDate, 'window.startDate');
  if (startAt && savedStartDate && savedStartDate !== startAt.slice(0, 10)) fail('window.startDate', 'The start date must be the day of the start time.');
  const startDate = startAt ? startAt.slice(0, 10) : savedStartDate;
  const savedEndDate = date(window.endDate, 'window.endDate');
  const endDate = endAt ? new Date(Date.parse(endAt) - 1).toISOString().slice(0, 10) : savedEndDate;
  if (savedEndDate && endAt && savedEndDate !== endDate) fail('window.endDate', 'The end date must be the last UTC day included in the window.');
  if (startDate && endDate && startDate > endDate) fail('window.endDate', 'The end date must be on or after the start date.');
  if (startAt && endAt && startAt >= endAt) fail('window.endAt', 'The end time must be after the start time.');
  // Absent on programs saved before hour-level windows, so their validated shape (and collection plans) stay identical.
  const lookbackHours = input.lookbackHours == null ? undefined : number(input.lookbackHours, 'lookbackHours', 1, 720, undefined, true);
  const schedule = validateResearchSchedule(input.schedule);
  if (schedule.enabled && !sourceGroups.some(group => group.enabled)) fail('sourceGroups', 'Enable at least one source group before scheduling research.');
  const budgets = object(input.budgets || {}, 'budgets');
  if (input.thresholds !== undefined) object(input.thresholds, 'thresholds');
  const thresholds = {};
  for (const stage of ['discovery', 'tagging']) {
    const values = object(input.thresholds?.[stage] || {}, `thresholds.${stage}`);
    thresholds[stage] = Object.fromEntries(PLATFORMS.map((p) => [p, number(values[p], `thresholds.${stage}.${p}`, 0, 1000, DEFAULT_THRESHOLDS[stage][p])]));
  }
  const confidenceThreshold = number(input.confidenceThreshold, 'confidenceThreshold', 0.55, 1, 0.55);
  const autoAcceptThreshold = number(input.autoAcceptThreshold, 'autoAcceptThreshold', confidenceThreshold, 1, Math.max(0.7, confidenceThreshold));
  const legacyTaggingSize = number(input.taggingBatchSize, 'taggingBatchSize', 10, 200, DEFAULT_RESEARCH_PROGRAM.taggingBatchSize, true);
  const sizes = input.taggingBatchSizes === undefined ? {} : object(input.taggingBatchSizes, 'taggingBatchSizes');
  const delivery = input.delivery === undefined ? {} : object(input.delivery, 'delivery');
  const officialSearchUpdates = bool(input.officialSearchUpdates, 'officialSearchUpdates');
  const notes = programNotes(input.notes);
  const brand = programBrand(input.brand);
  return {
    id: string(input.id, 'id', 160) || `program-${digest(name + JSON.stringify(sourceGroups))}`, name, query, sourceGroups, window: { startDate, endDate, ...(startAt ? { startAt } : {}), ...(endAt ? { endAt } : {}) }, schedule,
    targetPerPlatform: number(input.targetPerPlatform, 'targetPerPlatform', 1, MAX_EVIDENCE_ITEMS, 3000, true),
    maxEvidenceItems: number(input.maxEvidenceItems, 'maxEvidenceItems', 1, MAX_EVIDENCE_ITEMS, MAX_EVIDENCE_ITEMS, true),
    perAuthorCap: number(input.perAuthorCap, 'perAuthorCap', 1, 1000, 10, true),
    lookbackDays: number(input.lookbackDays, 'lookbackDays', 1, 365, DEFAULT_RESEARCH_PROGRAM.lookbackDays, true), ...(lookbackHours ? { lookbackHours } : {}),
    discoveryBatchSize: number(input.discoveryBatchSize, 'discoveryBatchSize', 40, 200, 200, true),
    taggingBatchSize: legacyTaggingSize,
    taggingBatchSizes: Object.fromEntries(PLATFORMS.map((p) => [p, number(sizes[p], `taggingBatchSizes.${p}`, 10, 200, DEFAULT_TAGGING_BATCH_SIZES[p], true)])),
    maxThemes: number(input.maxThemes, 'maxThemes', 1, 6, 6, true),
    confidenceThreshold, autoAcceptThreshold, includeUndated: bool(input.includeUndated, 'includeUndated'),
    topicFiltersTargets: bool(input.topicFiltersTargets, 'topicFiltersTargets', false),
    autoApproveThemes: bool(input.autoApproveThemes, 'autoApproveThemes', false),
    budgets: { collectionUsd: number(budgets.collectionUsd, 'budgets.collectionUsd', 0.01, 1000, DEFAULT_RESEARCH_PROGRAM.budgets.collectionUsd), aiUsd: number(budgets.aiUsd, 'budgets.aiUsd', 0.01, 1000, DEFAULT_RESEARCH_PROGRAM.budgets.aiUsd) }, thresholds,
    ai: validateResearchAi(input.ai), collection: validateCollectionSettings(input.collection),
    delivery: { publishToDrive: bool(delivery.publishToDrive, 'delivery.publishToDrive', false) },
    ...(officialSearchUpdates ? { officialSearchUpdates } : {}),
    // Absent unless the program has notes, so programs without them keep their exact validated shape.
    ...(notes ? { notes } : {}),
    // Absent unless the program has its own brand (a program for another brand than the workspace's).
    ...(brand ? { brand } : {}),
  };
}

// A program's own brand (guided setup, D3): a program for another brand than the workspace's (an Adobe Firefly program in
// the Semrush workspace) carries its own name, audience, positioning, voice and claims to avoid. Its trends reports,
// toolkits and channel assets are written for that brand, with no product registry, reference documents or taxonomy from
// the workspace. null (left out) means the program uses the workspace's brand knowledge, as every program did before.
const BRAND_LIMITS = { name: 160, audience: 4000, positioning: 6000, voice: 4000, forbiddenClaims: 6000, editorialRules: 6000 };
function programBrand(input) {
  if (input === undefined || input === null) return null;
  object(input, 'brand');
  if (input.mode !== 'own') return null;
  const out = { mode: 'own' };
  for (const [key, max] of Object.entries(BRAND_LIMITS)) {
    const value = input[key] == null ? '' : input[key];
    if (typeof value !== 'string') fail(`brand.${key}`, 'Brand fields must be text.');
    const text = value.replace(/\r\n?/g, '\n').trim();
    if (text.length > max) fail(`brand.${key}`, `Keep the brand’s ${key} under ${max.toLocaleString('en-US')} characters.`);
    if (text) out[key] = text;
  }
  if (!out.name) fail('brand.name', 'Name the brand this program researches for.');
  return out;
}

// Notes for the AI (workflows and playbooks, SPEC-3): admin-written guidance added to the research prompts (research) and
// the trends report and editorial toolkit prompts (reports) after their instructions. Up to 600 characters each; text that
// looks like a key or token is refused. null when both are empty.
const NOTES_MAX = 600;
const NOTE_SECRET = /(?:sk-[a-z0-9_-]{12,}|apify_api_[a-z0-9]{8,}|xox[abpr]-[a-z0-9-]{8,}|gh[pousr]_[a-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|\bey[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}\.)/i;
function programNotes(input) {
  if (input === undefined || input === null) return null;
  object(input, 'notes');
  const out = {};
  for (const key of ['research', 'reports']) {
    const value = input[key] === undefined || input[key] === null ? '' : input[key];
    if (typeof value !== 'string') fail(`notes.${key}`, 'Notes for the AI must be text.');
    const text = value.replace(/\r\n?/g, '\n').trim();
    if (text.length > NOTES_MAX) fail(`notes.${key}`, `Keep notes for the AI under ${NOTES_MAX} characters.`);
    if (NOTE_SECRET.test(text)) fail(`notes.${key}`, 'These notes look like they contain a password, key or token. Remove it and save again.');
    out[key] = text;
  }
  return out.research || out.reports ? out : null;
}

// n8n Config: a run without a start date searches the last `lookbackDays` (default 7) up to now.
// Hour-level programs (quick scans) carry window.startAt or lookbackHours: the window then also returns startAt, the
// exact start, with startDate its UTC day. Programs without those fields resolve exactly as before (no startAt key).
function resolveResearchWindow(program, at = new Date()) {
  const now = new Date(at); if (!Number.isFinite(now.getTime())) fail('at', 'A valid run time is required.');
  if (program.window?.startAt || program.window?.startDate || program.window?.endAt) return { ...program.window, startDate: program.window.startAt?.slice(0, 10) || program.window.startDate || '', endDate: program.window.endDate || '', resolvedFrom: 'program' };
  if (program.lookbackHours) {
    const startAt = new Date(Math.floor((now.getTime() - program.lookbackHours * 3600000) / 1000) * 1000).toISOString();
    return { startDate: startAt.slice(0, 10), endDate: '', startAt, resolvedFrom: 'lookback', lookbackHours: program.lookbackHours };
  }
  const start = new Date(now.getTime() - (program.lookbackDays || 7) * 86400000);
  return { startDate: start.toISOString().slice(0, 10), endDate: '', resolvedFrom: 'lookback', lookbackDays: program.lookbackDays || 7 };
}

function at(o, path) { return path.split('.').reduce((v, k) => isObject(v) && !['__proto__', 'constructor', 'prototype'].includes(k) ? v[k] : undefined, o); }
const METRIC_ALIASES = {
  likes: ['likes', 'likeCount', 'numLikes', 'favoriteCount', 'favorite_count', 'Total Reactions', 'engagement.likes'],
  comments: ['commentCount', 'replyCount', 'numComments', 'numberOfComments', 'num_comments', 'Comments', 'Number of Comments', 'engagement.comments', 'comments'],
  shares: ['shares', 'shareCount', 'numShares', 'retweetCount', 'repostCount', 'retweets', 'engagement.shares'],
  views: ['views', 'viewCount', 'impressions', 'engagement.views'],
  quotes: ['quotes', 'quoteCount', 'quote_count'], bookmarks: ['bookmarks', 'bookmarkCount', 'bookmark_count'],
  upvotes: ['upvotes', 'upVotes', 'Upvotes', 'score', 'ups'], upvoteRatio: ['upvoteRatio', 'upVoteRatio', 'upvote_ratio', 'Upvote Ratio'],
};
function researchMetrics(item = {}) {
  // Normalization historically fills absent metrics with 0. When raw data exists, it is
  // the authority for knownness; a missing provider value must not become an observed zero.
  const hasRaw = isObject(item.raw);
  const sources = hasRaw ? [item.raw, item.raw.metrics || {}, item.raw.engagement || {}] : [item.metrics || {}, item];
  const metrics = {}; const metricStatus = {};
  for (const [key, aliases] of Object.entries(METRIC_ALIASES)) {
    let found; let invalid = false;
    for (const source of sources) {
      for (const alias of [key, ...aliases]) {
        const raw = at(source, alias);
        if (raw === undefined || raw === null || raw === '') continue;
        if ((typeof raw !== 'number' && typeof raw !== 'string') || (typeof raw === 'string' && !/^[-+]?\d+(?:\.\d+)?$/.test(raw.trim()))) { invalid = true; continue; }
        const value = Number(raw);
        if (!Number.isFinite(value) || (key === 'upvoteRatio' ? value < 0 || value > 1 : key !== 'upvotes' && value < 0)) { invalid = true; continue; }
        found = value; break;
      }
      if (found !== undefined) break;
    }
    metrics[key] = found ?? null; metricStatus[key] = found !== undefined ? 'known' : invalid ? 'invalid' : 'missing';
  }
  return { metrics, metricStatus };
}
// prevalence_score — the n8n sheet formulas: ROUND(Σ weight·LOG10(metric+1), 2).
function engagementScore(p, metrics = {}) {
  p = platform(p);
  const weights = p === 'x' ? { likes: 10, shares: 15, comments: 20, quotes: 25, bookmarks: 15, views: 2 } : p === 'linkedin' ? { likes: 10, comments: 25 } : p === 'reddit' ? { upvotes: 15, comments: 25 } : {};
  const keys = [...Object.keys(weights), ...(p === 'reddit' ? ['upvoteRatio'] : [])];
  const known = keys.filter((key) => typeof metrics[key] === 'number' && Number.isFinite(metrics[key]));
  let value = Object.entries(weights).reduce((sum, [key, weight]) => sum + weight * Math.log10(Math.max(0, Number(metrics[key]) || 0) + 1), 0);
  if (p === 'reddit' && metrics.upvoteRatio >= 0.6) value += metrics.upvoteRatio * 5;
  return { value: known.length ? Math.round(value * 100) / 100 : null, knownMetrics: known, missingMetrics: keys.filter((key) => !known.includes(key)), complete: known.length === keys.length && keys.length > 0, basis: 'engagement-ranking-v1' };
}
// n8n "Prepare <Platform> Batch" engagement_score: the order posts are shown to the discovery model.
function batchEngagementScore(item) {
  const m = item.metrics || {}; const n = (key) => Number(m[key]) || 0;
  if (item.platform === 'x') return n('likes') + n('shares') * 2 + n('comments') * 1.5 + n('quotes') * 2 + n('bookmarks') * 1.5;
  if (item.platform === 'linkedin') return n('likes') + n('shares') * 3 + n('comments') * 2;
  return n('upvotes') + n('comments') * 2;
}
function evidenceIdentity(item, p, url, body) {
  const kind = text(item.type).toLowerCase() || 'post';
  const external = text(item.externalId) || text(item.raw?.commentId) || text(item.raw?.id);
  if (external) return `${p}:${kind}:${external}`;
  if (url && !['comment', 'reply', 'reaction'].includes(kind)) return `${p}:${kind}:${url}`;
  return `${p}:${kind}:${url}:${text(item.author).toLowerCase()}:${body}`;
}
// The handle n8n caps and fingerprints on: X userName, LinkedIn publicIdentifier, Reddit username.
function authorHandle(row, p) {
  const raw = row.raw || {};
  const handle = p === 'x' ? text(raw.author?.userName) : p === 'linkedin' ? text(raw.author?.publicIdentifier) || text(raw.authorPublicIdentifier) : text(raw.username);
  return handle || text(row.author);
}
function prepareResearchEvidence({ runId, program, items = [], rawItems, sourceWindows } = {}) {
  runId = string(runId, 'runId', 160, true); program = validateResearchProgram(program);
  array(items, 'items', 100000);
  if (rawItems !== undefined && (!Array.isArray(rawItems) || rawItems.length !== items.length)) fail('rawItems', 'Raw rows must align one-to-one with normalized rows.');
  const dropped = { unsupportedPlatform: 0, emptyText: 0, nonSpeech: 0, duplicate: 0, outsideWindow: 0, undated: 0, authorCap: 0, platformCap: 0, totalCap: 0 };
  const seen = new Set(); const fingerprints = new Set(); const candidates = [];
  // An hour-level window keeps posts from its exact start; a day window from midnight UTC of its start date.
  const start = program.window.startAt ? Date.parse(program.window.startAt) : program.window.startDate ? Date.parse(`${program.window.startDate}T00:00:00Z`) : -Infinity;
  const end = program.window.endAt ? Date.parse(program.window.endAt) : program.window.endDate ? Date.parse(`${program.window.endDate}T00:00:00Z`) + 86400000 : Infinity;
  const exactBounds = new Map((sourceWindows || []).flatMap(({ jobId, window }) => {
    const sourceStart = Date.parse(window?.startAt); const sourceEnd = Date.parse(window?.endAt);
    return jobId && Number.isFinite(sourceStart) && Number.isFinite(sourceEnd) ? [[jobId, [sourceStart, sourceEnd]]] : [];
  }));
  for (let index = 0; index < items.length; index++) {
    const original = object(items[index], `items.${index}`); const row = rawItems ? { ...original, raw: rawItems[index] } : original;
    const p = platform(row.platform); if (!PLATFORMS.includes(p)) { dropped.unsupportedPlatform++; continue; }
    if (text(row.type).toLowerCase() === 'reaction') { dropped.nonSpeech++; continue; }
    const raw = row.raw || {};
    const title = text(raw.title || raw['Post Title']); const body = text(row.text || raw.post_text || raw.content || raw.body);
    const content = p === 'reddit' && title && !body.startsWith(title) ? `${title}${body ? `\n${body}` : ''}` : body;
    if (!content) { dropped.emptyText++; continue; }
    if (content.length > 60000) fail('items.text', 'An evidence item exceeds 60,000 characters; split it before analysis.');
    const publishedAt = text(row.publishedAt || raw.createdAt || raw.postedAt?.date || raw.Date || raw['Date Created']);
    const timestamp = publishedAt ? Date.parse(publishedAt) : NaN;
    if (!Number.isFinite(timestamp) && !program.includeUndated && (start !== -Infinity || end !== Infinity)) { dropped.undated++; continue; }
    const sourceBounds = exactBounds.get(row.collectionJobId);
    if (Number.isFinite(timestamp) && (timestamp < (sourceBounds?.[0] ?? start) || timestamp >= (sourceBounds?.[1] ?? end))) { dropped.outsideWindow++; continue; }
    const url = safeUrl(row.url || raw.post_url || raw.linkedinUrl || raw.url);
    const identity = evidenceIdentity(row, p, url, content);
    const author = authorHandle(row, p);
    // n8n Dedupe + Cap: URL first, then the first 100 characters (whitespace removed) + author,
    // which also catches reposts that only differ in their ending.
    const fp = `${p}:${content.slice(0, 100).toLowerCase().replace(/\s+/g, '')}|${author.toLowerCase()}`;
    if (seen.has(identity) || (url && seen.has(`url:${url}`) && !['comment', 'reply'].includes(text(row.type).toLowerCase())) || fingerprints.has(fp)) { dropped.duplicate++; continue; }
    seen.add(identity); if (url && !['comment', 'reply'].includes(text(row.type).toLowerCase())) seen.add(`url:${url}`); fingerprints.add(fp);
    const values = researchMetrics(row); const score = engagementScore(p, values.metrics);
    const authorName = p === 'linkedin' ? text(raw.author?.name) : p === 'x' ? text(raw.author?.name) : '';
    const authorProfileUrl = p === 'linkedin' ? safeUrl(raw.author?.linkedinUrl || raw.author?.profileUrl || raw.author?.url) : '';
    candidates.push({ ...(raw.isRepost === true || raw.isRetweet === true ? { isRepost: true } : {}), ...(authorProfileUrl ? { authorProfileUrl } : {}), id: `evidence-${digest(`${runId}:${identity}`)}`, runId, sourceItemId: text(row.id), sourceRunId: text(row.runId), sourceGroupId: text(row.sourceGroupId), ...(sourceBounds ? { collectionJobId: row.collectionJobId } : {}), platform: p, type: text(row.type) || 'post', externalId: text(row.externalId), author, authorName: authorName && authorName !== author ? authorName : '', text: content, title: p === 'reddit' ? title : '', community: p === 'reddit' ? text(raw.communityName || raw.parsedCommunityName || raw.subreddit).replace(/^r\//i, '') : '', url, publishedAt: Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : '', dateKnown: Number.isFinite(timestamp), parentId: text(row.parentId), threadId: text(row.threadId), ...values, engagement: score, eligible: { discovery: score.value !== null && score.value > program.thresholds.discovery[p], tagging: score.value !== null && score.value > program.thresholds.tagging[p] } });
  }
  candidates.sort((a, b) => (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0) || a.id.localeCompare(b.id));
  const authors = new Map(); const platformCounts = {}; const kept = [];
  for (const item of candidates) {
    // Unknown authors are independent records, not a fabricated single person.
    const authorKey = `${item.platform}:${item.author ? item.author.toLowerCase() : item.id}`;
    if ((authors.get(authorKey) || 0) >= program.perAuthorCap) { dropped.authorCap++; continue; }
    if ((platformCounts[item.platform] || 0) >= program.targetPerPlatform) { dropped.platformCap++; continue; }
    if (kept.length >= program.maxEvidenceItems) { dropped.totalCap++; continue; }
    kept.push(item); authors.set(authorKey, (authors.get(authorKey) || 0) + 1); platformCounts[item.platform] = (platformCounts[item.platform] || 0) + 1;
  }
  return { runId, programId: program.id, items: kept, receipt: { runId, inputCount: items.length, retainedCount: kept.length, dropped, platformCounts, discoveryEligibleCount: kept.filter((i) => i.eligible.discovery).length, taggingEligibleCount: kept.filter((i) => i.eligible.tagging).length, unknownMetricCount: kept.filter((i) => !i.engagement.complete).length, undatedRetainedCount: kept.filter((i) => !i.dateKnown).length, window: { ...program.window }, scope: 'Collected sample; not a population prevalence estimate.' } };
}

// What each AI stage actually sees. Discovery mirrors n8n "Prepare <Platform> Batch"; tagging
// sends only the record ID and text, like the n8n "Chunk <Platform> Batches" nodes.
function discoveryPost(item, ref = item.id) {
  const m = item.metrics || {}; const n = (key) => Number(m[key]) || 0;
  const engagement = item.platform === 'x' ? { likes: n('likes'), retweets: n('shares'), replies: n('comments'), quotes: n('quotes'), views: n('views'), bookmarks: n('bookmarks') }
    : item.platform === 'linkedin' ? { reactions: n('likes'), comments: n('comments'), shares: n('shares') }
      : { upvotes: n('upvotes'), comments: n('comments'), upvote_ratio: Number(m.upvoteRatio) || 0 };
  return { id: ref, text: item.text, author: item.author, date: item.publishedAt, url: item.url, source: PLATFORM_LABELS[item.platform] || item.platform, ...(item.community ? { subreddit: item.community } : {}), engagement: { ...engagement, engagement_score: Math.round(batchEngagementScore(item) * 100) / 100, prevalence_score: item.engagement?.value ?? null } };
}
function taggingPost(item, ref = item.id) { return { record_id: ref, post_text: item.text }; }
// Models mis-copy long hex IDs (a live run altered 7 of 78 cited evidence IDs), so prompts show
// short references (p1…pN for a batch's posts, T1…Tn for themes) and validators map them back.
// Full IDs still resolve, so saved outputs from earlier runs validate unchanged.
const postRef = (index) => `p${index + 1}`;
const themeRef = (index) => `T${index + 1}`;
const candidateRef = (index) => `c${index + 1}`;
function refLookup(ids, ref) {
  const map = new Map();
  ids.forEach((id, index) => { map.set(id, id); map.set(ref(index).toLowerCase(), id); });
  return (value) => { const key = typeof value === 'string' ? value.trim() : ''; return map.get(key) ?? map.get(key.toLowerCase()) ?? null; };
}

function buildBatches({ runId, items, batchSize, batchSizes, stage, maxCharacters = 160000, byPlatform = true, format = (item) => item }) {
  runId = string(runId, 'runId', 160, true); array(items, 'items');
  number(batchSize, 'batchSize', 10, 200, 40, true); number(maxCharacters, 'maxCharacters', 60000, 1000000, 160000, true);
  if (items.some((item) => item.runId !== runId)) fail('runId', 'All batch evidence must belong to the requested run.');
  if (new Set(items.map((i) => i.id)).size !== items.length) fail('items', 'Evidence IDs must be unique.');
  const eligible = items.filter((item) => item.eligible?.[stage] !== false);
  const groups = byPlatform ? PLATFORMS.map((p) => ({ platform: p, items: eligible.filter((item) => item.platform === p) })).filter((group) => group.items.length) : [{ platform: 'mixed', items: eligible }];
  const chunks = [];
  for (const group of groups) {
    const size = Math.min(200, Math.max(10, batchSizes?.[group.platform] || batchSize));
    let current = []; let characters = 0;
    for (const item of group.items) {
      const length = JSON.stringify(format(item)).length;
      if (length > maxCharacters) fail('items', 'One item exceeds the batch context limit.');
      if (current.length && (current.length >= size || characters + length > maxCharacters)) { chunks.push({ platform: group.platform, items: current }); current = []; characters = 0; }
      current.push(item); characters += length;
    }
    if (current.length) chunks.push({ platform: group.platform, items: current });
  }
  const perPlatform = {};
  const batches = chunks.map((chunk, index) => {
    perPlatform[chunk.platform] = (perPlatform[chunk.platform] || 0) + 1;
    return { id: `batch-${digest(`${runId}:${stage}:${index}:${chunk.items.map((i) => i.id).join(',')}`)}`, runId, stage, index: index + 1, totalBatches: chunks.length, platform: chunk.platform, platformBatchNumber: perPlatform[chunk.platform], items: chunk.items, evidenceIds: chunk.items.map((i) => i.id) };
  });
  return { batches, receipt: { runId, stage, inputCount: items.length, eligibleCount: eligible.length, plannedCount: batches.reduce((sum, b) => sum + b.items.length, 0), batchCount: batches.length, excludedCount: items.length - eligible.length, perPlatform } };
}
function buildDiscoveryBatches(options = {}) { return buildBatches({ maxCharacters: 600000, format: discoveryPost, ...options, stage: 'discovery', batchSize: options.batchSize ?? 200 }); }
function buildAssignmentBatches(options = {}) { return buildBatches({ maxCharacters: 400000, format: taggingPost, ...options, stage: 'tagging', batchSize: options.batchSize ?? 40 }); }
const stringSchema = { type: 'string' };
const stringListSchema = { type: 'array', items: stringSchema };
function schema(properties) { return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false }; }
const DISCOVERY_SCHEMA = schema({ candidates: { type: 'array', maxItems: 10, items: schema({ name: stringSchema, summary: stringSchema, painPoint: { type: 'string', enum: PAIN_POINTS }, semanticIntentSignals: stringListSchema, actionability: stringSchema, evidenceIds: stringListSchema }) } });
const THEMES_SCHEMA = schema({ themes: { type: 'array', maxItems: 6, items: schema({ name: stringSchema, description: stringSchema, candidateIds: stringListSchema, novelty: { type: 'string', enum: ['NEW TOPIC', 'NEW ANGLE', 'EVERGREEN'] }, matchingKeywords: stringListSchema, matchingCriteria: stringSchema, negativeCriteria: stringSchema, taxonomyCategory: stringSchema, contentGap: { type: 'string', enum: intel.TAXONOMY_ZONES }, gapRationale: stringSchema, recentTrend: { type: 'string', enum: intel.RECENT_TRENDS }, crossPlatform: { type: 'boolean' }, totalEvidence: { type: 'integer' } }) } });
const NEWS_THEMES_SCHEMA = schema({ themes: { ...THEMES_SCHEMA.properties.themes, items: schema({
  ...THEMES_SCHEMA.properties.themes.items.properties,
  breakingNews: { anyOf: [{ type: 'null' }, schema({ headline: stringSchema, development: stringSchema, eventAt: stringSchema, evidenceIds: { ...stringListSchema, maxItems: 5 } })] },
}) } });
const MATCHING_SCHEMA = schema({ matches: { type: 'array', maxItems: 6, items: schema({ themeId: stringSchema, matchedExistingId: { type: ['string', 'null'] }, finalName: stringSchema, nameSource: { type: 'string', enum: ['new', 'existing', 'rewritten'] }, reason: stringSchema }) } });
// The reason comes first so it is written before the confidence, as the n8n tagging rules require.
const RECURRING_MATCHING_SCHEMA = schema({ matches: { type: 'array', maxItems: 6, items: schema({
  ...MATCHING_SCHEMA.properties.matches.items.properties,
  editorial: schema({ kind: { type: 'string', enum: ['new', 'watch', 'resurfacing', 'development', 'review'] },
    relatedThemeIds: { ...stringListSchema, maxItems: 3 }, evidenceIds: { ...stringListSchema, maxItems: 12 }, reason: stringSchema, newInformation: stringSchema }),
}) } });
const ASSIGNMENTS_SCHEMA = schema({ assignments: { type: 'array', items: schema({ itemId: stringSchema, reason: stringSchema, themeId: { type: ['string', 'null'] }, confidence: { type: 'number', minimum: 0, maximum: 1 }, painPoint: { type: 'string', enum: PAIN_POINTS }, urgency: { type: 'string', enum: URGENCY_SIGNALS }, entities: schema({ tools: stringListSchema, people: stringListSchema, companies: stringListSchema }) }) } });
// Lenient readers for enrichment fields: wrong types are skipped, long text is cut, lists are capped.
const lenientText = (v, max) => text(v).slice(0, max);
function lenientList(v, maxItems, maxLength) { return [...new Set((Array.isArray(v) ? v : []).filter((x) => typeof x === 'string').map((x) => text(x).slice(0, maxLength)).filter(Boolean))].slice(0, maxItems); }
const oneOf = (v, values, fallback) => (values.includes(v) ? v : fallback);
// Every per-item problem names the element it came from (candidates[2].summary), so a repair prompt can point at it.
function noneUsable(kind, dropped, hint) { const first = dropped[0] || { field: kind, message: `No usable ${kind}.` }; fail(first.field, `No usable ${kind}: ${first.message}${dropped.length > 1 ? ` (and ${dropped.length - 1} more)` : ''} ${hint}`); }
function validateCandidates(output, { runId, batch, items = batch?.items || [] } = {}) {
  object(output, 'discovery'); runId = string(runId, 'runId', 160, true);
  if (!batch || batch.runId !== runId || items.some((i) => i.runId !== runId)) fail('runId', 'Candidate evidence must be scoped to this run and batch.');
  if (!Array.isArray(output.candidates)) fail('candidates', 'candidates must be a list.');
  const allowed = new Set(batch.evidenceIds || batch.items.map((i) => i.id)); const itemMap = new Map(items.map((i) => [i.id, i]));
  const resolve = refLookup([...allowed], postRef);
  // The schema allows 10 candidates; any beyond that are not read.
  const returned = output.candidates.slice(0, 10); const byName = new Map(); const dropped = []; let droppedRefs = 0; let mergedNames = 0;
  // The cited posts decide whether a candidate is kept: a reference that is not in this batch is dropped, and a candidate
  // left with no real evidence (or no name or summary) is dropped too. Nothing is attributed to a post it did not cite.
  // Everything else is enrichment and is trimmed or defaulted; one malformed candidate never fails the batch.
  returned.forEach((candidate, index) => {
    const at = `candidates[${index}]`;
    try {
      object(candidate, at);
      const name = lenientText(candidate.name, 160); if (!name) fail(`${at}.name`, `${at}.name is empty.`);
      const cited = (Array.isArray(candidate.evidenceIds) ? candidate.evidenceIds : []).filter((x) => typeof x === 'string').map(text);
      const evidenceIds = [...new Set(cited.map(resolve).filter(Boolean))];
      droppedRefs += cited.filter((value) => !resolve(value)).length;
      if (!evidenceIds.length) fail(`${at}.evidenceIds`, `${at} ("${name.slice(0, 60)}") cited only ids that are not in this batch.`);
      const summary = lenientText(candidate.summary, 4000); if (!summary) fail(`${at}.summary`, `${at}.summary is empty.`);
      const previous = byName.get(name.toLowerCase());
      // A repeated name is the same candidate: its evidence and signals join the first one.
      if (previous) { previous.evidenceIds = [...new Set([...previous.evidenceIds, ...evidenceIds])]; previous.semanticIntentSignals = [...new Set([...previous.semanticIntentSignals, ...lenientList(candidate.semanticIntentSignals, 15, 300)])].slice(0, 15); mergedNames++; return; }
      byName.set(name.toLowerCase(), { id: `candidate-${digest(`${runId}:${batch.id}:${name.toLowerCase()}`)}`, runId, batchId: batch.id, name, summary, painPoint: oneOf(candidate.painPoint, PAIN_POINTS, 'None'), semanticIntentSignals: lenientList(candidate.semanticIntentSignals, 15, 300), actionability: lenientText(candidate.actionability, 2000), evidenceIds });
    } catch (error) { if (error.field === undefined) throw error; dropped.push({ field: error.field, message: error.message }); }
  });
  const candidates = [...byName.values()].map((c) => ({ ...c, evidenceCount: c.evidenceIds.length, platforms: [...new Set(c.evidenceIds.map((id) => itemMap.get(id)?.platform).filter(Boolean))] }));
  if (returned.length && !candidates.length) noneUsable('candidates', dropped, 'Cite posts with the "id" values shown in this batch, and give every candidate a name and summary.');
  return { candidates, receipt: { runId, batchId: batch.id, inputCount: allowed.size, candidateCount: candidates.length, citedCount: new Set(candidates.flatMap((c) => c.evidenceIds)).size, droppedRefs, droppedCandidates: dropped.length, mergedNames, ignoredCount: Math.max(0, output.candidates.length - returned.length), ...(dropped.length ? { droppedReasons: dropped.slice(0, 5).map((d) => d.message) } : {}) } };
}
// n8n "Aggregate Batch Candidates": merge by lower-cased name, union the intent signals and
// evidence, keep every source candidate ID so themes still trace back to posts.
function mergeCandidates(candidates = []) {
  const merged = new Map();
  for (const candidate of array(candidates, 'candidates', 100000)) {
    const key = text(candidate.name).toLowerCase(); if (!key) continue;
    const existing = merged.get(key);
    if (!existing) { merged.set(key, { ...candidate, id: `candidate-merged-${digest(`${candidate.runId}:${key}`)}`, sourceCandidateIds: [candidate.id], batchCount: 1 }); continue; }
    existing.semanticIntentSignals = [...new Set([...existing.semanticIntentSignals, ...(candidate.semanticIntentSignals || [])])].slice(0, 40);
    existing.evidenceIds = [...new Set([...existing.evidenceIds, ...(candidate.evidenceIds || [])])];
    existing.evidenceCount = existing.evidenceIds.length;
    existing.platforms = [...new Set([...existing.platforms, ...(candidate.platforms || [])])];
    existing.sourceCandidateIds.push(candidate.id); existing.batchCount++;
  }
  return [...merged.values()].sort((a, b) => b.evidenceCount - a.evidenceCount || a.name.localeCompare(b.name));
}
function synthesisCandidate(candidate, ref = candidate.id, semrush = false) {
  return { id: ref, name: candidate.name, summary: candidate.summary, primary_pain_point: candidate.painPoint, semantic_intent_signals: candidate.semanticIntentSignals, evidence_count: candidate.evidenceCount, [semrush ? 'semrush_actionability' : 'actionability']: candidate.actionability, platforms: candidate.platforms.map((p) => PLATFORM_LABELS[p] || p) };
}
const EDITORIAL_THEMES_SCHEMA = (() => {
  const { maxItems: _quota, ...themes } = NEWS_THEMES_SCHEMA.properties.themes;
  return schema({ themes: { ...themes, items: schema({
    ...themes.items.properties,
    editorialJudgement: schema({ disposition: { type: 'string', enum: ['surface', 'review', 'watch', 'discard'] },
      reason: stringSchema, change: stringSchema, risk: { type: 'string', enum: ['none', 'unconfirmed', 'sensitive', 'duplicate'] } }),
  }) } });
})();

function validateThemes(output, { runId, candidates = [], previousThemes = [], maxThemes = 6, taxonomy = null, adaptive = false } = {}) {
  object(output, 'synthesis'); runId = string(runId, 'runId', 160, true); if (!adaptive) number(maxThemes, 'maxThemes', 1, 6, 6, true);
  array(candidates, 'candidates', 100000); array(previousThemes, 'previousThemes', 10000);
  if (candidates.some((c) => c.runId !== runId)) fail('runId', 'All candidates must belong to this research run.');
  if (!Array.isArray(output.themes)) fail('themes', 'themes must be a list.');
  const candidateMap = new Map(candidates.map((c) => [c.id, c])); const previousMap = new Map(previousThemes.map((t) => [t.id, t]));
  const categories = new Set((taxonomy?.categories || []).map((entry) => entry.category.toLowerCase()));
  const resolve = refLookup(candidates.map((c) => c.id), candidateRef); let droppedRefs = 0; const dropped = []; const notes = [];
  const returned = adaptive ? output.themes : output.themes.slice(0, 12); const byId = new Map(); const nameToId = new Map();
  // The cited candidates and the theme's name decide whether it is kept; unknown candidate references are dropped and a
  // theme left with none has no evidence and is dropped. A theme with no description and no matching criteria is dropped
  // (tagging can't use it). Everything else is enrichment: trimmed, defaulted or ignored, never a reason to fail synthesis.
  returned.forEach((theme, index) => {
    const at = `themes[${index}]`;
    try {
      object(theme, at); const name = lenientText(theme.name, 160).replace(/[.!?;:,]+$/, ''); if (!name) fail(`${at}.name`, `${at}.name is empty.`);
      const cited = (Array.isArray(theme.candidateIds) ? theme.candidateIds : []).filter((x) => typeof x === 'string').map(text);
      const candidateIds = [...new Set(cited.map(resolve).filter(Boolean))];
      droppedRefs += cited.filter((value) => !resolve(value)).length;
      if (!candidateIds.length) fail(`${at}.candidateIds`, `${at} ("${name.slice(0, 60)}") cited only candidate ids that were not supplied.`);
      // Legacy review uses a 5,000-character editable field. Editorial scans publish full prose.
      const description = adaptive ? text(theme.description) : lenientText(theme.description, 5000); const criteria = lenientText(theme.matchingCriteria, 3000);
      if (!description && !criteria) fail(`${at}.description`, `${at}.description and matchingCriteria are both empty.`);
      // A link to a tracked theme the model invented is ignored: the theme is treated as new.
      let existingId = typeof theme.existingThemeId === 'string' ? text(theme.existingThemeId) : '';
      if (existingId && !previousMap.has(existingId)) { notes.push(`${at}.existingThemeId "${existingId.slice(0, 60)}" is not a known theme; treated as new.`); existingId = ''; }
      const id = existingId || `theme-${digest(`${runId}:${name.toLowerCase()}`)}`;
      // A repeated theme (same ID or name) is the same theme: its candidates join the first one.
      const same = byId.get(id) || byId.get(nameToId.get(name.toLowerCase()));
      if (same) { same.candidateIds = [...new Set([...same.candidateIds, ...candidateIds])]; notes.push(`${at} repeated "${same.name}"; merged.`); return; }
      let taxonomyCategory = lenientText(theme.taxonomyCategory, 160);
      if (categories.size && taxonomyCategory && taxonomyCategory.toUpperCase() !== 'NONE' && !categories.has(taxonomyCategory.toLowerCase())) { notes.push(`${at}.taxonomyCategory "${taxonomyCategory.slice(0, 60)}" is not in the taxonomy; left blank.`); taxonomyCategory = ''; }
      const previous = previousMap.get(existingId);
      const judgement = adaptive && isObject(theme.editorialJudgement) ? {
        disposition: oneOf(theme.editorialJudgement.disposition, ['surface', 'review', 'watch', 'discard'], 'review'),
        reason: text(theme.editorialJudgement.reason), change: text(theme.editorialJudgement.change),
        risk: oneOf(theme.editorialJudgement.risk, ['none', 'unconfirmed', 'sensitive', 'duplicate'], 'unconfirmed'),
      } : null;
      byId.set(id, {
        id, runId, name, description: description || criteria, candidateIds, ...(judgement ? { editorialJudgement: judgement } : {}),
        novelty: oneOf(theme.novelty, ['NEW TOPIC', 'NEW ANGLE', 'EVERGREEN'], 'NEW TOPIC'), matchingKeywords: lenientList(theme.matchingKeywords, 30, 160), matchingCriteria: criteria || description, negativeCriteria: lenientText(theme.negativeCriteria, 3000), taxonomyCategory,
        contentGap: oneOf(theme.contentGap, intel.TAXONOMY_ZONES, ''), gapRationale: lenientText(theme.gapRationale, 3000), recentTrend: oneOf(theme.recentTrend, intel.RECENT_TRENDS, ''),
        crossPlatform: theme.crossPlatform, totalEvidence: theme.totalEvidence,
        ...(isObject(theme.breakingNews) ? { breakingNews: {
          headline: lenientText(theme.breakingNews.headline, 120), development: text(theme.breakingNews.development),
          eventAt: lenientText(theme.breakingNews.eventAt, 40), evidenceIds: lenientList(theme.breakingNews.evidenceIds, 5, 160),
        } } : {}),
        aliases: [...new Set([...(previous?.aliases || []), ...(previous && previous.name !== name ? [previous.name] : [])])].slice(-50),
      });
      nameToId.set(name.toLowerCase(), id);
    } catch (error) { if (error.field === undefined) throw error; dropped.push({ field: error.field, message: error.message }); }
  });
  const themes = [...byId.values()].map((theme) => {
    const evidenceIds = [...new Set(theme.candidateIds.flatMap((key) => candidateMap.get(key).evidenceIds))];
    const platforms = [...new Set(theme.candidateIds.flatMap((key) => candidateMap.get(key).platforms || []))];
    const totalEvidence = Number.isInteger(theme.totalEvidence) && theme.totalEvidence >= 0 && theme.totalEvidence <= 1000000 ? theme.totalEvidence : evidenceIds.length;
    return { ...theme, evidenceIds, evidenceCount: evidenceIds.length, platforms, crossPlatform: typeof theme.crossPlatform === 'boolean' ? theme.crossPlatform : platforms.length > 1, totalEvidence };
  });
  if (returned.length && !themes.length) noneUsable('themes', dropped, 'Use the "id" values of the INPUT CANDIDATES in candidateIds, and give every theme a name and description.');
  // n8n "To Rows (6)": rank by name quality, cross-platform reach and evidence, then hard-cap.
  const ranked = adaptive ? intel.rankThemes(themes) : intel.rankThemes(themes).slice(0, maxThemes);
  return { themes: ranked, receipt: { runId, candidateCount: candidates.length, themeCount: ranked.length, returnedCount: themes.length, droppedRefs, droppedThemes: dropped.length, ...(dropped.length || notes.length ? { notes: [...dropped.map((d) => d.message), ...notes].slice(0, 10) } : {}), citedCount: new Set(ranked.flatMap((t) => t.evidenceIds)).size, ...(adaptive ? {} : { maximumThemes: maxThemes }), nameIssues: ranked.filter((t) => t.nameIssues.length).map((t) => ({ name: t.name, issues: t.nameIssues })) } };
}
// The editorial flow requires an explicit answer for every candidate and can consolidate several
// candidates on the same tracked theme. Legacy runs retain their original one-to-one behavior.
function validateThemeMatches(output, { themes = [], existing = [], requireComplete = false } = {}) {
  object(output, 'matching'); if (!Array.isArray(output.matches)) fail('matches', 'matches must be a list.');
  const themeMap = new Map(themes.map((t) => [t.id, t])); const existingMap = new Map(existing.map((t) => [t.id, t]));
  const matches = new Map(); const claimed = new Set(); const dropped = []; const notes = [];
  const returned = requireComplete ? output.matches : output.matches.slice(0, 12);
  // The new theme's ID decides which theme an entry is about: an entry for an unknown theme (or a repeat) is dropped, and
  // its theme is treated as new below. A match to a tracked theme that doesn't exist is treated as no match. Names and
  // reasons are enrichment, and the NAME QUALITY OVERRIDE is enforced deterministically either way.
  returned.forEach((entry, index) => {
    const at = `matches[${index}]`;
    try {
      object(entry, at); const themeId = lenientText(entry.themeId, 160);
      if (!themeMap.has(themeId)) fail(`${at}.themeId`, `${at}.themeId "${themeId.slice(0, 60)}" is not one of the supplied new theme IDs.`);
      if (matches.has(themeId)) { notes.push(`${at} repeated theme ${themeId}; the first answer was kept.`); return; }
      let matchedId = typeof entry.matchedExistingId === 'string' ? text(entry.matchedExistingId) : '';
      if (matchedId && !existingMap.has(matchedId)) {
        if (requireComplete) fail(`${at}.matchedExistingId`, 'Select a supplied tracked theme ID or return null.');
        notes.push(`${at}.matchedExistingId "${matchedId.slice(0, 60)}" is not a tracked theme; treated as new.`);
        matchedId = '';
      }
      const usable = matchedId && (requireComplete || !claimed.has(matchedId)) ? matchedId : null;
      if (usable) claimed.add(usable);
      const theme = themeMap.get(themeId); const previous = usable ? existingMap.get(usable) : null;
      const nameSource = oneOf(entry.nameSource, ['new', 'existing', 'rewritten'], 'new');
      const proposed = lenientText(entry.finalName, 160).replace(/[.!?;:,]+$/, '') || theme.name;
      const finalName = previous ? intel.preferredThemeName({ proposed: nameSource === 'existing' ? previous.name : proposed, existing: previous.name, original: theme.name }) : intel.preferredThemeName({ proposed, original: theme.name });
      matches.set(themeId, { themeId, matchedExistingId: usable, existingName: previous?.name || '', finalName, nameSource: !previous ? (finalName === theme.name ? 'new' : 'rewritten') : finalName === previous.name ? 'existing' : finalName === theme.name ? 'new' : 'rewritten', reason: lenientText(entry.reason, 2000), ...(isObject(entry.editorial) ? { editorial: {
        kind: oneOf(entry.editorial.kind, ['new', 'watch', 'resurfacing', 'development', 'review'], 'review'),
        reason: text(entry.editorial.reason), newInformation: text(entry.editorial.newInformation),
        relatedThemeIds: lenientList(entry.editorial.relatedThemeIds, 3, 160).filter((id) => existingMap.has(id)),
        evidenceIds: lenientList(entry.editorial.evidenceIds, 12, 160).filter((id) => theme.evidenceIds?.includes(id)),
      } } : {}) });
    } catch (error) { if (error.field === undefined) throw error; dropped.push({ field: error.field, message: error.message }); }
  });
  if (returned.length && themes.length && !matches.size) noneUsable('matches', dropped, 'Return each new theme ID exactly as supplied.');
  if (requireComplete) {
    const missing = themes.filter(theme => !matches.has(theme.id));
    if (missing.length) fail('matches', `Return an explicit match decision for every supplied theme. Missing: ${missing.map(theme => theme.id).join(', ')}.${dropped.length ? ' ' + dropped[0].message : ''}`);
  }
  for (const theme of themes) if (!matches.has(theme.id)) matches.set(theme.id, { themeId: theme.id, matchedExistingId: null, existingName: '', finalName: theme.name, nameSource: 'new', reason: 'Not returned by the matching step; treated as a new topic.' });
  return { matches: [...matches.values()], receipt: { themeCount: themes.length, existingCount: existing.length, matchedCount: [...matches.values()].filter((m) => m.matchedExistingId).length, ...(dropped.length || notes.length ? { notes: [...dropped.map((d) => d.message), ...notes].slice(0, 10) } : {}) } };
}
const ENTITY_KEYS = ['tools', 'people', 'companies']; const MAX_ENTITIES = 30;
function lenientEntities(v) {
  const source = isObject(v) ? v : {};
  return Object.fromEntries(ENTITY_KEYS.map((key) => {
    const list = Array.isArray(source[key]) ? source[key] : [];
    return [key, [...new Set(list.filter((x) => typeof x === 'string').map((x) => text(x).slice(0, 200)).filter(Boolean))].slice(0, MAX_ENTITIES)];
  }));
}
function validateAssignments(output, { runId, batch, themes = [], confidenceThreshold = 0.55, autoAcceptThreshold = 0.7 } = {}) {
  object(output, 'classification'); runId = string(runId, 'runId', 160, true);
  number(confidenceThreshold, 'confidenceThreshold', 0.55, 1, 0.55); number(autoAcceptThreshold, 'autoAcceptThreshold', confidenceThreshold, 1, 0.7);
  if (!batch || batch.runId !== runId) fail('runId', 'Assignments must use the current run’s batch.');
  const allowed = new Set(batch.evidenceIds || batch.items.map((i) => i.id)); const seen = new Set();
  const resolveItem = refLookup([...allowed], postRef); const resolveTheme = refLookup(themes.map((t) => t.id), themeRef);
  // Like the n8n parser, one bad row never fails the batch: it is skipped, its post stays missing,
  // and the caller's focused retry tags it again. Only a response with no usable row is rejected.
  const returned = array(output.assignments, 'assignments', 200); const ignored = [];
  const assignments = returned.flatMap((assignment) => {
    try {
      object(assignment, 'assignment');
      const itemId = resolveItem(assignment.itemId);
      if (!itemId) fail('itemId', `itemId "${String(assignment.itemId ?? '').slice(0, 40)}" is not a record_id in this batch.`);
      if (seen.has(itemId)) fail('itemId', 'A post was returned more than once.');
      const theme = assignment.themeId == null || assignment.themeId === '' ? null : assignment.themeId;
      const suggestedThemeId = theme == null ? null : resolveTheme(theme);
      if (theme != null && !suggestedThemeId) fail('themeId', `themeId "${String(theme).slice(0, 40)}" is not one of the supplied Theme IDs.`);
      const confidence = number(assignment.confidence, 'confidence', 0, 1, undefined);
      if (confidence === undefined) fail('confidence', 'Confidence is required.');
      const accepted = !!suggestedThemeId && confidence >= confidenceThreshold;
      // The post, theme and confidence decide the tag and stay strict. Everything else is enrichment:
      // an oversized entity list (a "top 50 agencies" listicle), a long reason or an off-list pain
      // point is trimmed or defaulted, never a reason to drop the post or fail the batch.
      const row = { runId, batchId: batch.id, itemId, themeId: accepted ? suggestedThemeId : null, suggestedThemeId, confidence, status: accepted ? confidence >= autoAcceptThreshold ? 'accepted' : 'needs-review' : 'rejected', reason: text(assignment.reason).slice(0, 3000), painPoint: PAIN_POINTS.includes(assignment.painPoint) ? assignment.painPoint : 'None', urgency: URGENCY_SIGNALS.includes(assignment.urgency) ? assignment.urgency : 'None', entities: lenientEntities(assignment.entities) };
      seen.add(itemId); return [row];
    } catch (error) { ignored.push(error.message); return []; }
  });
  if (returned.length && !assignments.length) fail('assignments', `No usable assignments: ${ignored[0]} Use each post's record_id as itemId and a Theme ID shown above (or null).`);
  const missingIds = [...allowed].filter((id) => !seen.has(id));
  return { assignments, missingIds, receipt: { runId, batchId: batch.id, expectedCount: allowed.size, returnedCount: assignments.length, missingCount: missingIds.length, complete: !missingIds.length, ignoredCount: ignored.length, ignoredReasons: [...new Set(ignored)].slice(0, 5), rejectedCount: assignments.filter((a) => a.status === 'rejected').length, reviewCount: assignments.filter((a) => a.status === 'needs-review').length } };
}
// Posts the model never returned, even after a focused retry: recorded honestly as unclassified
// so one bad batch cannot stop the run (the n8n parser "never throws" for the same reason).
function unclassifiedAssignments({ runId, batch, itemIds = [] }) {
  return itemIds.map((itemId) => ({ runId, batchId: batch.id, itemId, themeId: null, suggestedThemeId: null, confidence: 0, status: 'rejected', unclassified: true, reason: 'Not returned by the classifier after a retry.', painPoint: 'None', urgency: 'None', entities: { tools: [], people: [], companies: [] } }));
}
function applyAssignments(existing = [], incoming = []) {
  const map = new Map(array(existing, 'existing').map((a) => [`${a.runId}:${a.itemId}`, a]));
  for (const assignment of array(incoming, 'incoming')) { if (!assignment.runId || !assignment.itemId) fail('assignments', 'Assignment identity is required.'); map.set(`${assignment.runId}:${assignment.itemId}`, assignment.status === 'rejected' ? { ...assignment, themeId: null } : assignment); }
  // A rejected replacement intentionally retains themeId:null; prior positive tags disappear.
  return [...map.values()];
}

function periodValue(period) {
  object(period, 'period'); const startDate = date(period.startDate, 'period.startDate'); const endDate = date(period.endDate, 'period.endDate');
  if (!startDate || !endDate || startDate > endDate) fail('period', 'Comparable periods need complete valid start and end dates.');
  const endAt = datetime(period.endAt, 'period.endAt', true);
  const startAt = datetime(period.startAt, 'period.startAt', Boolean(endAt));
  const startMs = Date.parse(startAt || `${startDate}T00:00:00Z`); const endMs = endAt ? Date.parse(endAt) : Date.parse(`${endDate}T00:00:00Z`) + 86400000;
  if (endMs <= startMs) fail('period', 'The end of a period must follow its start.');
  return { startDate, endDate, ...(startAt ? { startAt } : {}), ...(endAt ? { endAt } : {}), startMs, endMs, days: (endMs - startMs) / 86400000 };
}
function calculateThemeHistory({ theme, runId, period, items = [], assignments = [], previousSnapshots = [], cohortKey = '', complete = true } = {}) {
  const currentPeriod = periodValue(period); runId = string(runId, 'runId', 160, true); const themeId = string(theme?.id, 'theme.id', 160, true);
  const currentItems = array(items, 'items').filter((i) => i.runId === runId); const itemIds = new Set(currentItems.map((i) => i.id));
  const matched = new Set(assignments.filter((a) => a.runId === runId && a.themeId === themeId && a.status !== 'rejected' && itemIds.has(a.itemId)).map((a) => a.itemId));
  const history = array(previousSnapshots, 'previousSnapshots', 10000).filter((s) => s.themeId === themeId && s.runId !== runId);
  const occurrences = new Set(history.filter((s) => s.matchedCount > 0).map((s) => s.runId)); if (matched.size) occurrences.add(runId);
  const classifiedIds = new Set(assignments.filter((a) => a.runId === runId && itemIds.has(a.itemId)).map((a) => a.itemId));
  const coverage = complete === true && currentItems.every((i) => (i.eligible?.tagging === false || classifiedIds.has(i.id)) && i.dateKnown !== false && i.publishedAt && Date.parse(i.publishedAt) >= currentPeriod.startMs && Date.parse(i.publishedAt) < currentPeriod.endMs);
  const { startDate, endDate, startAt, endAt } = currentPeriod;
  const snapshot = { runId, themeId, cohortKey: string(cohortKey, 'cohortKey', 500), period: { startDate, endDate, ...(startAt ? { startAt } : {}), ...(endAt ? { endAt } : {}) }, complete: coverage, cohortCount: itemIds.size, matchedCount: matched.size, share: itemIds.size ? matched.size / itemIds.size : null };
  const comparable = history.filter((s) => {
    if (!snapshot.cohortKey || s.cohortKey !== snapshot.cohortKey || s.complete !== true || !Number.isInteger(s.cohortCount) || s.cohortCount <= 0 || !Number.isInteger(s.matchedCount) || s.matchedCount < 0 || s.matchedCount > s.cohortCount || !coverage || !itemIds.size) return false;
    try { const p = periodValue(s.period); return p.days === currentPeriod.days && p.endMs === currentPeriod.startMs; } catch { return false; }
  });
  const baseline = comparable.at(-1); const baselineShare = baseline ? baseline.matchedCount / baseline.cohortCount : null;
  const growth = baseline ? { comparable: true, baselineRunId: baseline.runId, currentShare: snapshot.share, previousShare: baselineShare, percentagePointChange: Math.round((snapshot.share - baselineShare) * 10000) / 100, relativePercentChange: baselineShare > 0 ? Math.round((snapshot.share / baselineShare - 1) * 10000) / 100 : null, reason: baselineShare === 0 ? 'No baseline matches; relative growth is undefined.' : '' } : { comparable: false, baselineRunId: null, currentShare: snapshot.share, previousShare: null, percentagePointChange: null, relativePercentChange: null, reason: 'Need complete adjacent equal-duration periods with the same source and sampling configuration.' };
  return { snapshot, recurrence: { observedRunCount: occurrences.size, label: occurrences.size >= 3 ? 'RECURRING' : occurrences.size === 2 ? 'REPEATED' : occurrences.size === 1 ? 'FIRST OBSERVED' : 'NOT OBSERVED' }, growth };
}
// n8n "Calculate Trend Velocity": gap signal from the taxonomy zone and recent editorial
// trend, velocity from how many runs detected the theme, then the FAST-TRACK…LOW tiers.
function calculateThemePriority({ theme = {}, detectionCount = 1, taxonomy = null } = {}) {
  const scoring = intel.scoreTheme({ theme, detectionCount, taxonomy });
  return { ...scoring, score: scoring.priorityScore, tier: scoring.priorityTier };
}

function aggregateEvidenceMetrics(items) {
  const platforms = {};
  for (const item of items) {
    const p = item.platform; platforms[p] ||= { itemCount: 0, authorCount: 0, authors: new Set(), metrics: {} };
    const out = platforms[p]; out.itemCount++; if (item.author) out.authors.add(item.author.toLowerCase());
    for (const key of Object.keys(METRIC_ALIASES)) {
      out.metrics[key] ||= { total: 0, knownCount: 0, missingCount: 0 };
      const value = item.metrics?.[key]; if (typeof value === 'number' && Number.isFinite(value)) { out.metrics[key].total += value; out.metrics[key].knownCount++; } else out.metrics[key].missingCount++;
    }
  }
  for (const out of Object.values(platforms)) { out.authorCount = out.authors.size; delete out.authors; for (const [key, values] of Object.entries(out.metrics)) { if (!values.knownCount) values.total = null; if (key === 'upvoteRatio') { values.average = values.knownCount ? values.total / values.knownCount : null; delete values.total; } } }
  return { itemCount: items.length, platforms };
}
function buildThemeEvidenceSnapshot({ runId, theme, items = [], assignments = [], maxItems = 500 } = {}) {
  runId = string(runId, 'runId', 160, true); maxItems = number(maxItems, 'maxItems', 1, 500, 500, true);
  const cohort = array(items, 'items').filter((i) => i.runId === runId); const themeId = string(theme?.id, 'theme.id', 160, true);
  const validAssignments = assignments.filter((a) => a.runId === runId && a.themeId === themeId && a.status !== 'rejected'); const assignmentMap = new Map(validAssignments.map((a) => [a.itemId, a]));
  const matched = cohort.filter((i) => assignmentMap.has(i.id));
  const queues = PLATFORMS.map((p) => matched.filter((i) => i.platform === p).sort((a, b) => (assignmentMap.get(b.id).confidence - assignmentMap.get(a.id).confidence) || ((b.engagement?.value || 0) - (a.engagement?.value || 0)) || a.id.localeCompare(b.id)));
  const selected = [];
  while (selected.length < maxItems && queues.some((q) => q.length)) for (const queue of queues) if (queue.length && selected.length < maxItems) selected.push(queue.shift());
  const painPoints = {}; const urgency = {}; for (const item of matched) { const a = assignmentMap.get(item.id); painPoints[a.painPoint] = (painPoints[a.painPoint] || 0) + 1; urgency[a.urgency] = (urgency[a.urgency] || 0) + 1; }
  return { runId, themeId, themeName: theme.name, evidenceIds: selected.map((i) => i.id), items: selected, assignments: selected.map((i) => assignmentMap.get(i.id)), metrics: { cohort: aggregateEvidenceMetrics(cohort), matched: aggregateEvidenceMetrics(matched), matchedShare: cohort.length ? matched.length / cohort.length : null, painPoints, urgency, needsReviewCount: matched.filter((i) => assignmentMap.get(i.id).status === 'needs-review').length }, coverage: { cohortCount: cohort.length, matchedCount: matched.length, selectedCount: selected.length, omittedCount: matched.length - selected.length, selection: 'Round-robin across platforms, then confidence and engagement within each platform.', scope: 'Metrics cover all retained cohort rows; report text is limited to selected source evidence.' } };
}
function validateExactQuotes(quotes, snapshot) {
  const itemMap = new Map((snapshot?.items || []).map((i) => [i.id, i]));
  return array(quotes, 'quotes', 100).map((quote) => {
    object(quote, 'quote'); const evidenceId = string(quote.evidenceId, 'quote.evidenceId', 200, true); const value = string(quote.quote, 'quote.quote', 4000, true); const item = itemMap.get(evidenceId);
    if (!item || !item.text.includes(value)) fail('quote', 'Quotes must be exact substrings of a selected evidence item.');
    return { evidenceId, quote: value, url: item.url, author: item.author, platform: item.platform };
  });
}

// Planning estimate for the AI stages, in list USD. Real spend is measured per call; this only
// sizes budgets before a run so a program is not started with an allowance it cannot finish on.
const EFFORT_OUTPUT_MULTIPLIER = { low: 1.3, medium: 1.8, high: 2.5, xhigh: 3.5, max: 5 };
function modelPrice(model) {
  const known = RESEARCH_MODELS.find((entry) => entry.id === model);
  if (known) return known;
  if (/haiku-5/.test(model)) return { input: 0.1, output: 0.5 };
  if (/fable|mythos/.test(model)) return { input: 10, output: 50 };
  if (/opus/.test(model)) return { input: 5, output: 25 };
  if (/sonnet-5/.test(model)) return { input: 2, output: 10 };
  if (/sonnet/.test(model)) return { input: 3, output: 15 };
  return { input: 1, output: 5 };
}
// `price` (optional) is a routed task's resolved price ({ inputUsdPerMTok, outputUsdPerMTok, tiers? } from ai-catalog
// priceFor, or { input, output }); without it the Claude catalog price applies. `reasoning: false` (a model that takes no
// effort) counts the output once. A price tier above an input size (Haiku 5.5 above 100K) prices the whole call.
function callCost(model, effort, inputTokens, outputTokens, { price: given = null, reasoning = true } = {}) {
  const base = given && Number.isFinite(given.inputUsdPerMTok ?? given.input) ? { input: given.inputUsdPerMTok ?? given.input, output: given.outputUsdPerMTok ?? given.output, tiers: given.tiers } : modelPrice(model);
  const tier = (Array.isArray(base.tiers) ? base.tiers : []).filter((entry) => inputTokens > entry.aboveInputTokens).sort((a, b) => b.aboveInputTokens - a.aboveInputTokens)[0];
  const price = tier ? { input: tier.inputUsdPerMTok, output: tier.outputUsdPerMTok } : base;
  const multiplier = reasoning ? EFFORT_OUTPUT_MULTIPLIER[effort] || 2 : 1;
  return (inputTokens * price.input + outputTokens * multiplier * price.output) / 1e6;
}
// Measured on a live run (Oct 2026): these JSON prompts average ~2.4 characters per token (URLs,
// handles and escaped text tokenize poorly); the CLI's system prompt and schema add ~1,000.
function estimateTokens(characters) { return Math.ceil(characters / 2.4) + 1000; }
// `stages` (optional): the resolved { model, effort, price } per stage from Settings → Model routing and the program's own
// choices (src/main/ai-routing.js); without it the program's models and efforts price at the catalog's Claude prices.
function estimateResearchCost(input, { evidenceCounts, themeCount, stages: resolved = null, toolkit = null, editorial = false } = {}) {
  const program = validateResearchProgram(input);
  const enabled = program.sourceGroups.filter((group) => group.enabled);
  const planned = {};
  for (const p of PLATFORMS) {
    const groups = enabled.filter((group) => group.platform === p); if (!groups.length) continue;
    const accounts = groups.filter((group) => group.sourceId !== 'linkedin-search').reduce((sum, group) => sum + group.targets.length, 0);
    // Reddit /new/ listings return up to redditPostsPerSub posts each; topic-filtered search is not bounded per community.
    const redditCeiling = program.topicFiltersTargets && program.query ? program.targetPerPlatform : accounts * program.collection.redditPostsPerSub;
    const estimate = p === 'reddit' ? Math.min(program.targetPerPlatform, redditCeiling) : Math.min(program.targetPerPlatform, accounts * program.perAuthorCap + (groups.some((group) => group.sourceId === 'linkedin-search') ? 200 : 0));
    planned[p] = Math.max(0, Math.min(program.targetPerPlatform, Number.isFinite(evidenceCounts?.[p]) ? evidenceCounts[p] : estimate));
  }
  const total = Object.values(planned).reduce((sum, count) => sum + count, 0);
  const models = { ...program.ai.models }; const effort = { ...program.ai.effort }; const prices = {};
  if (resolved && typeof resolved === 'object') for (const stage of RESEARCH_STAGES) {
    const entry = resolved[stage]; if (!entry) continue;
    if (entry.model !== undefined) models[stage] = entry.model; if (entry.effort !== undefined) effort[stage] = entry.effort;
    if (entry.price) prices[stage] = entry.price;
  }
  const cost = (stage, inputTokens, outputTokens) => callCost(models[stage], effort[stage], inputTokens, outputTokens, prices[stage] ? { price: prices[stage] } : {});
  const discoveryPosts = Math.round(total * 0.6); const taggingPosts = Math.round(total * 0.9);
  const discoveryBatches = PLATFORMS.reduce((sum, p) => sum + Math.ceil(Math.round((planned[p] || 0) * 0.6) / program.discoveryBatchSize), 0);
  const taggingBatches = PLATFORMS.reduce((sum, p) => sum + Math.ceil(Math.round((planned[p] || 0) * 0.9) / program.taggingBatchSizes[p]), 0);
  const themes = themeCount ?? program.maxThemes;
  // Per-post token sizes measured on the Oct 2026 live run (LinkedIn-heavy mix; X posts are shorter).
  const discovery = cost('discovery', discoveryPosts * 460 + discoveryBatches * 1500, discoveryBatches * 3500);
  const synthesis = discoveryBatches ? cost('synthesis', Math.min(discoveryBatches * 10, 600) * 260 + 5000, 6000) : 0;
  const matching = discoveryBatches ? cost('matching', 6000, 2500) : 0;
  const tagging = editorial ? 0 : cost('tagging', taggingPosts * 330 + taggingBatches * 3000, taggingPosts * 110);
  const matchedPerTheme = Math.min(500, Math.ceil(taggingPosts * 0.6 / Math.max(1, themes)));
  // The toolkit can be routed separately from the evidence report.
  const toolkitCost = toolkit?.metered && toolkit.model
    ? callCost(toolkit.model, toolkit.effort, 38000, 5000, toolkit.price?.known && toolkit.price.basis === 'tokens' ? { price: toolkit.price, reasoning: toolkit.price.reasoning !== false } : {})
    : cost('reports', 38000, 5000);
  const reports = themes * (cost('reports', Math.min(240000, matchedPerTheme * 520 + 6000), 8000) + toolkitCost);
  const round = (value) => Math.round(value * 100) / 100;
  const stages = { discovery: round(discovery), synthesis: round(synthesis), matching: round(matching), tagging: round(tagging), reports: round(reports) };
  return { posts: { ...planned, total }, batches: { discovery: discoveryBatches, tagging: editorial ? 0 : taggingBatches }, stages, totalUsd: round(Object.values(stages).reduce((sum, value) => sum + value, 0)), models, effort, basis: 'List prices per million tokens; actual CLI-reported cost is recorded per call.' };
}

module.exports = { TEXT_ROUTES, validateResearchAi, MAX_EVIDENCE_ITEMS, PLATFORMS, PLATFORM_LABELS, PAIN_POINTS, URGENCY_SIGNALS, DEFAULT_THRESHOLDS, DEFAULT_RESEARCH_PROGRAM, DEFAULT_RESEARCH_AI, DEFAULT_TAGGING_BATCH_SIZES, DEFAULT_COLLECTION_SETTINGS, RESEARCH_STAGES, RESEARCH_MODELS, EFFORT_LEVELS, DISCOVERY_SCHEMA, THEMES_SCHEMA, NEWS_THEMES_SCHEMA, EDITORIAL_THEMES_SCHEMA, MATCHING_SCHEMA, RECURRING_MATCHING_SCHEMA, ASSIGNMENTS_SCHEMA, normalizeTarget, validateResearchProgram, resolveResearchWindow, researchMetrics, engagementScore, batchEngagementScore, prepareResearchEvidence, discoveryPost, taggingPost, postRef, themeRef, candidateRef, refLookup, buildDiscoveryBatches, buildAssignmentBatches, validateCandidates, mergeCandidates, synthesisCandidate, validateThemes, validateThemeMatches, validateAssignments, unclassifiedAssignments, applyAssignments, calculateThemeHistory, calculateThemePriority, aggregateEvidenceMetrics, buildThemeEvidenceSnapshot, validateExactQuotes, estimateResearchCost, callCost, estimateTokens, modelPrice };

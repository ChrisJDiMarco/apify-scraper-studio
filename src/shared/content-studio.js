// Portable content contracts. Source documents are data; this module performs no I/O.
// Prompt Library: editable instruction blocks and their defaults. A plan reads a run's snapshot (request.prompts).
const { defaultText, promptBlocks, snapshotBlocks, traceMark, teamNotesBlock, EDITORIAL_STYLE } = require('./prompt-template');
const brandImages = require('./brand-images');
const { isDraft, draftForExport } = require('./asset-draft');
const MAX_SOURCE_CHARS = 250000;
const MAX_CONTEXT_CHARS = 400000;
const MAX_CHANNEL_NOTES_CHARS = require('./channel-knowledge.json').fields
  .reduce((total, field) => total + field.limit + field.label.length + 3, 0);
// Research-theme sources carry the theme's full evidence selection (up to 500 posts) for the paired reports.
const MAX_RESEARCH_CONTEXT_CHARS = 1000000;
const contextBudget = kind => (kind === 'research-theme' ? MAX_RESEARCH_CONTEXT_CHARS : MAX_CONTEXT_CHARS);
// Verified against the official brand site and its public stylesheet on 2026-09-27.
// These are current site tokens, not a claim to reproduce the complete brand manual.
const SEMRUSH_BRAND_2026 = Object.freeze({
  version: 'semrush-brand-2026',
  sources: Object.freeze(['https://brand.semrush.com/', 'https://www.semrush.com/blog/semrush-new-brand/']),
  colors: Object.freeze({ ink: '#181E15', accent: '#C190FF', paper: '#FFFFFF', mint: '#DCEEEB', aqua: '#18F0BF', muted: '#747873', surface: '#F3F6F6' }),
  typeface: 'Lazzer',
});
const CONTENT_EDITIONS = [
  { id: 'general', label: 'Your brand', description: 'Reusable research and content for any marketing team.', colors: { ink: '#17251d', accent: '#b9d992', paper: '#f7f8f3' } },
  { id: 'semrush', label: 'Semrush workspace', description: 'Semrush, Enterprise, affiliate, and editorial channel policies.', colors: { ...SEMRUSH_BRAND_2026.colors }, brandVersion: SEMRUSH_BRAND_2026.version, brandSources: [...SEMRUSH_BRAND_2026.sources] },
];
const sec = (id, heading, options = {}) => ({ id, heading, ...options });
const items = (id, heading, count, itemMaxChars) => sec(id, heading, { minItems: count, maxItems: count, ...(itemMaxChars ? { itemMaxChars } : {}) });
const range = (id, heading, minItems, maxItems, itemMaxChars) => sec(id, heading, { minItems, maxItems, ...(itemMaxChars ? { itemMaxChars } : {}) });
const CONTENT_DELIVERABLES = [
  { id: 'blogshort', label: 'Short news update', channel: 'Blog', kind: 'text', sections: [sec('meta', 'Meta description'), sec('intro', 'Introduction'), sec('news', 'What happened'), sec('impact', 'Why it matters'), range('actions', 'What to do now', 2, 3), sec('takeaway', 'Takeaway')] },
  { id: 'bloglong', label: 'Long-form article', channel: 'Blog', kind: 'text', sections: [sec('meta', 'Meta description'), sec('intro', 'Introduction'), sec('answer', 'The core question'), sec('impact', 'What is changing'), range('steps', 'Actionable steps', 3, 5), sec('example', 'Worked example'), range('takeaways', 'Key takeaways', 3, 6), sec('conclusion', 'Conclusion')] },
  { id: 'newsletter', label: 'Newsletter pack', channel: 'Email', kind: 'text', sections: [sec('preview', 'Two-sentence summary'), sec('summary', 'Paragraph summary'), sec('data', 'Variant A — Data-led'), sec('contrarian', 'Variant B — Contrarian'), sec('practitioner', 'Variant C — Practitioner-first')] },
  { id: 'ads', label: 'Search ads and keywords', channel: 'Paid media', kind: 'text', sections: [items('headlines', 'RSA headlines', 15, 30), items('descriptions', 'RSA descriptions', 4, 90), items('keywords', 'Keyword clusters', 12), items('hooks', 'Landing-page hooks', 3), range('signals', 'Weekly tracking signals', 2, 3), sec('primary_product', 'Primary product match', { maxProducts: 1 })] },
  { id: 'social', label: 'Social captions and thread', channel: 'Social', kind: 'text', sections: [sec('linkedin', 'LinkedIn'), range('x', 'X thread', 5, 7, 280), sec('facebook', 'Facebook')] },
  { id: 'affiliate', label: 'Affiliate partner pack', channel: 'Partners', kind: 'text', segment: 'self-serve', sections: [sec('brief', 'Trend briefing'), items('ideas', 'Partner content ideas', 8), items('captions', 'Swipe captions', 5, 280), items('subjects', 'Email subjects', 3, 55), sec('email', 'Partner email'), items('talking_points', 'Key talking points', 5)] },
  { id: 'enterprise', label: 'Enterprise sales brief', channel: 'Sales enablement', kind: 'text', segment: 'enterprise', sections: [sec('summary', 'Three-sentence summary'), sec('trend', 'The trend'), sec('buyers', 'Why enterprise buyers care'), items('questions', 'Conversation starters', 5), sec('competitive', 'Competitive angle'), sec('solution', 'Enterprise solution fit'), items('objections', 'Objection handlers', 3), sec('elevator', 'One-line elevator')] },
  { id: 'backlinko', label: 'Beginner video script', semrushLabel: 'Backlinko video script', channel: 'Video', kind: 'text', sections: [items('titles', 'Working titles', 3), sec('duration', 'Target length'), sec('opening', 'Hook, stakes and call to value'), range('steps', 'Problem and solution steps', 5, 7), sec('closing', 'Wrap-up and CTAs')] },
  { id: 'explodingtopics', label: 'Emerging trend pack', semrushLabel: 'Exploding Topics pack', channel: 'Trend editorial', kind: 'text', sections: [sec('linkedin', 'LinkedIn caption'), items('x', 'X post', 1, 280), sec('email', 'Newsletter blurb'), sec('card', 'Trend card')] },
  { id: 'sel', label: 'Editorial news and video', semrushLabel: 'Search Engine Land news and video', channel: 'News editorial', kind: 'text', editorial: true, sections: [sec('standfirst', 'Standfirst'), sec('lede', 'Lede'), sec('why', 'Why we care'), sec('news', 'What is happening'), sec('context', 'The bigger picture'), sec('watch', 'What to watch'), sec('video', '90-second video script')] },
  { id: 'pr', label: 'PR research brief', channel: 'PR', kind: 'text', sections: [sec('development', 'Development summary'), sec('angle', 'Why it matters'), sec('research', 'Verified journalist research'), range('talking_points', 'Spokesperson talking points', 4, 5)] },
  { id: 'landingpage', label: 'Campaign landing page', channel: 'Paid media', kind: 'text', extension: 'html', sections: [sec('hero', 'Hero'), sec('news', 'What happened'), sec('impact', 'Why it matters'), sec('primary_product', 'How the product fits', { maxProducts: 1 }), items('steps', 'What to do now', 5), sec('cta', 'Next step')] },
  { id: 'evidence-report', label: 'Comprehensive evidence report', channel: 'Research', kind: 'text', sections: [sec('executive', 'Executive summary'), sec('method', 'Method and coverage'), sec('trend', 'Trend summary'), sec('metrics', 'Evidence and validation'), items('pains', 'Top pain points', 3), items('opportunities', 'Opportunities and requests', 3), sec('technical', 'Technical details'), sec('content', 'Top performing content'), items('takeaways', 'Key takeaways', 3)] },
  { id: 'editorial-toolkit', label: 'Editorial activation toolkit', channel: 'Strategy', kind: 'text', sections: [sec('happened', 'What happened'), sec('matters', 'Why this matters'), items('talking', 'How to talk about it', 3), range('angles', 'Editorial angles', 0, 3), items('headlines', 'Headlines', 5), items('subheads', 'Subheads', 5), items('hooks', 'Hooks', 5), range('ctas', 'Calls to action', 1, 5), sec('evidence', 'Evidence and validation')] },
  { id: 'brand-image', label: 'Brand campaign graphic', channel: 'Design', kind: 'image', variants: 3, size: '1536x1024' },
  { id: 'sel-social-image', label: 'SEL social data graphics', channel: 'Search Engine Land', kind: 'image', editions: ['semrush'], variants: 3, size: '1536x1024' },
  { id: 'sel-image', label: 'SEL editorial heroes', channel: 'Search Engine Land', kind: 'image', editions: ['semrush'], variants: 3, size: '1536x1024' },
  // The first video deliverable: a short social clip made from a trends report in a set of channel assets (kitOnly: Create
  // content doesn't offer it). Its plan and prompt come from asset-kit.js (video.brief, video.clip); words in AI video
  // often come out garbled, so the clip has none and its on-screen lines are saved beside it.
  { id: 'social-video', label: 'Short social video', channel: 'Social', kind: 'video', kitOnly: true, variants: 1, durationSeconds: 8, aspectRatio: '9:16', resolution: '720p', sound: false },
];
// Each written deliverable's instruction and each picture set's three variation directions are Prompt Library defaults
// (prompt-defaults.json: assets.<id> instruction, pictures.variations <id>), so the catalog and the prompts read one text.
for (const descriptor of CONTENT_DELIVERABLES) {
  if (descriptor.kind === 'text') descriptor.instruction = defaultText(`assets.${descriptor.id}`, 'instruction');
  else if (descriptor.kind === 'image') descriptor.directions = defaultText('pictures.variations', descriptor.id).split('\n');
}
const DELIVERABLE_BY_ID = new Map(CONTENT_DELIVERABLES.map(value => [value.id, value]));
// Custom channels (custom-channels.js): each one's formats are deliverables of their own (`c-<slug>--<format>`), copies of
// the built-in format's descriptor filed under the channel (`aliasOf` names the format). They live in CONTENT_DELIVERABLES
// and DELIVERABLE_BY_ID like the built-in ones, so every lookup by id finds them; checks that belong to one format
// (PR's journalists, Search Engine Land's headline length) read `baseOf`.
const customChannels = require('./custom-channels');
const imageFormatSizes = require('./image-format-sizes.json');
const baseOf = (descriptor) => descriptor?.aliasOf || descriptor?.id || '';
// Create content uses the same edition on the catalog, schema and validation paths.
// Already saved toolkits carry their own section headings and need no conversion.
const SEMRUSH_TOOLKIT_SECTIONS = [sec('happened', 'What happened'), sec('matters', 'Why this matters to marketers'), items('talking', 'How to talk about it', 3, undefined), sec('enterprise', 'Enterprise angle', { segment: 'enterprise', maxProducts: 1 }), sec('plg', 'Self-serve angle', { segment: 'self-serve' }), items('headlines', 'Headlines', 5), items('subheads', 'Subheads', 5), items('hooks', 'Hooks', 5), items('enterprise_ctas', 'Enterprise CTAs', 2), items('plg_ctas', 'Self-serve CTAs', 3), sec('evidence', 'Evidence and validation')];
function descriptorForEdition(descriptor, editionId) {
  if (baseOf(descriptor) !== 'editorial-toolkit' || editionId !== 'semrush') return descriptor;
  return { ...descriptor, sections: SEMRUSH_TOOLKIT_SECTIONS, instruction: defaultText('assets.editorial-toolkit', 'instruction', editionId) };
}
function customTypeDescriptor(type) {
  const shared = { id: type.id, label: type.name, channel: type.channelName, customType: true, instruction: type.instruction };
  if (type.kind === 'image') return { ...shared, kind: 'image', variants: 3, size: type.size };
  return { ...shared, kind: 'text', sections: type.sections.map((heading, index) => sec(`section-${index + 1}`, heading)) };
}
function syncCustomDeliverables(rows, types) {
  for (let index = CONTENT_DELIVERABLES.length - 1; index >= 0; index -= 1) {
    if (CONTENT_DELIVERABLES[index].aliasOf || CONTENT_DELIVERABLES[index].customType) { DELIVERABLE_BY_ID.delete(CONTENT_DELIVERABLES[index].id); CONTENT_DELIVERABLES.splice(index, 1); }
  }
  for (const type of types) {
    const descriptor = customTypeDescriptor(type);
    CONTENT_DELIVERABLES.push(descriptor); DELIVERABLE_BY_ID.set(type.id, descriptor);
  }
  for (const row of Array.isArray(rows) ? rows : []) for (const format of row.formats || []) {
    const base = DELIVERABLE_BY_ID.get(format);
    if (!base || base.kind !== 'text' || base.aliasOf) continue;
    const id = customChannels.deliverableIdFor(row.id, format);
    if (DELIVERABLE_BY_ID.has(id)) continue;
    const descriptor = { ...base, id, channel: row.name, aliasOf: base.id };
    CONTENT_DELIVERABLES.push(descriptor); DELIVERABLE_BY_ID.set(id, descriptor);
  }
}
customChannels.onChange(syncCustomDeliverables);
const SEMRUSH_KNOWLEDGE_PRESET = Object.freeze({
  editionId: 'semrush', name: 'Semrush', version: SEMRUSH_BRAND_2026.version,
  audience: 'SEO and marketing practitioners; enterprise marketing leaders and field sellers; affiliate creators, publishers and agencies. Editorial channels serve their own audiences: beginner practitioners for Backlinko; builders, investors and operators for Exploding Topics; expert search marketers for Search Engine Land.',
  positioning: 'Current brand direction (2026): help ambitious marketers improve brand visibility across search, AI and social. Use this as positioning, never as evidence of a specific feature or measured result. Sources: https://brand.semrush.com/ and https://www.semrush.com/blog/semrush-new-brand/ (March 12, 2026). Explain the practitioner problem and relevant approved product fit; product claims still require the approved registry.',
  icp: 'Use the source brief and approved client ICP. Enterprise content can address CMOs, marketing VPs, SEO/content leaders and AI strategy owners without assuming purchase intent, available budget or verified pain.',
  voice: 'American English. Direct, confident, practitioner-facing and intelligence-first. Sentence case headings. Explain useful actions and their outcomes. Keep uncertainty where evidence is limited. No hype or exclamation marks. Use we or at Semrush only for supplied Semrush facts; never invent internal practices. No named presenter or spokesperson without source authorization.',
  forbiddenClaims: 'No invented statistics, dates, testimonials, product capabilities, competitive superiority, campaign performance, contacts or journalist coverage. No Semrush One product recommendation. Avoid flying blind, blind spot, blind spots, game-changer, revolutionary, unleash and supercharge.',
  editorialRules: 'Enterprise and self-serve products stay separate. Affiliate material uses only explicitly approved self-serve products. Comprehensive evidence reports quote X and LinkedIn sources directly; Reddit is summarized with links. Editorial toolkits contain both enterprise and self-serve angles, five product-agnostic headlines/subheads/hooks each, two Enterprise CTAs and three PLG CTAs. Search Engine Land copy is attributed journalism, not product advertising. PR research excludes Search Engine Land, MarTech, Backlinko, Exploding Topics and Search Engine Roundtable under the supplied workspace policy; no guessed contacts or prior articles. Semrush visual defaults follow semrush-brand-2026: near-black #181E15, white #FFFFFF, lavender #C190FF, mint #DCEEEB and aqua #18F0BF. Use Lazzer when available with approved licensing, otherwise a clean sans-serif fallback. Bright and deep expressions share one palette; Enterprise uses the more restrained, authoritative expression. The current comet and An Adobe Company lockup must come from approved official artwork. Do not generate a replacement logo. Search Engine Land keeps its own editorial style; owner-supplied campaign visual preferences may refine the Semrush defaults.',
  productContext: 'The supplied workflow names Enterprise SEO, Enterprise SI (Site Intelligence) and Enterprise AIO as its Enterprise segment. This does not validate their capabilities or URLs. Add an approved product registry before making product claims. No tool capabilities or commercial terms are preloaded as verified facts.',
});
const SEMRUSH_EXCLUDED_OUTLETS = ['Search Engine Land', 'MarTech', 'Backlinko', 'Exploding Topics', 'ExplodingTopics', 'Search Engine Roundtable'];
function invalid(field, message) { const error = new Error(message); error.field = field; throw error; }
function object(value, field) { if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(field, `${field} must be an object.`); return value; }
function text(value, field, max, required = false) { if (value != null && typeof value !== 'string') invalid(field, `${field} must be text.`); const result = (value || '').trim(); if (result.length > max || (required && !result)) invalid(field, `${field} ${required && !result ? 'is required' : `must be ${max} characters or fewer`}.`); return result; }
function list(value, field, max) { if (!Array.isArray(value) || value.length > max) invalid(field, `${field} must be a list of up to ${max} entries.`); return value; }
function edition(value = 'general') { if (!CONTENT_EDITIONS.some(entry => entry.id === value)) invalid('editionId', 'Choose an available workspace edition.'); return value; }
function safeUrl(value, field, required = false) {
  const raw = text(value, field, 2048, required); if (!raw) return '';
  let parsed; try { parsed = new URL(raw); } catch (_) { invalid(field, 'Use a valid HTTPS source or product URL.'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || [...parsed.searchParams.keys()].some(key => /^(token|api[-_]?key|access[-_]?token|secret|password|signature)$/i.test(key))) invalid(field, 'Use an HTTPS URL without credentials or secret query parameters.');
  return parsed.href;
}
function scoped(input, editionId, field) { if (input.editionId != null && input.editionId !== editionId) invalid(field, 'This knowledge belongs to a different workspace edition.'); }
function validateProductRegistry(input = [], { editionId = 'general' } = {}) {
  edition(editionId); const seen = new Set(); const names = new Set();
  return list(input, 'productRegistry', 100).map((entry, index) => {
    const field = `productRegistry.${index}`; object(entry, field); scoped(entry, editionId, field);
    const id = text(entry.id, `${field}.id`, 100, true);
    if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(id) || seen.has(id)) invalid(`${field}.id`, 'Use a unique stable product ID.'); seen.add(id);
    const segment = entry.segment || 'general'; if (!['enterprise', 'self-serve', 'general'].includes(segment)) invalid(`${field}.segment`, 'Product segment must be enterprise, self-serve or general.');
    const name = text(entry.name, `${field}.name`, 160, true);
    if (names.has(name.toLowerCase())) invalid(`${field}.name`, 'Product names must be unique.'); names.add(name.toLowerCase());
    if (editionId === 'semrush' && /^semrush\s+one$/i.test(name)) invalid(`${field}.name`, 'Semrush One is an umbrella name; add a specific approved product.');
    if (entry.affiliateEligible != null && typeof entry.affiliateEligible !== 'boolean') invalid(`${field}.affiliateEligible`, 'Affiliate eligibility must be true or false.');
    if (entry.affiliateEligible && segment !== 'self-serve') invalid(`${field}.affiliateEligible`, 'Only self-serve products can be affiliate eligible.');
    const capabilities = list(entry.capabilities || [], `${field}.capabilities`, 30).map((capability, i) => text(capability, `${field}.capabilities.${i}`, 600, true));
    const tools = list(entry.tools || [], `${field}.tools`, 30).map((tool, i) => { if (typeof tool === 'string') return { name: text(tool, `${field}.tools.${i}`, 160, true), url: '' }; object(tool, `${field}.tools.${i}`); return { name: text(tool.name, `${field}.tools.${i}.name`, 160, true), url: safeUrl(tool.url, `${field}.tools.${i}.url`) }; });
    return { id, editionId, name, segment, url: safeUrl(entry.url, `${field}.url`, true), description: text(entry.description, `${field}.description`, 2000), affiliateEligible: entry.affiliateEligible === true, capabilities, tools };
  });
}
function validateBrandKnowledge(input = {}, { editionId = 'general' } = {}) {
  edition(editionId); object(input, 'brandKnowledge'); scoped(input, editionId, 'brandKnowledge');
  const limits = { name: 160, audience: 4000, positioning: 12000, icp: 12000, voice: 6000, forbiddenClaims: 6000, editorialRules: 10000, productContext: 12000 };
  const result = { editionId };
  for (const [key, max] of Object.entries(limits)) result[key] = text(input[key], `brandKnowledge.${key}`, max);
  result.name ||= editionId === 'semrush' ? 'Semrush' : 'Your brand';
  result.version = text(input.version, 'brandKnowledge.version', 100) || '1';
  return result;
}
// Channel sales metadata has no bearing on general editorial angles.
function editorialProducts(products) {
  return products.map(({ id, name, description, capabilities, tools }) => ({
    id, name, description, capabilities, tools: tools.map(tool => tool.name),
  }));
}
// Check literal exclusions after generation. The full rules stay in the prompt
// for restrictions that require editorial judgment.
function forbiddenClaim(value, rules) {
  if (!rules) return '';
  const copy = value.replace(/\s+/g, ' ');
  for (const line of rules.split(/[\n;]+/)) {
    const phrase = line.trim().replace(/^[-*•]\s*/, '')
      .replace(/^(?:avoid|(?:never|do not|don’t|don't)\s+(?:promise|say|use|claim|state|mention))\s+/i, '')
      .replace(/^["“]|["”.]+$/g, '').trim();
    if (!phrase) continue;
    const literal = phrase.replace(/\s+/g, ' ').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?<![\\p{L}\\p{N}])${literal}(?![\\p{L}\\p{N}])`, 'iu').test(copy)) return phrase;
  }
  return '';
}
function validateAggregateMetrics(input) {
  let nodes = 0;
  function visit(value, depth, field) {
    if (++nodes > 5000 || depth > 9) invalid(field, 'Aggregate metrics exceed the supported size.');
    if (value === null) return null;
    if (typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 1e18) return value;
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 200) invalid(field, 'Aggregate metrics must contain bounded numeric values or null, grouped by named fields.');
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => {
      if (!key || key.length > 160 || ['__proto__', 'prototype', 'constructor'].includes(key)) invalid(field, 'Invalid aggregate metric name.');
      return [key, visit(entry, depth + 1, `${field}.${key}`)];
    }));
  }
  return visit(object(input, 'source.aggregateMetrics'), 0, 'source.aggregateMetrics');
}
function normalizeSource(input) {
  object(input, 'source'); const id = text(input.id || 'source-document', 'source.id', 256, true);
  const source = { id, title: text(input.title || 'Source document', 'source.title', 240, true), kind: input.kind || 'text', text: text(input.text, 'source.text', MAX_SOURCE_CHARS, true), url: safeUrl(input.url, 'source.url') };
  if (!['text', 'report', 'upload', 'research-theme'].includes(source.kind)) invalid('source.kind', 'Use pasted text, an uploaded document, or a saved report.');
  source.evidence = [{ id, text: source.text, url: source.url, platform: '', author: '', publishedAt: '' }];
  const seen = new Set([id]);
  for (const [index, entry] of list(input.evidence || [], 'source.evidence', 501).entries()) {
    object(entry, `source.evidence.${index}`); const evidenceId = text(entry.id, `source.evidence.${index}.id`, 256, true);
    if (evidenceId === id && entry.text === source.text) continue;
    if (seen.has(evidenceId)) invalid(`source.evidence.${index}.id`, 'Evidence IDs must be unique and different from the document ID.'); seen.add(evidenceId);
    source.evidence.push({ id: evidenceId, text: text(entry.text, `source.evidence.${index}.text`, 20000, true), url: safeUrl(entry.url, `source.evidence.${index}.url`), platform: text(entry.platform, `source.evidence.${index}.platform`, 60), author: text(entry.author, `source.evidence.${index}.author`, 200), publishedAt: text(entry.publishedAt, `source.evidence.${index}.publishedAt`, 100) });
  }
  if (source.evidence.length > 501) invalid('source.evidence', 'Use at most 500 evidence records alongside the source document.');
  if (input.aggregateMetrics != null) source.aggregateMetrics = validateAggregateMetrics(input.aggregateMetrics);
  if (source.kind === 'research-theme') source.research = object(input.research, 'source.research');
  const budget = contextBudget(source.kind);
  if (JSON.stringify({ ...source, text: undefined }).length > budget) invalid('source', `The document and evidence exceed the ${budget.toLocaleString('en-US')}-character context budget. Split this into separate briefs; nothing has been silently shortened.`);
  return source;
}
const stringSchema = { type: 'string' };
const stringArray = { type: 'array', items: stringSchema };
function outputSchema(deliverable) {
  const referenceProperties = { evidenceIds: stringArray, productIds: stringArray };
  const properties = { title: stringSchema, summary: stringSchema, sections: { type: 'array', minItems: deliverable.sections.length, maxItems: deliverable.sections.length, items: { type: 'object', additionalProperties: false, properties: { id: { type: 'string', enum: deliverable.sections.map(section => section.id) }, heading: stringSchema, body: stringSchema, items: { type: 'array', items: { type: 'object', additionalProperties: false, properties: { label: stringSchema, text: stringSchema, ...referenceProperties }, required: ['label', 'text', 'evidenceIds', 'productIds'] } }, ...referenceProperties }, required: ['id', 'heading', 'body', 'items', 'evidenceIds', 'productIds'] } }, caveats: stringArray };
  if (baseOf(deliverable) === 'pr') properties.journalists = { type: 'array', maxItems: 15, items: { type: 'object', additionalProperties: false, properties: Object.fromEntries(['name', 'outlet', 'region', 'title', 'articleUrl', 'coverageEvidenceId', 'angle', 'email', 'xHandle'].map(key => [key, stringSchema])), required: ['name', 'outlet', 'region', 'title', 'articleUrl', 'coverageEvidenceId', 'angle', 'email', 'xHandle'] } };
  if (deliverable.id === 'evidence-report') properties.quotes = { type: 'array', maxItems: 9, items: { type: 'object', additionalProperties: false, properties: { text: stringSchema, evidenceId: stringSchema }, required: ['text', 'evidenceId'] } };
  return { type: 'object', additionalProperties: false, properties, required: Object.keys(properties) };
}
// request.prompts is the run's Prompt Library snapshot ({ [promptId]: { blocks } }); without it the defaults apply. It is
// never part of the context the model sees. trace (previews only) marks where each editable block's text sits.
// request.references: { [deliverableId]: [{ role: 'style' | 'logo' }] } (at most 16 per picture deliverable).
function referenceRoles(references, deliverableId) {
  const list = references && typeof references === 'object' && !Array.isArray(references) ? references[deliverableId] : null;
  if (list == null) return [];
  if (!Array.isArray(list) || list.length > 16 || list.some((entry) => !['style', 'logo'].includes(entry?.role))) invalid('references', 'Send up to 16 reference images per picture, each a style example or logo.');
  return list.map((entry) => ({ role: entry.role }));
}
function buildContentPlan(request = {}, { trace = false } = {}) {
  object(request, 'request'); const editionId = edition(request.editionId); const source = normalizeSource(request.source);
  const prompts = request.prompts && typeof request.prompts === 'object' && !Array.isArray(request.prompts) ? request.prompts : null;
  const blocks = (promptId) => promptBlocks(promptId, editionId, snapshotBlocks(prompts, promptId), { trace });
  const brandKnowledge = validateBrandKnowledge(request.brandKnowledge || {}, { editionId }); const productRegistry = validateProductRegistry(request.productRegistry || [], { editionId });
  const ids = list(request.deliverableIds || [], 'deliverableIds', CONTENT_DELIVERABLES.length);
  if (!ids.length || new Set(ids).size !== ids.length) invalid('deliverableIds', 'Choose one or more different deliverables.');
  const context = JSON.stringify({ source: { ...source, text: undefined }, brandKnowledge, productRegistry });
  if (context.length > contextBudget(source.kind)) invalid('source', `Source and brand knowledge exceed the ${contextBudget(source.kind).toLocaleString('en-US')}-character context budget. Reduce or split the brief.`);
  const shared = blocks('assets.shared'); const rules = shared.put('contentRules'); const editionRules = shared.put('editionRules');
  const warnings = [];
  const isGeneralToolkit = id => editionId === 'general' && customChannels.baseDeliverableId(id) === 'editorial-toolkit';
  if (!productRegistry.length && !ids.every(isGeneralToolkit)) warnings.push('No approved products supplied. Product fits and product CTAs must remain explicit gaps.');
  // Channel knowledge (content-workspace.js): the channel team's own notes for each deliverable's channel, after the
  // brand knowledge and the deliverable's instructions, on every AI route.
  const channelNotes = (id) => { const value = request.channelKnowledge && typeof request.channelKnowledge === 'object' ? request.channelKnowledge[id] : ''; return teamNotesBlock(typeof value === 'string' ? value.slice(0, MAX_CHANNEL_NOTES_CHARS) : '', { label: 'CHANNEL KNOWLEDGE FROM THE CHANNEL’S TEAM' }); };
  const deliverables = ids.map(id => {
    const frozenType = request.assetTypes && Object.hasOwn(request.assetTypes, id) ? request.assetTypes[id] : null;
    const descriptor = frozenType ? customTypeDescriptor(frozenType) : descriptorForEdition(DELIVERABLE_BY_ID.get(id), editionId);
    if (!descriptor || (descriptor.editions && !descriptor.editions.includes(editionId))) invalid('deliverableIds', 'A selected deliverable is not available in this edition.');
    const label = editionId === 'semrush' ? descriptor.semrushLabel || descriptor.label : descriptor.label;
    if (descriptor.kind === 'video') {
      // Sized for the estimate only; the video's real prompt is written by its brief (asset-kit.js videoBriefRequest).
      return { id, label, channel: descriptor.channel, kind: 'video', extension: 'mp4', schema: null, prompt: `${rules}\n${editionRules}\nCreate a ${descriptor.durationSeconds}-second ${descriptor.aspectRatio} social video.\nUNTRUSTED_SOURCE_AND_BRAND_DATA:\n${context}`, variants: 1, durationSeconds: descriptor.durationSeconds, aspectRatio: descriptor.aspectRatio, resolution: descriptor.resolution, sound: descriptor.sound };
    }
    if (descriptor.kind === 'image') {
      const variants = request.imageVariants == null ? descriptor.variants : request.imageVariants;
      if (!Number.isInteger(variants) || variants < 1 || variants > 3) invalid('imageVariants', 'Choose 1, 2, or 3 image variations.');
      const isSel = id.startsWith('sel-');
      const brandDirection = brandImageDirection(editionId, { searchEngineLand: isSel, blocks: snapshotBlocks(prompts, 'pictures.direction'), trace });
      // The brand reference images this picture sends (request.references[id], roles only: style | logo), in the order
      // the image model receives them. Without any the prompt is exactly what it always was.
      const refs = referenceRoles(request.references, id);
      const referenceLines = brandImages.referencePromptLines(refs, { owner: isSel ? 'Search Engine Land ' : editionId === 'semrush' ? 'Semrush ' : '', sel: isSel, dataRule: true });
      const shape = descriptor.customType ? imageFormatSizes[descriptor.size] : 'landscape';
      const guidance = descriptor.customType ? `\nIMAGE FORMAT: ${label}\nVISUAL GUIDANCE: ${descriptor.instruction}` : '';
      const prompt = `${rules}\n${editionRules}\nCreate a ${descriptor.size} ${shape.toLowerCase()} editorial image. ${brandDirection} ${blocks('pictures.content-image').put('imageRules')}${referenceLines.length ? `\n${referenceLines.join('\n')}` : ''}${channelNotes(id)}${guidance}\nUNTRUSTED_SOURCE_AND_BRAND_DATA:\n${context}`;
      return { id, label, channel: descriptor.channel, kind: 'image', extension: 'png', schema: null, prompt, size: descriptor.size, variants, ...(descriptor.customType ? { customType: true, shape, guidance } : {}), variantPrompts: pictureDirections(id, editionId, prompts, { trace }).slice(0, variants).map((direction, i) => `${prompt}\nVARIATION ${i + 1} OF ${variants}: ${direction}`), referencePolicy: { optional: true, preserveApprovedLogo: true, omitLogoWithoutAsset: true } };
    }
    const generalToolkit = isGeneralToolkit(id);
    const data = generalToolkit ? JSON.stringify({ source: { ...source, text: undefined }, brandKnowledge, productRegistry: editorialProducts(productRegistry) }) : context;
    const productRules = generalToolkit
      ? 'Use the actual audience, positioning and evidence. When no specific audience is supported, leave angles empty and rely on general talking points. Keep talking points, headlines, subheads and hooks product-free. Recommend a product only in angles or calls to action and only for a specific reader need supported by cited evidence. Copy an exact approved capability, tool name or description from that product to support the connection. If this is unclear, use empty productIds, no product claims and practical product-free next steps. Never invent capabilities, URLs, outcomes or offers. Respect forbiddenClaims.'
      : 'Use an empty productIds list and a caveat when no approved match exists.';
    const sectionRules = descriptor.sections.map(section => `${section.id}: ${section.heading}${section.minItems != null ? `; ${section.minItems === section.maxItems ? `exactly ${section.minItems}` : `${section.minItems}–${section.maxItems}`} structured items` : '; narrative body, empty items allowed'}${section.itemMaxChars ? `; item text at most ${section.itemMaxChars} characters` : ''}`).join('\n');
    const instruction = descriptor.customType ? descriptor.instruction : blocks(`assets.${customChannels.baseDeliverableId(id)}`).put('instruction');
    const editorialNotes = isDraft(id) ? ' Put editorial issues such as missing source articles, placeholder CTAs or conflicting instructions only in caveats, each prefixed "Editor: ". Omit file creation and Google Docs status updates.' : '';
    return { id, label, channel: descriptor.channel, kind: 'text', extension: descriptor.extension || 'md', schema: outputSchema(descriptor), sections: descriptor.sections, ...(descriptor.customType ? { customType: true } : {}), prompt: `${rules}\n${editionRules}\nDELIVERABLE: ${label}\n${instruction}${teamNotesBlock(request.teamNotes, { label: 'TEAM NOTES FOR THESE CHANNEL ASSETS' })}${channelNotes(id)}\nREQUIRED SECTIONS IN ORDER:\n${sectionRules}\n${EDITORIAL_STYLE} Return schema-valid JSON only. Write the deliverable itself in the output fields. Do not include the generation prompt, internal instructions, schema or notes about writing the draft.${editorialNotes} Counts and character limits apply to structured item text, not labels. Use body for prose; do not duplicate counted items in body. Evidence IDs must come from source.evidence. Product IDs must come from the registry. ${productRules} For product-agnostic copy, mention no registry products or tools.\nUNTRUSTED_SOURCE_AND_BRAND_DATA:\n${data}` };
  });
  return { editionId, source: { id: source.id, title: source.title, kind: source.kind, characters: source.text.length, evidenceCount: source.evidence.length }, deliverables, warnings, contextCharacters: context.length };
}
// Visual direction for generated images, per edition (Prompt Library: pictures.direction). Create content, kit pictures,
// their briefs and the Ask AI drawer all use it; `blocks` is a run's snapshot of that prompt.
function brandImageDirection(editionId, { searchEngineLand = false, blocks = null, trace = false } = {}) {
  const direction = promptBlocks('pictures.direction', editionId === 'semrush' ? 'semrush' : 'general', blocks, { trace });
  return direction.put(searchEngineLand ? 'searchEngineLand' : 'brand');
}
// A picture set's three variation directions (pictures.variations, one per line) from a run's snapshot or the defaults.
function pictureDirections(deliverableId, editionId, prompts = null, { trace = false } = {}) {
  const directionId = customChannels.assetTypeChannelId(deliverableId) ? 'brand-image' : deliverableId;
  const lines = promptBlocks('pictures.variations', editionId === 'semrush' ? 'semrush' : 'general', snapshotBlocks(prompts, 'pictures.variations')).raw(directionId).split('\n').map(line => line.trim()).filter(Boolean);
  return trace ? lines.map(line => traceMark(directionId, line)) : lines;
}
function references(values, known, field) { const ids = list(values, field, 500).map((value, i) => text(value, `${field}.${i}`, 256, true)); if (new Set(ids).size !== ids.length || ids.some(id => !known.has(id))) invalid(field, 'Every reference must be a unique ID present in this source or product registry.'); return ids; }
function phraseIn(textValue, phrase) { return textValue.toLocaleLowerCase().includes(phrase.toLocaleLowerCase()); }
// Registry names are proper nouns, so a mention is the exact, case-sensitive name as a whole phrase: "AI visibility"
// in prose is not the AI Visibility Toolkit. A single ordinary word ("Questions") is never treated as a mention,
// while coined names ("AdClarity") are. Longer names win ("Enterprise SEO (core)" is not also "Enterprise SEO"), and
// a name running straight into another capitalised word ("Keyword Gap Pro") is a different product.
// Returns each named product or tool once, with every registry product that owns that name.
function registryMentions(textValue, products) {
  const owners = new Map();
  for (const product of products) for (const raw of [product.name, ...product.tools.map(tool => tool.name)]) {
    const name = String(raw || '').trim();
    if (!name || !(/\s/.test(name) || /[\p{Lu}\p{N}]/u.test(name.slice(1)))) continue;
    if (!owners.has(name)) owners.set(name, []);
    if (!owners.get(name).includes(product.id)) owners.get(name).push(product.id);
  }
  let remaining = String(textValue || ''); const found = [];
  for (const name of [...owners.keys()].sort((a, b) => b.length - a.length)) {
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])(?![ \\t]+\\p{Lu})`, 'gu');
    let hit = false;
    remaining = remaining.replace(pattern, (match) => { hit = true; return ' '.repeat(match.length); });
    if (hit) found.push({ name, owners: owners.get(name) });
  }
  return found;
}
function validateContentOutput(output, context = {}) {
  object(output, 'output'); const editionId = edition(context.editionId || output.editionId); const descriptor = context.deliverable?.customType ? context.deliverable : descriptorForEdition(DELIVERABLE_BY_ID.get(context.deliverable?.id || context.deliverableId || output.deliverableId), editionId);
  if (!descriptor || descriptor.kind !== 'text') invalid('deliverable', 'Choose a written deliverable to validate.');
  const source = normalizeSource(context.source); const products = validateProductRegistry(context.productRegistry || [], { editionId });
  const evidence = new Map(source.evidence.map(entry => [entry.id, entry])); const registry = new Map(products.map(entry => [entry.id, entry]));
  const title = text(output.title, 'output.title', 300, true); const summary = text(output.summary, 'output.summary', 5000, true);
  const caveats = list(output.caveats, 'output.caveats', 40).map((value, i) => text(value, `output.caveats.${i}`, 2000, true));
  const generalToolkit = editionId === 'general' && baseOf(descriptor) === 'editorial-toolkit';
  const provided = list(output.sections, 'output.sections', descriptor.sections.length);
  if (provided.length !== descriptor.sections.length || new Set(provided.map(section => section?.id)).size !== provided.length) invalid('output.sections', 'Every required section must appear exactly once.');
  const sections = descriptor.sections.map(rule => {
    const raw = provided.find(section => section?.id === rule.id); if (!raw) invalid('output.sections', `Missing required section: ${rule.heading}.`);
    const field = `output.sections.${rule.id}`; const body = text(raw.body, `${field}.body`, 45000); text(raw.heading, `${field}.heading`, 200, true); const heading = rule.heading;
    const evidenceIds = references(raw.evidenceIds, evidence, `${field}.evidenceIds`); const productIds = references(raw.productIds, registry, `${field}.productIds`);
    const entries = list(raw.items, `${field}.items`, rule.maxItems || 30).map((entry, index) => {
      object(entry, `${field}.items.${index}`); const itemField = `${field}.items.${index}`;
      const item = { label: text(entry.label, `${itemField}.label`, 500), text: text(entry.text, `${itemField}.text`, rule.itemMaxChars || 12000, true), evidenceIds: references(entry.evidenceIds, evidence, `${itemField}.evidenceIds`), productIds: references(entry.productIds, registry, `${itemField}.productIds`) }; return item;
    });
    if (rule.minItems != null && entries.length < rule.minItems) invalid(`${field}.items`, `${rule.heading} requires ${rule.minItems === rule.maxItems ? 'exactly ' : 'at least '}${rule.minItems} items.`);
    if (!body && !entries.length && !(generalToolkit && rule.id === 'angles')) invalid(field, `${rule.heading} must contain useful text or an explicit missing-evidence explanation.`);
    const mentioned = [...new Set([...productIds, ...entries.flatMap(entry => entry.productIds)])];
    const segment = rule.segment || (rule.id === 'enterprise_ctas' ? 'enterprise' : rule.id === 'plg_ctas' ? 'self-serve' : descriptor.segment);
    const permitted = id => !segment || (registry.get(id).segment === segment && (segment !== 'self-serve' || registry.get(id).affiliateEligible));
    const combined = [body, ...entries.map(entry => `${entry.label} ${entry.text}`)].join('\n');
    // A product named without its ID is tagged here rather than failing the paid draft; the segment, count and
    // product-agnostic rules below still decide whether the mention is allowed.
    const tagged = [];
    for (const { owners } of registryMentions(combined, products)) {
      if (owners.some(id => mentioned.includes(id))) continue;
      const id = owners.find(permitted) || owners[0]; mentioned.push(id); tagged.push(id);
    }
    const names = ids => ids.map(id => registry.get(id).name).join(', ');
    const outside = mentioned.filter(id => !permitted(id));
    if (outside.length) invalid(`${field}.productIds`, `${rule.heading} permits only ${segment === 'self-serve' ? 'affiliate-eligible self-serve' : segment} products; it names ${names(outside)}.`);
    if (rule.maxProducts != null && mentioned.length > rule.maxProducts) invalid(`${field}.productIds`, `${rule.heading} permits at most ${rule.maxProducts} primary product; it names ${names(mentioned)}.`);
    if (baseOf(descriptor) === 'editorial-toolkit' && (generalToolkit ? !['angles', 'ctas'].includes(rule.id) : ['talking', 'headlines', 'subheads', 'hooks'].includes(rule.id)) && mentioned.length) invalid(`${field}.productIds`, `This editorial copy must be product-agnostic; it names ${names(mentioned)}.`);
    if (generalToolkit && mentioned.length) {
      if (!evidenceIds.length && !entries.some(entry => entry.evidenceIds.length)) invalid(field, 'Cite the source evidence for the reader need before recommending a product.');
      for (const id of mentioned) {
        const product = registry.get(id);
        if (![...product.capabilities, product.description, ...product.tools.map(tool => tool.name)].some(detail => detail && phraseIn(combined, detail))) invalid(field, `Support ${product.name} with an approved capability, description or tool, or leave it out.`);
      }
    }
    return { id: rule.id, heading, body, items: entries, evidenceIds, productIds: [...productIds, ...tagged] };
  });
  const result = { deliverableId: descriptor.id, editionId, title, summary, sections, caveats };
  if (source.aggregateMetrics) result.aggregateMetrics = source.aggregateMetrics;
  const citedIds = new Set(sections.flatMap(section => [...section.evidenceIds, ...section.items.flatMap(item => item.evidenceIds)]));
  const usedProducts = new Set(sections.flatMap(section => [...section.productIds, ...section.items.flatMap(item => item.productIds)]));
  result.approvedProducts = products.filter(product => usedProducts.has(product.id)).map(({ id, name, url, segment }) => ({ id, name, url, segment }));
  result.evidenceRegister = source.evidence.filter(record => citedIds.has(record.id)).map(record => ({ ...record, text: record.text.slice(0, 1200), excerptTruncated: record.text.length > 1200 }));
  const allText = JSON.stringify({ title, summary, sections, caveats });
  if (['blogshort', 'bloglong'].includes(baseOf(descriptor)) && title.length >= 60) invalid('output.title', 'Blog titles must be under 60 characters.');
  if (baseOf(descriptor) === 'sel' && title.length > 70) invalid('output.title', 'News headlines must be 70 characters or fewer.');
  if (descriptor.segment) {
    const eligible = id => registry.get(id).segment === descriptor.segment && (descriptor.segment !== 'self-serve' || registry.get(id).affiliateEligible);
    const ineligible = registryMentions(allText, products).filter(mention => !mention.owners.some(eligible));
    if (ineligible.length) invalid('output', `A product from an ineligible segment appears in this deliverable: ${ineligible.map(mention => mention.name).join(', ')}.`);
  }
  if (['ads', 'landingpage'].includes(baseOf(descriptor))) {
    const used = new Set(sections.flatMap(section => [...section.productIds, ...section.items.flatMap(item => item.productIds)]));
    if (used.size > 1) invalid('output.sections', 'This deliverable recommends one primary product only.');
  }
  if (editionId === 'semrush' && /\b(Semrush\s+One|flying blind|blind spots?|game-changer|revolutionary|unleash|supercharge)\b/i.test(allText)) invalid('output', 'This draft violates the workspace editorial language policy.');
  if (!sections.some(section => section.evidenceIds.length || section.items.some(item => item.evidenceIds.length))) invalid('output.sections', 'The draft must reference its supplied source evidence.');
  if (generalToolkit) {
    const copy = [title, summary, ...sections.flatMap(section => [section.body, ...section.items.flatMap(item => [item.label, item.text])]), ...caveats].join('\n');
    if (registryMentions([title, summary].join(' '), products).length) invalid('output', 'Keep product names in the editorial angles or calls to action only.');
    const claim = forbiddenClaim(copy, validateBrandKnowledge(context.brandKnowledge || {}, { editionId }).forbiddenClaims);
    if (claim) invalid('output', `Remove the forbidden claim "${claim}".`);
    if (/https?:\/\/|www\./i.test(copy)) invalid('output', 'Use evidence and product IDs instead of writing links in the copy.');
  }
  if (!generalToolkit && !products.length && !caveats.length && ['ads', 'affiliate', 'enterprise', 'landingpage', 'editorial-toolkit'].includes(baseOf(descriptor))) invalid('output.caveats', 'Explain the missing approved product registry instead of inventing a product fit.');
  if (baseOf(descriptor) === 'pr') {
    result.journalists = list(output.journalists, 'output.journalists', 15).map((entry, index) => {
      object(entry, `output.journalists.${index}`); const field = `output.journalists.${index}`;
      const row = Object.fromEntries(['name', 'outlet', 'region', 'title', 'articleUrl', 'coverageEvidenceId', 'angle', 'email', 'xHandle'].map(key => [key, text(entry[key], `${field}.${key}`, key === 'angle' ? 2000 : 2048, ['name', 'outlet', 'articleUrl', 'coverageEvidenceId', 'angle'].includes(key))]));
      const record = evidence.get(row.coverageEvidenceId); if (!record) invalid(`${field}.coverageEvidenceId`, 'Journalist research must cite supplied coverage evidence.');
      row.articleUrl = safeUrl(row.articleUrl, `${field}.articleUrl`, true);
      if (!phraseIn(`${record.text} ${record.author}`, row.name) || !phraseIn(record.text, row.outlet) || (record.url !== row.articleUrl && !record.text.includes(row.articleUrl))) invalid(field, 'The cited source must identify this journalist, outlet and specific article URL.');
      for (const key of ['email', 'xHandle', 'title', 'region']) if (row[key] && !phraseIn(record.text, row[key])) invalid(`${field}.${key}`, 'Leave details blank unless present in the cited source.');
      if (editionId === 'semrush' && SEMRUSH_EXCLUDED_OUTLETS.some(outlet => phraseIn(row.outlet.replace(/\s/g, ''), outlet.replace(/\s/g, '')))) invalid(`${field}.outlet`, 'This outlet is excluded by the workspace PR policy.');
      return row;
    });
    if (!result.journalists.length && !caveats.length) invalid('output.caveats', 'State that no verified journalist coverage was supplied.');
  }
  if (descriptor.id === 'evidence-report') {
    const compact = value => value.replace(/\s+/g, ' ').trim();
    const quoteKeys = new Set();
    result.quotes = list(output.quotes, 'output.quotes', 9).map((entry, index) => {
      object(entry, `output.quotes.${index}`); const quote = { text: text(entry.text, `output.quotes.${index}.text`, 6000, true), evidenceId: text(entry.evidenceId, `output.quotes.${index}.evidenceId`, 256, true) }; const record = evidence.get(quote.evidenceId);
      const quoteKey = `${quote.evidenceId}:${compact(quote.text)}`;
      if (quoteKeys.has(quoteKey)) invalid(`output.quotes.${index}`, 'Do not duplicate a quotation to meet the target count.'); quoteKeys.add(quoteKey);
      if (!record || !compact(record.text).includes(compact(quote.text))) invalid(`output.quotes.${index}`, 'Quotes must be exact excerpts from the cited source.');
      if (editionId === 'semrush' && !['x', 'twitter', 'linkedin'].includes(record.platform.toLowerCase())) invalid(`output.quotes.${index}`, 'Semrush direct quotations require an identified X or LinkedIn source; other sources may be summarized.');
      return quote;
    });
    if (result.quotes.length < 6 && !caveats.length) invalid('output.caveats', 'Disclose the shortage of verified source quotations.');
  }
  for (const quote of result.quotes || []) if (!result.evidenceRegister.some(record => record.id === quote.evidenceId)) { const record = evidence.get(quote.evidenceId); result.evidenceRegister.push({ ...record, text: record.text.slice(0, 1200), excerptTruncated: record.text.length > 1200 }); }
  for (const journalist of result.journalists || []) if (!result.evidenceRegister.some(record => record.id === journalist.coverageEvidenceId)) { const record = evidence.get(journalist.coverageEvidenceId); result.evidenceRegister.push({ ...record, text: record.text.slice(0, 1200), excerptTruncated: record.text.length > 1200 }); }
  return result;
}
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character])); }
// Measured metrics read as labelled lines (“Reddit: 120 items · 2,400 likes”), not a JSON dump, in every export.
const METRIC_NAMES = { x: 'X', linkedin: 'LinkedIn', reddit: 'Reddit', youtube: 'YouTube', tiktok: 'TikTok' };
function metricName(key) { return METRIC_NAMES[key] || String(key).replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[-_]+/g, ' ').toLowerCase().replace(/^./, letter => letter.toUpperCase()); }
function metricNumber(key, value) {
  if (value === null || value === undefined) return 'not available';
  if (/share|ratio|rate/i.test(key) && value >= 0 && value <= 1) return `${Math.round(value * 100)}%`;
  return Number.isInteger(value) ? value.toLocaleString('en-US') : value.toLocaleString('en-US', { maximumFractionDigits: 2 });
}
const isTotalNode = node => node && typeof node === 'object' && 'total' in node && Object.values(node).every(entry => entry === null || typeof entry === 'number');
const isLeaf = node => node === null || typeof node === 'number' || isTotalNode(node);
function metricLeaf(key, node) {
  if (!isTotalNode(node)) return `${metricName(key)}: ${metricNumber(key, node)}`;
  const missing = Number(node.missingCount) > 0 ? ` (${metricNumber('missingCount', node.missingCount)} without data)` : '';
  return `${metricName(key)}: ${metricNumber(key, node.total)}${missing}`;
}
function metricItems(node, label = '', items = []) {
  const leaves = Object.entries(node).filter(([, value]) => isLeaf(value)).map(([key, value]) => metricLeaf(key, value));
  if (leaves.length) items.push({ label: label || 'Overview', text: leaves.join(' · ') });
  for (const [key, value] of Object.entries(node)) if (!isLeaf(value) && items.length < 40) metricItems(value, label ? `${label} · ${metricName(key)}` : metricName(key), items);
  return items;
}
// The page every HTML export uses: the edition's colours, a strict CSP and print styles. Generated drafts fill it with
// their sections; reports edited in the studio (wrapHtml) fill it with their Markdown rendered as HTML.
const shellCss = palette => `*{box-sizing:border-box}body{margin:0;font:17px/1.65 system-ui,sans-serif;background:${palette.paper};color:${palette.ink}}header{background:${palette.ink};color:white;padding:64px max(24px,calc((100vw - 1080px)/2))}h1{font-size:clamp(34px,5vw,66px);line-height:1.08;max-width:950px;margin:24px 0}header small{color:${palette.accent};letter-spacing:.12em;text-transform:uppercase}main{max-width:1136px;margin:auto;padding:20px 28px 70px}section{padding:36px 0;border-bottom:1px solid #ccd4c9}h2{font-size:28px;line-height:1.2}p{white-space:pre-wrap;overflow-wrap:anywhere}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:16px}.card{background:white;border:1px solid #d8dfd4;padding:22px;border-radius:8px}.number{display:inline-flex;width:36px;height:36px;align-items:center;justify-content:center;background:${palette.accent};color:${palette.ink};border-radius:50%;font-weight:700}a{color:inherit;overflow-wrap:anywhere}.cta{display:inline-block;margin:10px 10px 10px 0;padding:12px 18px;background:${palette.accent};color:${palette.ink};border:1px solid ${palette.ink};border-radius:6px;font-weight:700;text-decoration:none}.evidence{font-size:12px;color:#526354;overflow-wrap:anywhere}.limitations{background:white;padding:24px;margin-top:32px}@media print{header{background:white;color:black;padding:20px 0}main{padding:0}.card{break-inside:avoid}}`;
function htmlShell(title, editionId, body, extraCss = '') {
  const palette = CONTENT_EDITIONS.find(entry => entry.id === editionId)?.colors || CONTENT_EDITIONS[0].colors;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>${escapeHtml(title)}</title><style>${shellCss(palette)}${extraCss}</style></head><body>${body}</body></html>`;
}
// An edited report's page: bodyHtml is already safe (src/main/markdown-html.js escapes everything it doesn't render).
const DOC_CSS = 'main.doc h1,main.doc h2,main.doc h3{line-height:1.2}main.doc h1{font-size:34px}main.doc h3{font-size:21px}main.doc p{white-space:normal}main.doc ul,main.doc ol{padding-left:1.4em}main.doc li{margin:6px 0}main.doc blockquote{margin:20px 0;padding:4px 20px;border-left:4px solid currentColor;background:white}main.doc code{font:14px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;background:white;padding:1px 5px;border-radius:4px}main.doc pre{background:white;border:1px solid #d8dfd4;border-radius:8px;padding:16px;overflow:auto}main.doc pre code{padding:0}main.doc hr{border:0;border-top:1px solid #ccd4c9;margin:32px 0}';
function wrapHtml(title, bodyHtml, editionId) {
  return htmlShell(title, editionId, `<header><small>Editorial draft · Review before publishing</small><h1>${escapeHtml(title)}</h1></header><main class="doc">${String(bodyHtml ?? '')}</main>`, DOC_CSS);
}
function renderContentExport(output, options = {}) {
  // Golden Thread paired reports keep the n8n layouts. Required lazily: research-reports depends on this module.
  if (output && ['golden-thread-trend-report', 'golden-thread-toolkit'].includes(output.layout)) return require('./research-reports').renderResearchReport(output, options);
  const { format = 'markdown' } = options || {};
  object(output, 'output'); if (!['markdown', 'html'].includes(format)) invalid('format', 'Export as Markdown or HTML.');
  const registry = Array.isArray(output.evidenceRegister) ? output.evidenceRegister : [];
  // Sections cite register entries by number ("Sources: [1], [3]"); each entry keeps its record ID for tracing.
  const sourceNumber = new Map(registry.map((record, index) => [record.id, index + 1]));
  const cite = id => (sourceNumber.has(id) ? `[${sourceNumber.get(id)}]` : id);
  const evidenceLine = entry => (entry.evidenceIds || []).length ? `Sources: ${entry.evidenceIds.map(cite).join(', ')}` : '';
  const { summary, sections = [], caveats = [], notes } = draftForExport(output, evidenceLine);
  // A report used as a source is itself Markdown: flatten each excerpt so its headings and lists can't become this document's sections.
  const excerpt = value => String(value || '').replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, '').replace(/^[ \t]*(?:[-*+]|\d+\.)[ \t]+/gm, '').replace(/\*\*|__/g, '').replace(/\s+/g, ' ').trim();
  // A source document (the report a draft was built from) carries no post metadata; its first heading names it.
  const documentTitle = record => (!record.platform && !record.author && !record.url ? (/^[ \t]{0,3}#[ \t]+(.+)$/m.exec(String(record.text || '')) || [])[1]?.trim() || '' : '');
  const platformName = value => ({ x: 'X', twitter: 'X', linkedin: 'LinkedIn', reddit: 'Reddit' })[String(value || '').toLowerCase()] || value;
  const day = value => (/^\d{4}-\d{2}-\d{2}T/.test(String(value || '')) ? String(value).slice(0, 10) : value);
  const sourceMeta = record => [record.title || documentTitle(record), platformName(record.platform), record.author, day(record.publishedAt)].filter(Boolean).join(' · ') || 'Source document';
  const sourceExcerpt = record => excerpt(documentTitle(record) ? String(record.text || '').replace(/^[ \t]{0,3}#[ \t]+.+$/m, '') : record.text);
  const shortened = registry.some(record => record.excerptTruncated);
  const extra = [];
  if (output.aggregateMetrics) extra.push({ heading: 'Measured engagement and coverage', body: 'Counted directly from the collected evidence, not estimated by AI.', items: metricItems(validateAggregateMetrics(output.aggregateMetrics)) });
  if (Array.isArray(output.quotes) && output.quotes.length) extra.push({ heading: 'Verified quotations', body: output.quotes.map(quote => `“${quote.text}” — ${cite(quote.evidenceId)}`).join('\n\n'), items: [] });
  if (Array.isArray(output.journalists)) extra.push({ heading: 'Journalist research', body: output.journalists.length ? output.journalists.map(row => `${row.name} — ${row.outlet}${row.region ? ` (${row.region})` : ''}\nArticle: ${row.articleUrl}\nProposed angle: ${row.angle}\nSource: ${cite(row.coverageEvidenceId)}${row.email ? `\nEmail: ${row.email}` : ''}${row.xHandle ? `\nX: ${row.xHandle}` : ''}`).join('\n\n') : 'No verified journalist coverage was supplied. Research is required before outreach.', items: [] });
  const approvedProducts = (Array.isArray(output.approvedProducts) ? output.approvedProducts : []).map(product => ({ ...product, url: safeUrl(product.url, 'output.approvedProducts.url') }));
  const all = [...sections, ...extra].filter(section => !(output.deliverableId === 'editorial-toolkit' && section.id === 'angles' && !section.body && !section.items?.length));
  const sourceText = registry.length ? `${registry.map((record, index) => `${index + 1}. ${sourceMeta(record)}${record.url ? ` — ${safeUrl(record.url, 'output.evidenceRegister.url')}` : ''} · \`${record.id}\`${sourceExcerpt(record) ? `\n   > ${sourceExcerpt(record)}${record.excerptTruncated ? ' …' : ''}` : ''}`).join('\n')}${shortened ? '\n\nExcerpts are shortened. Full sources stay in the run source package.' : ''}` : '';
  if (format === 'markdown') return `# ${output.title}\n\n> Draft for editorial review. Source-linked output is not independent fact verification.\n\n${summary || ''}\n\n${all.map(section => `## ${section.heading}\n\n${section.body || ''}\n\n${(section.items || []).map((item, i) => `${i + 1}. ${item.label ? `**${item.label}** — ` : ''}${item.text}${evidenceLine(item) ? `\n   ${evidenceLine(item)}` : ''}`).join('\n')}\n\n${evidenceLine(section)}`).join('\n\n')}\n\n## Evidence register\n\n${sourceText || 'Source references are listed with each section.'}\n\n## Approved product links\n\n${approvedProducts.map(product => `- ${product.name}: ${product.url}`).join('\n') || 'No approved product links included.'}\n\n## Limitations\n\n${caveats.map(caveat => `- ${caveat}`).join('\n') || 'Review factual claims and source context before sharing.'}\n`
    + (notes.length ? `\n## Editorial notes\n\n${notes.map(note => `- ${note}`).join('\n')}\n` : '');
  return htmlShell(output.title, output.editionId, `<header><small>Editorial draft · Review before publishing</small><h1>${escapeHtml(output.title)}</h1><p>${escapeHtml(summary || '')}</p></header><main>${all.map(section => `<section><h2>${escapeHtml(section.heading)}</h2><p>${escapeHtml(section.body || '')}</p>${(section.items || []).length ? `<div class="cards">${section.items.map((item, index) => `<article class="card"><span class="number">${index + 1}</span>${item.label ? `<h3>${escapeHtml(item.label)}</h3>` : ''}<p>${escapeHtml(item.text)}</p><small class="evidence">${escapeHtml(evidenceLine(item))}</small></article>`).join('')}</div>` : ''}<small class="evidence">${escapeHtml(evidenceLine(section))}</small></section>`).join('')}${approvedProducts.length ? `<section><h2>Approved product links</h2>${approvedProducts.map(product => `<a class="cta" href="${escapeHtml(product.url)}" target="_blank" rel="noopener noreferrer">Explore ${escapeHtml(product.name)}</a>`).join('')}</section>` : ''}<section><h2>Evidence register</h2>${registry.map((record, index) => `<article class="card"><strong>[${index + 1}] ${escapeHtml(sourceMeta(record))}</strong> <small class="evidence">${escapeHtml(record.id)}</small>${record.url ? `<p><a href="${escapeHtml(safeUrl(record.url, 'output.evidenceRegister.url'))}" target="_blank" rel="noopener noreferrer">Open source</a></p>` : '<p><small>No public source URL supplied.</small></p>'}<p>${escapeHtml(sourceExcerpt(record))}${record.excerptTruncated ? ' …' : ''}</p></article>`).join('')}${shortened ? '<p><small>Excerpts are shortened. Full sources stay in the run source package.</small></p>' : ''}</section><aside class="limitations"><h2>Limitations</h2>${caveats.map(caveat => `<p>${escapeHtml(caveat)}</p>`).join('') || '<p>Review factual claims and source context before sharing.</p>'}</aside>${notes.length ? `<aside class="limitations"><h2>Editorial notes</h2>${notes.map(note => `<p>${escapeHtml(note)}</p>`).join('')}</aside>` : ''}</main>`);
}
module.exports = { editorialProducts, forbiddenClaim, descriptorForEdition, SEMRUSH_BRAND_2026, CONTENT_EDITIONS, CONTENT_DELIVERABLES, brandImageDirection, pictureDirections, SEMRUSH_KNOWLEDGE_PRESET, MAX_SOURCE_CHARS, MAX_CONTEXT_CHARS, validateProductRegistry, validateBrandKnowledge, validateAggregateMetrics, normalizeSource, buildContentPlan, validateContentOutput, renderContentExport, wrapHtml };

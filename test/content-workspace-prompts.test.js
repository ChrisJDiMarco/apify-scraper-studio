import { afterEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import workspaceModule from '../src/main/content-workspace.js';
import content from '../src/shared/content-studio.js';
import fixture from './helpers/research-ai-fixture.js';
const { createContentWorkspace } = workspaceModule;
const { researchOutput } = fixture;
const template = require('../src/shared/prompt-template');

// Prompt Library through the content workspace (SPEC-2 §A): saved versions, run snapshots, previews, test runs, retries.
const roots = [];
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true }); });
const sourceRows = (count) => Array.from({ length: count }, (_, i) => ({ id: `source-${i}`, externalId: String(i), platform: 'x', author: `person${i}`, type: 'post', text: `Reporting problem ${i}: dashboards take too much manual work.`, url: `https://x.com/person${i}/status/${i + 1}`, publishedAt: '2026-09-20T12:00:00Z', raw: { likeCount: 100, replyCount: 20, retweetCount: 10, quoteCount: 3, bookmarkCount: 5, viewCount: 1000 } }));
const program = { id: 'program-a', name: 'Weekly research', sourceGroups: [{ platform: 'x', targets: ['researcher'] }], window: { startDate: '2026-09-20', endDate: '2026-09-26' }, budgets: { collectionUsd: 1, aiUsd: 10 } };
function contentOutput(request) {
  const sectionIds = request.schema.properties.sections.items.properties.id.enum;
  const descriptor = content.CONTENT_DELIVERABLES.find((d) => d.kind === 'text' && JSON.stringify(d.sections.map((s) => s.id)) === JSON.stringify(sectionIds));
  const evidenceIds = descriptor.customType ? [JSON.parse(request.prompt.split('\nUNTRUSTED_SOURCE_AND_BRAND_DATA:\n').at(-1)).source.id] : [];
  return { title: 'Reporting workflow evidence', summary: 'The sample describes manual reporting work.', sections: descriptor.sections.map((section) => ({ id: section.id, heading: section.heading, body: 'Text.', items: section.minItems ? Array.from({ length: section.minItems }, (_, i) => ({ label: `Item ${i + 1}`, text: 'Short item.', evidenceIds: [], productIds: [] })) : [], evidenceIds, productIds: [] })), caveats: [] };
}
function harness({ role = 'admin', aiProvider = 'claude', fail = () => false } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'content-workspace-prompts-')); roots.push(root);
  const calls = []; const jobs = []; const items = sourceRows(12); const caller = { role };
  const runAI = async (request) => {
    calls.push(request);
    if (fail(request)) throw Object.assign(new Error('Fixture failure.'), { costUsd: 0 });
    return { output: researchOutput(request) || contentOutput(request), receipt: { costUsd: 0.02, requestedModel: request.model || 'claude-opus-5-5' } };
  };
  const api = createContentWorkspace({ root, runAI, getDatasets: () => [{ id: 'dataset-a', name: 'Example source', platform: 'x', itemCount: items.length }], readDataset: async () => ({ items }), actor: () => ({ id: 'id-sam', name: 'Sam' }), getCallerRole: () => caller.role, trackJob: (job) => { const row = { ...job, status: 'running' }; jobs.push(row); return { finish: (patch) => Object.assign(row, patch), fail: () => { row.status = 'failed'; }, cancelled: () => false }; }, capabilities: () => ({ aiProvider, textModel: 'claude-opus-5-5' }) });
  return { api, root, calls, jobs, caller };
}
const input = (h, runId) => JSON.parse(fs.readFileSync(path.join(h.root, 'runs', runId, 'input.json'), 'utf8'));
// Only the prompts that write channel assets (words, pictures, video) can be saved over; research, reports, Ask AI and
// the data tools are set by the studio.
const SOCIAL = 'LinkedIn 120–180 words with one CTA. X: 5–7 posts under 280 characters. Facebook 80–120 words, at most two hashtags.';
const EMPTY = 'Return an empty list when nothing in this batch is a real trend.';
const OUTLIER = 'OUTLIER RULE: When a viral post has nothing to do with {{outlier}}, set themeId to null and confidence to 0.0.';
const STUDIO_SET = 'This prompt is set by the studio. Only the prompts that write channel assets can be changed.';

describe('Prompt Library in the content workspace', () => {
  it('creates editable generic starters in a Semrush channel and supports a custom-only channel', async () => {
    const h = harness();
    await h.api.withWorkspace('semrush', async () => {
      const legacy = h.api.saveCustomChannel({ name: 'Legacy channel', formats: ['backlinko'] }).channel;
      const channel = h.api.saveCustomChannel({ name: 'Podcast', starterIds: ['script', 'article'] }).channel;
      const blank = h.api.saveCustomChannel({ name: 'Interviews', starterIds: [] }).channel;
      expect(h.api.saveCustomChannel({ channelId: legacy.id, name: 'Legacy renamed' }).channel.formats).toEqual(['backlinko']);
      const settings = await h.api.readChannelSettings({ channelId: channel.id });
      expect(settings.formats).toEqual([]);
      expect(settings.prompts).toEqual([]);
      expect(settings.assetTypes.map(type => type.name)).toEqual(['Script', 'Article']);
      const [script] = settings.assetTypes;
      expect(h.api.saveChannelAssetType({ ...script, assetTypeId: script.id, name: 'Podcast script' }).assetType.name).toBe('Podcast script');
      expect(await h.api.readChannelSettings({ channelId: blank.id })).toMatchObject({ assetTypes: [], formats: [] });
      expect(h.api.publicState().customChannels.map(row => row.id)).toEqual([legacy.id, channel.id, blank.id]);
    });
  });

  it('uses long channel examples in generation and keeps prompt inputs out of the exported pack', async () => {
    const h = harness();
    const example = 'Example article notes. '.repeat(1250) + 'End of saved examples.';
    const { channel } = h.api.saveCustomChannel({ name: 'Blog review', formats: ['blogshort'] });
    expect(h.api.saveChannelKnowledge({ channelId: channel.id, knowledge: { examples: example } }).knowledge.examples).toBe(example);
    const source = { id: 'brief', kind: 'text', title: 'Reporting friction', text: 'The team spends hours compiling reports each week.' };
    const { assetType } = h.api.saveChannelAssetType({ channelId: channel.id, name: 'Opinion article', sections: ['Brief', 'Outlook'], instruction: 'Use our internal editorial rubric.' });
    const run = h.api.createContentRun({ source, deliverableIds: [assetType.id] });
    await h.api.waitForIdle();
    expect(h.api.readStudioRun({ runId: run.id }).status).toBe('succeeded');
    expect(h.calls.at(-1).prompt).toContain(example);
    expect(h.calls.at(-1).prompt).toContain('Use our internal editorial rubric.');
    expect(input(h, run.id).prompts['assets.shared']).toHaveProperty('blocks');
    const exported = h.api.exportStudioRun({ runId: run.id });
    const sourceFile = JSON.parse(fs.readFileSync(path.join(exported.path, `${run.id}-source.json`), 'utf8'));
    expect(sourceFile.source.text).toBe(source.text);
    for (const key of ['prompts', 'assetTypes', 'channelKnowledge']) expect(sourceFile).not.toHaveProperty(key);
  });

  it('saves custom written types in one workspace and freezes their format on a run through edits, archive and retry', async () => {
    let failing = true;
    const h = harness({ fail: () => failing });
    const definition = { channelId: 'social', name: 'Carousel brief', sections: ['Hook', 'Slides'], instruction: 'Give each slide a distinct purpose.' };
    const examples = [{ title: 'Sample carousel', sample: 'Open with a concrete question.', url: 'https://example.com/sample' }];
    const { assetType } = h.api.saveChannelAssetType(definition);
    const inputExamples = { channelId: 'social', formatId: assetType.id, revision: 0, examples };
    const entry = h.api.saveChannelFormatExamples(inputExamples);
    const runInput = { source: { id: 'brief', kind: 'text', title: 'Reporting friction', text: 'The team spends hours compiling reports each week.', evidence: [] }, deliverableIds: [assetType.id] };
    expect((await h.api.readChannelSettings({ channelId: 'social' })).formatExamples).toEqual({ [assetType.id]: { revision: 1, examples } });
    expect((await h.api.readChannelSettings({ channelId: 'blog' })).formatExamples).toEqual({});
    expect(() => h.api.saveChannelFormatExamples({ ...inputExamples, channelId: 'blog' })).toThrow();
    expect(() => h.api.saveChannelFormatExamples(inputExamples)).toThrow('changed since');
    expect(h.api.contentCatalog().deliverables.find(row => row.id === assetType.id)).toEqual({ id: assetType.id, label: 'Carousel brief', channel: 'Social', kind: 'text', customType: true });
    expect(h.api.withWorkspace('semrush', () => h.api.contentCatalog().deliverables.some(row => row.id === assetType.id))).toBe(false);
    expect(() => h.api.withWorkspace('semrush', () => h.api.createContentRun(runInput))).toThrow('from this workspace');
    expect(h.api.planAssetKit(runInput).folders.find(row => row.id === 'social').items).toContainEqual(expect.objectContaining({ id: assetType.id, selected: true }));
    expect(() => h.api.saveChannelAssetType({ ...definition, name: 'Another format', sections: ['Hook', 'hook'] })).toThrow('different section names');
    expect(() => h.api.saveChannelFormatExamples({ ...inputExamples, revision: entry.revision, examples: [{ title: 'Bad', url: 'javascript:alert(1)' }] })).toThrow('HTTP or HTTPS');
    const run = h.api.createContentRun(runInput);
    await h.api.waitForIdle();
    const edit = { channelId: 'social', assetTypeId: assetType.id, revision: assetType.revision };
    const newType = h.api.saveChannelAssetType({ ...definition, ...edit, sections: ['Setup', 'Payoff'], instruction: 'New writing guidance.' }).assetType;
    expect(() => h.api.saveChannelAssetType({ ...definition, ...edit })).toThrow('changed since');
    const archived = h.api.saveChannelAssetType({ ...edit, revision: newType.revision, archived: true }).assetType;
    expect(h.api.contentCatalog().deliverables.some(row => row.id === assetType.id)).toBe(false);
    expect(() => h.api.planAssetKit(runInput)).toThrow('from this kit');
    failing = false;
    h.api.retryStudioRun({ runId: run.id });
    await h.api.waitForIdle();
    const completed = h.api.publicState().contentRuns.find(row => row.id === run.id);
    expect(completed.status, JSON.stringify(completed.jobs)).toBe('succeeded');
    expect(h.api.readStudioAsset({ assetId: completed.jobs[0].assetId }).markdown).toMatch(/## Hook[\s\S]+## Slides/);
    expect(h.calls.at(-1).prompt).toContain(definition.instruction);
    expect(h.calls.at(-1).prompt).not.toContain(examples[0].sample);
    h.api.saveChannelAssetType({ ...edit, revision: archived.revision, archived: false });
    expect((await h.api.readChannelSettings({ channelId: 'social' })).formatExamples[assetType.id].examples).toEqual(examples);
    expect(h.api.contentCatalog().deliverables.some(row => row.id === assetType.id)).toBe(true);
  });
  it('lists every prompt for the edition and reads one with its model and history', async () => {
    const h = harness();
    const list = h.api.listPrompts();
    expect(list.groups.map((group) => group.label)).toEqual(['Research', 'Reports', 'Channel assets', 'Pictures', 'Video', 'Assistant', 'Data tools', 'Behind every call']);
    expect(list.prompts.find((row) => row.id === 'research.discovery')).toMatchObject({ name: 'Find candidate trends', version: 0, custom: false, locked: false, editable: false });
    expect(list.prompts.find((row) => row.id === 'assets.social')).toMatchObject({ name: 'Social captions and thread', version: 0, custom: false, locked: false, editable: true });
    expect(list.prompts.find((row) => row.id === 'system.claude')).toMatchObject({ editable: false });
    expect([...new Set(list.prompts.filter((row) => row.editable).map((row) => row.group))]).toEqual(['assets', 'pictures', 'video']);
    const read = await h.api.readPrompt({ id: 'research.discovery' });
    expect(read).toMatchObject({ version: 0, locked: false, lockedForYou: false, model: 'claude-opus-5-5', effort: 'medium', route: 'claude', metered: true, testable: true, history: [] });
    expect(read.blocks).toEqual(read.defaults);
    expect(Object.keys(read.blocks)).toEqual(['role', 'rules', 'criteria', 'fields', 'empty']);
    await expect(h.api.readPrompt({ id: 'nope' })).rejects.toMatchObject({ status: 404 });
  });

  it('previews for free with the editable spans marked and the draft checked', async () => {
    const h = harness();
    const preview = await h.api.previewPrompt({ id: 'assets.social', blocks: { instruction: SOCIAL }, sample: 'bundled' });
    expect(preview.text).toContain(SOCIAL); expect(preview.text).not.toMatch(/[\uE000-\uE002]/);
    expect(preview.segments.map((segment) => segment.blockId)).toEqual(['contentRules', 'editionRules', 'instruction']);
    const instruction = preview.segments.find((segment) => segment.blockId === 'instruction');
    expect(preview.text.slice(instruction.start, instruction.end)).toBe(SOCIAL);
    expect(preview).toMatchObject({ chars: preview.text.length, sample: 'bundled', problems: [], kind: 'text' });
    expect(preview.tokens).toBeGreaterThan(0); expect(preview.estimateUsd).toBeGreaterThan(0);
    expect((await h.api.previewPrompt({ id: 'video.brief', blocks: { fields: 'x' } })).problems.length).toBeGreaterThan(0);
    // A prompt the studio sets previews its own text: a draft for it is named as fixed and left out.
    const fixed = await h.api.previewPrompt({ id: 'research.discovery', blocks: { empty: EMPTY }, sample: 'bundled' });
    expect(fixed.text).not.toContain(EMPTY);
    expect(fixed.problems).toEqual([{ blockId: 'empty', message: 'When nothing qualifies is fixed: Set by the studio. Only the prompts that write channel assets can be changed.' }]);
    // No run yet: "Latest run" falls back to the bundled sample and says so.
    expect((await h.api.previewPrompt({ id: 'research.synthesis', sample: 'latest' })).sampleLabel).toMatch(/no recent run has this yet/);
    expect(h.calls).toHaveLength(0);
  });

  it('saves versions credited to the caller, refuses stale versions and keeps locked prompts for admins', async () => {
    const h = harness({ role: 'editor' });
    const saved = await h.api.savePromptVersion({ id: 'assets.social', blocks: { instruction: SOCIAL }, expectedVersion: 0, note: 'Plainer social rules' });
    expect(saved).toMatchObject({ version: 1, changed: true, prompt: { custom: true, version: 1, updatedBy: { name: 'Sam', role: 'editor' } } });
    expect(saved.detail.history[0]).toMatchObject({ source: 'library', note: 'Plainer social rules', by: { id: 'id-sam', name: 'Sam', role: 'editor' } });
    await expect(h.api.savePromptVersion({ id: 'assets.social', blocks: { instruction: 'Write one LinkedIn post.' }, expectedVersion: 0, note: 'Two' })).rejects.toMatchObject({ status: 409, code: 'promptConflict' });
    await expect(h.api.setPromptLock({ id: 'assets.social', locked: true })).rejects.toMatchObject({ status: 403 });
    h.caller.role = 'admin'; expect((await h.api.setPromptLock({ id: 'assets.social', locked: true })).locked).toBe(true);
    h.caller.role = 'editor';
    expect((await h.api.readPrompt({ id: 'assets.social' })).lockedForYou).toBe(true);
    await expect(h.api.savePromptVersion({ id: 'assets.social', blocks: { instruction: 'Write one LinkedIn post.' }, expectedVersion: 1, note: 'Two' })).rejects.toMatchObject({ status: 403, code: 'promptLocked' });
    await expect(h.api.revertPrompt({ id: 'assets.social', toVersion: 0, expectedVersion: 1 })).rejects.toMatchObject({ status: 403 });
    h.caller.role = 'admin';
    const reverted = await h.api.revertPrompt({ id: 'assets.social', toVersion: 0, expectedVersion: 1, note: '' });
    expect(reverted).toMatchObject({ version: 2, detail: { customized: [], history: [{ source: 'restore', revertOf: 0 }, { version: 1 }] } });
    expect(h.api.diffPromptVersions({ id: 'assets.social', from: 1, to: 2 }).blocks.map((block) => block.blockId)).toEqual(['instruction']);
    // A prompt the studio sets can't be saved, restored or locked, by an admin either.
    await expect(h.api.savePromptVersion({ id: 'research.discovery', blocks: { empty: EMPTY }, expectedVersion: 0, note: 'Plainer empty rule' })).rejects.toMatchObject({ status: 400, code: 'promptInvalid' });
    await expect(h.api.revertPrompt({ id: 'research.discovery', toVersion: 0, expectedVersion: 0, note: '' })).rejects.toThrow(STUDIO_SET);
    await expect(h.api.setPromptLock({ id: 'research.discovery', locked: true })).rejects.toThrow(STUDIO_SET);
    expect(await h.api.readPrompt({ id: 'research.discovery' })).toMatchObject({ version: 0, locked: false, history: [] });
    // The Inbox reads the latest saves from state.
    expect(h.api.publicState().promptChanges.map((row) => [row.promptId, row.version, row.byName, row.source])).toEqual([['assets.social', 2, 'Sam', 'restore'], ['assets.social', 1, 'Sam', 'library']]);
  });

  it('gives a research run its own copy of the prompts, so an edit while it waits for review changes nothing', async () => {
    const h = harness();
    const saved = h.api.saveResearchProgram(program);
    const started = h.api.startResearchRun({ programId: saved.id, datasetIds: ['dataset-a'] }); await h.api.waitForIdle();
    const run = h.api.readStudioRun({ runId: started.id });
    expect(run.status).toBe('awaiting-review');
    expect(Object.keys(input(h, run.id).prompts)).toEqual(['research.discovery', 'research.synthesis', 'research.matching', 'research.tagging', 'reports.trends-report', 'reports.editorial-toolkit', 'system.repair']);
    // Research prompts are set by the studio, so the run's copy is the studio's text.
    expect(run.prompts['research.discovery']).toEqual({ version: 0, custom: false }); expect(run.prompts['research.tagging']).toEqual({ version: 0, custom: false });
    expect(input(h, run.id).prompts['research.discovery'].blocks).toEqual(template.defaultsFor('research.discovery', 'general'));
    expect(h.calls.find((call) => call.schema.properties.candidates).prompt).toContain(template.defaultText('research.discovery', 'empty', 'general'));
    // An edit to tagging while it waits is refused, and doesn't reach this run.
    await expect(h.api.savePromptVersion({ id: 'research.tagging', blocks: { outlier: OUTLIER }, expectedVersion: 0, note: 'Shorter outlier rule' })).rejects.toMatchObject({ status: 400, code: 'promptInvalid' });
    h.api.approveResearchThemes({ runId: run.id, themes: run.themes.map((theme) => theme.id) }); h.api.continueResearchRun({ runId: run.id }); await h.api.waitForIdle();
    const tagging = h.calls.filter((call) => call.schema.properties.assignments);
    expect(tagging.length).toBeGreaterThan(0); expect(tagging.every((call) => !call.prompt.includes('When a viral post has nothing to do with'))).toBe(true);
    const done = h.api.readStudioRun({ runId: run.id });
    expect(done.status).toBe('succeeded');
    // Its report runs write with the research run's copy.
    const child = h.api.readStudioRun({ runId: done.reportRunIds[0].runId });
    expect(Object.keys(input(h, child.id).prompts)).toEqual(['reports.trends-report', 'reports.editorial-toolkit', 'system.repair']);
    expect(child.prompts['reports.trends-report']).toEqual({ version: 0, custom: false });
    // "Latest run" previews now read this run.
    expect((await h.api.previewPrompt({ id: 'research.discovery', sample: 'latest' }))).toMatchObject({ sample: 'latest', sampleLabel: expect.stringMatching(/X posts from “Weekly research”/) });
    expect((await h.api.previewPrompt({ id: 'reports.editorial-toolkit', sample: 'latest' })).sampleLabel).toMatch(/^The trends report for/);
  }, 30000); // a research run and its reports; slow when the suite runs in parallel.

  it('snapshots Create content and channel asset prompts, and refreshes them on a retry only when asked', async () => {
    let failing = true;
    const h = harness({ fail: (request) => failing && Boolean(request.schema?.properties?.sections) });
    const source = { kind: 'text', title: 'Pasted', text: 'Reporting friction is up across teams this week, according to the sample.' };
    const first = h.api.createContentRun({ source, deliverableIds: ['social'], maxBudgetUsd: 1 }); await h.api.waitForIdle();
    expect(Object.keys(input(h, first.id).prompts)).toEqual(['assets.shared', 'assets.social']);
    expect(h.api.readStudioRun({ runId: first.id }).status).toBe('failed');
    await h.api.savePromptVersion({ id: 'assets.social', blocks: { instruction: 'Write a LinkedIn post, a 5 to 7 post X thread and a Facebook post, in plain words.' }, expectedVersion: 0, note: 'Plain words' });
    failing = false; h.calls.length = 0;
    h.api.retryStudioRun({ runId: first.id }); await h.api.waitForIdle();
    expect(h.calls.some((call) => call.prompt.includes('in plain words.'))).toBe(false);
    failing = true; const second = h.api.createContentRun({ source, deliverableIds: ['social'], maxBudgetUsd: 1 }); await h.api.waitForIdle();
    await h.api.savePromptVersion({ id: 'assets.social', blocks: { instruction: 'Write a LinkedIn post, a 5 to 7 post X thread and a Facebook post, in plain words, for busy readers.' }, expectedVersion: 1, note: 'Busy readers' });
    failing = false; h.calls.length = 0;
    h.api.retryStudioRun({ runId: second.id, refreshPrompts: true }); await h.api.waitForIdle();
    expect(h.calls.some((call) => call.prompt.includes('for busy readers.'))).toBe(true);
    expect(h.api.readStudioRun({ runId: second.id }).prompts['assets.social']).toEqual({ version: 2, custom: true });
    // A kit prices and writes from one snapshot of the chosen assets' prompts.
    const plan = h.api.planAssetKit({ source, deliverableIds: ['social', 'blogshort'] });
    expect(plan.estimate.totalUsd).toBeGreaterThan(0);
    const made = h.api.createAssetKit({ source, deliverableIds: ['social', 'blogshort'] }); await h.api.waitForIdle();
    expect(Object.keys(input(h, made.id).prompts)).toEqual(['assets.shared', 'assets.blogshort', 'assets.social', 'system.repair']);
    expect(h.api.readStudioRun({ runId: made.id }).prompts['assets.social']).toEqual({ version: 2, custom: true });
  }, 30000); // content runs, an asset kit and a retry; slow when the suite runs in parallel.

  it('runs a confirmed test with the stage’s own checks and records it, refusing a stale estimate', async () => {
    const h = harness();
    const estimate = await h.api.estimatePromptTest({ id: 'research.matching', sample: 'bundled' });
    expect(estimate).toMatchObject({ available: true, kind: 'text', model: 'claude-opus-5-5', effort: 'medium', route: 'claude', metered: true, sample: 'bundled' });
    expect(estimate.capUsd).toBe(Math.min(5, Math.max(0.5, Math.ceil(estimate.estimateUsd * 3 * 100) / 100)));
    await expect(h.api.testPrompt({ id: 'research.matching', sample: 'bundled', fingerprint: 'stale' })).rejects.toMatchObject({ status: 409, code: 'promptTestChanged' });
    await expect(h.api.testPrompt({ id: 'research.matching', sample: 'bundled', blocks: { returns: 'Return matches.' }, fingerprint: (await h.api.estimatePromptTest({ id: 'research.matching', sample: 'bundled', blocks: { returns: 'Return matches.' } })).fingerprint })).rejects.toMatchObject({ status: 400, code: 'promptInvalid' });
    expect(h.calls).toHaveLength(0);
    const result = await h.api.testPrompt({ id: 'research.matching', sample: 'bundled', fingerprint: estimate.fingerprint });
    expect(result).toMatchObject({ ok: true, status: 'passed', problems: [], receipt: { costUsd: 0.02, route: 'claude', metered: true } });
    expect(h.calls).toHaveLength(1); expect(h.calls[0]).toMatchObject({ jobId: result.testId, maxBudgetUsd: estimate.capUsd, model: 'claude-opus-5-5', effort: 'medium' });
    expect(h.jobs).toEqual([expect.objectContaining({ id: result.testId, kind: 'prompt-test', cancellable: true, status: 'succeeded' })]);
    expect((await h.api.readPrompt({ id: 'research.matching' }))).toMatchObject({ version: 0, tests: [{ id: result.testId, ok: true, costUsd: 0.02 }] });
    expect(fs.existsSync(path.join(h.root, 'prompt-tests', result.testId))).toBe(false);
    expect(h.api.promptTestModels({ id: 'research.matching' })).toEqual(['claude-opus-5-5']);
    expect(h.api.promptTestModels({ id: 'pictures.kit-image' })).toEqual([]);
  });

  it('says when a test can’t run, and that Codex isn’t metered', async () => {
    const h = harness({ aiProvider: 'codex' });
    expect(await h.api.estimatePromptTest({ id: 'pictures.kit-image', sample: 'bundled' })).toMatchObject({ available: false, kind: 'image', estimateUsd: 0.06 });
    expect(await h.api.estimatePromptTest({ id: 'system.claude' })).toMatchObject({ available: false, kind: 'none' });
    expect(await h.api.estimatePromptTest({ id: 'research.tagging', sample: 'bundled' })).toMatchObject({ available: true, route: 'codex', metered: false, capUsd: 0, note: expect.stringMatching(/Your Codex plan \(not metered\)/) });
  });

  it('hands the host each prompt’s saved text for the callers that build prompts live', async () => {
    const h = harness();
    // Ask AI's pictures read the brand visual direction live.
    const direction = 'Restrained editorial design: deep green, warm white, clear type and generous space.';
    expect(h.api.promptEffective('pictures.direction')).toMatchObject({ version: 0, custom: false, blocks: template.defaultsFor('pictures.direction', 'general') });
    await h.api.savePromptVersion({ id: 'pictures.direction', blocks: { brand: direction }, expectedVersion: 0, note: 'Warmer palette' });
    expect(h.api.promptEffective('pictures.direction')).toMatchObject({ version: 1, custom: true, blocks: { brand: direction } });
    // Ask your datasets is set by the studio: a save is refused, and its callers always get the studio's text.
    await expect(h.api.savePromptVersion({ id: 'assistant.ask-datasets', blocks: { instructions: 'Answer only from the sample and cite every itemId you use.' }, expectedVersion: 0, note: 'Shorter' })).rejects.toMatchObject({ status: 400, code: 'promptInvalid' });
    expect(h.api.promptEffective('assistant.ask-datasets')).toMatchObject({ version: 0, custom: false, blocks: template.defaultsFor('assistant.ask-datasets', 'general') });
    expect(h.api.promptEffective('nope')).toEqual({ version: 0, custom: false, blocks: null });
  });
});

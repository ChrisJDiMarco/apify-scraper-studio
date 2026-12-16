import { expect, it, vi } from 'vitest';
import { createTrendProjection, sourceGroups } from '../src/main/trend-sources.js';
import research from '../src/shared/research-program.js';
import { stripEvidenceReferences } from '../src/renderer/src/trend-copy.js';

const one = 'evidence-cd50e501ab60385eb07fb1ec';
const two = 'evidence-2aa4ad66daeffe56f6e0f56d';
const posts = [one, two, 'evidence-excluded', 'evidence-parent'].map((id, i) => ({
  id, runId: 'research-a', text: 'The same post.', platform: 'x', author: 'person' + i,
  url: 'https://x.com/person/status/' + i, ...(i === 3 ? { urlBasis: 'parent-post' } : {}),
}));
const run = { id: 'research-a', type: 'research', editorialFlow: true };
const repeat = (size, last) => 'Independent articles '.repeat(300).slice(0, size - last.length) + last;

it('recovers only matching saved prose, keeps evidence scoped to the run and repairs historical counts without writes', () => {
  const change = repeat(500, 'study may be th');
  const detail = repeat(500, 'self-chosen prom');
  const theme = { id: 'theme-a', description: 'Tested (c1, cd50e501, evidence-excluded, evidence-parent).',
    editorial: { newInformation: detail, freshPosts: 1, freshAuthors: 2, evidenceIds: [one, two] },
    editorialJudgement: { change }, evidenceIds: [one, two, 'evidence-parent'] };
  const batch = research.buildDiscoveryBatches({ runId: run.id, items: posts, batchSize: 20 }).batches[0];
  const candidate = { runId: run.id, name: 'Specific change', id: 'candidate-a', evidenceIds: posts.map(post => post.id), evidenceCount: 4 };
  theme.candidateIds = [research.mergeCandidates([candidate])[0].id];
  const original = { ...run, candidateCount: { raw: 1, merged: 1 }, themes: [theme], discoveredThemes: [{ ...theme }] };
  const files = {
    'input.json': { program: { discoveryBatchSize: 20 } }, 'evidence.json': { items: posts },
    [batch.id + '.validated.json']: { candidates: [candidate] },
    'theme-matching.raw.json': { matches: [{ editorial: { newInformation: detail + 'pts (' + one + ').' } }] },
    'theme-synthesis-repair.raw.json': { themes: [{ editorialJudgement: { change: change + 'e first. See ' + posts[1].url } }] },
  };
  const read = vi.fn((id, file) => id === run.id ? files[file] : null);
  const project = createTrendProjection(read);
  const result = project(original);
  const shown = result.themes[0];
  expect(shown).toEqual(result.discoveredThemes[0]);
  expect(shown.editorial.newInformation).toBe(detail + 'pts (' + one + ').');
  expect(shown.editorialJudgement.change).toBe(change + 'e first. See ' + posts[1].url);
  expect(shown.editorial).toMatchObject({ freshPosts: 1, freshAuthors: 1 });
  expect(Object.keys(shown.sourceGroups).sort()).toEqual(['c1', 'cd50e501', one, posts[1].url].sort());
  expect(shown.sourceGroups.c1.map(row => row.author)).toEqual(['person0', 'person1']);
  expect(shown.sourceGroups[one][0].url).toEqual(posts[0].url);
  expect(shown.sourceGroups[posts[1].url][0].author).toEqual('person1');
  expect(shown.sourceGroups.c1[0]).not.toHaveProperty('text');
  expect(theme).not.toHaveProperty('sourceGroups');
  expect(theme.editorial.newInformation).toBe(detail);
  read.mockClear();
  project(original);
  expect(read).not.toHaveBeenCalled();
});

it('marks an incomplete sentence instead of inventing text when the original is missing or ambiguous', () => {
  const change = repeat(500, 'the study may be th');
  const theme = { id: 'theme-b', editorialJudgement: { change }, editorial: { newInformation: change } };
  const project = createTrendProjection(() => ({ themes: ['ere.', 'e first.'].map(end => ({ editorialJudgement: { change: change + end } })) }));
  const displayed = project({ ...run, themes: [theme] }).themes[0];
  expect(displayed.editorialJudgement.change).toMatch(/the study may be…$/);
  expect(displayed.editorial.newInformation).toMatch(/the study may be…$/);
  expect(stripEvidenceReferences('The change (c33, c45, evidence-deadbeef; p2).')).toBe('The change.');
  expect(stripEvidenceReferences('Growth, according to [the author](https://x.com/m/status/12).')).toBe('Growth, according to the author.');
  expect(stripEvidenceReferences('Data evidence-deadbeef (Q4) grew.')).toBe('Data (Q4) grew.');
  expect(stripEvidenceReferences('Evidence-based practice (c8) and evidence-backed research.')).toBe('Evidence-based practice and evidence-backed research.');
  expect(stripEvidenceReferences('Teams are starting to test the new model. See https://example.com/stories/story.')).toBe('Teams are starting to test the new model.');
  expect(stripEvidenceReferences('Another test. See also: (c33, c45).')).toBe('Another test.');
  expect(stripEvidenceReferences('Traffic changed (X: c33, LinkedIn: c45).')).toBe('Traffic changed.');
});

it('retains complete change, justification and development paragraphs in new editorial scans', () => {
  const full = repeat(5200, 'Search reporting now covers all countries.');
  const candidate = { runId: run.id, name: 'Measurement change', id: 'candidate-a', evidenceIds: [one] };
  const result = research.validateThemes({ themes: [{ name: 'Reporting measurement change', candidateIds: ['c1'],
    description: full, editorialJudgement: { change: full, reason: full }, breakingNews: { development: full } }] },
  { runId: run.id, adaptive: true, candidates: [candidate] });
  expect(result.themes[0]).toMatchObject({ description: full, editorialJudgement: { change: full, reason: full }, breakingNews: { development: full } });
  const matched = research.validateThemeMatches({ matches: [{ themeId: result.themes[0].id, editorial: { newInformation: full, reason: full } }] }, { themes: result.themes });
  expect(matched.matches[0].editorial).toMatchObject({ newInformation: full, reason: full });
});

it('keeps only verified sources for each cited group', () => {
  const posts = ['a','b','c'].map(id => ({ id, author: id, platform: 'x', url: 'https://x.com/' + id }));
  const groups = sourceGroups({ candidateIds: ['second'], evidenceIds: ['b','c'] }, [
    { id:'first', evidenceIds:['a'] }, { id:'second', evidenceIds:['b','c'] }
  ], new Map(posts.map(row => [row.id,row])));
  expect(Object.keys(groups)).toEqual(['c2']);
  expect(groups.c2.map(post => post.author)).toEqual(['b','c']);
  expect(stripEvidenceReferences('Reported (c8) by an article p152 (c5; c20 p152, https://x.com/abc).')).toBe('Reported by an article.');
  expect(stripEvidenceReferences('Costs (estimated) rose.')).toBe('Costs (estimated) rose.');
});

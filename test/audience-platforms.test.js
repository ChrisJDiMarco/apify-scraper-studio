import { expect, it, vi } from 'vitest';
import audience from '../src/main/audience-platforms.js';

it('refreshes dated public samples, keeps hypotheses labeled and reloads the evidence from disk state', async () => {
  const now = Date.parse('2026-12-09T18:00:00.000Z');
  let persisted;
  const fetchImpl = vi.fn(async url => {
    if (url.includes('stackexchange.com')) return new Response(JSON.stringify({ items: [
      { title: 'A recent question', link: 'https://money.stackexchange.com/questions/123', creation_date: now / 1000 - 50 },
      { title: 'An old question', link: 'https://money.stackexchange.com/questions/321', creation_date: 0 },
    ] }));
    if (url.includes('algolia.com')) return new Response(JSON.stringify({ hits: [] }));
    return new Response(JSON.stringify({ posts: [] }));
  });
  const options = { clock: () => now, fetchImpl, load: () => persisted, save: value => { persisted = value; } };
  const index = audience.createAudiencePlatformIndex(options);
  await index.refresh();
  const requests = fetchImpl.mock.calls.length;
  expect(requests).toBeGreaterThan(0);
  await index.refresh();
  expect(fetchImpl).toHaveBeenCalledTimes(requests);
  const next = audience.createAudiencePlatformIndex(options);
  const guide = next.recommendations({ vertical: 'personal finance' }, [{ platform: 'reddit', posts: 18, runs: 2 }]);
  expect(guide.rows.find(row => row.platform === 'stackexchange')).toMatchObject({ available: false, publicSample: { count: 1 } });
  expect(guide.rows.find(row => row.platform === 'reddit')).toMatchObject({ available: true, programSample: { posts: 18 } });
  expect(guide.rows.find(row => row.platform === 'youtube')).toMatchObject({ publicSample: null, programSample: null });
  expect(next.recommendations({ vertical: 'Some unclassified audience' }).rows).toEqual([]);
});

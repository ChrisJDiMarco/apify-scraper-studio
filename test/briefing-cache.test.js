import { it, expect } from 'vitest';

it('shares identical snapshots across restarts but checks scope, revision and expiry', async () => {
  const { snapshots } = await import('../src/main/briefing-cache.js');
  const disk = new Map();
  let builds = 0;
  const make = () => snapshots({ load: k => disk.get(k), save: (k,v) => disk.set(k,v) });
  const read = make();
  const build = async () => ({ builds: ++builds, conversations: [{ expiresAt:'2026-12-14T18:00Z' }] });
  const now = Date.parse('2026-12-14T17:00Z');
  await Promise.all([read('one',1,now,build), read('one',1,now,build)]);
  expect((await make()('one',1,now,build)).builds).toBe(1);
  expect((await read('one',1,now+3600000,build)).builds).toBe(2);
  expect((await read('two',1,now,build)).builds).toBe(3);
  expect((await read('two',2,now,build)).builds).toBe(4);
});

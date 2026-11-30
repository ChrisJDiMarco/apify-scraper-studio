import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import limitsModule from '../src/main/ai-limits.js';

const { createAiLimits } = limitsModule;
const quiet = () => {};
const tick = () => new Promise((resolve) => setImmediate(resolve));

describe('studio-wide AI limits', () => {
  it('changes nothing when neither limit is set', async () => {
    const limits = createAiLimits({ env: {}, log: quiet });
    expect(limits.enabled).toBe(false);
    const results = await Promise.all([1, 2, 3].map((n) => limits.run(async () => ({ n, receipt: { costUsd: 50 } }))));
    expect(results.map((result) => result.n)).toEqual([1, 2, 3]);
    expect(() => limits.checkBudget()).not.toThrow();
  });

  it('runs at most STUDIO_AI_CONCURRENCY calls at once, oldest waiting first, and lets a waiting call be cancelled', async () => {
    const limits = createAiLimits({ env: { STUDIO_AI_CONCURRENCY: '2' }, log: quiet });
    const started = []; const finish = {};
    const call = (name, extra = {}) => limits.run(() => new Promise((resolve) => { started.push(name); finish[name] = () => resolve({ name }); }), extra);
    const a = call('a'); const b = call('b');
    let cancelC = null; let waitedBehind = 0;
    const c = call('c', { register: (cancel) => { cancelC = cancel; }, onWait: (ahead) => { waitedBehind = ahead; } });
    const d = call('d');
    await tick();
    expect(started).toEqual(['a', 'b']);
    expect(limits.status()).toMatchObject({ concurrency: 2, running: 2, waiting: 2 });
    expect(waitedBehind).toBe(1);
    cancelC();
    await expect(c).rejects.toThrow('Job cancelled.');
    finish.a(); await a; await tick();
    expect(started).toEqual(['a', 'b', 'd']); // c left the line; d took the free slot
    finish.b(); finish.d(); await Promise.all([b, d]);
    expect(limits.status()).toMatchObject({ running: 0, waiting: 0 });
  });

  it('refuses new AI work once the day’s recorded spend reaches STUDIO_DAILY_AI_BUDGET_USD, and keeps the total across a restart', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-limits-')); const file = path.join(dir, 'ai-spend.json');
    let now = Date.parse('2026-10-17T10:00:00Z');
    const limits = createAiLimits({ env: { STUDIO_DAILY_AI_BUDGET_USD: '1.00' }, file, now: () => now, log: quiet });
    await limits.run(async () => ({ receipt: { costUsd: 0.6 } }));
    await limits.run(async () => ({ receipt: { costUsd: null } }), { unmetered: true });
    expect(limits.status().spentTodayUsd).toBe(0.6);
    // A failed call's reported cost counts too.
    await expect(limits.run(async () => { throw Object.assign(new Error('Claude stopped'), { costUsd: 0.45 }); })).rejects.toThrow('Claude stopped');
    expect(limits.status()).toMatchObject({ dailyBudgetUsd: 1, spentTodayUsd: 1.05 });
    let ran = false;
    await expect(limits.run(async () => { ran = true; })).rejects.toMatchObject({ code: 'dailyAiBudget', status: 429, message: expect.stringMatching(/daily AI budget of \$1\.00 is used up for today \(\$1\.05 so far\)\. New AI work can start after midnight UTC/) });
    expect(ran).toBe(false);
    // A restart reads the same day's total; the next UTC day starts from zero.
    const again = createAiLimits({ env: { STUDIO_DAILY_AI_BUDGET_USD: '1' }, file, now: () => now, log: quiet });
    expect(() => again.checkBudget()).toThrow(/used up/);
    now = Date.parse('2026-10-18T00:00:01Z');
    expect(() => again.checkBudget()).not.toThrow();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('clamps a flexible call to the actual remainder and refuses a fixed call that cannot fit', async () => {
    const limits = createAiLimits({ env: { STUDIO_DAILY_AI_BUDGET_USD: '10' }, log: quiet });
    const finish = {};
    const allowances = [];
    const call = (name, reserveUsd, costUsd) => limits.run((allowance) => new Promise((resolve) => { allowances.push(allowance); finish[name] = () => resolve({ receipt: { costUsd } }); }), { reserveUsd, minUsd: 0.01 });
    const first = call('first', 6, 2); await tick();
    let dispatched = false;
    await expect(limits.run(async () => { dispatched = true; }, { reserveUsd: 5 })).rejects.toMatchObject({ code: 'dailyAiBudget' });
    expect(dispatched).toBe(false);
    const second = call('second', 6, 1); await tick();
    expect(allowances).toEqual([6, 4]);
    expect(limits.status()).toMatchObject({ spentTodayUsd: 0, inProgressUsd: 10 });
    await expect(limits.run(async () => ({ receipt: { costUsd: 1 } }), { reserveUsd: 1 })).rejects.toMatchObject({ code: 'dailyAiBudget', message: expect.stringMatching(/already in progress/) });
    finish.first(); await first; finish.second(); await second;
    // They cost $3 between them, so the reservations are gone and work can start again.
    expect(limits.status()).toMatchObject({ spentTodayUsd: 3, inProgressUsd: 0 });
    await expect(limits.run(async () => ({ receipt: { costUsd: 1 } }), { reserveUsd: 5 })).resolves.toBeTruthy();
  });

  it('keeps unresolved media out of spend, recovers it after restart, and settles a request ID once', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ai-media-limits-'));
    const file = path.join(dir, 'ai-spend.json');
    const options = { env: { STUDIO_DAILY_AI_BUDGET_USD: '1' }, file, now: () => Date.parse('2026-10-17T10:00:00Z'), log: quiet };
    try {
      const first = createAiLimits(options);
      await first.run(async () => ({ receipt: { costUsd: 0.1 } }), { reserveUsd: 0.2, basis: 'observed' });
      const pending = await first.begin({ mediaId: 'fal:attempt-1', reserveUsd: 0.8 });
      pending.markDispatched();
      pending.rememberMediaId('fal-request:request-1');
      expect(first.status()).toMatchObject({ spentTodayUsd: 0.1, observedTodayUsd: 0.1, unknownTodayUsd: 0, inProgressUsd: 0.8 });

      const restarted = createAiLimits(options);
      expect(restarted.status()).toMatchObject({ spentTodayUsd: 0.1, observedTodayUsd: 0.1, estimatedTodayUsd: 0, unknownTodayUsd: 0.8, unknownTodayCalls: 1 });
      await expect(restarted.begin({ reserveUsd: 0.15 })).rejects.toMatchObject({ code: 'dailyAiBudget', message: expect.stringContaining('unknown charges') });
      for (let i = 0; i < 2; i++) {
        const resumed = await restarted.begin({ mediaId: 'fal-request:request-1', requestMediaId: 'fal-request:request-1', resume: true, reserveUsd: 0.8 });
        resumed.markDispatched();
        resumed.finish({ costUsd: 0.75, basis: 'estimated' });
      }
      expect(createAiLimits(options).status()).toMatchObject({ spentTodayUsd: 0.85, observedTodayUsd: 0.1, estimatedTodayUsd: 0.75, unknownTodayUsd: 0, unknownTodayCalls: 0 });
      pending.finish();
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
  it('gives a reservation back when the call fails, and holds none without a daily budget', async () => {
    const limits = createAiLimits({ env: { STUDIO_DAILY_AI_BUDGET_USD: '10' }, log: quiet });
    await expect(limits.run(async () => { throw Object.assign(new Error('boom'), { costUsd: 0.5 }); }, { reserveUsd: 9 })).rejects.toThrow('boom');
    expect(limits.status()).toMatchObject({ spentTodayUsd: 0.5, inProgressUsd: 0 });
    const open = createAiLimits({ env: { STUDIO_AI_CONCURRENCY: '1' }, log: quiet });
    await open.run(async () => ({ receipt: { costUsd: 99 } }), { reserveUsd: 500 });
    expect(open.status().inProgressUsd).toBeNull();
  });

  it('ignores a setting that isn’t a positive number, and says so', () => {
    const lines = [];
    const limits = createAiLimits({ env: { STUDIO_AI_CONCURRENCY: 'many', STUDIO_DAILY_AI_BUDGET_USD: '-5' }, log: (line) => lines.push(line) });
    expect(limits.enabled).toBe(false);
    expect(lines.join('\n')).toMatch(/STUDIO_AI_CONCURRENCY must be a whole number.*\n.*STUDIO_DAILY_AI_BUDGET_USD must be a dollar amount/);
  });
});

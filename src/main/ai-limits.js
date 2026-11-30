'use strict';
// One studio-wide queue and daily dispatch budget for text, images and video. Both limits are optional.
// Usage-based prices can exceed an allowance. Provider charges, price estimates and unresolved allowances stay separate.
const fs = require('fs');
const path = require('path');
const { randomUUID } = require('node:crypto');
const { writeFileDurable } = require('../shared/durable-write');

const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const money = (value) => `$${value.toFixed(2)}`;
const precision = (value) => Math.round(value * 1e9) / 1e9;
function positive(raw, { integer = false } = {}) {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const value = Number(text);
  if (!Number.isFinite(value) || value <= 0 || (integer && !Number.isInteger(value))) return null;
  return value;
}
const nonnegative = (value) => Number.isFinite(value) && value >= 0 ? value : 0;
const refusal = (message, code, status = 429) => Object.assign(new Error(message), { code, status, costUsd: 0 });
const cancelled = () => Object.assign(new Error('Job cancelled.'), { code: 'cancelled', costUsd: 0 });
const emptyDay = (date = '') => ({ day: date, usd: 0, calls: 0, observedUsd: 0, estimatedUsd: 0, legacyUsd: 0, unknownUsd: 0, unknownCalls: 0 });

function createAiLimits({ env = process.env, file = '', now = () => Date.now(), log = (line) => console.warn(line) } = {}) {
  const concurrency = positive(env.STUDIO_AI_CONCURRENCY, { integer: true });
  const dailyBudgetUsd = positive(env.STUDIO_DAILY_AI_BUDGET_USD);
  if (String(env.STUDIO_AI_CONCURRENCY ?? '').trim() && !concurrency) log('STUDIO_AI_CONCURRENCY must be a whole number above 0; it is ignored.');
  if (String(env.STUDIO_DAILY_AI_BUDGET_USD ?? '').trim() && !dailyBudgetUsd) log('STUDIO_DAILY_AI_BUDGET_USD must be a dollar amount above 0; it is ignored.');

  let ledger = emptyDay();
  const requests = new Map(); // attempt id → unresolved allowance or a settlement marker for resumable media
  const active = new Set();
  const activeRequests = new Set();
  if (dailyBudgetUsd && file) {
    try {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (typeof saved?.day === 'string' && Number.isFinite(saved.usd)) {
        ledger = { day: saved.day, usd: nonnegative(saved.usd), calls: nonnegative(saved.calls), observedUsd: nonnegative(saved.observedUsd), estimatedUsd: nonnegative(saved.estimatedUsd),
          legacyUsd: nonnegative(saved.legacyUsd ?? saved.usd), unknownUsd: nonnegative(saved.unknownUsd), unknownCalls: nonnegative(saved.unknownCalls) };
        for (const [id, entry] of Object.entries(saved.requests || saved.media || {})) {
          if (entry === true || typeof entry === 'string' || (typeof entry?.day === 'string' && Number.isFinite(entry.usd) && entry.usd >= 0)) requests.set(id, entry);
        }
      }
    } catch (error) {
      if (error.code !== 'ENOENT') log(`The daily AI spend file (${path.basename(file)}) could not be read; today starts from $0.`);
    }
  }

  function today() {
    const current = day(now());
    if (ledger.day !== current) {
      ledger = emptyDay(current);
      for (const [id, item] of requests) {
        if (id.startsWith('text:') && item.day !== current && !activeRequests.has(id)) requests.delete(id);
      }
    }
    return ledger;
  }
  function save() {
    if (!dailyBudgetUsd || !file) return true;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      writeFileDurable(file, JSON.stringify({ ...ledger, requests: Object.fromEntries(requests) }));
      return true;
    } catch (_) {
      log(`The daily AI spend file (${path.basename(file)}) could not be saved.`);
      return false;
    }
  }
  function addCost(cost, basis) {
    if (!Number.isFinite(cost) || cost <= 0) return;
    const entry = today();
    const field = basis === 'estimated' ? 'estimatedUsd' : basis === 'observed' ? 'observedUsd' : 'legacyUsd';
    entry[field] = precision(entry[field] + cost);
    entry.usd = precision(entry.usd + cost);
    entry.calls++;
  }
  function record(cost, basis) {
    if (!dailyBudgetUsd || !Number.isFinite(cost) || cost <= 0) return;
    addCost(cost, basis);
    save();
  }
  function exposure() {
    const entry = today();
    let unknown = entry.unknownUsd;
    let unknownCalls = entry.unknownCalls;
    for (const [id, item] of requests) {
      if (item.day !== entry.day || activeRequests.has(id)) continue;
      unknown += item.usd;
      unknownCalls++;
    }
    let inProgress = 0;
    for (const item of active) inProgress += item.usd;
    return { unknown: precision(unknown), unknownCalls, inProgress: precision(inProgress) };
  }
  function checkBudget(minUsd = 0, { settledOnly = false } = {}) {
    if (!dailyBudgetUsd) return null;
    const entry = today();
    if (entry.usd >= dailyBudgetUsd) throw refusal(`The studio’s daily AI budget of ${money(dailyBudgetUsd)} is used up for today (${money(entry.usd)} so far). New AI work can start after midnight UTC, or an admin can raise STUDIO_DAILY_AI_BUDGET_USD.`, 'dailyAiBudget');
    const { unknown, inProgress } = settledOnly ? { unknown: 0, inProgress: 0 } : exposure();
    const remaining = precision(dailyBudgetUsd - entry.usd - unknown - inProgress);
    if (remaining <= 0 || remaining < minUsd) {
      const details = [inProgress > 0 && `${money(inProgress)} set aside for AI work already in progress`, unknown > 0 && `up to ${money(unknown)} set aside for requests with unknown charges`].filter(Boolean).join(', ');
      throw refusal(`The studio’s daily AI budget has ${money(Math.max(0, remaining))} available${details ? ` (${details})` : ''}.${minUsd > 0 ? ` This request needs at least ${money(minUsd)}.` : ''} Try again when pending work finishes, or an admin can raise STUDIO_DAILY_AI_BUDGET_USD.`, 'dailyAiBudget');
    }
    return remaining;
  }

  let running = 0;
  const waiting = [];
  function release() {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      running--;
      if (!waiting.length) return;
      const entry = waiting.shift();
      running++;
      entry.resolve(release());
    };
  }
  function acquire({ register, onWait } = {}) {
    if (!concurrency || (running < concurrency && !waiting.length)) {
      running++;
      return Promise.resolve(release());
    }
    let entry;
    const promise = new Promise((resolve, reject) => { entry = { resolve, reject }; });
    const cancel = () => {
      const index = waiting.indexOf(entry);
      if (index < 0) return;
      waiting.splice(index, 1);
      entry.reject(cancelled());
    };
    waiting.push(entry);
    try { register?.(cancel); }
    catch (error) {
      const index = waiting.indexOf(entry);
      if (index >= 0) waiting.splice(index, 1);
      entry.reject(error);
    }
    try { onWait?.(waiting.length); } catch (_) { /* a message is a courtesy */ }
    if (waiting.length === 1 || waiting.length % 10 === 0) log(JSON.stringify({ event: 'ai-queue', waiting: waiting.length, running }));
    return promise;
  }

  async function begin({ reserveUsd = 0, minUsd = reserveUsd, unmetered = false, mediaId = '', requestMediaId = '', resume = false, startedAt, textDispatch = false, register, onWait, signal, isCancelled } = {}) {
    const stopped = () => {
      try { return signal?.aborted || isCancelled?.(); } catch (_) { return true; }
    };
    if (stopped()) throw cancelled();

    let removeAbort;
    let timer;
    let leave;
    try {
      leave = await acquire({ onWait, register: (cancel) => {
        register?.(cancel);
        if (signal) {
          signal.addEventListener('abort', cancel, { once: true });
          removeAbort = () => signal.removeEventListener('abort', cancel);
        }
        if (isCancelled) timer = setInterval(() => { if (stopped()) cancel(); }, 50);
        if (stopped()) cancel();
      } });
    } finally {
      removeAbort?.();
      clearInterval(timer);
    }
    try {
      if (stopped()) throw cancelled();
      let attemptId = textDispatch ? `text:${randomUUID()}` : mediaId;
      if (resume && requests.has(requestMediaId)) {
        const linked = requests.get(requestMediaId);
        attemptId = typeof linked === 'string' ? linked : requestMediaId;
      }
      if (attemptId && activeRequests.has(attemptId)) throw refusal('This media request is already being checked.', 'aiMediaBusy', 409);
      const amount = nonnegative(reserveUsd);
      const existing = requests.get(attemptId);
      const available = resume ? null : checkBudget(unmetered ? 0 : minUsd);
      const allowanceUsd = available == null || unmetered ? amount : Math.min(amount, available);
      const item = { usd: dailyBudgetUsd && !unmetered && existing !== true ? existing?.usd ?? allowanceUsd : 0 };
      active.add(item);
      if (attemptId) activeRequests.add(attemptId);

      let closed = false;
      function markDispatched() {
        if (closed || !dailyBudgetUsd || !attemptId || requests.has(attemptId)) return;
        const start = resume ? Date.parse(startedAt) : NaN;
        requests.set(attemptId, { day: Number.isFinite(start) ? day(start) : today().day, usd: item.usd });
        today();
        if (save() || resume) return;
        requests.delete(attemptId);
        throw refusal('The AI budget checkpoint could not be saved. No new AI request was sent.', 'aiBudgetCheckpoint', 503);
      }
      function rememberMediaId(alias) {
        if (!dailyBudgetUsd || !attemptId || alias === attemptId || requests.has(alias)) return;
        requests.set(alias, attemptId);
        save();
      }
      function finish({ costUsd, basis } = {}) {
        if (closed) return;
        closed = true;
        try {
          if (!dailyBudgetUsd || unmetered) return;
          const known = Number.isFinite(costUsd) && costUsd >= 0;
          if (textDispatch) {
            if (!known) return;
            const hadDispatch = requests.delete(attemptId);
            if (!hadDispatch && costUsd === 0) return;
          } else if (attemptId) {
            const previous = requests.get(attemptId);
            if (!previous || previous === true || !known) return;
            requests.set(attemptId, true);
          } else if (!known) {
            const entry = today();
            entry.unknownUsd = precision(entry.unknownUsd + item.usd);
            entry.unknownCalls++;
          }
          addCost(costUsd, basis);
          save();
        } finally {
          active.delete(item);
          if (attemptId) activeRequests.delete(attemptId);
          leave();
        }
      }
      return { allowanceUsd, markDispatched, rememberMediaId, finish };
    } catch (error) {
      leave();
      throw error;
    }
  }
  async function run(task, { basis, textDispatch = false, ...options } = {}) {
    const durable = textDispatch && Boolean(dailyBudgetUsd) && !options.unmetered;
    const hold = await begin({ ...options, textDispatch: durable });
    let costUsd;
    try {
      const result = await (durable ? task(hold.allowanceUsd, hold.markDispatched) : task(hold.allowanceUsd));
      costUsd = result?.receipt?.costUsd;
      return result;
    } catch (error) {
      costUsd = error?.costUsd;
      throw error;
    } finally {
      hold.finish({ costUsd, basis });
    }
  }
  function status() {
    const entry = today();
    const { unknown, unknownCalls, inProgress } = exposure();
    return { concurrency, running, waiting: waiting.length, dailyBudgetUsd, day: entry.day,
      spentTodayUsd: dailyBudgetUsd ? entry.usd : null, observedTodayUsd: dailyBudgetUsd ? entry.observedUsd : null,
      estimatedTodayUsd: dailyBudgetUsd ? entry.estimatedUsd : null, legacyTodayUsd: dailyBudgetUsd ? entry.legacyUsd : null,
      unknownTodayUsd: dailyBudgetUsd ? unknown : null, unknownTodayCalls: dailyBudgetUsd ? unknownCalls : null,
      inProgressUsd: dailyBudgetUsd ? inProgress : null };
  }
  return { enabled: Boolean(concurrency || dailyBudgetUsd), concurrency, dailyBudgetUsd, acquire, begin, run, record, checkBudget, status };
}

module.exports = { createAiLimits };

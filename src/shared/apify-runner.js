const { normalizeDataset } = require('./normalize');
const { validateRecipe } = require('./recipe');

const TERMINAL_RUN_STATUSES = new Set(['SUCCEEDED', 'FAILED', 'ABORTED', 'TIMED-OUT']);

function throwIfCancelled(options) {
  if (options.isCancelled?.()) throw new Error('Job cancelled.');
}

async function listAllDatasetItems(client, datasetId, maxItems = 5000, pageSize = 1000, options = {}) {
  const items = [];
  let offset = 0;

  while (items.length < maxItems) {
    throwIfCancelled(options);
    const limit = Math.min(pageSize, maxItems - items.length);
    const page = await client.dataset(datasetId).listItems({ offset, limit, clean: true });
    throwIfCancelled(options);
    const pageItems = page.items || [];
    items.push(...pageItems.slice(0, maxItems - items.length));
    const count = Number(page.count) > 0 ? Number(page.count) : pageItems.length;
    offset += count;
    if (!count || (page.total != null && offset >= Number(page.total))) break;
    if (page.total == null && count < limit) break;
  }

  return items;
}

function parseJson(value, fallback = null) {
  if (!value) return fallback;
  if (typeof value === 'object') return value;
  try {
    return JSON.parse(String(value));
  } catch (_) {
    return fallback;
  }
}

function redact(value) {
  if (Array.isArray(value)) return value.map(redact);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => (
    /api[_-]?key|authorization|bearer|cookie|csrf|password|proxyPassword|secret|session|token/i.test(key)
      ? [key, '[redacted]']
      : [key, redact(item)]
  )));
}

function templateFromSchema(schema = {}, example = {}) {
  if (example && typeof example === 'object' && !Array.isArray(example) && Object.keys(example).length) return redact(example);
  const properties = schema.properties || {};
  return Object.fromEntries(Object.entries(properties).map(([key, config = {}]) => {
    if (config.default !== undefined) return [key, config.default];
    if (config.prefill !== undefined) return [key, config.prefill];
    if (config.type === 'array') return [key, []];
    if (config.type === 'integer' || config.type === 'number') return [key, 0];
    if (config.type === 'boolean') return [key, false];
    return [key, ''];
  }));
}

function fallbackDiscovery(resourceId, kind, warning) {
  return {
    id: resourceId,
    kind,
    title: resourceId,
    description: '',
    schema: {},
    inputTemplate: {},
    mapperTemplate: {},
    warnings: [warning].filter(Boolean),
  };
}

async function discoverApifyResource(payload = {}, options = {}) {
  const actorId = String(payload.actorId || '').trim().slice(0, 180);
  const taskId = String(payload.taskId || '').trim().slice(0, 180);
  if (!actorId && !taskId) throw new Error('Actor ID or task ID is required.');
  if (!options.token) return fallbackDiscovery(actorId || taskId, actorId ? 'actor' : 'task', 'Add APIFY_API_TOKEN to fetch live schema metadata.');
  if (!options.Client) throw new Error('Missing Apify client.');

  const client = new options.Client({ token: options.token });
  if (taskId) {
    const taskClient = client.task(taskId);
    const task = await taskClient.get();
    if (!task) throw new Error('Apify task not found.');
    const input = task.input || await taskClient.getInput?.() || {};
    return {
      ...fallbackDiscovery(taskId, 'task'),
      title: task.title || task.name || taskId,
      description: task.description || '',
      inputTemplate: redact(input),
      warnings: [task.actId ? `Task uses Actor ${task.actId}.` : '', 'Input schema unavailable; review the saved task input in Apify before running.'].filter(Boolean),
    };
  }

  const actorClient = client.actor(actorId);
  const actor = await actorClient.get();
  if (!actor) throw new Error('Apify Actor not found.');
  const buildClient = actorClient.defaultBuild ? await actorClient.defaultBuild().catch(() => null) : null;
  const build = buildClient?.get ? await buildClient.get().catch(() => null) : null;
  const parsedSchema = parseJson(build?.actorDefinition?.input, null) || parseJson(build?.inputSchema, null);
  const schema = parsedSchema && typeof parsedSchema === 'object' && !Array.isArray(parsedSchema) ? parsedSchema : {};
  const example = actor.exampleRunInput && Object.hasOwn(actor.exampleRunInput, 'body')
    ? parseJson(actor.exampleRunInput.body, {})
    : actor.exampleRunInput || {};
  return {
    ...fallbackDiscovery(actorId, 'actor'),
    title: actor.title || actor.name || actorId,
    description: actor.description || actor.readmeSummary || '',
    schema,
    inputTemplate: templateFromSchema(schema, example),
    warnings: [
      actor.isDeprecated ? 'Actor is marked deprecated on Apify.' : '',
      Object.keys(schema).length ? '' : 'Live input schema unavailable; review the Actor input in Apify before running.',
    ].filter(Boolean),
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Poll until the provider reports a terminal status. A failed poll keeps waiting (n8n: "a failed
// poll call just keeps waiting") up to a bounded number of consecutive errors. When the client
// wall clock passes abortAfterMs (server timeout + margin) the run is aborted gracefully and the
// loop waits briefly for ABORTED so whatever the dataset holds can still be fetched.
async function waitForStartedRun(client, startedRun, options = {}) {
  let run = startedRun; let errors = 0; let abortedAt = 0;
  const startedMs = Date.parse(run?.startedAt) || Date.now();
  const maxErrors = Number.isInteger(options.maxPollErrors) ? options.maxPollErrors : 8;
  while (run && !TERMINAL_RUN_STATUSES.has(run.status)) {
    if (options.isCancelled?.()) {
      await client.run(run.id).abort({ gracefully: true }).catch(() => null);
      throw new Error('Job cancelled.');
    }
    if (options.abortAfterMs && !abortedAt && Date.now() - startedMs >= options.abortAfterMs) {
      abortedAt = Date.now();
      await client.run(run.id).abort({ gracefully: true }).catch(() => null);
      options.onStatus?.({ ...run, status: 'ABORTING', abortedForTimeLimit: true });
    }
    if (abortedAt && Date.now() - abortedAt > 180000) { run = { ...run, status: 'ABORTED', abortedForTimeLimit: true }; break; }
    const polledAt = Date.now();
    try {
      run = await client.run(run.id).get({ waitForFinish: Math.min(60, Number(options.waitSecs) || 10) }) || run;
      errors = 0;
      // waitForFinish normally holds the request open; never spin when a provider answers at once.
      const minimumMs = Number.isFinite(options.pollIntervalMs) ? options.pollIntervalMs : 2000;
      if (!TERMINAL_RUN_STATUSES.has(run.status) && Date.now() - polledAt < minimumMs) await sleep(minimumMs - (Date.now() - polledAt));
    } catch (error) {
      errors++;
      if (errors > maxErrors) throw error;
      await sleep(Math.min(30000, (options.pollBackoffMs ?? 1000) * errors));
      continue;
    }
    if (abortedAt) run = { ...run, abortedForTimeLimit: true };
    options.onStatus?.(run);
  }
  return run;
}

async function withRetries(task, { attempts = 3, backoffMs = 1000, isCancelled } = {}) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    if (isCancelled?.()) throw new Error('Job cancelled.');
    try { return await task(); } catch (error) { lastError = error; if (attempt < attempts) await sleep(backoffMs * attempt); }
  }
  throw lastError;
}

// A start whose response never arrived leaves no run ID. Look the run up instead of guessing: list the Actor's runs
// started around the attempt and match one by its saved INPUT, which Apify stores exactly as it was posted.
//   { outcome: 'found', run }   the start landed; resume this run
//   { outcome: 'none' }         Apify has no such run; starting again cannot duplicate a charge
//   { outcome: 'unknown', reason }  could not be settled; nothing may be started
const START_SKEW_MS = 2 * 60 * 1000; const START_WINDOW_MS = 15 * 60 * 1000; const START_SETTLE_MS = 2 * 60 * 1000;
const canonicalJson = (value) => JSON.stringify(value, (_, item) => (item && typeof item === 'object' && !Array.isArray(item)
  ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]])) : item));
async function findStartedRun({ client, recipe: inputRecipe, attemptedAt, claimedRunIds = [], now = Date.now() }) {
  const unknown = (reason) => ({ outcome: 'unknown', reason });
  try {
    const recipe = validateRecipe(inputRecipe);
    if (recipe.taskId || !recipe.actorId) return unknown('Saved task runs cannot be matched by input.');
    const attempted = Date.parse(attemptedAt);
    if (!Number.isFinite(attempted)) return unknown('The time of the start attempt was not saved.');
    const collection = client.actor(recipe.actorId).runs?.();
    if (!collection?.list) return unknown('This Apify connection cannot list runs.');
    const from = attempted - START_SKEW_MS; const to = attempted + START_WINDOW_MS;
    const claimed = new Set(claimedRunIds); const candidates = []; const pageSize = 200; let covered = false;
    for (let page = 0; page < 5 && !covered; page++) {
      const result = await collection.list({ desc: true, limit: pageSize, offset: page * pageSize, startedAfter: new Date(from), startedBefore: new Date(to) });
      const items = Array.isArray(result?.items) ? result.items : [];
      for (const item of items) {
        const startedAt = new Date(item?.startedAt).getTime();
        if (!Number.isFinite(startedAt)) return unknown('Apify listed a run without a start time.');
        if (startedAt < from) { covered = true; break; } // newest first: everything after this is older than the attempt
        if (startedAt <= to && typeof item.id === 'string' && !claimed.has(item.id)) candidates.push({ ...item, startedAtMs: startedAt });
      }
      if (items.length < pageSize) covered = true;
    }
    if (!covered) return unknown('Too many Apify runs to check around the start attempt.');
    const wanted = canonicalJson(recipe.input || {}); const matches = [];
    for (const item of candidates) {
      if (!item.defaultKeyValueStoreId) return unknown('Apify listed a run without its input store.');
      const record = await client.keyValueStore(item.defaultKeyValueStoreId).getRecord('INPUT');
      // No INPUT record: that run's storage has expired, so it could not be resumed either way.
      if (record && canonicalJson(parseJson(record.value, record.value)) === wanted) matches.push(item);
    }
    if (matches.length) {
      matches.sort((a, b) => a.startedAtMs - b.startedAtMs); const [{ startedAtMs, ...run }, ...rest] = matches;
      return { outcome: 'found', run, otherRunIds: rest.map((item) => item.id) };
    }
    // A run created seconds ago may not be listed yet.
    if (now - attempted < START_SETTLE_MS) return unknown('The start was attempted moments ago. Retry in a few minutes.');
    return { outcome: 'none' };
  } catch (error) {
    return unknown(`Apify could not be checked (${String(error?.message || error).replace(/(?:Bearer\s+|apify_api_)[\w.-]+/gi, '[redacted]').slice(0, 200)}).`);
  }
}

function createApifyRunner({ token, Client, maxRetries }) {
  if (!token) throw new Error('Missing APIFY_API_TOKEN.');
  if (!Client) throw new Error('Missing Apify client.');
  const client = new Client({ token, ...(maxRetries === undefined ? {} : { maxRetries }) });

  return {
    async runRecipe(inputRecipe, options = {}) {
      const recipe = validateRecipe(inputRecipe);
      let started; let shouldWait;
      if (options.resumeRunId !== undefined) {
        if (typeof options.resumeRunId !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(options.resumeRunId)) throw new Error('Invalid Apify run ID for resume.');
        started = await client.run(options.resumeRunId).get();
        if (!started || started.id !== options.resumeRunId) throw new Error('The saved Apify run could not be found. Check that run in Apify; it will not be started again automatically.');
        shouldWait = true;
      } else {
        const target = recipe.taskId ? client.task(recipe.taskId) : client.actor(recipe.actorId);
        if (!target?.start && !target?.call) throw new Error('Selected Apify resource cannot be run.');
        const runOptions = { maxItems: options.maxItems };
        if (recipe.runOptions) {
          runOptions.maxTotalChargeUsd = recipe.runOptions.maxTotalChargeUsd;
          runOptions.timeout = recipe.runOptions.timeoutSecs;
        }
        // From here the request may reach Apify: an error before this point provably started nothing.
        await options.onBeforeStart?.();
        started = target.start
          ? await target.start(recipe.input || {}, runOptions)
          : await target.call(recipe.input || {}, runOptions);
        shouldWait = !!target.start;
      }
      // Persist the provider ID before polling or downloading any data.
      await options.onRunStarted?.(started);
      const run = shouldWait ? await waitForStartedRun(client, started, options) : started;
      const salvaged = !!run?.status && run.status !== 'SUCCEEDED' && TERMINAL_RUN_STATUSES.has(run.status);
      // Any terminal status still fetches what the dataset holds (n8n: a bad run degrades to
      // fewer rows instead of killing the execution). Callers that need a clean run opt out.
      if (salvaged && !options.salvage) {
        throw new Error(`Apify run finished with status ${run.status}.${run.statusMessage ? ` ${String(run.statusMessage).slice(0, 800)}` : ''}`);
      }
      if (!run?.defaultDatasetId) throw new Error('Apify run finished without a default dataset.');

      throwIfCancelled(options);
      const rawItems = await withRetries(() => listAllDatasetItems(client, run.defaultDatasetId, options.maxItems || 5000, 1000, options), { attempts: options.downloadAttempts || 3, backoffMs: options.downloadBackoffMs ?? 1000, isCancelled: options.isCancelled });
      const normalizedItems = normalizeDataset(rawItems, {
        mapper: recipe.mapper,
        platform: recipe.platform,
        runId: run.id,
        expandComments: (options.expandComments === true || recipe.searchContext?.sourceId === 'linkedin-search') && Number(recipe.input.numComments) > 0,
        maxComments: Number(recipe.input.numComments) || 0,
      });

      return {
        run,
        rawItems,
        normalizedItems,
        salvaged,
        statusMessage: salvaged ? String(run.statusMessage || '').slice(0, 800) : '',
      };
    },
  };
}

module.exports = {
  findStartedRun,
  TERMINAL_RUN_STATUSES,
  waitForStartedRun,
  createApifyRunner,
  discoverApifyResource,
  listAllDatasetItems,
};

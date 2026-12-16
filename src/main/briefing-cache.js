const { createHash } = require('node:crypto');
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const day = 86400000;

// One replaceable file per visibility scope and view. Never serve an older revision on error.
function snapshots({ load, save }) {
  const pending = new Map();
  return async (view, revision, now, build) => {
    const slot = digest([2, view]);
    const version = digest(revision);
    const key = slot + version;
    if (pending.has(key)) return pending.get(key);
    try {
      const entry = load(slot);
      if (entry?.version === version && entry.at <= now && entry.until > now) return entry.data;
    } catch { /* missing or invalid snapshot */ }
    const work = Promise.resolve().then(build).then(data => {
      let until = (Math.floor(now / day) + 1) * day;
      function boundary(at) { if (at > now && at < until) until = at; }
      for (const post of data.conversations || []) boundary(Date.parse(post.expiresAt));
      for (const news of data.news || []) boundary(Date.parse(news.at) + 2 * day);
      for (const scan of data.editorialScans || []) boundary(Date.parse(scan.at) + 7 * day);
      if (data.lead) boundary(Date.parse(data.lead.at) + 7 * day);
      if (!data.coverage?.failed && !data.rows?.some(row => row.status === 'unavailable')) {
        try { save(slot, { at: now, until, version, data }); } catch { /* best effort */ }
      }
      return data;
    }).finally(() => pending.delete(key));
    pending.set(key, work);
    return work;
  };
}
module.exports = { snapshots };

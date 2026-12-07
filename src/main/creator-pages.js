'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes, randomUUID, scryptSync, timingSafeEqual } = require('node:crypto');
const { writeFileDurable } = require('../shared/durable-write');

const TYPES = Object.freeze({
  pdf: 'application/pdf', csv: 'text/csv', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
});
const KINDS = Object.freeze({ brief: 'Briefs', data: 'Data drops', update: 'Updates' });
const MAX_FILE = 8 * 1024 * 1024;
const MAX_PAGE_FILES = 100 * 1024 * 1024;
const MAX_ITEMS = 60;
const MAX_SECTIONS = 20;
const text = (value, size) => typeof value === 'string' ? value.trim().slice(0, size) : '';
const fail = (message, status = 400, code = 'creatorPage') => Object.assign(new Error(message), { status, code });
const uid = () => randomUUID();
const secret = () => randomBytes(18).toString('hex');
const array = (value) => Array.isArray(value) ? value : [];
const slugPath = (slug) => '/briefing/' + slug;
const attachmentPath = (slug, id) => slugPath(slug) + '/file/' + id;
const isId = (value) => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);
const image = (type) => type.startsWith('image/');
const sectionKey = (section) => section.id || section.kind;
const itemSection = (item) => item.sectionId || item.kind;
function sectionsFor({ sections, items }) {
  const occupied = new Set(array(items).map(itemSection));
  const defaults = Object.entries(KINDS).map(([kind, title]) => ({ kind, title }));
  return (sections || defaults).filter(({ kind, title }) => !['data', 'update'].includes(kind) || occupied.has(kind) || title !== KINDS[kind]);
}

function validateSections(value) {
  if (!Array.isArray(value) || value.length > MAX_SECTIONS) throw fail('A briefing can hold up to 20 sections.');
  const sections = value.map((section) => {
    const { kind, id, title } = section || {};
    const custom = kind === 'custom' && isId(id);
    if (!custom && (typeof kind !== 'string' || !Object.hasOwn(KINDS, kind))) throw fail('Choose a valid briefing section.');
    const name = typeof title === 'string' ? title.trim() : '';
    if (!name || name.length > 80) throw fail('Give each section a name of up to 80 characters.');
    return { kind, ...(custom ? { id } : {}), title: name };
  });
  if (!sections.some(({ kind }) => kind === 'brief') || new Set(sections.map(sectionKey)).size !== sections.length) {
    throw fail('Keep one Briefs section and give each section a distinct ID.');
  }
  return sections;
}

function externalUrl(value, origin) {
  const url = new URL(text(value, 1500));
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.origin === origin) throw new Error('Unsupported link');
  return url.href;
}
function creatorTrendBrief(trend, { toolkit, report, origin }) {
  const section = (asset, headings) => array(asset?.output?.sections)
    .find(({ heading }) => headings.includes(String(heading).trim().toLowerCase()))?.body;
  const legacyToolkitOpening = section(toolkit, ['what happened']);
  const body = toolkit?.output?.whatHappened || report?.output?.trendSummary || report?.output?.executiveSummary
    || section(report, ['what happened', 'trend summary', 'executive summary']) || legacyToolkitOpening || trend.summary;
  const context = toolkit?.output?.whyMatters?.intro || section(toolkit, ['why this matters to marketers', 'why it matters'])
    || array(report?.output?.keyTakeaways).filter((line) => typeof line === 'string').slice(0, 3).join('\n\n');
  const angle = toolkit?.output?.howToTalk?.intro || section(toolkit, ['how to talk about it', 'creator angle'])
    || (legacyToolkitOpening !== body ? legacyToolkitOpening : '');
  const links = new Map();
  const records = [...array(report?.output?.evidenceLinks), ...array(report?.output?.evidenceRegister),
    ...array(report?.evidence), ...array(toolkit?.evidence)];
  for (const record of records) {
    if (links.size >= 3) break;
    try {
      const url = new URL(externalUrl(record?.url, origin));
      const host = url.hostname.replace(/^(www\.|old\.|mobile\.)/i, '');
      const name = (host === 'x.com' || host === 'twitter.com') && /^\/[^/]+\/status\/\d+/i.test(url.pathname) ? 'X'
        : host === 'linkedin.com' && /^\/(?:posts\/[^/]+|feed\/update\/urn:li:)/i.test(url.pathname) ? 'LinkedIn'
          : (host === 'reddit.com' && /^\/r\/[^/]+\/comments\/[^/]+/i.test(url.pathname)) || (host === 'redd.it' && /^\/[a-z0-9]+\/?$/i.test(url.pathname)) ? 'Reddit' : '';
      if (!name) continue;
      url.search = ''; url.hash = '';
      links.set(url.href, { label: `Original post on ${name}`, url: url.href });
    } catch (_) { /* The draft only suggests public post links. */ }
  }
  return { id: trend.id, title: text(trend.title, 160), summary: text(trend.summary, 5000),
    body: text(body, 5000), context: text(context, 2500), angle: text(angle, 2500), links: [...links.values()] };
}
function matches(a, b) {
  const left = Buffer.from(a); const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
function passwordRecord(password) {
  const salt = secret();
  return { salt, hash: scryptSync(password, salt, 32).toString('hex') };
}
function verifiesPassword(value, password) {
  return Boolean(password && typeof value === 'string' && value.length <= 128 && matches(scryptSync(value, password.salt, 32).toString('hex'), password.hash));
}
function supportedFileType(name, bytes) {
  const ext = path.extname(name).toLowerCase().slice(1);
  if (!Object.hasOwn(TYPES, ext)) return '';
  if (ext === 'png' && !bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return '';
  if ((ext === 'jpg' || ext === 'jpeg') && (bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255)) return '';
  if (ext === 'webp' && (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP')) return '';
  if (ext === 'pdf' && bytes.toString('ascii', 0, 5) !== '%PDF-') return '';
  if (ext === 'xlsx' && bytes.toString('hex', 0, 4) !== '504b0304') return '';
  if (ext === 'csv' && bytes.includes(0)) return '';
  return TYPES[ext];
}

function createCreatorPages({ root, workspace = '', pilot = '', review = false, channelExists = () => true }) {
  const [, pilotWorkspace, pilotChannel] = /^([\w-]+)\/([\w-]+)$/.exec(pilot) || [];
  const workspaceEnabled = /^[\w-]+$/.test(workspace);
  const workspaceId = workspaceEnabled ? workspace : pilotWorkspace;
  const allChannels = workspaceEnabled || review;
  // Keep the pilot directory format so existing pages, reader tokens and files survive workspace rollout.
  const eligible = (channelId) => Boolean(workspaceId && /^[\w-]+$/.test(channelId || '') && (allChannels || channelId === pilotChannel));
  const store = (channelId) => createChannelPage({ dir: path.join(root, `${workspaceId}~${channelId}`), review });
  function channelsOnDisk() {
    if (!workspaceId || !fs.existsSync(root)) return [];
    const prefix = workspaceId + '~';
    return fs.readdirSync(root, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name.startsWith(prefix))
      .map((entry) => entry.name.slice(prefix.length)).filter(eligible);
  }
  function scope(viewer) {
    if (!workspaceId || viewer?.workspaceId !== workspaceId || viewer.disabled) return '';
    if (viewer.base === 'admin') return allChannels ? '*' : pilotChannel;
    const methods = viewer.preview ? viewer.roleAllowed : viewer.allowed;
    return viewer.base === 'channel' && methods?.includes('creatorPage') && eligible(viewer.channelId) ? viewer.channelId : '';
  }
  function canAccess(viewer, channelId) {
    const allowed = scope(viewer);
    return eligible(channelId) && (allowed === '*' || allowed === channelId) && channelExists(workspaceId, channelId);
  }
  const publishedChannels = new Map();
  for (const channelId of channelsOnDisk()) {
    try {
      const saved = store(channelId).read();
      if (saved?.live) publishedChannels.set(saved.slug, channelId);
    } catch (error) {
      console.warn('Creator briefing could not be loaded:', error.code || error.name);
    }
  }

  function edit(input, context) {
    const { channelId, viewer } = context;
    if (!canAccess({ ...viewer, workspaceId: context.workspaceId }, channelId) || (viewer.preview && input.action !== 'read')) {
      throw fail('This channel doesn’t have a briefing page.', 403);
    }
    const result = store(channelId).edit(input, context);
    if (input.action === 'publish') publishedChannels.set(result.url.slice('/briefing/'.length), channelId);
    return result;
  }
  function published(slug) {
    const channelId = publishedChannels.get(slug);
    return channelId && channelExists(workspaceId, channelId) ? store(channelId).published(slug) : null;
  }
  function publishedFile(page, id) {
    const channelId = publishedChannels.get(page.slug);
    return channelId ? store(channelId).publishedFile(page, id) : null;
  }
  function previewFile(id, viewer) {
    if (!isId(id) || viewer?.preview) return null;
    const allowed = scope(viewer);
    const channels = allowed === '*' ? channelsOnDisk() : [allowed];
    for (const channelId of channels) {
      if (!canAccess(viewer, channelId)) continue;
      const file = store(channelId).previewFile(id);
      if (file) return file;
    }
    return null;
  }
  function viewerFields(viewer) {
    const channel = scope(viewer);
    if (channel === '*') return {
      ...(pilotWorkspace === workspaceId ? { creatorPageChannel: pilotChannel } : {}), creatorPagesAllChannels: true,
    };
    return canAccess(viewer, channel) ? { creatorPageChannel: channel } : {};
  }
  return { edit, published, publishedFile, previewFile, review, canAccess, viewerFields };
}

function createChannelPage({ dir, review }) {
  const manifest = path.join(dir, 'page.json');
  const filePath = (id) => path.join(dir, id);

  function read() {
    try { return JSON.parse(fs.readFileSync(manifest, 'utf8')); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  }
  function write(page) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeFileDurable(manifest, JSON.stringify(page));
  }
  function updateDraft(input, page, context) {
    const checkUrl = (value) => {
      try { return externalUrl(value, context.origin); }
      catch { throw fail('Enter an external web link starting with https:// or http://.'); }
    };
    const seen = new Set();
    const items = array(input?.items);
    const sections = input?.sections === undefined ? sectionsFor({ ...page.draft, items }) : validateSections(input.sections);
    const sectionKinds = new Map(sections.map((section) => [sectionKey(section), section.kind]));
    if (items.length > MAX_ITEMS) throw fail('A briefing can hold up to 60 items.');
    const nextItems = items.map((item) => {
      const { kind, sectionId } = item || {};
      const section = kind === 'note' ? sectionKinds.get(sectionId) === 'custom' : sectionKinds.get(kind) === kind && Object.hasOwn(KINDS, kind);
      if (!section || !isId(item.id) || seen.has(item.id)) throw fail('Choose an existing section for each item.');
      seen.add(item.id);
      const original = page.draft.items.find((row) => row.id === item.id);
      const trendId = kind === 'brief' ? text(item.trendId, 200) : '';
      if (kind === 'brief' && (!trendId || (original?.trendId !== trendId && !context.trends.some((trend) => trend.id === trendId)))) {
        throw fail('Choose a trend available to your channel.', 403);
      }
      const files = [...new Set(array(item.files))].slice(0, 5).map((id) => {
        if (!isId(id) || !Object.hasOwn(page.files, id)) throw fail('Add the file to this briefing before saving it.');
        if (kind === 'update' && !image(page.files[id].type)) throw fail('Updates support image attachments.');
        return id;
      });
      const whyItMatters = kind === 'brief' ? text(item.context, 2500) : '';
      const angle = kind === 'brief' ? text(item.angle, 2500) : '';
      return { id: item.id, kind, ...(kind === 'note' ? { sectionId } : {}), ...(trendId ? { trendId } : {}),
        ...(whyItMatters ? { context: whyItMatters } : {}), ...(angle ? { angle } : {}), title: text(item.title, 160), body: text(item.body, 5000),
        links: array(item.links).slice(0, 8).filter((link) => text(link?.url, 1500)).map((link) => ({ label: text(link.label, 100), url: checkUrl(link.url) })), files };
    });
    return { title: text(input?.title, 150), intro: text(input?.intro, 800), access: input?.access === 'anyone' ? 'anyone' : 'password', sections, items: nextItems };
  }
  function result(page, context) {
    return {
      rev: page.rev, draft: { ...page.draft, sections: sectionsFor(page.draft) }, files: Object.values(page.files),
      published: page.live ? { at: page.live.at, rev: page.live.rev, access: page.live.access } : null,
      hasPassword: Boolean(page.password), url: page.live ? slugPath(page.slug) : '',
      reviewCode: page.live && review && !context.viewer.preview ? page.reviewCode : '', review,
      ...(context.initialTrend ? { initialTrend: context.initialTrend } : {}),
    };
  }
  function edit(input, context) {
    const page = read() || { rev: 0, slug: secret(), reviewCode: secret(), readerEpoch: secret(), files: {},
      draft: { title: context.channelName + ' creator briefing', intro: '', access: 'password', items: [] }, live: null, password: null };
    if (input.action === 'read') return result(page, context);
    if (input.rev !== page.rev) throw fail('Someone changed this page. Reload it before saving your edits.', 409, 'creatorPageConflict');

    if (input.action === 'upload') {
      const name = path.basename(text(input.name, 150)).replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').trim();
      if (typeof input.data !== 'string' || input.data.length > Math.ceil(MAX_FILE / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(input.data)) throw fail('Choose a file smaller than 8 MB.');
      const bytes = Buffer.from(input.data, 'base64');
      const type = supportedFileType(name, bytes);
      if (!bytes.length || bytes.length > MAX_FILE || !type) throw fail('Choose a PDF, CSV, XLSX, PNG, JPEG or WebP file under 8 MB.');
      if (Object.values(page.files).reduce((sum, file) => sum + file.size, 0) + bytes.length > MAX_PAGE_FILES) throw fail('This briefing has reached its 100 MB file budget.');
      const file = { id: uid(), name, type, size: bytes.length };
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeFileDurable(filePath(file.id), bytes);
      page.files[file.id] = file;
      write(page);
      return { ...result(page, context), file };
    }

    if (input.action === 'preview' || input.action === 'save') {
      const draft = updateDraft(input.draft, page, context);
      if (input.action === 'preview') return { html: renderPage(draft, { preview: true, files: page.files, review }) };
      if (input.password !== undefined && input.password !== '') {
        if (typeof input.password !== 'string' || input.password.length < 8 || input.password.length > 128) throw fail('Use a page password of 8 to 128 characters.');
        page.password = passwordRecord(input.password);
      }
      page.draft = draft;
      page.rev += 1;
    } else if (input.action === 'publish') {
      if (!page.draft.title || !page.draft.items.length) throw fail('Add a page title and at least one item.');
      if (page.draft.items.some((item) => item.kind !== 'note' && !item.title)) throw fail('Give the briefs, data drops, and updates a title.');
      if (page.draft.items.some((item) => item.kind === 'note' && !item.title && !item.body && !item.links.length && !item.files.length)) throw fail('Add text, a link, or a file to each content block.');
      if (page.draft.items.some((item) => item.kind === 'data' && !item.links.length && !item.files.length)) throw fail('Each data drop needs a link or file.');
      if (page.draft.access === 'password' && !page.password) throw fail('Set a page password before publishing.');
      const { items, ...header } = page.draft;
      page.rev += 1;
      page.live = { ...header, items: items.map(({ trendId: _source, ...item }) => item), rev: page.rev, at: new Date().toISOString(),
        password: page.draft.access === 'password' ? page.password : null };
    } else if (input.action === 'unpublish') {
      page.rev += 1;
      page.live = null;
      page.reviewCode = secret();
      page.readerEpoch = secret();
    } else throw fail('Choose a briefing action.');
    write(page);
    return result(page, context);
  }

  function published(slug) {
    const page = read();
    if (!page?.live || page.slug !== slug) return null;
    return page;
  }
  function publishedFile(page, id) {
    const file = isId(id) && page.live.items.some((item) => item.files.includes(id)) && page.files[id];
    return file ? { ...file, path: filePath(id) } : null;
  }
  function previewFile(id) {
    const file = read()?.files[id];
    return file && image(file.type) ? { ...file, path: filePath(id) } : null;
  }
  return { edit, published, publishedFile, previewFile, read };
}

const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
function readerShell(title, body, { review = false, preview = false } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>${escape(title)}</title><style>
  :root{color-scheme:light;--canvas:#f5f6f8;--surface:#fff;--ink:#202124;--muted:#555a66;--line:#d5d8df;--accent:#304bd5;--gold:#e1b758;--selected:#ebefff;font:16px/1.6 system-ui,sans-serif;background:var(--canvas);color:var(--ink)}
  *{box-sizing:border-box}body{margin:0}main{max-width:800px;margin:0 auto;padding:clamp(24px,6vw,68px) clamp(18px,5vw,42px)}
  header{border-top:3px solid var(--gold);padding-top:clamp(16px,4vw,28px);margin-bottom:28px}header p{color:var(--muted)}
  h1{font-size:clamp(2rem,6vw,3.5rem);font-weight:780;line-height:1.06;letter-spacing:-.045em;margin:0 0 16px;overflow-wrap:anywhere}
  h2{font-size:1.375rem;line-height:1.25;letter-spacing:-.026em;margin:28px 0 12px}h3{font-size:1.125rem;line-height:1.3;margin:0 0 7px}h4{font-size:.95rem;line-height:1.4;margin:16px 0 2px}
  p{white-space:pre-wrap;overflow-wrap:anywhere;margin:.4rem 0 .9rem}section{margin-bottom:28px}
  article{padding:18px 20px;margin-bottom:10px;border:1px solid var(--line);border-radius:12px;background:var(--surface);overflow-wrap:anywhere}
  article :last-child{margin-bottom:0}img{max-width:100%;height:auto;border-radius:8px;margin:.7rem 0}a{color:var(--accent);text-underline-offset:3px}ul{padding-left:20px}
  .banner{padding:8px 16px;text-align:center;border-bottom:1px solid var(--line);background:var(--selected);color:#2439a5;font-weight:650}
  form{display:grid;gap:10px;max-width:28rem;padding:22px;border:1px solid var(--line);border-radius:16px;background:var(--surface)}
  input,button{font:inherit;padding:.55rem .85rem;min-height:44px}input{border:1px solid #858b9a;border-radius:8px;background:var(--surface);color:var(--ink);width:100%}
  button{background:var(--accent);color:#fff;border:0;border-radius:999px;font-weight:700;justify-self:start;cursor:pointer}
  button:hover{background:#243ab3}:is(a,input,button):focus-visible{outline:2px solid var(--accent);outline-offset:3px}[role=alert]{color:#a12328}
  </style></head><body>${review || preview ? `<div class="banner">${preview ? 'Draft preview' : 'Staging · Reviewer access'}</div>` : ''}<main>${body}</main></body></html>`;
}
function renderPage(contents, { slug, files, review = false, preview = false }) {
  function showFile(id, item) {
    const file = files[id];
    if (!file) return '';
    const inlineImage = image(file.type) && ['update', 'note'].includes(item.kind);
    if (preview) return inlineImage
      ? `<li><img src="/api/creator-preview/file/${id}" alt="${escape(item.title)}" loading="lazy"><br>${escape(file.name)}</li>`
      : `<li>${escape(file.name)}</li>`;
    const url = attachmentPath(slug, id);
    return inlineImage
      ? `<li><img src="${url}" alt="${escape(item.title)}" loading="lazy"><br><a href="${url}?download=1">Download ${escape(file.name)}</a></li>`
      : `<li><a href="${url}?download=1">Download ${escape(file.name)}</a></li>`;
  }
  const body = sectionsFor(contents).map((section) => {
    const items = contents.items.filter((item) => itemSection(item) === sectionKey(section));
    if (!items.length) return '';
    return `<section><h2>${escape(section.title)}</h2>${items.map((item) => `<article>${item.title ? `<h3>${escape(item.title)}</h3>` : ''}${item.body ? `<p>${escape(item.body)}</p>` : ''}
      ${item.kind === 'brief' && item.context ? `<h4>Why it matters</h4><p>${escape(item.context)}</p>` : ''}
      ${item.kind === 'brief' && item.angle ? `<h4>Creator angle</h4><p>${escape(item.angle)}</p>` : ''}
      ${item.links.length ? `<ul>${item.links.map(({ label, url }) => `<li><a href="${escape(url)}" rel="noreferrer">${escape(label || url)}</a></li>`).join('')}</ul>` : ''}
      ${item.files.length ? `<ul>${item.files.map((id) => showFile(id, item)).join('')}</ul>` : ''}</article>`).join('')}</section>`;
  }).join('');
  return readerShell(contents.title || 'Creator briefing', `<header><h1>${escape(contents.title || 'Creator briefing')}</h1>${contents.intro ? `<p>${escape(contents.intro)}</p>` : ''}</header>${body}`, { review, preview });
}
function renderUnlock(slug, gate, review, error = '') {
  const reviewer = gate === 'review';
  const label = reviewer ? 'Reviewer access code' : 'Page password';
  const heading = reviewer ? 'Staging briefing' : 'Open the creator briefing';
  return readerShell(heading, `<header><h1>${heading}</h1></header><form method="post" action="${slugPath(slug)}">
    <label for="briefing-code">${label}</label>
    <input id="briefing-code" name="code" type="password" required maxlength="128" autocomplete="current-password">
    ${error ? `<p role="alert">${escape(error)}</p>` : ''}<button>Continue</button>
  </form>`, { review });
}

module.exports = { createCreatorPages, creatorTrendBrief, verifiesPassword, matches, slugPath, renderPage, renderUnlock, readerShell };

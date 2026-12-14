const { randomUUID } = require('node:crypto');
const { checkpointObservation, CHECKPOINTS } = require('./publication-results');
const { publicationAccountKey } = require('../shared/publication-placement.mjs');

const rules = {
  'Lead with data': 'Open with a verified number and name its source before the takeaway.',
  'Shorter hook': 'Use a single short opening sentence before adding context.',
  'Clearer takeaway': 'Give the reader one concrete action after the evidence.',
  'Stronger sourcing': 'Attribute the key claim to a first-hand source and qualify secondhand claims.',
  'Brand voice': 'Use specific practitioner language and remove promotional adjectives.',
};
const preferences = ['Assignments','Revision requests','Mentions','Approvals','Due soon','Day 1 and Day 7','Daily digest','Failed research'];
const clean = (value, n = 1200) => typeof value === 'string' ? value.trim().slice(0,n) : '';
const ensure = (ok, message = 'This item is unavailable or outside your access.') => { if (!ok) throw new Error(message); };
const same = (a,b) => a.kind === b.kind && a.id === b.id && (a.kind !== 'trend' || a.runId === b.runId);
const visible = (ctx, task) => (task.owner === ctx.me || task.by === ctx.me || task.history.some(h => h.mention === ctx.me)) && ctx.targets.some(t => same(t, task.target));

function suggestions(data, publications) {
  const rows = [];
  for (const [reason, text] of Object.entries(rules)) {
    const reviewed = data.feedback.filter(row => row.reason === reason);
    const assets = new Set(reviewed.filter(row => row.decision === 'Revise').map(row => row.assetId));
    if (assets.size >= 3) rows.push({ key:reason, text, count:assets.size, basis:'distinct drafts needed this change' });
    const approved = new Set(reviewed.filter(row => row.decision === 'Approve').map(row => row.assetId));
    if (approved.size < 3) continue;
    for (const checkpoint of CHECKPOINTS) {
      const groups = new Map();
      for (const post of publications) {
        if (post.platform !== 'linkedin' || publicationAccountKey(post.account, post.platform) !== 'semrush' ||
            !['paid','organic'].includes(post.distribution) || post.precision !== 'instant') continue;
        const attachment = post.attachments.find(a => a.channelId === 'social' && a.format);
        const value = checkpointObservation(post,checkpoint,'reactions')?.metrics.reactions;
        if (!attachment || !Number.isFinite(value)) continue;
        const group = [post.distribution,attachment.format,checkpoint.id].join(' · ');
        if (!groups.has(group)) groups.set(group,new Map());
        const prior = data.feedback.filter(f => f.assetId === attachment.assetId && Date.parse(f.at) <= Date.parse(post.publishedAt)).at(-1);
        if (!attachment.assetId || groups.get(group).has(attachment.assetId)) continue;
        groups.get(group).set(attachment.assetId, { match: prior?.decision === 'Approve' && prior.reason === reason, value });
      }
      for (const [group,matched] of groups) {
        const sample = [...matched.values()];
        const withReason = sample.filter(x => x.match).map(x => x.value);
        const other = sample.filter(x => !x.match).map(x => x.value);
        if (withReason.length < 3 || other.length < 5) continue;
        const median = a => { a.sort((x,y) => x-y); return (a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2; };
        const a = median(withReason); const b = median(other);
        if (a > b) rows.push({ key: reason + group, text, count:withReason.length, basis:group+' · median reactions '+a+' vs '+b+' for '+other.length+' others. Association only.' });
      }
    }
  }
  return rows;
}

function apply(data, ctx, p) {
  const at = new Date().toISOString();
  const by = ctx.me;
  ensure(by && !ctx.preview);
  const person = id => ctx.people.find(row => row.id === id);
  if (p.action === 'prefs') {
    data.prefs[by] = preferences.filter(key => Array.isArray(p.keys) && p.keys.includes(key));
  } else if (p.action === 'assign') {
    const target = ctx.targets.find(t => same(t,p));
    ensure(target && person(p.owner) && (!ctx.canAssign || ctx.canAssign(p.owner,target)));
    ensure(['Trend review','Report','Draft review','Publish asset','Record results','Revision request'].includes(p.type));
    ensure(['High','Normal','Low'].includes(p.priority));
    ensure(!p.due || (typeof p.due === 'string' && /^\d{4}-\d\d-\d\d$/.test(p.due) && Number.isFinite(Date.parse(p.due))));
    ensure(!data.tasks.some(t => same(t.target,p) && t.type === p.type && t.owner === p.owner && t.status !== 'Completed'), 'Already assigned to this person.');
    data.tasks.unshift({ id:randomUUID(), target, type:p.type, owner:p.owner, by, due:p.due || '', priority:p.priority,
      instructions:clean(p.instructions), status:'Assigned', history:[{ at, by, status:'Assigned' }] });
  } else if (p.action === 'update') {
    const task = data.tasks.find(t => t.id === p.task);
    ensure(task && visible(ctx,task) && [task.by,task.owner].includes(by));
    ensure(!p.version || p.version === task.history.length,'Updated by a teammate. Refresh first.');
    ensure(['Assigned','In progress','In review','Completed','Changes requested'].includes(p.status));
    ensure(!p.mention || (person(p.mention) && ctx.canAssign(p.mention,task.target)));
    task.status = p.status;
    task.history.push({at,by,status:p.status,comment:clean(p.comment),mention:p.mention || ''});
  } else if (p.action === 'feedback') {
    const asset = ctx.targets.find(t => t.kind === 'asset' && t.id === p.id && t.pilot);
    ensure(asset && ctx.review && ctx.pilot);
    ensure(Object.hasOwn(rules,p.reason) && ['Approve','Revise','Reject'].includes(p.decision));
    const draft = ctx.read(asset.id);
    ensure(draft.markdown === p.reviewed,'This draft changed. Reopen it before recording a decision.');
    ensure(draft.markdown && !['published','scheduled'].includes(draft.asset.reviewStatus));
    ensure(!data.feedback.some(row => row.assetId === p.id && row.decision === p.decision && row.current === draft.markdown), 'Already recorded for this version.');
    ctx.status(asset.id,p.decision === 'Approve' ? 'approved' : 'draft');
    data.feedback.push({at,by,assetId:p.id,decision:p.decision,reason:p.reason,note:clean(p.note),
      original:draft.originalMarkdown || draft.markdown,current:draft.markdown,createdAt:draft.asset.createdAt});
  } else if (p.action === 'lesson') {
    ensure(ctx.pilot && ctx.manage && ['Approve','Dismiss','Revoke'].includes(p.decision));
    const previous = data.guidance.find(row => row.key === p.key);
    const source = ctx.lessons.find(row => row.key === p.key);
    ensure(source || (previous && p.decision === 'Revoke'));
    const text = clean(p.text,300) || previous?.text || source.text;
    data.guidance = data.guidance.filter(row => row.key !== p.key);
    data.guidance.push({at,by,text,key:p.key,decision:p.decision,basis:source?.basis || previous.basis});
  } else throw new Error('Unknown action.');
}
function view(data,ctx) {
  const tasks = ctx.preview ? [] : data.tasks.filter(t => visible(ctx,t));
  const prefs = ctx.preview ? [] : data.prefs[ctx.me] || [];
  const previews = [];
  const preview = (key,text,target) => { if (prefs.includes(key)) previews.push({ key,text,target }); };
  for (const task of tasks) {
    const name = task.type + ' · ' + task.target.title;
    const last = task.history.at(-1);
    if (last.mention === ctx.me) preview('Mentions',last.comment,task.target);
    if (task.owner === ctx.me && task.status === 'Assigned') preview(task.type === 'Revision request' ? 'Revision requests' : 'Assignments',name,task.target);
    if (task.owner === ctx.me && task.status === 'Changes requested') preview('Revision requests',name,task.target);
    if (task.by === ctx.me && task.status === 'Completed') preview('Approvals',name+' completed',task.target);
    if (task.owner === ctx.me && task.status !== 'Completed' && Date.parse(task.due) <= Date.now()+86400000) preview('Due soon',name+' · '+task.due,task.target);
  }
  for (const item of ctx.reminders || []) preview('Day 1 and Day 7',item.title+' · '+item.checkpoint,{kind:'publication',id:item.publicationId});
  for (const item of ctx.failures || []) preview('Failed research',item);
  preview('Daily digest',[tasks.filter(t => t.status !== 'Completed').length+' open assignments',...(ctx.recommendations || [])].join(' · '));
  const feedback = ctx.pilot && (ctx.review || ctx.manage) ? data.feedback.filter(f => ctx.targets.some(t => t.kind === 'asset' && t.id === f.assetId)) : [];
  const lessons = ctx.pilot ? suggestions({feedback},ctx.publications.filter(p => p.attachments.some(a => ctx.targets.some(t => t.pilot && t.id === a.assetId)))) : [];
  return { tasks, previews, prefs, preferences:preferences.filter(key => key !== 'Failed research' || ctx.admin), people:ctx.people,
    targets:ctx.targets, me:ctx.me, review:ctx.review, manage:ctx.manage, pilot:ctx.pilot,
    reasons:Object.keys(rules), feedback, guidance:ctx.pilot ? data.guidance : [], lessons:lessons.filter(row => !data.guidance.some(item => item.key === row.key)) };
}
module.exports = { apply, view, suggestions };

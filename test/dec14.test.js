import { it, expect } from 'vitest';
import { stripEvidenceReferences } from '../src/renderer/src/trend-copy.js';
import { sourceGroups } from '../src/main/trend-sources.js';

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

it('scopes assignments, prevents duplicate updates and limits learning to repeated distinct reviews', async () => {
  const { apply, view, suggestions } = await import('../src/main/editorial-desk.js');
  const data = { tasks: [], feedback: [], guidance: [], prefs: {} };
  const ctx = { me:'a', people:[{id:'a',name:'Alex'},{id:'b',name:'Blake'}], targets:[{kind:'trend',id:'t',title:'Topic'}], pilot:true, publications:[] };
  const request = { action:'assign', kind:'trend', id:'t', type:'Report', owner:'b', priority:'High' };
  apply(data, ctx, request);
  expect(view(data,ctx).tasks).toHaveLength(1);
  expect(view(data,{...ctx,targets:[]}).tasks).toHaveLength(0);
  expect(() => apply(data,ctx,request)).toThrow();
  expect(() => apply(data,{...ctx,me:'c'}, {action:'update', task:data.tasks[0].id,status:'Completed'})).toThrow();
  data.feedback = ['1','1','2'].map(assetId => ({ assetId, decision:'Revise', reason:'Lead with data' }));
  expect(suggestions(data,[])).toHaveLength(0);
  data.feedback.push({...data.feedback[0],assetId:'3'});
  expect(suggestions(data,[])[0].count).toBe(3);
});

it('excludes stale and mixed-distribution reviews from LinkedIn learning', async () => {
  const { apply, view, suggestions } = await import('../src/main/editorial-desk.js');
  const data = { tasks:[],feedback:[],guidance:[],prefs:{} };
  const targets = Array.from({length:8},(_,i)=>({kind:'asset',id:String(i),pilot:true,text:true,title:'Social draft '+i}));
  const ctx = {me:'editor',people:[],pilot:true,targets,review:true,manage:true,publications:[],read:()=>({originalMarkdown:'v1',markdown:'v2',asset:{createdAt:'2026-11-01'}}),status:()=>{}};
  const feedback = {action:'feedback',decision:'Approve',reason:'Lead with data',reviewed:'v2'};
  expect(() => apply(data,ctx,{...feedback,id:'1',reviewed:'v1'})).toThrow(/changed/);
  for (const {id} of targets.slice(0,3)) apply(data,ctx,{...feedback,id});
  for (const row of data.feedback) row.at = '2026-11-02T00:00Z';
  ctx.publications = targets.map(({id},i)=>({id,platform:'linkedin',distribution:'organic',precision:'instant',publishedAt:'2026-12-01T00:00Z',account:'Semrush',attachments:[{assetId:id,channelId:'social',format:'social'}],observations:[1,7].map(day=>({observedAt:'2026-12-0'+(day+1)+'T00:00Z',metrics:{reactions:i<3?40:20}}))}));
  ctx.lessons = view(data,ctx).lessons;
  expect(ctx.lessons).toHaveLength(2);
  expect(suggestions(data,ctx.publications.map(p=>p.id==='6'?{...p,distribution:'paid'}:p))).toHaveLength(0);
  const key = ctx.lessons[0].key;
  const lesson = {action:'lesson',decision:'Approve',text:'Check the number first.',key};
  expect(() => apply(data,{...ctx,manage:false},lesson)).toThrow();
  apply(data,ctx,lesson);
  expect(data.guidance[0].text).toBe('Check the number first.');
  apply(data,ctx,{action:'lesson',key,decision:'Revoke'});
  expect(data.guidance[0].decision).toBe('Revoke');
});

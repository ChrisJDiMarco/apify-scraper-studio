import { describe, expect, it } from 'vitest';
import { LINK_KINDS, PAGE_ROUTES, hashForRoute, parseRoute, routeLink, deepLinkTarget, linkFor, normalizeOrigin, parseHash, restoreDeepLink, shareOrigin, stashDeepLink, takeStashedDeepLink } from '../src/renderer/src/deep-links.js';

// A Map-backed stand-in for localStorage.
const memory = () => { const map = new Map(); return { getItem: (key) => (map.has(key) ? map.get(key) : null), setItem: (key, value) => map.set(key, String(value)), removeItem: (key) => map.delete(key), map }; };

describe('share links', () => {
  it('reads the five kinds of link and nothing else', () => {
    expect(LINK_KINDS).toEqual(['report', 'trend', 'assets', 'prompt', 'settings']);
    expect(parseHash('#/report/asset-1')).toEqual({ kind: 'report', id: 'asset-1' });
    expect(parseHash('#/trend/theme-aio')).toEqual({ kind: 'trend', id: 'theme-aio' });
    expect(parseHash('#/assets/theme%3Atheme-aio')).toEqual({ kind: 'assets', id: 'theme:theme-aio' });
    expect(parseHash('#/prompt/trends-report/')).toEqual({ kind: 'prompt', id: 'trends-report' });
    for (const hash of ['', '#', '#signin=abc', '#/report/', '#/report/../etc', '#/report/a%2Fb', '#/report/a b', '#/report/%E0%A4%A', '#/settings/Monday', '#/settings/a/b', '#/settingsx', '#/report/<script>', 'report/asset-1']) expect(parseHash(hash)).toBeNull();
  });

  it('opens a Settings section from #/settings/<section> or #settings/<section>', () => {
    expect(parseHash('#/settings/monday')).toEqual({ kind: 'settings', id: 'monday' });
    expect(parseHash('#settings/ai')).toEqual({ kind: 'settings', id: 'ai' });
    expect(parseHash('#/settings')).toEqual({ kind: 'settings', id: '' });
    expect(parseHash('#settings/')).toEqual({ kind: 'settings', id: '' });
    expect(linkFor('settings', 'sources', { origin: 'https://studio.example.com' })).toBe('https://studio.example.com/#/settings/sources');
    expect(linkFor('settings', '', { origin: 'https://studio.example.com' })).toBe('https://studio.example.com/#/settings');
    expect(linkFor('settings', 'Bad Id', { origin: 'https://studio.example.com' })).toBe('');
    expect(deepLinkTarget({ kind: 'settings', id: 'images' })).toEqual({ kind: 'page', page: 'settings', section: 'images' });
    expect(deepLinkTarget({ kind: 'settings', id: '' })).toEqual({ kind: 'page', page: 'settings', section: '' });
    // Survives a sign-in like the other links.
    const storage = memory();
    expect(stashDeepLink('#/settings/monday', storage, 1000)).toEqual({ kind: 'settings', id: 'monday' });
    expect(takeStashedDeepLink(storage, 2000)).toEqual({ kind: 'settings', id: 'monday' });
    expect(stashDeepLink('#/settings', storage, 1000)).toEqual({ kind: 'settings', id: '' });
    expect(takeStashedDeepLink(storage, 2000)).toEqual({ kind: 'settings', id: '' });
  });

  it('uses Share of Conversation addresses and opens older bookmarks', () => {
    const old = parseRoute('#/home/share-of-voice?platform=linkedin');
    expect(old).toEqual(parseRoute('#/home/share-of-conversation?platform=linkedin'));
    expect(old.voice).toEqual({ platform: 'linkedin' });
    expect(hashForRoute(old)).toBe('#/home/share-of-conversation?platform=linkedin');
    const program = parseRoute('#/programs/research-1/share-of-voice');
    expect(program).toEqual(parseRoute('#/programs/research-1/share-of-conversation'));
    expect(hashForRoute(program)).toBe('#/programs/research-1/share-of-conversation');
  });

  it('turns a link into the place it opens', () => {
    expect(deepLinkTarget({ kind: 'report', id: 'asset-1' })).toEqual({ kind: 'report', id: 'asset-1', page: 'trends' });
    expect(deepLinkTarget({ kind: 'trend', id: 'theme-1' })).toEqual({ kind: 'trend', id: 'theme-1', page: 'trends' });
    expect(deepLinkTarget({ kind: 'assets', id: 'theme:theme-1' })).toEqual({ kind: 'folder', id: 'theme:theme-1', page: 'assets' });
    expect(deepLinkTarget({ kind: 'prompt', id: 'trends-report' })).toEqual({ kind: 'prompt', id: 'trends-report', page: 'prompts' });
    expect(deepLinkTarget(null)).toBeNull();
  });

  it('builds links only on a plain web address', () => {
    expect(linkFor('report', 'asset-1', { origin: 'https://studio.example.com' })).toBe('https://studio.example.com/#/report/asset-1');
    expect(linkFor('assets', 'theme:theme-aio', { origin: 'studio.example.com/team/' })).toBe('https://studio.example.com/team/#/assets/theme%3Atheme-aio');
    expect(linkFor('report', 'asset-1', { origin: '' })).toBe('');
    expect(linkFor('folder', 'asset-1', { origin: 'https://studio.example.com' })).toBe('');
    expect(linkFor('report', '../x', { origin: 'https://studio.example.com' })).toBe('');
    expect(normalizeOrigin('javascript:alert(1)')).toBe('');
    expect(normalizeOrigin('https://user:secret@studio.example.com')).toBe('');
    expect(normalizeOrigin('http://localhost:5173/index.html')).toBe('http://localhost:5173');
    expect(normalizeOrigin('https://studio.example.com/?q=1#x')).toBe('https://studio.example.com');
    // Round trip: a link opens what it names.
    expect(parseHash(new URL(linkFor('assets', 'theme:theme-aio', { origin: 'https://studio.example.com' })).hash)).toEqual({ kind: 'assets', id: 'theme:theme-aio' });
  });

  it('uses the page’s own address on the web and the saved Studio web address on the Mac', () => {
    expect(shareOrigin({ web: true, location: { origin: 'https://studio.example.com' } })).toBe('https://studio.example.com');
    expect(shareOrigin({ web: false, settings: { studioWebAddress: 'https://studio.example.com/' } })).toBe('https://studio.example.com');
    expect(shareOrigin({ web: false, settings: {} })).toBe('');
  });

  it('keeps a link opened while signed out for 30 minutes, once', () => {
    const storage = memory();
    expect(stashDeepLink('#signin=abc', storage, 1000)).toBeNull();
    expect(stashDeepLink('#/trend/theme-1', storage, 1000)).toEqual({ kind: 'trend', id: 'theme-1' });
    expect(takeStashedDeepLink(storage, 1000 + 29 * 60000)).toEqual({ kind: 'trend', id: 'theme-1' });
    expect(takeStashedDeepLink(storage, 1000 + 29 * 60000)).toBeNull();
    stashDeepLink('#/trend/theme-1', storage, 1000);
    expect(takeStashedDeepLink(storage, 1000 + 31 * 60000)).toBeNull();
    storage.setItem('studio.deeplink', '{"kind":"report","id":"../x","at":1000}');
    expect(takeStashedDeepLink(storage, 2000)).toBeNull();
    storage.setItem('studio.deeplink', 'not json');
    expect(takeStashedDeepLink(storage, 2000)).toBeNull();
  });

  it('puts a kept link back in the address bar after sign-in, unless the address already has one', () => {
    const storage = memory(); const calls = [];
    const win = (hash) => ({ location: { hash, pathname: '/', search: '' }, localStorage: storage, history: { replaceState: (_, __, url) => calls.push(url) } });
    stashDeepLink('#/report/asset-1', storage, Date.now());
    expect(restoreDeepLink(win(''))).toEqual({ kind: 'report', id: 'asset-1' });
    expect(calls).toEqual(['/#/report/asset-1']);
    stashDeepLink('#/report/asset-1', storage, Date.now());
    expect(restoreDeepLink(win('#/trend/theme-2'))).toBeNull();
    expect(storage.map.size).toBe(0);
  });
});

describe('page addresses', () => {
  it('keeps legacy calendar links and round-trips Results views, publications and plans', () => {
    expect(hashForRoute(parseRoute('#/calendar'))).toBe('#/results/upcoming');
    for (const section of ['posts', 'conversation']) expect(hashForRoute(parseRoute('#/results/' + section))).toBe('#/results/' + section);
    expect(hashForRoute(parseRoute('#/results'))).toBe('#/results');
    expect(hashForRoute(parseRoute('#/results/upcoming'))).toBe('#/results/upcoming');
    expect(hashForRoute(parseRoute('#/results/upcoming?plan=publication-plan%3Aadoption-a%3A2026-12-11'))).toBe('#/calendar?plan=publication-plan%3Aadoption-a%3A2026-12-11');
    expect(hashForRoute(parseRoute('#/results/publication-1?platform=linkedin'))).toBe('#/calendar?publication=publication-1&platform=linkedin');
  });
  it('gives every page an address and reads it back', () => {
    const pages = [
      ['#/home', { kind: 'page', page: 'home' }], ['#/programs', { kind: 'page', page: 'programs' }], ['#/trends', { kind: 'page', page: 'trends' }],
      ['#/trends?program=p-1', { kind: 'page', page: 'trends', program: 'p-1' }], ['#/assets', { kind: 'page', page: 'assets' }],
      ['#/results', { kind: 'page', page: 'calendar' }],
      ['#/calendar?plan=publication-plan%3Aadoption-a%3A2026-12-11', { kind: 'page', page: 'calendar', planId: 'publication-plan:adoption-a:2026-12-11' }],
      ['#/calendar?publication=publication-1&platform=linkedin&start=2026-12-01&end=2026-12-08', { kind: 'page', page: 'calendar', id: 'publication-1', voice: { platform: 'linkedin', start: '2026-12-01', end: '2026-12-08' } }], ['#/inbox', { kind: 'page', page: 'inbox' }], ['#/ask', { kind: 'page', page: 'ask' }],
      ['#/programs/p-1', { kind: 'page', page: 'program', id: 'p-1', section: '' }], ['#/programs/p-1/edit/sources', { kind: 'page', page: 'program', id: 'p-1', section: 'sources' }],
      ['#/programs/p-1/runs/research-09', { kind: 'page', page: 'program', id: 'p-1', section: '', run: 'research-09' }],
      ['#/studio/prompts', { kind: 'page', page: 'prompts' }], ['#/studio/knowledge', { kind: 'page', page: 'knowledge' }],
      ['#/workbench/automation', { kind: 'page', page: 'workbench', id: 'automation' }], ['#/workbench/dataset-reports', { kind: 'page', page: 'workbench', id: 'dataset-reports' }],
    ];
    for (const [hash, route] of pages) {
      expect(parseRoute(hash), hash).toEqual(route);
      expect(hashForRoute(route), hash).toBe(hash);
    }
    expect(PAGE_ROUTES).toContain('programs');
    // The share links are routes too, and keep their shape.
    expect(parseRoute('#/report/asset-1')).toEqual({ kind: 'report', id: 'asset-1' });
    expect(hashForRoute({ kind: 'assets', id: 'theme:t-1' })).toBe('#/assets/theme%3At-1');
    expect(parseRoute('#/programs/p-1/edit')).toEqual({ kind: 'page', page: 'program', id: 'p-1', section: 'basics' });
    expect(routeLink({ kind: 'page', page: 'trends', program: 'p-1' }, { origin: 'https://studio.example.com' })).toBe('https://studio.example.com/#/trends?program=p-1');
  });

  it('refuses addresses that aren’t pages', () => {
    for (const hash of ['', '#', '#signin=abc', '#/nowhere', '#/home/extra', '#/studio/settings', '#/workbench/Bad Id', '#/programs/p-1/delete', '#/programs/%E0%A4%A']) expect(parseRoute(hash), hash).toBeNull();
    expect(hashForRoute({ kind: 'page', page: 'nowhere' })).toBe('');
    expect(hashForRoute(null)).toBe('');
  });

  it('keeps any page’s address through sign-in, and still reads an older stash', () => {
    const memory = new Map(); const storage = { getItem: (key) => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value), removeItem: (key) => memory.delete(key) };
    expect(stashDeepLink('#/programs/p-1/edit/sources', storage, 1000)).toEqual({ kind: 'page', page: 'program', id: 'p-1', section: 'sources' });
    expect(takeStashedDeepLink(storage, 2000)).toEqual({ kind: 'page', page: 'program', id: 'p-1', section: 'sources' });
    memory.set('studio.deeplink', JSON.stringify({ kind: 'report', id: 'asset-1', at: 1000 }));
    expect(takeStashedDeepLink(storage, 2000)).toEqual({ kind: 'report', id: 'asset-1' });
  });
});

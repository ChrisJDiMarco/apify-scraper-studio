import { describe, expect, it } from 'vitest';
import results from '../src/main/publication-results.js';
import coverage from '../src/shared/voice-coverage.js';

const now = '2026-12-08T16:00:00.000Z';
const live = 'https://www.linkedin.com/posts/semrush_topic-activity-7403807399798427648-demo';
const link = results.publicationLink(live);
const attachment = { assetId: 'asset-one', title: 'Published article', programId: 'program-a', channelId: 'social', format: 'linkedin-company' };
const create = (rows = [], input = {}, asset = attachment) => results.recordPublication(rows, { workspaceId: 'semrush', attachment: asset, input, link, by: { id: 'editor' }, now });
const read = (post, data, observedAt = now) => results.withObservation(post, results.observationFor({ observedAt, metrics: data }, now));

describe('publication records', () => {
  it('keeps audit and actual dates separate, canonicalizes aliases, and fences shared records by program', () => {
    expect(results.publicationLink('https://linkedin.com/feed/update/urn:li:activity:7403807399798427648?trk=another').key).toBe(link.key);
    expect(results.publicationLink('https://example.org/post?access_token=secret')).toBeNull();
    const saved = create([], { publishedAt: '2026-12-06' });
    expect(saved).toMatchObject({ publishedAt: '2026-12-06', precision: 'day', recordedAt: now });
    expect(create([saved]).id).toBe(saved.id);
    expect(() => create([saved], {}, { ...attachment, assetId: 'asset-two', programId: 'program-b' })).toThrow(/another program/);
    expect(() => results.publicationDate('2026-02-30T09:00Z')).toThrow();
  });

  it('stores the recognized Semrush account even when the form’s older example was used', () => {
    const saved = create([], { account: 'Semrush on LinkedIn', publishedAt: '2026-12-06T20:30:00-05:00' });
    expect(saved).toMatchObject({ account: 'Semrush', publishedAt: '2026-12-07T01:30:00.000Z' });
  });

  it('preserves known zero and earlier counts when an observation is enriched, and permits later date correction', () => {
    let post = create([], { publishedAt: '2026-12-01T16:00Z' });
    const metadata = post.metadataRevision;
    post = read(read(post, { comments: 0 }), { reactions: 12 });
    expect(post.observations).toHaveLength(1);
    expect(post.observations[0].metrics).toEqual({ comments: 0, reactions: 12 });
    expect(read(post, { reactions: 12 })).toBe(post);
    const corrected = create([post], { publicationRevision: metadata, publishedAt: '2026-12-01T15:00Z' });
    expect(corrected.publishedAt).toBe('2026-12-01T15:00:00.000Z');
    expect(corrected.observations).toEqual(post.observations);
  });

  it('accepts a provider measurement only when the public result identifies the requested post and the pilot account', () => {
    const response = { url: live, authorUrl: results.PILOT_ACCOUNT, reactions: 0, comments: null, scrapedAt: now };
    const saved = create();
    expect(results.linkedinMeasurement(response, saved)).toMatchObject({ metrics: { reactions: 0 }, observedAt: now });
    expect(results.linkedinMeasurement({ ...response, authorUrl: 'https://www.linkedin.com/company/other' }, saved)).toBeNull();
  });
});

describe('publication comparison coverage', () => {
  const program = { sourceGroups: [{ id: 'source-a', enabled: true, platform: 'linkedin' }] };
  const receipt = (key, day) => ({
    createdAt: day + 'T23:59Z',
    collectionReceipt: { sourceCoverage: [{ sourceGroupId: 'source-a', key, status: 'complete', window: { startDate: day, endDate: day } }] },
  });
  it('shows fully collected days even across a source change, and suppresses comparisons across that boundary', () => {
    const days = coverage.dailyCoverage([receipt('before', '2026-12-01'), receipt('after', '2026-12-02')], program, '2026-12-01', '2026-12-02');
    expect(days.map(row => row.platforms.linkedin)).toEqual(['collected', 'collected']);
    expect(coverage.singleCompleteRoster(days)).toBe(false);
  });
  it('withholds movement when a receipt reports completed coverage but a dataset is unavailable', () => {
    const days = Array.from({ length: 15 }, (_, index) => {
      const day = `2026-11-${11 + index}`;
      return { day, roster: 1, platforms: { linkedin: 'collected' } };
    });
    const report = { settings: { brands: ['Own', 'Other'] }, coverage: { days, failed: 1 },
      series: days.map(({ day }) => ({ date: day, brands: [20, 30] })) };
    expect(results.marketMovement(report, '2026-11-18')).toEqual({ status: 'insufficient' });
    report.coverage.failed = 0;
    expect(results.marketMovement(report, '2026-11-18')).toMatchObject({ status: 'measured', delta: 0 });
  });
});

it('normalizes approved account profiles and verifies the exact public post author', () => {
  const official = results.officialAccountUrl('https://linkedin.com/company/ExampleBrand/?trk=public', 'linkedin');
  expect(official).toBe('https://www.linkedin.com/company/examplebrand');
  expect(results.officialAccountUrl('https://linkedin.com/posts/examplebrand', 'linkedin')).toBe('');
  expect(results.officialAccountUrl('https://twitter.com/ExampleBrand', 'x')).toBe('https://x.com/examplebrand');
  const post = { url: 'https://www.linkedin.com/feed/update/urn:li:activity:7412345678901234567',
    reactions: 10, comments: 3, scrapedAt: '2026-12-08T17:00:00Z', authorUrl: official };
  const row = results.publicationLink(post.url);
  expect(results.officialAccountFor(official, 'linkedin', [official])).toBe(official);
  expect(results.linkedinMeasurement(post, row, official)).toMatchObject({ metrics: { reactions: 10, comments: 3 } });
  expect(results.linkedinMeasurement({ ...post, authorUrl: 'https://www.linkedin.com/company/other' }, row, official)).toBeNull();
});
